import { afterEach, expect, spyOn, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAuthHandlers } from "../http/auth";
import { createSignIns, SIGN_IN_HEADER } from "../http/sign-in";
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
async function listener(
  first: Runtime,
  signedIn?: Pick<ListenerDeps, "auth" | "signIns" | "clock">,
) {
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
  const rpcs: string[] = [];
  const deps = {
    serviceIncarnation: "listener-test",
    config: testServerConfig(root, { authRequired: Boolean(signedIn) }),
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
    // Only what an open browser socket touches in these tests.
    browsers: {
      clients: new Set(),
      clientSessions: new Map(),
      conversationWatchers: new Map(),
      webSocketCleanup: { cleanup: () => {} },
      safeSend: (ws: { send(text: string): unknown }, text: string) =>
        ws.send(text),
      logOpened: () => {},
      logClosed: () => {},
      notifyBrowserClientCount: () => {},
      takeRpcOutcome: () => undefined,
      logRpc: () => {},
      drained: () => {},
    },
    snapshotAdmission: { retire: () => {} },
    handleRpc: async (_ws: unknown, text: string) => void rpcs.push(text),
    webPush: { revokeBinding: () => {} },
    connectionManager: registry,
    legacyRoutingLogger: { http: () => {}, httpGeneration: () => {} },
    update: {},
    herdrSetup: {},
    officeObservability: none,
    sources: none,
    shipyard: { http: none },
    track: <T>(work: Promise<T>) => work,
    stopping: () => false,
    ...signedIn,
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
    rpcs,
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

/** A listener behind real sign-in on a clock the test moves. */
async function signedInListener() {
  let time = 1_900_000_000_000;
  const clock = { ...systemClock, now: () => time };
  const signIns = createSignIns({
    clock,
    storage: memorySignInStorage(),
    secretId: "listener-test",
  });
  const auth = createAuthHandlers({
    authRequired: true,
    password: "c".repeat(64),
    urlLoginToken: "c".repeat(64),
    sessionSecret: "d".repeat(64),
    signIns,
    clock,
  });
  const w = await listener(runtime(), {
    auth,
    signIns,
    clock,
  } as unknown as Pick<ListenerDeps, "auth" | "signIns" | "clock">);
  async function signIn() {
    const response = await fetch(w.url("/api/login/link"), {
      method: "POST",
      headers: { [SIGN_IN_HEADER]: "1", "content-type": "application/json" },
      body: JSON.stringify({ secret: signIns.openLink().secret }),
    });
    expect(response.status).toBe(200);
    return response.headers.get("set-cookie")!.split(";", 1)[0]!;
  }
  /** A socket that has had World's hello; resolves `closed` with its code. */
  async function socket(cookie: string) {
    const ws = new WebSocket(w.url("/ws").replace("http:", "ws:"), {
      headers: { cookie },
    } as never);
    const hello = Promise.withResolvers<void>();
    const closed = Promise.withResolvers<number>();
    ws.onmessage = (event) => {
      if (String(event.data).includes('"hello"')) hello.resolve();
    };
    ws.onclose = (event) => closed.resolve(event.code);
    cleanups.push(() => ws.close());
    await hello.promise;
    return { ws, closed: closed.promise };
  }
  return { w, signIns, signIn, socket, pass: (ms: number) => (time += ms) };
}

test("a session past its 30 days ends at its socket's next message", async () => {
  const world = await signedInListener();
  const { ws, closed } = await world.socket(await world.signIn());
  world.pass(30 * 86_400_000 + 1);
  ws.send(JSON.stringify({ id: 1, method: "bridge.ping" }));
  expect(await closed).toBe(4001);
  // Refused before World handled it.
  expect(world.w.rpcs).toEqual([]);
  expect(world.signIns.list(null)).toEqual([]);
});

test("a socket's messages keep its device in use, and stop once it is signed out", async () => {
  const world = await signedInListener();
  const cookie = await world.signIn();
  const { ws, closed } = await world.socket(cookie);
  const [device] = world.signIns.list(null);
  // Resolves when the listener asks whether the socket's session is live.
  const allows = world.signIns.allows;
  const asked = Promise.withResolvers<void>();
  world.signIns.allows = (...args) => {
    const live = allows(...args);
    asked.resolve();
    return live;
  };
  world.pass(86_400_000);
  ws.send(JSON.stringify({ id: 1, method: "bridge.ping" }));
  await asked.promise;
  // The message itself counted as the device in use, now.
  const [used] = world.signIns.list(null);
  expect(used!.seen_at).toBe(device!.seen_at + 86_400_000);
  world.signIns.remove(device!.id, null);
  expect(await closed).toBe(4001);
});
