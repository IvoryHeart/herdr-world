import { afterEach, expect, test } from "bun:test";
import {
  chmodSync,
  mkdirSync,
  realpathSync,
  readFileSync,
  existsSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import * as net from "node:net";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { worldAct } from "../../../shared/worldActions";
import { BinReader, BinWriter, encodeFrame } from "../terminal/bincode";
import { deskSessionFingerprint } from "../world/desk-observation";
import type { LocalConnectionProfile } from "./profiles";

const password = "profile-test-password";
const BrowserSocket = WebSocket as unknown as new (
  url: string,
  options: Bun.WebSocketOptions,
) => WebSocket;
const cookies = new Map<number, string>();
async function login(port: number): Promise<string> {
  const response = await fetch(`http://127.0.0.1:${port}/api/login`, {
    method: "POST",
    body: JSON.stringify({ password }),
  });
  expect(response.status).toBe(200);
  const cookie = response.headers.get("set-cookie")!.split(";", 1)[0];
  cookies.set(port, cookie);
  return cookie;
}
function fixtureFetch(input: string, init?: RequestInit) {
  const headers = new Headers(init?.headers);
  const cookie = cookies.get(Number(new URL(input).port));
  if (cookie) headers.set("cookie", cookie);
  return fetch(input, { ...init, headers });
}

const roots: string[] = [];
const servers: net.Server[] = [];
const sockets = new Set<net.Socket>();
const controlCalls = new Map<string, string[]>();

function worldServerCommand(): string[] {
  return Bun.env.HERDR_WORLD_TEST_BINARY
    ? [Bun.env.HERDR_WORLD_TEST_BINARY, "service", "run"]
    : [process.execPath, "server/src/index.ts", "service", "run"];
}

function isolatedSshPath(root: string): string {
  const bin = join(root, "bin");
  mkdirSync(bin, { mode: 0o700 });
  // Startup sweeps orphaned SSH masters even for local profiles. Refuse every
  // SSH request without reading host configuration; a failure also keeps any
  // existing master socket addressable instead of claiming it was stopped.
  writeFileSync(join(bin, "ssh"), "#!/bin/sh\nexit 255\n", { mode: 0o700 });
  return `${bin}${delimiter}${process.env.PATH ?? ""}`;
}

afterEach(async () => {
  for (const socket of sockets) socket.destroy();
  sockets.clear();
  await Promise.all(
    servers
      .splice(0)
      .map(
        (server) =>
          new Promise<void>((resolve) => server.close(() => resolve())),
      ),
  );
  controlCalls.clear();
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

function trackSocket(socket: net.Socket) {
  sockets.add(socket);
  socket.on("close", () => sockets.delete(socket));
  socket.on("error", (error: NodeJS.ErrnoException) => {
    // The bridge can exit while a background RPC response is being written.
    if (error.code !== "EPIPE" && error.code !== "ECONNRESET") throw error;
  });
}

test("fixture sockets tolerate peer shutdown but surface unexpected errors", () => {
  const socket = new net.Socket();
  trackSocket(socket);
  for (const code of ["EPIPE", "ECONNRESET"])
    expect(() =>
      socket.emit("error", Object.assign(new Error(code), { code })),
    ).not.toThrow();
  const unexpected = Object.assign(new Error("unexpected socket failure"), {
    code: "EINVAL",
  });
  expect(() => socket.emit("error", unexpected)).toThrow(unexpected);
});

async function listen(server: net.Server, path: string): Promise<void> {
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(path, resolve);
  });
}

async function fakeHerdr(
  root: string,
  id: string,
  protocol: unknown = 14,
  welcomeProtocol?: number,
  respond?: (request: {
    method: string;
    params?: Record<string, unknown>;
  }) => unknown,
): Promise<LocalConnectionProfile> {
  const controlPath = join(root, `${id}-control.sock`);
  const renderPath = join(root, `${id}-render.sock`);
  await listen(
    net.createServer((socket) => {
      trackSocket(socket);
      let input = "";
      socket.on("data", async (chunk) => {
        input += chunk.toString();
        const newline = input.indexOf("\n");
        if (newline < 0) return;
        const request = JSON.parse(input.slice(0, newline));
        const calls = controlCalls.get(id) ?? [];
        calls.push(request.method);
        controlCalls.set(id, calls);
        const result =
          (await respond?.(request)) ??
          (request.method === "ping"
            ? { version: `0.0.0+${id}`, protocol }
            : request.method === "workspace.list"
              ? {
                  workspaces: [
                    {
                      workspace_id: "shared-workspace",
                      // Herdr's room name, which World publishes as `name`.
                      label: `from-${id}`,
                      name: `from-${id}`,
                    },
                  ],
                }
              : {});
        socket.write(`${JSON.stringify({ id: request.id, result })}\n`);
        if (request.method !== "events.subscribe") socket.end();
      });
    }),
    controlPath,
  );
  await listen(
    net.createServer((socket) => {
      trackSocket(socket);
      let input = Buffer.alloc(0);
      let welcomed = false;
      socket.on("data", (chunk) => {
        if (welcomed) return;
        input = Buffer.concat([input, Buffer.from(chunk)]);
        if (input.length < 4) return;
        const length = input.readUInt32LE(0);
        if (input.length < length + 4) return;
        const reader = new BinReader(input.subarray(4, length + 4));
        const variant = reader.variant();
        if (variant === 20) {
          expect(reader.string()).toBe("endpoint.hello.v1");
          expect(JSON.parse(reader.string()).generation).toBe(1);
          welcomed = true;
          for (const [kind, data] of [
            [
              "endpoint.welcome.v1",
              {
                generation: 1,
                server_version: "0.9.0",
                snapshot_codec: "shell.snapshot.v1",
                surface_codec: "shell.surface.v1",
                input_codec: "shell.input.semantic.v1",
                blob_codec: "shell.blob.v1",
                methods: [],
                capabilities: [],
              },
            ],
            ["shell.snapshot.v1", { boot_id: `fake-${id}`, revision: 1 }],
          ] as const) {
            const writer = new BinWriter();
            writer.variant(20);
            writer.string(kind);
            writer.string(JSON.stringify(data));
            socket.write(encodeFrame(writer.toBuffer()));
          }
          return;
        }
        expect(variant).toBe(0);
        const protocol = reader.varint();
        welcomed = true;
        // Only Hello receives Welcome; later client traffic is not a handshake.
        const writer = new BinWriter();
        writer.variant(0);
        writer.varint(welcomeProtocol ?? protocol);
        writer.varint(1);
        writer.option<string>(undefined, (value) => writer.string(value));
        socket.write(encodeFrame(writer.toBuffer()));
      });
    }),
    renderPath,
  );
  return {
    id,
    label: id.toUpperCase(),
    type: "local",
    control_socket_path: controlPath,
    client_socket_path: renderPath,
    auto_connect: false,
  };
}

test("fixture supports modern notification endpoint handshakes", async () => {
  if (process.platform === "win32") return;
  const root = join(tmpdir(), `world-endpoint-fixture-${crypto.randomUUID()}`);
  roots.push(root);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const profile = await fakeHerdr(root, "endpoint", 22);
  const { EndpointClient } = await import("../terminal/endpoint-client");
  const client = new EndpointClient(
    profile.client_socket_path,
    false,
    "notifications",
  );
  client.on("error", () => {});
  try {
    await client.connect(80, 24);
    expect(client.negotiation).toMatchObject({ generation: 1 });
  } finally {
    client.close();
  }
});

function bridgeListeningPort(stream: ReadableStream<Uint8Array>) {
  let settled = false;
  let resolvePort!: (port: number) => void;
  let rejectPort!: (error: Error) => void;
  const port = new Promise<number>((resolve, reject) => {
    resolvePort = resolve;
    rejectPort = reject;
  });
  void (async () => {
    const reader = stream.getReader();
    const decoder = new TextDecoder();
    let output = "";
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        output += decoder.decode(value, { stream: true });
        const match = output.match(
          /\bINFO bridge listening\b[^\r\n]*\burl=http:\/\/[^\s]+:(\d+)\b/,
        );
        if (match && !settled) {
          settled = true;
          resolvePort(Number(match[1]));
        }
        if (output.length > 16_384) output = output.slice(-8_192);
      }
    } catch (error) {
      if (!settled) {
        settled = true;
        rejectPort(error as Error);
      }
    } finally {
      reader.releaseLock();
      if (!settled) {
        settled = true;
        rejectPort(new Error("bridge exited before reporting its port"));
      }
    }
  })();
  return port;
}

async function waitForHealth(port: number): Promise<void> {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    try {
      if ((await fixtureFetch(`http://127.0.0.1:${port}/health`)).ok) return;
    } catch {
      // Process may still be binding.
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  throw new Error("profile process fixture did not become healthy");
}

test("production HTTP admission preserves an exact loopback proxy origin", async () => {
  if (process.platform === "win32") return;
  const root = join(tmpdir(), `world-http-admission-${crypto.randomUUID()}`);
  roots.push(root);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const env: Record<string, string | undefined> = {
    ...process.env,
    PATH: isolatedSshPath(root),
    HOME: root,
    APPDATA: root,
    XDG_CONFIG_HOME: root,
    HERDR_WORLD_DATA_DIR: undefined,
    HOST: "127.0.0.1",
    HERDR_WORLD_PASSWORD: password,
    PORT: "0",
    HERDR_WORLD_PUBLIC_ORIGIN: "https://world.example",
    HERDR_WORLD_CONNECTIONS_PATH: join(root, "connections.json"),
    HERDR_SOCKET_PATH: join(root, "missing-control.sock"),
    HERDR_CLIENT_SOCKET_PATH: join(root, "missing-render.sock"),
  };
  delete env.HERDR_SSH_HOST;
  delete env.HERDR_SESSION;
  const child = Bun.spawn(worldServerCommand(), {
    cwd: join(import.meta.dir, "../../.."),
    env,
    stdout: "pipe",
    stderr: "ignore",
  });
  try {
    const port = await bridgeListeningPort(child.stdout);
    await login(port);
    await waitForHealth(port);
    const privileged = `http://127.0.0.1:${port}/api/health`;
    const request = (host: string, origin: string) =>
      fixtureFetch(privileged, { headers: { host, origin } });

    expect(
      (await request(`127.0.0.1:${port}`, `http://127.0.0.1:${port}`)).status,
    ).toBe(200);
    expect(
      (await request("world.example", "https://world.example")).status,
    ).toBe(200);
    expect(
      (await request("hostile.example", "https://hostile.example")).status,
    ).toBe(403);
    expect(
      (await request("world.example", "http://world.example")).status,
    ).toBe(403);
  } finally {
    child.kill("SIGTERM");
    await child.exited;
  }
}, 10_000);

test("production dispatcher isolates two local profiles and profile CRUD", async () => {
  if (process.platform === "win32") return;
  const root = join(
    tmpdir(),
    `herdr-gui-profile-process-${crypto.randomUUID()}`,
  );
  roots.push(root);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  chmodSync(root, 0o700);
  let paneLookup = Promise.withResolvers<void>();
  let lookupStarted = Promise.withResolvers<void>();
  let lookupComplete = false;
  const alpha = await fakeHerdr(
    root,
    "alpha",
    14,
    undefined,
    async ({ method, params }) => {
      if (method === "pane.get" && params?.pane_id === "clipboard-pane") {
        lookupStarted.resolve();
        await paneLookup.promise;
        lookupComplete = true;
        return { pane: { terminal_id: "clipboard-terminal" } };
      }
      if (method.startsWith("pane.send_")) return { lookupComplete };
      return method === "workspace.get"
        ? {
            workspace: {
              worktree: { checkout_path: root, is_linked_worktree: true },
            },
          }
        : method === "pane.list"
          ? {
              panes: [
                {
                  pane_id: "alpha-pane",
                  terminal_id: "alpha-terminal",
                  agent: "codex",
                  agent_session: {
                    source: "reported",
                    agent: "codex",
                    kind: "id",
                    value: "synthetic-alpha-session",
                  },
                  workspace_id: "shared-workspace",
                  tab_id: "shared-tab",
                },
              ],
            }
          : undefined;
    },
  );
  const beta = await fakeHerdr(root, "beta");
  const registryPath = join(root, "connections.json");
  writeFileSync(
    registryPath,
    JSON.stringify({
      version: 1,
      default_connection_id: "alpha",
      profiles: [alpha, beta],
    }),
    { mode: 0o600 },
  );
  const env: Record<string, string | undefined> = {
    ...process.env,
    PATH: isolatedSshPath(root),
    HOME: root,
    APPDATA: root,
    XDG_CONFIG_HOME: root,
    HERDR_WORLD_DATA_DIR: undefined,
    HOST: "127.0.0.1",
    HERDR_WORLD_PASSWORD: password,
    PORT: "0",
    HERDR_WORLD_CONNECTIONS_PATH: registryPath,
  };
  delete env.HERDR_SOCKET_PATH;
  delete env.HERDR_CLIENT_SOCKET_PATH;
  delete env.HERDR_SSH_HOST;
  delete env.HERDR_SESSION;
  const repositoryRoot = join(import.meta.dir, "../../..");
  const child = Bun.spawn(worldServerCommand(), {
    cwd: repositoryRoot,
    env,
    stdout: "pipe",
    stderr: "ignore",
  });
  let wsA: WebSocket | null = null;
  let wsB: WebSocket | null = null;
  try {
    const port = await bridgeListeningPort(child.stdout);
    const cookie = await login(port);
    await waitForHealth(port);
    const openBrowser = async () => {
      const socket = new BrowserSocket(`ws://127.0.0.1:${port}/ws`, {
        headers: { cookie },
      });
      await new Promise<void>((resolve, reject) => {
        socket.onopen = () => resolve();
        socket.onerror = () => reject(new Error("websocket open failed"));
      });
      return socket;
    };
    wsA = await openBrowser();
    wsB = await openBrowser();
    const rpcFor = (socket: WebSocket, prefix: string) => {
      let sequence = 0;
      const pending = new Map<string, (message: any) => void>();
      const controls: Array<Record<string, unknown>> = [];
      const waiters = new Set<{
        matches(control: Record<string, unknown>): boolean;
        resolve(control: Record<string, unknown>): void;
      }>();
      socket.onmessage = (event) => {
        const message = JSON.parse(String(event.data));
        if (message.control) {
          controls.push(message.control);
          for (const waiter of waiters)
            if (waiter.matches(message.control)) {
              waiters.delete(waiter);
              waiter.resolve(message.control);
            }
          return;
        }
        if (typeof message.id === "string") pending.get(message.id)?.(message);
      };
      const raw = async (
        method: string,
        params: Record<string, unknown> = {},
        connectionId?: string,
        connectionGeneration?: number,
      ) => {
        const id = `${prefix}${++sequence}`;
        let timer!: ReturnType<typeof setTimeout>;
        const reply = new Promise<any>((resolve, reject) => {
          pending.set(id, resolve);
          timer = setTimeout(
            () => reject(new Error(`RPC timeout: ${method}`)),
            5_000,
          );
        });
        socket.send(
          JSON.stringify({
            id,
            method,
            params,
            ...(connectionId ? { connection_id: connectionId } : {}),
            ...(connectionGeneration === undefined
              ? {}
              : { connection_generation: connectionGeneration }),
          }),
        );
        const message = await reply.finally(() => clearTimeout(timer));
        pending.delete(id);
        return message;
      };
      const rpc = async (
        method: string,
        params: Record<string, unknown> = {},
        connectionId?: string,
        connectionGeneration?: number,
      ) => {
        const message = await raw(
          method,
          params,
          connectionId,
          connectionGeneration,
        );
        if (message.error) throw new Error(message.error.message);
        return message.result;
      };
      /** The next matching notice; register before the triggering call. */
      const nextControl = (
        matches: (control: Record<string, unknown>) => boolean,
      ) => {
        const notice = Promise.withResolvers<Record<string, unknown>>();
        const waiter = { matches, resolve: notice.resolve };
        waiters.add(waiter);
        // Real time only guards against a hang.
        const timer = setTimeout(() => {
          waiters.delete(waiter);
          notice.reject(new Error("control notice timeout"));
        }, 5_000);
        return notice.promise.finally(() => clearTimeout(timer));
      };
      return { raw, rpc, controls, nextControl };
    };
    const browserA = rpcFor(wsA, "a");
    const browserB = rpcFor(wsB, "b");
    const rpc = browserA.rpc;

    const catalog = await rpc("connections.list");
    expect(catalog.default_connection_id).toBe("alpha");
    expect(catalog.connections.map(({ id }: { id: string }) => id)).toEqual([
      "alpha",
      "beta",
    ]);
    const status = await rpc("bridge.status");
    // The page polls bridge.status for its catalogue: core hosts must ride along.
    expect(status.core_connections).toEqual(catalog.core_connections);
    expect(status.connections[0]).toMatchObject({
      id: "alpha",
      type: "local",
      read_only: false,
      auto_connect: false,
      control_socket_path: alpha.control_socket_path,
      client_socket_path: alpha.client_socket_path,
    });
    const oldAlphaGeneration = catalog.connections.find(
      ({ id }: { id: string }) => id === "alpha",
    ).generation as number;
    for (const method of [
      "pane.send_input",
      "pane.send_text",
      "pane.send_keys",
    ]) {
      paneLookup = Promise.withResolvers<void>();
      lookupStarted = Promise.withResolvers<void>();
      lookupComplete = false;
      const input = rpc(
        method,
        { pane_id: "clipboard-pane", text: "copy", keys: ["enter"] },
        "alpha",
        oldAlphaGeneration,
      );
      try {
        await lookupStarted.promise;
        // This independent round trip lets already-dispatched input reach Herdr.
        await browserB.rpc(
          "pane.get",
          { pane_id: "barrier" },
          "alpha",
          oldAlphaGeneration,
        );
      } finally {
        paneLookup.resolve();
      }
      expect(await input).toEqual({ lookupComplete: true });
    }
    const browserBCatalog = await browserB.rpc("connections.list");
    expect(
      browserBCatalog.connections.find(
        ({ id }: { id: string }) => id === "alpha",
      ).generation,
    ).toBe(oldAlphaGeneration);
    const initialAlpha = await browserA.raw(
      "workspace.list",
      {},
      "alpha",
      oldAlphaGeneration,
    );
    expect(initialAlpha.connection_generation).toBe(oldAlphaGeneration);
    expect(initialAlpha.result.workspaces[0].name).toBe("from-alpha");
    expect(
      await rpc(
        "world.act",
        worldAct("file.mkdir", {
          workspace_id: "shared-workspace",
          name: "files-target",
        }),
        "alpha",
        oldAlphaGeneration,
      ),
    ).toMatchObject({ path: "files-target" });
    writeFileSync(join(root, "move-me.txt"), "file contents");
    expect(
      await rpc(
        "world.act",
        worldAct("file.move", {
          workspace_id: "shared-workspace",
          path: "move-me.txt",
          directory: "files-target",
        }),
        "alpha",
        oldAlphaGeneration,
      ),
    ).toMatchObject({ path: "files-target/move-me.txt" });
    expect(existsSync(join(root, "move-me.txt"))).toBe(false);
    expect(readFileSync(join(root, "files-target/move-me.txt"), "utf8")).toBe(
      "file contents",
    );
    writeFileSync(join(root, "move-me.txt"), "keep source");
    await expect(
      rpc(
        "world.act",
        worldAct("file.move", {
          workspace_id: "shared-workspace",
          path: "move-me.txt",
          directory: "files-target",
        }),
        "alpha",
        oldAlphaGeneration,
      ),
    ).rejects.toThrow();
    expect(readFileSync(join(root, "move-me.txt"), "utf8")).toBe("keep source");
    // A native teardown failure must stop before dispatching removal to Herdr.
    const hookPath = join(root, "roamgate.json");
    writeFileSync(join(root, "paseo.json"), '{"worktree":{"teardown":"true"}}');
    for (const config of [
      '{"worktree":{"teardown":"exit 7"}}',
      '{"worktree":{"teardown":false}}',
    ]) {
      writeFileSync(hookPath, config);
      const removal = await rpc(
        "world.act",
        worldAct("worktree.remove", { workspace_id: "shared-workspace" }),
        "alpha",
        oldAlphaGeneration,
      );
      expect(removal).toMatchObject({
        ok: false,
        skipped_remove: true,
        before_remove_hook: { status: "failed" },
      });
      expect(JSON.stringify(removal.before_remove_hook)).toContain(hookPath);
      expect(controlCalls.get("alpha")).not.toContain("worktree.remove");
    }
    rmSync(hookPath);
    rmSync(join(root, "paseo.json"));
    writeFileSync(
      join(root, "page.html"),
      "<h1>HTML marker</h1><script>throw 1</script>",
    );
    const htmlPreview = await fixtureFetch(
      `http://127.0.0.1:${port}/api/connections/alpha/file/download?connection_generation=${oldAlphaGeneration}&workspace_id=shared-workspace&path=page.html&inline=1`,
    );
    expect(htmlPreview.status).toBe(200);
    expect(htmlPreview.headers.get("content-type")).toBe(
      "text/html; charset=utf-8",
    );
    expect(htmlPreview.headers.get("content-disposition")).toStartWith(
      "inline;",
    );
    expect(htmlPreview.headers.get("content-security-policy")).toStartWith(
      "sandbox;",
    );
    expect(htmlPreview.headers.get("X-Herdr-Connection-Id")).toBe("alpha");
    expect(htmlPreview.headers.get("X-Herdr-Connection-Generation")).toBe(
      String(oldAlphaGeneration),
    );
    expect(await htmlPreview.text()).toBe("<h1>HTML marker</h1>");
    expect((await rpc("connections.test", { id: "beta" })).version).toBe(
      "0.0.0+beta",
    );
    await rpc("connections.connect", { id: "beta" });
    const connectedCatalog = await rpc("connections.list");
    const betaGeneration = connectedCatalog.connections.find(
      ({ id }: { id: string }) => id === "beta",
    ).generation as number;
    expect(
      (await rpc("workspace.list", {}, "beta", betaGeneration)).workspaces[0]
        .name,
    ).toBe("from-beta");
    const invalidWorldHint = await browserA.raw("world.snapshot", {
      selected_connection_id: "unknown-host",
    });
    expect(invalidWorldHint.error.message).toContain(
      "unknown selected World connection",
    );
    const hintedAggregate = await rpc("world.snapshot", {
      selected_connection_id: "beta",
    });
    expect(
      hintedAggregate.connections.find(
        (connection: { connection_id: string }) =>
          connection.connection_id === "beta",
      ).actionable,
    ).toBe(true);
    const aggregate = await rpc("world.snapshot");
    expect(
      aggregate.connections.map(
        (connection: { connection_id: string }) => connection.connection_id,
      ),
    ).toEqual(["alpha", "beta"]);
    expect(
      aggregate.connections.map(
        (connection: { snapshot: { workspaces: Array<{ name: string }> } }) =>
          connection.snapshot.workspaces[0].name,
      ),
    ).toEqual(["from-alpha", "from-beta"]);
    expect(
      aggregate.connections.every(
        (connection: { actionable: boolean }) => connection.actionable,
      ),
    ).toBe(true);
    // Board: one client saves a note, the other is told and reads it; an
    // edit based on an older note revision comes back as a conflict.
    expect(await browserA.rpc("world.board.get")).toMatchObject({
      revision: 0,
      notes: [],
    });
    const synthetic = {
      id: "n1",
      text: "Synthetic note",
      color: "yellow",
      x: 0,
      y: 0,
    };
    const saved = await browserA.rpc("world.board.patch", {
      ops: [{ op: "note.put", note: synthetic }],
    });
    expect(saved.document).toMatchObject({
      revision: 1,
      notes: [{ id: "n1", rev: 1 }],
    });
    for (
      const iterationDeadline = Date.now() + 200;
      Date.now() < iterationDeadline &&
      !browserB.controls.some(
        (control) =>
          control.type === "world_board_changed" && control.revision === 1,
      );
    ) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    expect(
      browserB.controls.some(
        (control) =>
          control.type === "world_board_changed" && control.revision === 1,
      ),
    ).toBe(true);
    expect(await browserB.rpc("world.board.get")).toMatchObject({
      notes: [{ text: "Synthetic note" }],
    });
    await browserB.rpc("world.board.patch", {
      ops: [{ op: "note.put", note: { ...synthetic, text: "From B" }, rev: 1 }],
    });
    const stale = await browserA.rpc("world.board.patch", {
      ops: [{ op: "note.put", note: { ...synthetic, text: "From A" }, rev: 1 }],
    });
    expect(stale.conflict).toBeString();
    expect(stale.document.notes[0].text).toBe("From B");

    expect(await browserA.rpc("world.watchlist.list")).toEqual({
      revision: 0,
      records: [],
    });
    const pinned = await browserA.rpc("world.watchlist.pin", {
      connection_id: "alpha",
      connection_generation: oldAlphaGeneration,
      terminal_id: "alpha-terminal",
      label: "Synthetic alpha watch",
    });
    expect(pinned).toMatchObject({
      revision: 1,
      changed: true,
      records: [
        {
          connection_id: "alpha",
          connection_generation: oldAlphaGeneration,
          terminal_id: "alpha-terminal",
        },
      ],
    });
    for (
      const iterationDeadline = Date.now() + 200;
      Date.now() < iterationDeadline &&
      !browserB.controls.some(
        (control) =>
          control.type === "world_watchlist_changed" && control.revision === 1,
      );
    ) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    expect(
      browserB.controls.some(
        (control) =>
          control.type === "world_watchlist_changed" && control.revision === 1,
      ),
    ).toBe(true);
    expect(
      browserB.controls.some((control) => control.type === "world_invalidated"),
    ).toBe(true);
    expect(await browserB.rpc("world.watchlist.list")).toMatchObject({
      revision: 1,
      records: [expect.objectContaining({ terminal_id: "alpha-terminal" })],
    });
    const unpinned = await browserB.rpc("world.watchlist.unpin", {
      connection_id: "alpha",
      connection_generation: oldAlphaGeneration,
      terminal_id: "alpha-terminal",
    });
    expect(unpinned).toMatchObject({ revision: 2, changed: true, records: [] });
    for (
      const iterationDeadline = Date.now() + 200;
      Date.now() < iterationDeadline &&
      !browserA.controls.some(
        (control) =>
          control.type === "world_watchlist_changed" && control.revision === 2,
      );
    ) {
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
    expect(
      browserA.controls.some(
        (control) =>
          control.type === "world_watchlist_changed" && control.revision === 2,
      ),
    ).toBe(true);

    // Town, Desk and Needs you share the Desk review record.
    const deskIdentity = {
      connection_id: "alpha",
      connection_generation: oldAlphaGeneration,
      terminal_id: "alpha-terminal",
      agent_session_fingerprint: deskSessionFingerprint({
        source: "reported",
        agent: "codex",
        kind: "id",
        value: "synthetic-alpha-session",
      }),
    };
    await browserA.rpc("world.desk.review", {
      ...deskIdentity,
      stop_id: "synthetic-turn",
      reviewed: true,
    });
    expect(await browserB.rpc("world.desk.get")).toMatchObject({
      records: [{ ...deskIdentity, reviewed_stop: "synthetic-turn" }],
    });
    expect(
      browserB.controls.some(
        (control) => control.type === "world_desk_changed",
      ),
    ).toBe(true);
    await browserB.rpc("world.desk.review", {
      ...deskIdentity,
      stop_id: "synthetic-turn",
      reviewed: false,
    });
    expect(await browserA.rpc("world.desk.get")).toMatchObject({ records: [] });
    await browserB.rpc("world.desk.open", deskIdentity);
    expect(await browserA.rpc("world.desk.get")).toMatchObject({
      records: [{ ...deskIdentity, opened_at: expect.any(Number) }],
    });

    const replacementAlpha = {
      ...beta,
      id: "alpha",
      label: "ALPHA on beta server",
      auto_connect: false,
    };
    await browserB.rpc("connections.update", {
      id: "alpha",
      profile: replacementAlpha,
    });
    const replacedCatalog = await browserB.rpc("connections.list");
    const newAlphaGeneration = replacedCatalog.connections.find(
      ({ id }: { id: string }) => id === "alpha",
    ).generation as number;
    expect(newAlphaGeneration).not.toBe(oldAlphaGeneration);
    expect(await browserA.rpc("world.desk.get")).toMatchObject({ records: [] });

    const betaPaneCloseCalls = () =>
      (controlCalls.get("beta") ?? []).filter(
        (method) => method === "pane.close",
      ).length;
    const beforeStalePaneClose = betaPaneCloseCalls();
    const staleAction = await browserA.raw(
      "world.act",
      worldAct("pane.close", { pane_id: "shared-pane" }),
      "alpha",
      oldAlphaGeneration,
    );
    expect(staleAction).toMatchObject({
      connection_id: "alpha",
      connection_generation: oldAlphaGeneration,
      error: { message: "connection generation changed: alpha" },
    });
    expect(betaPaneCloseCalls()).toBe(beforeStalePaneClose);

    const betaPingCalls = () =>
      (controlCalls.get("beta") ?? []).filter((method) => method === "ping")
        .length;
    const beforeStaleHttp = betaPingCalls();
    const staleHttp = await fixtureFetch(
      `http://127.0.0.1:${port}/api/connections/alpha/herdr-info?connection_generation=${oldAlphaGeneration}`,
    );
    expect(staleHttp.status).toBe(409);
    expect(staleHttp.headers.get("X-Herdr-Connection-Id")).toBe("alpha");
    expect(staleHttp.headers.get("X-Herdr-Connection-Generation")).toBe(
      String(oldAlphaGeneration),
    );
    expect(betaPingCalls()).toBe(beforeStaleHttp);

    // Explicitly retain old-client compatibility for both RPC and HTTP while
    // proving generation-bound current requests reach only the replacement.
    // Launching an agent (World's launch route on the replacement's
    // generation) invalidates World when it finishes, whatever happened,
    // since Herdr need not report the agent starting.
    const controlsBeforeStart = browserB.controls.length;
    await browserA.raw("world.launch", {
      connection_id: "alpha",
      connection_generation: newAlphaGeneration,
      workspace_id: "shared-workspace",
      kind: "claude",
      label: "note",
      text: "Synthetic note",
    });
    for (
      const iterationDeadline = Date.now() + 500;
      Date.now() < iterationDeadline &&
      !browserB.controls
        .slice(controlsBeforeStart)
        .some(
          (control) =>
            control.type === "world_invalidated" &&
            control.connection_id === "alpha",
        );
    )
      await new Promise<void>((resolve) => setImmediate(resolve));
    expect(
      browserB.controls
        .slice(controlsBeforeStart)
        .some(
          (control) =>
            control.type === "world_invalidated" &&
            control.connection_id === "alpha",
        ),
    ).toBe(true);
    const legacySnapshot = await browserA.rpc("workspace.list", {}, "alpha");
    expect(legacySnapshot.workspaces[0].name).toBe("from-beta");
    expect(legacySnapshot.navigation_mode).toBe("shared");
    // The first snapshot also resolves the replacement terminal backend.
    const beforeLegacyHttp = betaPingCalls();
    const legacyHttp = await fixtureFetch(
      `http://127.0.0.1:${port}/api/connections/alpha/herdr-info`,
    );
    expect(legacyHttp.status).toBe(200);
    expect(legacyHttp.headers.get("X-Herdr-Connection-Generation")).toBe(
      String(newAlphaGeneration),
    );
    const observedHerdr = await legacyHttp.json();
    expect(observedHerdr).toMatchObject({
      version: "0.0.0+beta",
      protocol: 14,
      source: "running-server",
      installedBinary: null,
    });
    expect(observedHerdr.expiresAt - observedHerdr.readAt).toBe(60_000);
    expect(betaPingCalls()).toBe(beforeLegacyHttp + 1);
    const currentAlpha = await browserB.raw(
      "workspace.list",
      {},
      "alpha",
      newAlphaGeneration,
    );
    expect(currentAlpha.connection_generation).toBe(newAlphaGeneration);
    expect(currentAlpha.result.workspaces[0].name).toBe("from-beta");

    const gamma = {
      ...alpha,
      id: "gamma",
      label: "GAMMA",
      auto_connect: false,
    };
    await rpc("connections.create", { profile: gamma });
    await rpc("connections.update", {
      id: "gamma",
      profile: { ...gamma, label: "Gamma edited" },
    });
    await rpc("connections.remove", { id: "gamma" });

    await rpc("connections.disconnect", { id: "alpha" });
    const disconnectedAggregate = await rpc("world.snapshot");
    expect(
      disconnectedAggregate.connections.find(
        (connection: { connection_id: string }) =>
          connection.connection_id === "alpha",
      ),
    ).toMatchObject({
      stale: true,
      actionable: false,
      snapshot_generation: oldAlphaGeneration,
    });
    await rpc("connections.set_default", { id: "beta" });
    expect((await rpc("workspace.list")).workspaces[0].name).toBe("from-beta");
    await rpc("connections.remove", { id: "alpha" });
    const finalCatalog = await rpc("connections.list");
    expect(finalCatalog.default_connection_id).toBe("beta");
    expect(
      finalCatalog.connections.map(({ id }: { id: string }) => id),
    ).toEqual(["beta"]);
  } finally {
    wsA?.close();
    wsB?.close();
    child.kill("SIGTERM");
    await child.exited;
  }
}, 20_000);

for (const { protocol, welcomeProtocol, accepted } of [
  { protocol: 20, accepted: true },
  { protocol: 22, accepted: true },
  { protocol: 21, accepted: false },
  { protocol: 23, accepted: false },
  { protocol: "22", accepted: false },
  { protocol: 22, welcomeProtocol: 23, accepted: false },
]) {
  test(`default local startup validates protocol ${JSON.stringify(protocol)} / Welcome ${welcomeProtocol ?? "same"} before background RPCs`, async () => {
    if (process.platform === "win32") return;
    const root = join(tmpdir(), `h090-default-${crypto.randomUUID()}`);
    roots.push(root);
    mkdirSync(root, { recursive: true, mode: 0o700 });
    const profile = await fakeHerdr(root, "test", protocol, welcomeProtocol);
    const env: Record<string, string | undefined> = {
      ...process.env,
      PATH: isolatedSshPath(root),
      HOME: root,
      APPDATA: root,
      XDG_CONFIG_HOME: root,
      HERDR_WORLD_DATA_DIR: undefined,
      HOST: "127.0.0.1",
      HERDR_WORLD_PASSWORD: password,
      PORT: "0",
      HERDR_WORLD_CONNECTIONS_PATH: join(root, "connections.json"),
      HERDR_SOCKET_PATH: profile.control_socket_path,
      HERDR_CLIENT_SOCKET_PATH: profile.client_socket_path,
    };
    delete env.HERDR_SSH_HOST;
    delete env.HERDR_SESSION;
    const child = Bun.spawn(worldServerCommand(), {
      cwd: join(import.meta.dir, "../../.."),
      env,
      stdout: "pipe",
      stderr: "ignore",
    });
    let socket: WebSocket | undefined;
    try {
      const port = await bridgeListeningPort(child.stdout);
      const cookie = await login(port);
      const browser = new BrowserSocket(`ws://127.0.0.1:${port}/ws`, {
        headers: { cookie },
      });
      socket = browser;
      await new Promise<void>((resolve, reject) => {
        browser.onopen = () => resolve();
        browser.onerror = () => reject(new Error("websocket open failed"));
      });
      let timer!: ReturnType<typeof setTimeout>;
      const reply = new Promise<any>((resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("connect RPC timed out")),
          5_000,
        );
        browser.onmessage = (event) => {
          const message = JSON.parse(String(event.data));
          if (message.id === "connect-default") resolve(message);
        };
      });
      socket.send(
        JSON.stringify({
          id: "connect-default",
          method: "connections.connect",
          params: { id: "startup-default" },
        }),
      );
      const response = await reply.finally(() => clearTimeout(timer));
      const calls = controlCalls.get("test") ?? [];
      expect(calls[0]).toBe("ping");
      if (accepted) {
        expect(response.error).toBeUndefined();
        expect(response.result.state).toBe("ready");
      } else {
        expect(response.error?.message).toContain("protocol");
        expect(calls.filter((method) => method !== "ping")).toEqual([]);
      }
    } finally {
      socket?.close();
      child.kill("SIGTERM");
      await child.exited;
    }
  }, 10_000);
}

test("production routing bootstraps only a verified empty session and serializes competing browsers", async () => {
  if (process.platform === "win32") return;
  const root = join(tmpdir(), `h110-bootstrap-${crypto.randomUUID()}`);
  roots.push(root);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  let valid = false;
  let workspaces: Array<{ workspace_id: string }> = [];
  let beforeTopology: (() => Promise<void>) | undefined;
  const mutations: Record<string, unknown>[] = [];
  const profile = await fakeHerdr(
    root,
    "empty",
    22,
    undefined,
    async (request) => {
      if (request.method === "workspace.list") {
        await beforeTopology?.();
        return valid
          ? { type: "workspace_list", workspaces }
          : { workspaces: [] };
      }
      if (request.method === "workspace.create") {
        mutations.push(request.params ?? {});
        // Yield so the competing browser's request can arrive mid-create.
        await new Promise((resolve) => setImmediate(resolve));
        workspaces = [{ workspace_id: "w1" }];
        return {
          type: "workspace_created",
          workspace: workspaces[0],
          tab: { workspace_id: "w1", tab_id: "w1:t1" },
          root_pane: { workspace_id: "w1", tab_id: "w1:t1", pane_id: "w1:p1" },
        };
      }
    },
  );
  const registryPath = join(root, "connections.json");
  writeFileSync(
    registryPath,
    JSON.stringify({
      version: 1,
      default_connection_id: "empty",
      profiles: [profile],
    }),
    { mode: 0o600 },
  );
  const env: Record<string, string | undefined> = {
    ...process.env,
    PATH: isolatedSshPath(root),
    HOME: root,
    APPDATA: root,
    XDG_CONFIG_HOME: root,
    HERDR_WORLD_DATA_DIR: undefined,
    HOST: "127.0.0.1",
    HERDR_WORLD_PASSWORD: password,
    PORT: "0",
    HERDR_WORLD_CONNECTIONS_PATH: registryPath,
    // The fake render socket models only the legacy hello, not endpoint shells.
    HERDR_WORLD_NOTIFICATION_SOURCE: "status",
  };
  for (const key of [
    "HERDR_SOCKET_PATH",
    "HERDR_CLIENT_SOCKET_PATH",
    "HERDR_SSH_HOST",
    "HERDR_SESSION",
  ])
    delete env[key];
  const child = Bun.spawn(
    [process.execPath, "server/src/index.ts", "service", "run"],
    {
      cwd: join(import.meta.dir, "../../.."),
      env,
      stdout: "pipe",
      stderr: "ignore",
    },
  );
  const browsers: WebSocket[] = [];
  try {
    const port = await bridgeListeningPort(child.stdout);
    const cookie = await login(port);
    await waitForHealth(port);
    for (let i = 0; i < 2; i++) {
      const ws = new BrowserSocket(`ws://127.0.0.1:${port}/ws`, {
        headers: { cookie },
      });
      browsers.push(ws);
      await new Promise<void>((resolve, reject) => {
        ws.onopen = () => resolve();
        ws.onerror = () => reject(new Error("socket failed"));
      });
    }
    let seq = 0;
    const rpc = (
      ws: WebSocket,
      method: string,
      params: Record<string, unknown>,
      generation?: number,
    ) =>
      new Promise<any>((resolve, reject) => {
        const id = `bootstrap-${++seq}`;
        const timer = setTimeout(() => {
          ws.removeEventListener("message", receive);
          reject(new Error("bootstrap RPC timed out"));
        }, 4000);
        const receive = (event: MessageEvent) => {
          const result = JSON.parse(String(event.data));
          if (result.id !== id) return;
          clearTimeout(timer);
          ws.removeEventListener("message", receive);
          resolve(result);
        };
        ws.addEventListener("message", receive);
        ws.send(
          JSON.stringify({
            id,
            method,
            connection_id: method.startsWith("workspace.")
              ? "empty"
              : undefined,
            ...(generation === undefined
              ? {}
              : { connection_generation: generation }),
            params,
          }),
        );
      });
    // HTTP health only confirms the listener; await the backend handshake too.
    expect(
      await rpc(browsers[0], "connections.connect", { id: "empty" }),
    ).toMatchObject({ result: { state: "ready" } });
    // Rooms are created through World on the empty host's generation.
    const shown = (await rpc(browsers[0]!, "workspace.list", {}))
      .connection_generation as number;
    expect(Number.isInteger(shown)).toBe(true);
    const create = (
      ws: WebSocket,
      params: Record<string, unknown>,
      generation = shown,
    ) =>
      rpc(ws, "world.create", {
        connection_id: "empty",
        connection_generation: generation,
        kind: "room",
        ...params,
      });
    expect(
      (await create(browsers[0]!, { browser_source: null })).error,
    ).toMatchObject({
      message: "Cannot verify an empty session. Refresh and retry creation.",
    });
    expect(mutations).toHaveLength(0);
    const chosen = join(realpathSync(root), "chosen");
    mkdirSync(chosen);
    expect(
      (await rpc(browsers[0], "workspace.path", { path: "~/chosen" })).result,
    ).toEqual({
      path: chosen,
      error: null,
      directories: [],
    });
    valid = true;
    const results = await Promise.all(
      browsers.map((ws) => create(ws, { browser_source: null, focus: true })),
    );
    expect(
      results.filter((result) => result.result?.type === "workspace_created"),
      JSON.stringify(results),
    ).toHaveLength(1);
    expect(results.filter((result) => result.error)).toHaveLength(1);
    expect(mutations).toEqual([{ focus: false }]);
    expect(
      (
        await create(browsers[0]!, {
          browser_source: null,
          cwd: join(root, "missing"),
        })
      ).error,
    ).toMatchObject({
      message: expect.stringContaining("Directory does not exist."),
    });
    expect(mutations).toHaveLength(1);
    workspaces = [];
    expect(
      (
        await create(browsers[0]!, {
          browser_source: null,
          cwd: "~/chosen",
          focus: true,
        })
      ).result.type,
    ).toBe("workspace_created");
    expect(mutations[1]).toEqual({ cwd: chosen, focus: false });
    workspaces = [];
    const topologyEntered = Promise.withResolvers<void>();
    const releaseTopology = Promise.withResolvers<void>();
    beforeTopology = async () => {
      topologyEntered.resolve();
      await releaseTopology.promise;
    };
    try {
      const creating = create(browsers[0]!, {
        browser_source: null,
        cwd: "~/chosen",
      });
      await topologyEntered.promise;
      rmSync(chosen, { recursive: true });
      releaseTopology.resolve();
      expect((await creating).error).toMatchObject({
        message: expect.stringContaining("Directory does not exist."),
      });
      expect(mutations).toHaveLength(2);
    } finally {
      releaseTopology.resolve();
      beforeTopology = undefined;
    }
    expect(
      (await create(browsers[0]!, { browser_source: null }, 99999)).error,
    ).toBeDefined();
    expect(mutations).toHaveLength(2);
  } finally {
    for (const ws of browsers) ws.close();
    child.kill("SIGTERM");
    await child.exited;
  }
}, 15000);
