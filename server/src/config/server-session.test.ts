import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { nativeSocketPath, type ServerConfig } from "./server-config";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "world-session-test-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const session = "preview-example";
const controlVariable = "HERDR_SOCKET_PATH";
const renderVariable = "HERDR_CLIENT_SOCKET_PATH";
const variables = [controlVariable, renderVariable] as const;

function sessionPaths() {
  const dir = join(root, "config", "herdr", "sessions", session);
  return {
    socketPath: nativeSocketPath(join(dir, "herdr.sock")),
    clientSocketPath: nativeSocketPath(join(dir, "herdr-client.sock")),
  };
}

function startup(
  args: string[],
  environment: NodeJS.ProcessEnv = {},
  entry = false,
) {
  const flags = ["--host", "127.0.0.1", "--port", "0", ...args];
  return Bun.spawnSync(
    entry
      ? [process.execPath, join(import.meta.dir, "../index.ts"), ...flags]
      : [
          process.execPath,
          "-e",
          `import {loadServerConfig} from ${JSON.stringify(join(import.meta.dir, "server-config.ts"))}; process.argv = [process.execPath, "herdr-world", ...${JSON.stringify(flags)}]; console.log(JSON.stringify(loadServerConfig("test")));`,
        ],
    {
      // Never inherit the caller's runtime, service or credential settings.
      env: {
        PATH: process.env.PATH,
        HOME: root,
        APPDATA: join(root, "config"),
        XDG_CONFIG_HOME: join(root, "config"),
        HERDR_WORLD_DATA_DIR: join(root, "world"),
        HERDR_WORLD_INSTANCE_REGISTRY_DIR: join(root, "registry"),
        HERDR_WORLD_PASSWORD: "test-password",
        HERDR_PANE_ID: "synthetic-live-pane",
        ...environment,
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  );
}

describe.each(["flag", "environment"])("explicit session from %s", (source) => {
  const args = source === "flag" ? ["--session", session] : [];
  const env: NodeJS.ProcessEnv = {
    HERDR_SESSION: source === "environment" ? session : "live-example",
  };

  test.each(
    [[controlVariable], [renderVariable], [...variables]].map(
      (conflicting) => ({ conflicting }),
    ),
  )(
    "startup configuration rejects conflicting inherited sockets %j",
    ({ conflicting }) => {
      const inherited = Object.fromEntries(
        conflicting.map((key) => [key, join(root, "live", `${key}.sock`)]),
      );
      const result = startup(args, { ...env, ...inherited });
      expect(result.exitCode).toBe(2);
      expect(result.stdout.toString()).toBe("");
      const error = result.stderr.toString();
      expect(error).toContain("explicit session");
      for (const key of conflicting) expect(error).toContain(key);
      expect(error).toContain("env -u HERDR_SOCKET_PATH");
      expect(error.trim().split("\n")).toHaveLength(1);
      expect(error).not.toContain(root);
    },
  );

  test("accepts absent or matching inherited sockets for the synthetic session", () => {
    const expected = sessionPaths();
    for (const inherited of [
      {},
      {
        HERDR_SOCKET_PATH: expected.socketPath,
        HERDR_CLIENT_SOCKET_PATH: expected.clientSocketPath,
      },
    ]) {
      const result = startup(args, { ...env, ...inherited });
      expect(result.exitCode).toBe(0);
      const config = JSON.parse(result.stdout.toString()) as ServerConfig;
      expect(config.session).toBe(session);
      expect(config.socketPath).toBe(expected.socketPath);
      expect(config.clientSocketPath).toBe(expected.clientSocketPath);
      expect(result.stderr.toString()).toBe("");
    }
  });
});

test("server entry refuses a live inherited socket before starting a listener", () => {
  const result = startup(
    ["--session", session],
    { HERDR_SOCKET_PATH: join(root, "live.sock") },
    true,
  );
  expect(result.exitCode).toBe(2);
  expect(result.stderr.toString()).toContain("explicit session");
  expect(result.stdout.toString()).toBe("");
});

test("without an explicit session, inherited sockets still select the runtime", () => {
  const socketPath = join(root, "custom.sock");
  const clientSocketPath = join(root, "custom-client.sock");
  const result = startup([], {
    HERDR_SOCKET_PATH: socketPath,
    HERDR_CLIENT_SOCKET_PATH: clientSocketPath,
  });
  expect(result.exitCode).toBe(0);
  const config = JSON.parse(result.stdout.toString()) as ServerConfig;
  expect(config.socketPath).toBe(nativeSocketPath(socketPath));
  expect(config.clientSocketPath).toBe(nativeSocketPath(clientSocketPath));
});

test("explicit socket flags supersede inherited sockets and the session layout", () => {
  const socketPath = join(root, "custom.sock");
  const clientSocketPath = join(root, "custom-client.sock");
  const result = startup(
    [
      "--session",
      session,
      "--socket-path",
      socketPath,
      "--client-socket-path",
      clientSocketPath,
    ],
    {
      HERDR_SOCKET_PATH: join(root, "live.sock"),
      HERDR_CLIENT_SOCKET_PATH: join(root, "live-client.sock"),
    },
  );
  expect(result.exitCode).toBe(0);
  const config = JSON.parse(result.stdout.toString()) as ServerConfig;
  expect(config.socketPath).toBe(nativeSocketPath(socketPath));
  expect(config.clientSocketPath).toBe(nativeSocketPath(clientSocketPath));
});
