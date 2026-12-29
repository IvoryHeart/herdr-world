import { afterEach, expect, spyOn, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSignIns } from "../http/sign-in";
import { memorySignInStorage } from "../http/sign-in-store";
import { createTerminalUploadHandler } from "../http/terminal-upload";
import { listen, type ListenerDeps } from "./listener";
import { testServerConfig } from "./testing/services";
import { systemClock } from "./ports";

// The real HTTP listener's connection routes, with a synthetic registry in
// place of the service's connection manager: what it hands the connection's
// own handlers and which requests it refuses before them.

type Runtime = {
  remotePlatform?: "windows";
  handleTerminalUpload: (
    req: Request,
    filename: string | null,
    isCurrent: () => boolean,
  ) => Promise<Response>;
  handleHerdrInfo: () => Promise<Response>;
};

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function scratch() {
  const root = await mkdtemp(join(tmpdir(), "listener-test-"));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  return root;
}

/** One connection, `box`, whose runtime the test may replace mid-request. */
async function listener(first: Runtime) {
  const root = await scratch();
  const slot = { runtime: first, generation: 1 };
  const registry = {
    defaultId: () => "box",
    has: (id: string) => id === "box",
    readyRuntimeLease: (id: string) => {
      if (id !== "box") return null;
      const { runtime, generation } = slot;
      return {
        connectionId: id,
        generation,
        runtime,
        isCurrent: () => slot.runtime === runtime,
      };
    },
  };
  const none = async () => undefined;
  const deps = {
    serviceIncarnation: "listener-test",
    config: testServerConfig(root, { authRequired: false }),
    clock: systemClock,
    logger: { warn: () => {}, info: () => {}, error: () => {} },
    auth: {
      isAuthed: () => true,
      sessionToken: () => null,
      handleTokenLogin: () => undefined,
    },
    signIns: createSignIns({
      clock: systemClock,
      storage: memorySignInStorage(),
      secretId: "listener-test",
    }),
    browsers: {},
    connectionManager: registry,
    legacyRoutingLogger: { http: () => {}, httpGeneration: () => {} },
    update: {},
    herdrSetup: {},
    officeObservability: none,
    sources: none,
    shipyard: { http: none },
    track: <T>(work: Promise<T>) => work,
    stopping: () => false,
  } as unknown as ListenerDeps;
  // Observe the idle timeouts the listener sets; the server stays Bun's own.
  const timeouts: number[] = [];
  const serve = Bun.serve;
  type Fetch = (req: Request, server: Bun.Server<unknown>) => unknown;
  const spy = spyOn(Bun, "serve").mockImplementation(((
    options: Parameters<typeof Bun.serve>[0],
  ) =>
    serve({
      ...options,
      fetch: (req: Request, server: Bun.Server<unknown>) =>
        (options.fetch as Fetch)(
          req,
          new Proxy(server, {
            get(target, key) {
              if (key === "timeout")
                return (request: Request, seconds: number) => {
                  timeouts.push(seconds);
                  target.timeout(request, seconds);
                };
              const value = Reflect.get(target, key, target);
              return typeof value === "function" ? value.bind(target) : value;
            },
          }),
        ),
    } as never)) as unknown as typeof Bun.serve);
  let server: ReturnType<typeof listen>;
  try {
    server = listen(deps);
  } finally {
    spy.mockRestore();
  }
  cleanups.push(() => server.stop(true));
  return {
    root,
    timeouts,
    url: (path: string) => `http://127.0.0.1:${server.port}${path}`,
    replace(runtime: Runtime) {
      slot.runtime = runtime;
      slot.generation++;
    },
  };
}

function runtime(overrides: Partial<Runtime> = {}): Runtime & {
  calls: string[];
} {
  const calls: string[] = [];
  return {
    calls,
    handleTerminalUpload: async () => {
      calls.push("terminal-upload");
      return Response.json({ path: "/synthetic/upload", remote: false });
    },
    handleHerdrInfo: async () => {
      calls.push("herdr-info");
      return Response.json({ ok: true });
    },
    ...overrides,
  };
}

test("a terminal upload gets the five-minute idle timeout, not Bun's default", async () => {
  const box = runtime();
  const w = await listener(box);
  const response = await fetch(
    w.url("/api/connections/box/terminal-upload?filename=a.txt"),
    { method: "POST", body: "payload" },
  );
  expect(response.status).toBe(200);
  expect(box.calls).toEqual(["terminal-upload"]);
  expect(w.timeouts).toEqual([300]);
});

test("a Windows SSH host refuses Unix file transfers before its handler runs", async () => {
  const box = runtime({ remotePlatform: "windows" });
  const w = await listener(box);
  const upload = await fetch(
    w.url("/api/connections/box/terminal-upload?filename=a.txt"),
    { method: "POST", body: "payload" },
  );
  expect(upload.status).toBe(501);
  expect(await upload.json()).toEqual({
    error: "Remote file transfers and agent history require a Unix SSH host.",
  });
  // Herdr's own info is the one endpoint a Windows host still answers.
  const info = await fetch(w.url("/api/connections/box/herdr-info"));
  expect(info.status).toBe(200);
  expect(box.calls).toEqual(["herdr-info"]);
});

test("an upload whose connection is replaced mid-transfer is never sent to the old host", async () => {
  const temp = await scratch();
  const handler = createTerminalUploadHandler({
    sshHost: () => "old-host.example",
    tempRoot: () => temp,
  });
  const arrived = Promise.withResolvers<void>();
  const old = runtime({
    handleTerminalUpload: (req, filename, isCurrent) => {
      arrived.resolve();
      return handler(req, filename, isCurrent);
    },
  });
  const w = await listener(old);
  const spawned: string[][] = [];
  const spawn = spyOn(Bun, "spawn").mockImplementation(((argv: string[]) => {
    spawned.push(argv);
    throw new Error("no SSH in this test");
  }) as unknown as typeof Bun.spawn);
  cleanups.push(() => spawn.mockRestore());
  const release = Promise.withResolvers<void>();
  const pending = fetch(
    w.url("/api/connections/box/terminal-upload?filename=a.txt"),
    {
      method: "POST",
      body: new ReadableStream({
        async start(controller) {
          controller.enqueue(new TextEncoder().encode("payload"));
          await release.promise;
          controller.close();
        },
      }),
    },
  );
  await arrived.promise;
  w.replace(runtime());
  release.resolve();
  const response = await pending;
  expect(response.status).toBe(409);
  expect(spawned).toEqual([]);
  expect(
    await readdir(
      join(temp, `herdr-world-uploads-${process.getuid?.() ?? "user"}`),
    ),
  ).toEqual([]);
});
