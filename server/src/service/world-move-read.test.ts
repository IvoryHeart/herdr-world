import { expect, test } from "bun:test";
import { herdrRuntimeFixture } from "../adapters/testing/runtime";
import { WorldSnapshotService } from "../world/snapshot";
import { fakeHerdr } from "../world/testing/deskMoveFixture";
import { composeWorldCommands } from "./world-commands";

/**
 * A desk move through World's real commands, move steps and host reads, on
 * the fake Herdr host "alpha". Host "slow" answers its first read only.
 */
async function world() {
  const herdr = fakeHerdr({});
  const desk = herdr.addTab("debug", "ux-review", 1);
  herdr.addTab("debug", "probe", 1);
  for (let index = 0; index < 47; index += 1)
    herdr.addTab("controls", `desk-${index}`, 1);
  const never = new Promise<never>(() => {});
  /** alpha's reads wait here while it is set. */
  let gate: Promise<void> | null = null;
  let slow = false;
  const reads: string[] = [];
  const rooms = ["debug", "controls"];
  const alpha = async (method: string, params: Record<string, unknown>) => {
    if (method === "workspace.list")
      return {
        workspaces: rooms.map((workspace_id) => ({
          workspace_id,
          label: workspace_id,
        })),
      };
    if (method === "agent.list") return { agents: [] };
    if (method === "tab.list" && !params?.workspace_id)
      return {
        tabs: [...herdr.tabs].map(([tab_id, tab]) => ({
          tab_id,
          label: tab.label,
          workspace_id: tab.workspace,
        })),
      };
    return herdr.call(method, params);
  };
  const runtimes = {
    alpha: herdrRuntimeFixture({ call: alpha as never }),
    slow: herdrRuntimeFixture({
      call: (async (method: string) =>
        slow
          ? never
          : {
              "workspace.list": { workspaces: [{ workspace_id: "far" }] },
              "tab.list": { tabs: [] },
              "pane.list": { panes: [] },
              "agent.list": { agents: [] },
            }[method]) as never,
    }),
  };
  const lease = (id: string) => ({
    connectionId: id,
    generation: 1,
    runtime: runtimes[id as keyof typeof runtimes],
    isCurrent: () => true,
  });
  const late: string[] = [];
  const snapshots = new WorldSnapshotService(
    {
      list: () =>
        ["alpha", "slow"].map((id) => ({
          id,
          label: id,
          source: "saved-profile" as const,
          is_default: id === "alpha",
          state: "ready" as const,
          generation: 1,
        })),
      readyRuntimeLease: lease,
    },
    () => 0,
    (id) => void late.push(id),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    // The 20 s deadline of a reply never comes here.
    { schedule: () => ({ cancel: () => {} }) },
  );
  snapshots.readWith(async ({ connectionId, runtime }) => {
    reads.push(connectionId);
    const { operations } = runtime as (typeof runtimes)["alpha"];
    const lists = await Promise.all([
      operations.listWorkspaces(),
      operations.listTabs(),
      operations.listTerminals(),
      operations.listAgents(),
    ]);
    if (connectionId === "alpha" && gate) await gate;
    return lists as never;
  });
  let published = Promise.withResolvers<void>();
  const document = { revision: 1, layout: {} };
  const board = {
    get: () => document,
    patch: async () => document,
    patchIf: async () => document,
    captureColorChanges: () => () => true,
    captureAppearanceChanges: () => () => true,
  };
  const history = { changes: [] as unknown[] };
  const ledger = {
    get: () => history,
    nextId: async () => "c-1",
    update: async (change: (document: typeof history) => void) =>
      change(history),
  };
  const { commands } = composeWorldCommands({
    now: () => 0,
    connectionManager: {
      has: () => true,
      readyRuntimeLease: lease,
    } as never,
    core: () => undefined,
    snapshots: snapshots as never,
    ledger: () => ledger as never,
    invalidate: (id) => void snapshots.invalidate(id),
    publish() {
      snapshots.publish();
      published.resolve();
      published = Promise.withResolvers();
    },
    log: () => {},
    board: () => board as never,
    publishBoard: () => {},
    deskPins: () => ({}) as never,
    moves: { queues: new Map(), board: () => board as never },
  });
  snapshots.publishWith({
    values: async () => ({ commands: commands.published() }) as never,
  });
  await snapshots.snapshot();
  return {
    commands,
    snapshots,
    reads,
    desk: desk.tab,
    late,
    hang: () => void (slow = true),
    holdReads(until: Promise<void> | null) {
      gate = until;
    },
    move: () =>
      commands.submit({
        id: "move",
        entity: {
          kind: "tab",
          connection_id: "alpha",
          generation: 1,
          tab_id: desk.tab,
        },
        field: "placement",
        expected: "debug",
        value: "controls",
      }),
    /** Resolves with the command once World publishes its end. */
    async settled() {
      for (;;) {
        const [command] = commands.published();
        if (command?.state === "observed") return command;
        await published.promise;
      }
    },
  };
}

test("a moved desk is read at once, though a read from before the move was running", async () => {
  const w = await world();
  const before = Promise.withResolvers<void>();
  // A browser's read of alpha began before the move and is still running.
  w.holdReads(before.promise);
  w.snapshots.expire("alpha");
  const browser = w.snapshots.snapshot();
  await Promise.resolve();
  const sent = await w.move();
  expect(sent).toMatchObject({ state: "sent", result: { status: "moved" } });
  w.holdReads(null);
  before.resolve();
  await browser;
  // No browser asks again: World itself reads alpha once more.
  expect(await w.settled()).toMatchObject({ observed: "controls" });
  expect(w.reads.filter((id) => id === "alpha")).toHaveLength(3);
});

test("a browser waiting on a slow host is told of a finished move at once", async () => {
  const w = await world();
  w.hang();
  w.snapshots.expire("slow");
  const browser = w.snapshots.snapshot({}, { untilSettled: true });
  const sent = await w.move();
  const moved = (sent.result as { tab_id: string }).tab_id;
  const reply = await browser;
  expect(reply).toMatchObject({
    commands: [{ id: "move", state: "observed", observed: "controls" }],
  });
  const [alpha, slow] = reply.connections;
  expect(
    alpha!.snapshot!.tabs.find((tab) => tab.tab_id === moved),
  ).toMatchObject({ workspace_id: "controls", label: "ux-review" });
  // The slow host keeps its newest read, live: it did not fail.
  expect(slow).toMatchObject({ stale: false, actionable: true });
  expect(slow!.snapshot!.workspaces).toHaveLength(1);
});
