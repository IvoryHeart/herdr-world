import { corePlacementFixture } from "./testing/core-placement";
import { join } from "node:path";
import { BoardStore } from "../world/board-store";
import { moveCore } from "./town-move";
import { createRpcDispatcher } from "../service/rpc-dispatch";
import type { RpcServices } from "../rpc/context";
import type { ServerWebSocket } from "bun";
import { ConnectionManager } from "../connections/manager";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import { createLegacyRoutingLogger } from "../connections/protocol";
import { afterEach, expect, test } from "bun:test";
import { coreWorld, until } from "./testing/core-world";
import { bridge } from "../../../web/src/api";
import {
  projectWorldOffice,
  TOWN_PRESENTATION_BOUNDS,
} from "../../../web/src/world/herdrOfficeProjection";
import type { WorldRuntimeConnection } from "../../../web/src/world/runtimeStore";
// The rows as World publishes them in world.snapshot.
import { publishedWorldObject as readWorldObject } from "../../../web/src/world/testing/publishedNames";
import {
  requestAgentMove,
  requestDeskMove,
} from "../../../web/src/world/town/townMoves";

const worlds: Awaited<ReturnType<typeof coreWorld>>[] = [];
const connection = bridge.connection;
const call = bridge.call;
afterEach(async () => {
  bridge.connection = connection;
  bridge.call = call;
  for (const world of worlds.splice(0)) await world.dispose();
});

/**
 * A core's rooms and desks are Herdr's shared app layout, else working
 * folders. World can't write that layout yet, and a relabelled terminal is
 * not moved there, so a Town move of a core agent or desk is refused with
 * why and nothing reaches core.
 */
async function sharedLayout() {
  const core = await coreWorld();
  worlds.push(core);
  const agents = ["a", "b", "c"].map(() => {
    const address = core.fake.create({
      argv: ["claude"],
      cwd: "/srv/example/web",
    });
    core.fake.report(address, { state: "working", app: "claude" });
    return address;
  });
  const tab = (id: string, terminal: string) => ({
    id,
    name: id,
    root: { type: "block", content: { terminal } },
  });
  const version = core.fake.setDocument("herdr-app", {
    spaces: [
      {
        id: "source",
        name: "source",
        tabs: [tab("a", agents[0]!), tab("b", agents[1]!)],
      },
      { id: "target", name: "target", tabs: [tab("c", agents[2]!)] },
    ],
  });
  await core.connect();
  await until(() => core.lease().runtime.appLayout.layout?.version === version);
  await core.synchronize();
  return core;
}

test("Town moves core agents and desks through the shared layout", async () => {
  const core = await sharedLayout();
  const rows = await core.rows();
  const lease = core.lease();
  const world = readWorldObject(
    [
      {
        connectionId: "box",
        label: "Core",
        source: "saved-profile",
        runtime: "herdr-core",
        isDefault: true,
        state: "ready",
        generation: lease.generation,
        snapshotGeneration: lease.generation,
        stale: false,
        actionable: true,
        snapshot: {
          ...rows,
          agents: [],
        } as unknown as WorldRuntimeConnection["snapshot"],
      },
    ],
    "box",
  );
  const office = projectWorldOffice(world, 1, null, TOWN_PRESENTATION_BOUNDS);
  expect(office.rooms.map((r) => r.displayLabel)).toEqual(["source", "target"]);
  const source = office.paneRoster.find(
    ({ device }) => device.paneRef.nativeId === "t1",
  )!.device;
  const desk = (address: string) =>
    office.deskRoster.find(({ desk }) =>
      desk.paneDevices.some((device) => device.paneRef.nativeId === address),
    )!.desk;
  const board = new BoardStore(join(core.root, "board.json"));
  const { commands, history } = await corePlacementFixture(core, board);
  const requests: string[] = [];
  bridge.connection = ((id: string) => {
    requests.push(id);
    throw new Error("Core must never acquire a TUI move client");
  }) as typeof bridge.connection;
  bridge.call = async (method, params) => {
    const response = Promise.withResolvers<unknown>();
    const socket = {} as ServerWebSocket<unknown>;
    const dispatch = createRpcDispatcher(
      {
        clients: new Set([socket]),
        worldCommands: commands,
        connectionManager: new ConnectionManager<LegacyConnectionRuntime>(
          "tui",
        ),
        coreControl: { manager: core.core.manager, topology: core.topology },
        publishWorldInvalidation() {},
        markRpcError() {},
        snapshotAdmission: { acknowledge: () => false },
        safeSend(_socket: unknown, payload: string) {
          const message = JSON.parse(payload);
          if (message.error) response.reject(new Error(message.error.message));
          else response.resolve(message.result);
          return true;
        },
      } as unknown as RpcServices,
      createLegacyRoutingLogger({ log() {} }),
    );
    await dispatch(socket, JSON.stringify({ id: "move", method, params }));
    return response.promise;
  };
  const before = core.fake.calls.length;
  const outcomes = [
    await requestAgentMove(source, desk("t2"), false),
    await requestAgentMove(source, desk("t3"), false),
    await requestDeskMove(
      desk("t3"),
      office.rooms.find((r) => r.key === desk("t1").roomKey)!,
      true,
    ),
  ];
  expect(history).toContain("accepted");
  for (const outcome of outcomes)
    expect(outcome).toMatchObject({ status: "moved" });
  expect(requests).toEqual([]);
  expect(
    core.fake.calls.slice(before).some((c) => c.method === "doc.set"),
  ).toBe(true);
  await core.synchronize();
  const after = await core.rows();
  expect(after.panes.find((p) => p.pane_id === "t1")!.workspace_id).toBe(
    "hc:space:source",
  );
  expect(after.panes.find((p) => p.pane_id === "t3")!.workspace_id).toBe(
    "hc:space:source",
  );
});

test("a core move on a replaced connection is stale", async () => {
  const core = await sharedLayout();
  const lease = core.lease();
  expect(await moveCore({ ...lease, isCurrent: () => false })).toMatchObject({
    status: "refused",
    reason: "desk_changed",
  });
  expect(await moveCore(lease)).toMatchObject({
    status: "refused",
    reason: "desk_changed",
  });
});

test("joining a folder desk with no shared layout converts both desks", async () => {
  const core = await coreWorld();
  worlds.push(core);
  const first = core.fake.create({ argv: ["claude"], cwd: "/srv/example/web" });
  const second = core.fake.create({
    argv: ["claude"],
    cwd: "/srv/example/docs",
  });
  await core.connect();
  await core.synchronize();
  const before = await core.rows();
  const target = before.panes.find((p) => p.pane_id === second)!;
  expect(before.panes.find((p) => p.pane_id === first)!.workspace_id).not.toBe(
    target.workspace_id,
  );
  const outcome = await moveCore(core.lease(), {
    kind: "pane",
    pane_id: first,
    tab_id: String(target.tab_id),
    workspace_id: String(target.workspace_id),
  });
  expect(outcome).toMatchObject({ status: "moved" });
  const space = (core.fake.document("herdr-app").value as any).spaces;
  expect(space).toHaveLength(1);
  expect(space[0].folder).toBe("/srv/example/docs");
  expect(space[0].tabs).toHaveLength(1);
  expect(JSON.stringify(space[0].tabs[0])).toContain(first);
  expect(JSON.stringify(space[0].tabs[0])).toContain(second);
  expect(core.fake.terminal(first)!.keep).toBe(true);
  expect(core.fake.terminal(second)!.keep).toBe(true);
  await core.synchronize();
  const after = await core.rows();
  const joined = after.panes.filter((p) =>
    [first, second].includes(String(p.pane_id)),
  );
  expect(new Set(joined.map((p) => p.tab_id)).size).toBe(1);
  expect(outcome).toMatchObject({ tab_id: joined[0]!.tab_id });
});

test("a desk moved into a folder room joins that room's desk", async () => {
  const core = await coreWorld();
  worlds.push(core);
  const first = core.fake.create({ argv: ["claude"], cwd: "/srv/example/web" });
  const second = core.fake.create({
    argv: ["claude"],
    cwd: "/srv/example/docs",
  });
  await core.connect();
  await core.synchronize();
  const before = await core.rows();
  const source = before.panes.find((p) => p.pane_id === first)!;
  const target = before.panes.find((p) => p.pane_id === second)!;
  const outcome = await moveCore(core.lease(), {
    kind: "desk",
    tab_id: String(source.tab_id),
    workspace_id: String(target.workspace_id),
  });
  expect(outcome).toMatchObject({ status: "moved" });
  await core.synchronize();
  const after = await core.rows();
  const moved = after.panes.find((p) => p.pane_id === first)!;
  const resident = after.panes.find((p) => p.pane_id === second)!;
  expect(moved.workspace_id).toBe(resident.workspace_id);
  expect(moved.tab_id).not.toBe(resident.tab_id);
  expect(core.fake.terminal(second)!.keep).toBe(true);
});

test("a plain-terminal last desk requires confirmation and retains source compare-and-set", async () => {
  const core = await coreWorld();
  worlds.push(core);
  const first = core.fake.create({ argv: ["sh"], cwd: "/srv/example/garden" });
  const second = core.fake.create({
    argv: ["sh"],
    cwd: "/srv/example/recipes",
  });
  await core.connect();
  await core.synchronize();
  const before = await core.rows();
  const source = before.panes.find((p) => p.pane_id === first)!;
  const target = before.panes.find((p) => p.pane_id === second)!;
  const request = {
    kind: "desk" as const,
    tab_id: String(source.tab_id),
    workspace_id: String(target.workspace_id),
    expected_source_workspace_id: String(source.workspace_id),
    allow_close_room: false,
  };
  const writes = () =>
    core.fake.calls.filter((c) => c.method === "doc.set").length;
  const count = writes();
  expect(await moveCore(core.lease(), request)).toMatchObject({
    status: "refused",
    reason: "room_would_close",
  });
  expect(writes()).toBe(count);
  expect(
    await moveCore(core.lease(), {
      ...request,
      expected_source_workspace_id: "changed",
    }),
  ).toMatchObject({ status: "refused" });
  expect(writes()).toBe(count);
  expect(
    await moveCore(core.lease(), { ...request, allow_close_room: true }),
  ).toMatchObject({ status: "moved" });
  expect(writes()).toBe(count + 1);
  expect(core.fake.terminal(first)).not.toBeNull();
});
