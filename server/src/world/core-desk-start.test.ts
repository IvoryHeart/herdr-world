import { afterEach, expect, test } from "bun:test";
import {
  ConnectionManager,
  type ConnectionRuntime,
} from "../connections/manager";
import type { RuntimeReader } from "../adapters/runtime-ports";
import type { CoreHost } from "../herdr-core/host";
import { launchCore } from "../herdr-core/operations";
import { coreWorld } from "../herdr-core/testing/core-world";
import { coreFolderWorkspaceId } from "../herdr-core/topology";
import type { BridgeRpcContext } from "../rpc/context";
import { handleWorldCreate } from "../rpc/world-create";
import { worldRuntimeRegistry } from "./runtime-registry";
import { WorldSnapshotService } from "./snapshot";
import { projectWorldOffice } from "../../../web/src/world/herdrOfficeProjection";
import { WorldRuntimeStore } from "../../../web/src/world/runtimeStore";
import { readWorldObject } from "../../../web/src/world/worldObject";

/**
 * #1841: a desk started in a herdr-core room is a desk of that room, in
 * World's snapshot and in Town, never a pane of a new room of its own.
 * Each case starts the desk through World's own route on an in-process core
 * (the shared `herdr-app` document included), reads the snapshot World
 * publishes and renders it as the browser does.
 */

type World = Awaited<ReturnType<typeof coreWorld>>;
const worlds: World[] = [];
afterEach(async () => {
  for (const w of worlds.splice(0)) await w.dispose();
});

async function setup() {
  const w = await coreWorld();
  worlds.push(w);
  await w.connect();
  const snapshots = new WorldSnapshotService(
    worldRuntimeRegistry(
      // No Herdr (TUI) connection: only the core host is read.
      new ConnectionManager<ConnectionRuntime & { operations: RuntimeReader }>(
        "startup-default",
      ),
      w.core.manager,
    ),
  );
  const replica = new WorldRuntimeStore(
    {
      call: async () => {
        snapshots.invalidate("box");
        return JSON.parse(JSON.stringify(await snapshots.snapshot()));
      },
      onControl: () => () => {},
      onStatus: () => () => {},
    },
    async () => {},
  );
  /** Each core room World publishes: its desks and their terminals. */
  const published = async () => {
    await w.synchronize();
    const rows = await w.rows();
    return rows.workspaces.map((room) => [
      room.workspace_id,
      rows.tabs
        .filter((tab) => tab.workspace_id === room.workspace_id)
        .map((tab) =>
          rows.panes
            .filter((pane) => pane.tab_id === tab.tab_id)
            .map((pane) => pane.pane_id),
        ),
    ]);
  };
  /** Each room Town draws: its name and its desks' terminals. */
  const town = async () => {
    await w.synchronize();
    await replica.refresh();
    return projectWorldOffice(readWorldObject(replica.get().connections), 0)
      .rooms.filter((room) => room.workspaceRef.connectionId === "box")
      .map((room) => [
        room.displayLabel,
        room.desks.map((desk) =>
          desk.paneDevices.map((device) => device.terminalRef.nativeId),
        ),
      ]);
  };
  const create = async (params: Record<string, unknown>) => {
    const replies: Record<string, unknown>[] = [];
    const errors: string[] = [];
    await handleWorldCreate({
      id: "1",
      method: "world.create",
      params: {
        connection_id: "box",
        connection_generation: w.lease().generation,
        ...params,
      },
      requestIsCurrent: () => true,
      sendReply: (message: Record<string, unknown>) => {
        replies.push(message);
        return true;
      },
      sendError: (_context: string, error: unknown) => {
        errors.push(error instanceof Error ? error.message : String(error));
      },
      services: {
        connectionManager: new ConnectionManager("startup-default"),
        coreControl: {
          manager: w.core.manager,
          topology: w.topology,
          host: () => host,
          hostRuntime: () => ({}),
        },
        profiles: () => ({ profile: () => null }),
        publishWorldInvalidation: () => {},
        logger: { warn: () => {} },
        worldCli: { recordRuntimeChange: async () => "c1" },
      },
    } as unknown as BridgeRpcContext);
    expect(errors).toEqual([]);
    expect(replies).toHaveLength(1);
    return (replies[0]!.result as { created: Record<string, string> }).created;
  };
  return { w, published, town, create };
}

const host: CoreHost = {
  windows: false,
  run: async () => ({ code: 0, stdout: "" }),
};
const resolveExecutable = async (kind: string) => `/opt/example/bin/${kind}`;
const runs = (w: World) =>
  w.fake.calls.filter((call) => call.method === "terminal.run");

test("a terminal started in a core room from a view is a desk of that room", async () => {
  const { w, published, town, create } = await setup();
  const room = await create({ kind: "room", label: "Beta" });
  const workspaceId = room.workspace_id!;
  expect(await town()).toEqual([["Beta", []]]);

  // Town, Desk and Board all start a terminal through world.create.
  const desk = await create({ kind: "tab", workspace_id: workspaceId });
  expect(desk.workspace_id).toBe(workspaceId);
  expect(desk.tab_id).toStartWith(`${workspaceId}:tab:`);
  // Kept, as a TUI tab outlives its shell's restarts and an agent's desk is.
  expect(runs(w)[0]!.params).toMatchObject({ argv: [], keep: true });

  expect(await published()).toEqual([[workspaceId, [[desk.terminal_id]]]]);
  expect(await town()).toEqual([["Beta", [[desk.terminal_id]]]]);

  // A second one is a second desk beside it, not a pane at the first.
  const second = await create({ kind: "tab", workspace_id: workspaceId });
  expect(await published()).toEqual([
    [workspaceId, [[desk.terminal_id], [second.terminal_id]]],
  ]);
  expect(await town()).toEqual([
    ["Beta", [[desk.terminal_id], [second.terminal_id]]],
  ]);
});

test("an agent started in a core folder room joins that room with its desk", async () => {
  const { w, published, town } = await setup();
  const shell = w.fake.create({ argv: ["/bin/sh"], cwd: "/srv/example/api" });
  const folder = coreFolderWorkspaceId("/srv/example/api");
  expect(await published()).toEqual([[folder, [[shell]]]]);
  expect(await town()).toEqual([["api", [[shell]]]]);

  const outcome = await launchCore(
    w.lease(),
    { workspaceId: folder, kind: "codex", label: "Builder", text: "" },
    { topology: w.topology, resolveExecutable },
  );
  expect(outcome).toMatchObject({ status: "started", placed: true });
  const { workspace_id: space, terminal_id: agent } = outcome as {
    workspace_id: string;
    terminal_id: string;
  };
  // The room became one shared space: the shell's desk, then the agent's.
  expect(space).toStartWith("hc:space:");
  expect(await published()).toEqual([[space, [[shell], [agent]]]]);
  expect(await town()).toEqual([["api", [[shell], [agent]]]]);
  // In Herdr's apps too: one space in that folder, both desks kept there.
  const spaces = (
    w.fake.document("herdr-app").value as {
      spaces: Array<{ name: string; folder?: string; tabs: unknown[] }>;
    }
  ).spaces;
  expect(spaces.map((s) => [s.name, s.folder, s.tabs.length])).toEqual([
    ["", "/srv/example/api", 2],
  ]);
  expect([shell, agent].map((t) => w.fake.terminal(t)!.keep)).toEqual([
    true,
    true,
  ]);
});

test("a terminal started in a core folder room from a view joins that room", async () => {
  const { w, published, town, create } = await setup();
  const shell = w.fake.create({ argv: ["/bin/sh"], cwd: "/srv/example/api" });
  const folder = coreFolderWorkspaceId("/srv/example/api");
  expect(await town()).toEqual([["api", [[shell]]]]);

  const desk = await create({ kind: "tab", workspace_id: folder });
  // It started in the room's folder and sits beside the shell.
  expect(runs(w)[0]!.params).toMatchObject({ cwd: "/srv/example/api" });
  expect(await published()).toEqual([
    [desk.workspace_id, [[shell], [desk.terminal_id]]],
  ]);
  expect(await town()).toEqual([["api", [[shell], [desk.terminal_id]]]]);
});

test("a resident another editor placed before the write stays where it was put", async () => {
  const { w, published } = await setup();
  const shell = w.fake.create({ argv: ["/bin/sh"], cwd: "/srv/example/api" });
  const other = w.fake.create({ argv: ["/bin/sh"], cwd: "/srv/example/api" });
  await w.synchronize();
  // Herdr's app places one of them between World's read and its write.
  const elsewhere = {
    id: "s9",
    name: "elsewhere",
    folder: "/srv/example/other",
    tabs: [
      {
        id: "s9-tab",
        name: "one",
        root: { type: "block", content: { terminal: other } },
      },
    ],
  };
  let raced = false;
  w.fake.onCall = (method) => {
    if (method !== "doc.set" || raced) return;
    raced = true;
    w.fake.setDocument("herdr-app", { spaces: [elsewhere] });
  };
  const outcome = await launchCore(
    w.lease(),
    {
      workspaceId: coreFolderWorkspaceId("/srv/example/api"),
      kind: "codex",
      label: "",
      text: "",
    },
    { topology: w.topology, resolveExecutable },
  );
  expect(outcome).toMatchObject({ status: "started", placed: true });
  const space = (outcome as { workspace_id: string }).workspace_id;
  const agent = (outcome as { terminal_id: string }).terminal_id;
  expect(raced).toBe(true);
  expect(await published()).toEqual([
    ["hc:space:s9", [[other]]],
    [space, [[shell], [agent]]],
  ]);
});
