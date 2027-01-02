import { afterEach, expect, test } from "bun:test";
import { HARNESS_REGISTRY } from "../../../shared/harnessRegistry";
import { createWorldBinCommands } from "../service/world-bin-commands";
import { createCommandHistory } from "../service/world-command-history";
import type { BinService } from "../service/bin-service";
import { coreWorld } from "../herdr-core/testing/core-world";
import { CORE_UNPLACED_WORKSPACE } from "../herdr-core/topology";
import { launchCore, planCoreKill } from "../herdr-core/operations";
import { WorldCommands, parseWorldCommand } from "./commands";
import { WorldBinRegistry } from "./bin";
import { WorldLedger, type CliActor } from "./world-ledger";
import { undoThroughWorld } from "./world-cli-appearance";
import { runAgentBin } from "./world-cli-bin";
import type { WorldCliDeps } from "./world-cli";
import type { WorldSnapshotResult } from "./snapshot";

const actor: CliActor = {
  label: "Caller",
  verified: true,
  connection_id: "host",
  pane_id: "p1",
};
function fixture() {
  const panes = ["p1", "p2", "p3"].map((pane_id, i) => ({
    pane_id,
    workspace_id: "w1",
    tab_id: "tab",
    terminal_id: `term-${i}`,
    agent: "future-harness",
    name: pane_id,
  }));
  const host = { generation: 7, current: true };
  const registry = new WorldBinRegistry({
    epoch: "test",
    clock: { now: () => 1, monotonic: () => 1 },
    scheduler: { schedule: () => ({ cancel() {} }) },
    commit: async () => {},
    publish: () => {},
  });
  const bin = {
    registry,
    tabPinned: () => false,
    coreLease: () => null,
    lease: (id: string) =>
      id === "host"
        ? {
            generation: host.generation,
            isCurrent: () => host.current,
            call: async () => ({ panes }),
          }
        : null,
  } as unknown as BinService;
  const owner = createWorldBinCommands({
    bin: () => bin,
    runtime: () => "herdr",
    snapshots: {
      topology: (_id, generation) =>
        generation === host.generation ? { rooms: [], tabs: [], panes } : null,
    },
  });
  const ledger = new WorldLedger("/tmp/example-bin-ledger.json", {
    persist: false,
    now: () => 1,
  });
  const history = createCommandHistory({
    ledger: () => ledger,
    log: () => {},
    own: () => undefined,
    newId: () => `command-${++id}`,
  });
  let id = 0;
  const commands = new WorldCommands({
    now: () => 1,
    runtime: () => "herdr",
    rooms: () => [],
    binned: owner.current,
    send: owner.send,
    acknowledged: () => 0,
    publish: () => {},
    record: history.record,
    after: () => () => {},
  });
  history.bind(commands);
  let open = false;
  let stale = false;
  const snapshot = (): WorldSnapshotResult => ({
    revision: 1,
    observed_at: 1,
    bin: registry.list(),
    needs_you: {
      entries: open
        ? [
            {
              kind: "ask",
              ask_id: "q1",
              at: 1,
              connection_id: "host",
              pane_id: "p2",
            },
          ]
        : [],
      count: Number(open),
      by_connection: {},
    },
    connections: [
      {
        connection_id: "host",
        label: "Host",
        source: "test",
        is_default: true,
        generation: 7,
        snapshot_generation: 7,
        state: "ready",
        actionable: !stale,
        stale,
        snapshot: { workspaces: [], tabs: [], panes, agents: [] } as never,
      },
    ],
  });
  const deps = {
    snapshot: async () => snapshot(),
    appearance: history.change,
    defaultConnectionId: () => "host",
    ledger,
    publishLedger: () => {},
  } as unknown as WorldCliDeps;
  const run = (verb: string, targets = ["pane:p2"], force = false) =>
    runAgentBin(deps, `agent ${verb}`, { targets, force }, actor, () => {});
  return {
    run,
    deps,
    registry,
    host,
    commands,
    ledger,
    panes,
    open: () => {
      open = true;
    },
    stale: () => {
      stale = true;
    },
  };
}

test("multiple agents are held and put back through World, with one history entry each", async () => {
  const f = fixture();
  expect(
    await f.run("bin", ["pane:p2", "pane:missing", "pane:p3"]),
  ).toMatchObject({
    agents: [
      { target: "pane:p2", done: true },
      { target: "pane:missing", done: false },
      { target: "pane:p3", done: true },
    ],
  });
  expect(f.registry.list().entries.map((entry) => entry.pane_id)).toEqual([
    "p2",
    "p3",
  ]);
  expect(
    f.ledger
      .get()
      .changes.map((change) => [change.command, change.world_command?.state]),
  ).toEqual([
    ["pane bin", "stored"],
    ["pane bin", "stored"],
  ]);
  expect(await f.run("unbin", ["pane:p2"])).toMatchObject({
    agents: [{ done: true }],
  });
  expect(f.registry.list().entries.map((entry) => entry.pane_id)).toEqual([
    "p3",
  ]);
  expect(f.ledger.get().changes.at(-1)?.world_command).toMatchObject({
    field: "binned",
    expected: "true",
    value: "false",
    state: "stored",
  });
});

test("own pane and open question guards need force, independently per target", async () => {
  const f = fixture();
  f.open();
  expect(await f.run("bin", ["pane:p1", "pane:p2", "pane:p3"])).toMatchObject({
    agents: [
      { done: false, reason: expect.stringContaining("own pane") },
      { done: false, reason: expect.stringContaining("open question") },
      { done: true },
    ],
  });
  expect(await f.run("bin", ["pane:p1", "pane:p2"], true)).toMatchObject({
    agents: [{ done: true }, { done: true }],
  });
  expect(f.registry.list().entries).toHaveLength(3);
});

test("stale snapshots, disconnected leases, changed generations and unknown entities change nothing", async () => {
  const stale = fixture();
  stale.stale();
  expect(await stale.run("bin")).toMatchObject({ agents: [{ done: false }] });
  for (const change of [
    (f: ReturnType<typeof fixture>) => {
      f.host.current = false;
    },
    (f: ReturnType<typeof fixture>) => {
      f.host.generation++;
    },
  ]) {
    const f = fixture();
    change(f);
    expect(await f.run("bin")).toMatchObject({ agents: [{ done: false }] });
    expect(f.registry.list().entries).toEqual([]);
  }
  const f = fixture();
  await expect(
    f.commands.submit(
      parseWorldCommand({
        id: "missing",
        entity: {
          kind: "pane",
          connection_id: "host",
          generation: 7,
          pane_id: "missing",
        },
        field: "binned",
        expected: "false",
        value: "true",
      }),
    ),
  ).rejects.toThrow("no longer exists");
  expect(f.ledger.get().changes).toEqual([]);
});

test("binning has no harness allowlist", async () => {
  const f = fixture();
  for (const harness of [
    ...HARNESS_REGISTRY.map((entry) => entry.id),
    "future-harness",
  ]) {
    f.panes[1]!.agent = harness;
    expect(await f.run("bin")).toMatchObject({ agents: [{ done: true }] });
    expect(await f.run("unbin")).toMatchObject({ agents: [{ done: true }] });
  }
});

const cores: Awaited<ReturnType<typeof coreWorld>>[] = [];
afterEach(async () => {
  for (const core of cores.splice(0)) await core.dispose();
});
test("herdr-core holds the exact confirmed terminal through the same World command", async () => {
  const core = await coreWorld();
  cores.push(core);
  await core.connect();
  const lease = core.lease();
  await launchCore(
    lease,
    {
      workspaceId: CORE_UNPLACED_WORKSPACE,
      kind: "pi",
      label: "Scout",
      text: "",
    },
    {
      topology: core.topology,
      resolveExecutable: async (kind) => `/opt/example/bin/${kind}`,
    },
  );
  const { panes = [] } = await lease.runtime.operations.listTerminals();
  const pane = panes.find((pane) => typeof pane.agent === "string");
  expect(pane).toBeDefined();
  const registry = new WorldBinRegistry({
    epoch: "test",
    clock: { now: () => 1, monotonic: () => 1 },
    scheduler: { schedule: () => ({ cancel() {} }) },
    commit: async () => {},
    publish: () => {},
  });
  const bin = {
    registry,
    tabPinned: () => false,
    coreLease: () => lease,
  } as unknown as BinService;
  const owner = createWorldBinCommands({
    bin: () => bin,
    runtime: () => "herdr-core",
    snapshots: { topology: () => ({ rooms: [], tabs: [], panes }) },
  });
  const plan = await planCoreKill(lease, [String(pane!.terminal_id)]);
  const commands = new WorldCommands({
    now: () => 1,
    runtime: () => "herdr-core",
    rooms: () => [],
    binned: owner.current,
    send: owner.send,
    acknowledged: () => 0,
    publish: () => {},
    record: async () => {},
    after: () => () => {},
  });
  const target = {
    ...pane!,
    connection_id: lease.connectionId,
    connection_generation: lease.generation,
    label: "Core agent",
    view: "other",
    runtime: "herdr-core",
    confirmation: { core_id: plan.core_id, terminals: plan.roots },
  };
  expect(
    await commands.submit(
      parseWorldCommand({
        id: "core-bin",
        entity: {
          kind: "pane",
          connection_id: lease.connectionId,
          generation: lease.generation,
          pane_id: pane!.pane_id,
        },
        field: "binned",
        expected: "false",
        value: "true",
        options: { bin: target },
      }),
    ),
  ).toMatchObject({ state: "stored" });
  expect(registry.list().entries[0]).toMatchObject({
    pane_id: pane!.pane_id,
    runtime: "herdr-core",
    confirmation: {
      core_id: plan.core_id,
      terminals: plan.roots.map(({ address, pid, occupant }) => ({
        address,
        pid,
        occupant,
      })),
    },
  });
  expect(
    core.fake.calls.filter((call) => call.method === "terminal.kill"),
  ).toEqual([]);
});

test("force never confirms a core cascade, and me never names another connection", async () => {
  const f = fixture();
  const snapshot = f.deps.snapshot;
  f.deps.snapshot = async () => {
    const reply = await snapshot();
    reply.connections[0]!.runtime = "herdr-core";
    return reply;
  };
  f.deps.binPlan = async () =>
    ({ core_id: "core", roots: [], descendants: [{ address: "t2" }] }) as never;
  expect(await f.run("bin", ["pane:p2"], true)).toMatchObject({
    agents: [
      { done: false, reason: expect.stringContaining("child terminals") },
    ],
  });
  expect(f.registry.list().entries).toEqual([]);
  expect(
    await runAgentBin(
      f.deps,
      "agent bin",
      { targets: ["me"], connection: "host", force: true },
      { ...actor, connection_id: "another-host" },
      () => {},
    ),
  ).toMatchObject({
    agents: [
      { done: false, reason: expect.stringContaining("own connection") },
    ],
  });
});

test("history undo retains the qualified target when reversing unbin", async () => {
  const f = fixture();
  await f.run("bin");
  await f.run("unbin");
  const change = f.ledger.get().changes.at(-1)!;
  await undoThroughWorld(f.deps, change.id, change.world_command!, actor);
  expect(f.registry.list().entries.map((entry) => entry.pane_id)).toEqual([
    "p2",
  ]);
});
