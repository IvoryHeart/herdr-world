import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "bun:test";
import { createAgentCommands, type AgentCommandLease } from "./agent-commands";
import type { AgentCommandContext } from "./agent-command-writes";
import type { WorldSnapshotResult } from "./snapshot";
import { registeredVerb } from "../verbs/registry";
import { ACTORS } from "../verbs/types";
import { createWorldCli, type WorldCliDeps } from "./world-cli";
import { WorldLedger } from "./world-ledger";
import { BoardStore } from "./board-store";
import {
  relationsOf,
  spawnParents,
  terminalKey,
} from "../../../shared/relations";

const boundaries = [
  "snapshot",
  "capture",
  "listing",
  "listed",
  "record",
  "dispatch",
  "reply",
  "stamp",
] as const;
type Boundary = (typeof boundaries)[number];
function fixture(boundary?: Boundary, mode: "retire" | "authority" = "retire") {
  let retired = false;
  let authorized = true;
  let writes = 0;
  let waits = 0;
  let lost = false;
  let timeout = false;
  const requests: unknown[] = [];
  const history: string[] = [];
  const stamps: unknown[] = [];
  const rows: Record<string, unknown>[] = [
    {
      pane_id: "t2",
      terminal_id: "term2",
      agent_status: "idle",
      core_recipient: "captured-recipient",
    },
  ];
  const at = (point: Boundary) => {
    if (point === boundary) {
      if (mode === "retire") retired = true;
      else authorized = false;
    }
  };
  const snapshot = {
    connections: ["a", "b"].map((connection_id) => ({
      connection_id,
      generation: 7,
      snapshot_generation: 7,
      actionable: true,
      stale: false,
      state: "ready",
      runtime: connection_id === "a" ? "herdr-core" : "herdr",
    })),
  } as unknown as WorldSnapshotResult;
  const service = createAgentCommands({
    snapshot: async () => {
      at("snapshot");
      return snapshot;
    },
    capabilities: () => ({ verbs: ["ls", "read", "send", "wait", "start"] }),
    lease: (connectionId) => {
      at("capture");
      const effect = async (
        request: unknown,
        options?: { beforeSend?: () => void },
      ) => {
        requests.push([connectionId, request]);
        at("dispatch");
        options?.beforeSend?.();
        writes++;
        at("reply");
        if (lost) throw new Error("lost reply");
        return {
          status: "started" as const,
          pane_id: "t3",
          terminal_id: "term3",
        };
      };
      return {
        connectionId,
        generation: 7,
        isCurrent: () => !retired,
        operations: {
          listAgents: async (_query, options) => {
            at("listing");
            options?.beforeSend?.();
            at("listed");
            return { agents: rows };
          },
          listWorkspaces: async (_query, options) => {
            at("listing");
            options?.beforeSend?.();
            at("listed");
            return { workspaces: [{ workspace_id: "room", label: "Room" }] };
          },
          readTerminal: async () => ({ text: "screen" }),
          sendAgent: async (request, options) => {
            await effect(request, options);
            return { status: "sent" };
          },
          startAgent: effect,
          waitAgent: async (_request, options) => {
            options?.beforeSend?.();
            waits++;
            at("reply");
            return { status: "idle", timed_out: timeout };
          },
        },
      } satisfies AgentCommandLease;
    },
  });
  const context: AgentCommandContext = {
    actor: {
      verified: true,
      label: "Coordinator",
      name: "lead",
      connection_id: "parent",
      pane_id: "t9",
      terminal_id: "term9",
    },
    record: async (summary) => {
      history.push(summary);
      at("record");
      return async (summary) => {
        history.push(summary);
      };
    },
    spawned: async (child, lease) => {
      at("stamp");
      if (!authorized || !lease.isCurrent()) throw new Error("parent retired");
      stamps.push(child);
    },
  };
  const call = (verb: string, params: Record<string, unknown>) =>
    service.call(
      verb,
      params,
      () => {
        if (!authorized) throw new Error("caller authority changed");
      },
      context,
    );
  return {
    service,
    call,
    context,
    snapshot,
    rows,
    history,
    requests,
    stamps,
    writes: () => writes,
    waits: () => waits,
    lose: () => {
      lost = true;
    },
    timeout: () => {
      timeout = true;
    },
  };
}

test("send reaches either runtime once with escaped display attribution and captured recipient", async () => {
  for (const connection of ["a", "b"]) {
    const f = fixture();
    expect(
      await f.call("agent send", { target: `${connection}/t2`, text: "hello" }),
    ).toMatchObject({ status: "sent", generation: 7 });
    expect(f.writes()).toBe(1);
    expect(f.requests).toEqual([
      [
        connection,
        {
          target: "t2",
          recipient: "captured-recipient",
          text: '[World agent {"agent":"lead","target":"parent/t9"}; display only]\nhello',
        },
      ],
    ]);
    expect(f.history[0]).toContain("outcome pending");
    expect(f.history[1]).toContain("sent");
  }
});

test("ambiguous, own, blocked, stale, unknown and unsupported sends have no effect", async () => {
  const f = fixture();
  await expect(
    f.call("agent send", { target: "t2", text: "hi" }),
  ).rejects.toThrow("ambiguous target");
  await expect(
    f.call("agent send", { target: "missing/t2", text: "hi" }),
  ).rejects.toThrow("unknown target");
  f.context.actor.connection_id = "a";
  f.context.actor.pane_id = "t2";
  await expect(
    f.call("agent send", { target: "a/t2", text: "hi" }),
  ).rejects.toThrow("own pane");
  f.context.actor.pane_id = "t9";
  f.rows[0]!.agent_status = "blocked";
  await expect(
    f.call("agent send", { target: "a/t2", text: "hi" }),
  ).rejects.toThrow("read the target and ask the owner");
  f.snapshot.connections[0]!.stale = true;
  await expect(
    f.call("agent send", { target: "a/t2", text: "hi" }),
  ).rejects.toThrow("not actionable");
  expect(f.writes()).toBe(0);
  expect(f.history).toEqual([]);
});

for (const command of ["agent send", "agent start"])
  for (const mode of ["retire", "authority"] as const)
    test.each(
      boundaries.filter(
        (boundary) => command === "agent start" || boundary !== "stamp",
      ),
    )(
      `${command}: ${mode} at %s never dispatches twice or confirms a retired write`,
      async (boundary) => {
        const f = fixture(boundary, mode);
        await expect(
          f.call(
            command,
            command === "agent send"
              ? { target: "a/t2", text: "hi" }
              : { room: "a/room", harness: "codex", task: "do it" },
          ),
        ).rejects.toThrow();
        expect(f.writes()).toBe(["reply", "stamp"].includes(boundary) ? 1 : 0);
        if (["reply", "stamp"].includes(boundary))
          expect(f.history.at(-1)).toContain("uncertain");
        expect(f.requests.length).toBeLessThanOrEqual(1);
      },
    );

test.each(["agent send", "agent start"])(
  "lost %s reply stays uncertain with exactly one native write",
  async (command) => {
    const f = fixture();
    f.lose();
    await expect(
      f.call(
        command,
        command === "agent send"
          ? { target: "a/t2", text: "hi" }
          : { room: "a/room", harness: "claude", task: "do it" },
      ),
    ).rejects.toMatchObject({ code: "uncertain" });
    expect(f.writes()).toBe(1);
    expect(f.history.at(-1)).toContain("uncertain");
  },
);

test("wait delegates once, preserves timeout, and rejects a retired reply", async () => {
  const f = fixture();
  expect(
    await f.call("agent wait", {
      target: "a/t2",
      until: "done",
      timeout_ms: 20,
    }),
  ).toMatchObject({ status: "idle" });
  f.timeout();
  await expect(
    f.call("agent wait", { target: "a/t2", timeout_ms: 20 }),
  ).rejects.toMatchObject({ code: "timeout", result: { timed_out: true } });
  expect(f.waits()).toBe(2);
  expect(f.writes()).toBe(0);
  const retired = fixture("reply");
  await expect(retired.call("agent wait", { target: "a/t2" })).rejects.toThrow(
    "not actionable",
  );
});

test("start resolves rooms, stamps the verified parent and returns the qualified child", async () => {
  const f = fixture();
  await expect(
    f.call("agent start", { room: "room", harness: "codex", task: "do it" }),
  ).rejects.toThrow("ambiguous room");
  expect(
    await f.call("agent start", {
      room: "a/room",
      harness: "codex",
      task: "do it",
      cwd: "/tmp/example",
      name: "helper",
    }),
  ).toMatchObject({ target: "a/t3", status: "started" });
  expect(f.stamps).toEqual([{ pane_id: "t3", terminal_id: "term3" }]);
  expect(f.requests).toEqual([
    [
      "a",
      {
        workspace_id: "room",
        harness: "codex",
        task: "do it",
        cwd: "/tmp/example",
        name: "helper",
      },
    ],
  ]);
  await expect(
    f.call("agent start", {
      room: "a/room",
      harness: "unknown",
      task: "do it",
    }),
  ).rejects.toThrow("launch-time task not supported");
  expect(f.writes()).toBe(1);
});

test("actor matrix and recovery: only verified agents steer, writes are opaque", async () => {
  for (const command of ["agent send", "agent wait", "agent start"]) {
    const verb = registeredVerb("cli", command)!;
    expect(verb.recovery).toBe(command === "agent wait" ? "read" : "opaque");
    expect(verb.queueable).toBe(false);
    for (const actor of ACTORS)
      expect(verb.policy[actor]).toBe(
        actor === "cli_verified" ? "allow" : "deny",
      );
    const f = fixture();
    const cli = createWorldCli({
      agents: f.service,
      hosts: () => [],
    } as unknown as WorldCliDeps);
    expect(
      await cli.handle(
        {
          command,
          params:
            command === "agent start"
              ? { room: "a/room", harness: "codex", task: "do it" }
              : command === "agent wait"
                ? { target: "a/t2" }
                : { target: "a/t2", text: "hi" },
        },
        null,
      ),
    ).toMatchObject({ ok: false, code: "refused" });
    expect(f.writes()).toBe(0);
    expect(f.waits()).toBe(0);
  }
});

test("typed steering refuses forwarding fields before acquiring any target", async () => {
  let snapshots = 0;
  const service = createAgentCommands({
    snapshot: async () => {
      snapshots++;
      throw new Error("must not acquire");
    },
    lease: () => null,
    capabilities: () => undefined,
  });
  const cli = createWorldCli({
    agents: service,
    hosts: () => [],
  } as unknown as WorldCliDeps);
  for (const extra of [
    { on: "other" },
    { via: "command" },
    { method: "terminal.put" },
    { force: true },
  ])
    for (const [command, params] of [
      ["agent send", { target: "a/t2", text: "hi" }],
      ["agent wait", { target: "a/t2" }],
      ["agent start", { room: "a/room", harness: "codex", task: "hi" }],
    ] as const)
      expect(
        await cli.handle({ command, params: { ...params, ...extra } }, null),
      ).toMatchObject({ ok: false, code: "usage" });
  expect(snapshots).toBe(0);
});

test("World history keeps the caller actor and the shared Board/Town parent record", async () => {
  const f = fixture();
  const ledger = new WorldLedger("/synthetic/ledger", { persist: false });
  const root = mkdtempSync(join(tmpdir(), "world-agent-write-"));
  const board = new BoardStore(join(root, "board.json"));
  try {
    const cli = createWorldCli({
      agents: f.service,
      ledger,
      board,
      hosts: () => [],
      identifyCore: async () => ({ actor: f.context.actor, distance: 0 }),
      publishLedger: () => {},
      publishBoard: () => {},
    } as unknown as WorldCliDeps);
    for (const command of ["agent send", "agent start"]) {
      expect(
        await cli.handle(
          {
            command,
            params:
              command === "agent send"
                ? { target: "a/t2", text: "hi" }
                : { room: "a/room", harness: "codex", task: "do it" },
            caller: { core_terminal_id: "t9" },
          },
          () => [],
        ),
      ).toMatchObject({ ok: true, actor: { verified: true } });
    }
    expect(
      ledger.get().changes.map((row) => [row.command, row.actor.name]),
    ).toEqual([
      ["agent send", "lead"],
      ["agent start", "lead"],
    ]);
    expect(ledger.get().changes.every((row) => row.undo === null)).toBe(true);
    const spawns = board.get().relations.spawns;
    expect(spawns).toMatchObject([
      {
        parent: { connection_id: "parent", terminal_id: "term9" },
        child: { connection_id: "a", terminal_id: "term3" },
        source: "world:agent-start",
      },
    ]);
    const observations = [
      {
        connection_id: "parent",
        generation: 1,
        current: true,
        panes: [{ pane_id: "t9", terminal_id: "term9" }],
      },
      {
        connection_id: "a",
        generation: 7,
        current: true,
        panes: [{ pane_id: "t3", terminal_id: "term3" }],
      },
    ];
    expect(
      spawnParents(relationsOf(board.get().relations, observations)).get(
        terminalKey(spawns[0]!.child),
      ),
    ).toEqual(spawns[0]!.parent);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
