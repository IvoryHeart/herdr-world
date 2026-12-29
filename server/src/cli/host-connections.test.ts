import { afterEach, expect, test } from "bun:test";
import { join } from "node:path";
import { acquireInstanceLock } from "../config/instance-lock";
import { ConnectionProfileStore } from "../connections/profiles";
import { createConnectionsCommand } from "./connections";
import { printHosts } from "./host-connections";
import type { WorldSnapshotResult } from "../world/snapshot";
import { runCli } from "./index";
import { createTestCli, type TestCli } from "./test-context";

let cli: TestCli;
afterEach(() => cli?.cleanup());

test("offline add saves an empty host, reports choices, and no-argument connections lists it", async () => {
  cli = createTestCli();
  cli.writeConfig("");
  const command = createConnectionsCommand({
    probe: async () => false,
    discoverHost: async () => [],
  });
  expect(
    await runCli(["connections", "add", "sample@empty.example"], cli.context, [
      command,
    ]),
  ).toBe(0);
  expect(cli.errors).toEqual([]);
  expect(cli.output.join("\n")).toContain(
    "No runtime installed. Install herdr-core or Herdr TUI",
  );
  const saved = new ConnectionProfileStore({
    path: join(cli.home, ".config", "herdr-world", "connections.json"),
  }).load();
  expect(saved?.profiles[0]?.id).toBe("startup-default");
  expect(saved?.hosts).toHaveLength(2);
  cli.output.length = 0;
  expect(await runCli(["connections", "--json"], cli.context, [command])).toBe(
    0,
  );
  const list = JSON.parse(cli.output.join("\n"));
  expect(list.hosts).toHaveLength(2);
  expect(list.profiles).toHaveLength(1);
  expect(list.hosts[1].state).toBe("empty");
  expect(
    await runCli(
      ["connections", "remove", list.hosts[1].host_id],
      cli.context,
      [command],
    ),
  ).toBe(0);
});

test("a rejected live host addition cannot fall back to an offline file", async () => {
  cli = createTestCli();
  cli.writeConfig("");
  let discovered = false;
  const command = createConnectionsCommand({
    probe: async () => true,
    apply: async () => ({
      ok: false,
      code: "unavailable",
      error: "synthetic live failure",
    }),
    discoverHost: async () => {
      discovered = true;
      return [];
    },
  });
  expect(
    await runCli(["connections", "add", "sample@host.example"], cli.context, [
      command,
    ]),
  ).toBe(1);
  expect(discovered).toBeFalse();
  expect(
    new ConnectionProfileStore({
      path: join(cli.home, ".config", "herdr-world", "connections.json"),
    }).load(),
  ).toBeNull();
});

test("offline host additions never persist explicit startup socket settings", async () => {
  cli = createTestCli();
  cli.writeConfig(
    "HERDR_SOCKET_PATH=/synthetic/explicit.sock\nHERDR_CLIENT_SOCKET_PATH=/synthetic/explicit-client.sock\n",
  );
  const command = createConnectionsCommand({ probe: async () => false });
  expect(
    await runCli(
      ["connections", "add", "runtime-fixture.example", "--preview-empty"],
      cli.context,
      [command],
    ),
  ).toBe(0);
  const saved = new ConnectionProfileStore({
    path: join(cli.home, ".config", "herdr-world", "connections.json"),
  }).load();
  expect(saved?.profiles).toEqual([]);
  expect(saved?.hosts).toHaveLength(1);
});

test("startup between a host command's probe and snapshot refuses offline mutation", async () => {
  cli = createTestCli();
  cli.writeConfig("");
  const probed = Promise.withResolvers<void>();
  const proceed = Promise.withResolvers<boolean>();
  const command = createConnectionsCommand({
    probe: () => {
      probed.resolve();
      return proceed.promise;
    },
    discoverHost: async () => [],
  });
  const editing = runCli(
    ["connections", "add", "runtime-fixture.example", "--preview-empty"],
    cli.context,
    [command],
  );
  await probed.promise;
  const release = acquireInstanceLock(
    join(cli.home, ".config", "herdr-world"),
    0,
  );
  try {
    proceed.resolve(false);
    expect(await editing).toBe(1);
    expect(cli.errors.join()).toContain("has not recorded a listening address");
    expect(
      new ConnectionProfileStore({
        path: join(cli.home, ".config", "herdr-world", "connections.json"),
      }).load(),
    ).toBeNull();
  } finally {
    release();
  }
});

test("connections reconnect asks the running World to try a host now (#1869)", async () => {
  cli = createTestCli();
  cli.writeConfig("");
  const calls: Array<{ command: string; params: unknown }> = [];
  const command = createConnectionsCommand({
    probe: async () => true,
    apply: async (_context, _target, command, params) => {
      calls.push({ command, params });
      return {
        ok: true,
        result: {
          host: {
            host_id: "host-sample",
            label: "laptop",
            type: "ssh",
            auto_connect: true,
            connection_ids: ["laptop-core"],
            state: "ready",
            discovery: "complete",
            runtimes: [
              {
                connection_id: "laptop-core",
                kind: "herdr-core",
                version: "0.1.0",
                installed: true,
                state: "ready",
                generation: 2,
              },
            ],
            installable_runtimes: [],
          },
        },
      };
    },
  });
  expect(
    await runCli(["connections", "reconnect", "laptop-core"], cli.context, [
      command,
    ]),
  ).toBe(0);
  expect(calls).toEqual([
    {
      command: "reconnect",
      params: expect.objectContaining({ host_id: "laptop-core" }),
    },
  ]);
  expect(cli.output.join("\n")).toContain("laptop (host-sample) — ready");
});

test("connections reconnect needs a running World and never edits offline", async () => {
  cli = createTestCli();
  cli.writeConfig("");
  const command = createConnectionsCommand({ probe: async () => false });
  expect(
    await runCli(["connections", "reconnect", "host-sample"], cli.context, [
      command,
    ]),
  ).toBe(2);
  expect(cli.errors.join("\n")).toContain("reconnect needs the running World");
  expect(
    new ConnectionProfileStore({
      path: join(cli.home, ".config", "herdr-world", "connections.json"),
    }).load(),
  ).toBeNull();
});

test("the host list prints World's published connection state and how to retry (#1869)", () => {
  cli = createTestCli();
  const retryAt = Date.UTC(2030, 0, 2, 3, 4, 5);
  printHosts(
    cli.context,
    [
      {
        host_id: "host-sample",
        label: "laptop",
        type: "ssh",
        auto_connect: true,
        connection_ids: ["laptop-tui"],
        state: "degraded",
        discovery: "complete",
        runtimes: [
          {
            connection_id: "laptop-tui",
            kind: "herdr",
            version: "0.9.3",
            installed: true,
            state: "reconnecting",
            generation: 3,
          },
        ],
        installable_runtimes: [],
      },
    ],
    {
      revision: 1,
      observed_at: 0,
      connections: [
        {
          connection_id: "laptop-tui",
          authority: {
            state: "reconnecting",
            retry_at: retryAt,
            reason: "ssh tunnel did not create local socket(s)",
            reconnect: true,
          },
        },
      ],
    } as unknown as WorldSnapshotResult,
  );
  expect(cli.output).toEqual([
    "laptop (host-sample) — degraded",
    "  herdr 0.9.3 — reconnecting [laptop-tui]",
    "    next try at 2030-01-02T03:04:05.000Z",
    "    ssh tunnel did not create local socket(s)",
    "  Run connections reconnect host-sample to try it now.",
  ]);
});
