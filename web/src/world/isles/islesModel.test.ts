import { describe, expect, test } from "bun:test";
import type { HostGrouping } from "../../../../shared/hostGrouping";
import {
  createOfficeProjector,
  TOWN_PRESENTATION_BOUNDS,
} from "../herdrOfficeProjection";
import type { OfficeAgent } from "../officeProjectionTypes";
import type { WorldRuntimeConnection } from "../runtimeStore";
import { RECEPTION_QUEUE_SLOTS } from "../spatial/agentPlaces";
import { createTownBuildings } from "../spatial/hostGroups";
import {
  islandInputs,
  layoutIslands,
  publishedHostIslandKey,
} from "../spatial/islands";
import { createTownLookResolver } from "../spatial/look";
import { townRoomColorKey } from "../spatial/placeKeys";
import { readPublishedHosts } from "../spatial/publishedHosts";
import { TERMINAL_COLOR_HEX } from "../terminalColor";
import { islesSceneConnection } from "../testing/isles-scale/islesScaleFixture";
import { readWorldObject } from "../worldObject";
import { type IslesSceneInput, islesScene, islesSceneKey } from "./islesModel";

/*
 * The World view's scene model (world-view design D3, D4): bridges and
 * gates from the published machines and runtimes, houses' colours and lit
 * windows, and agents placed by the shared rules, from real office
 * projections of synthetic runtimes.
 */

type Machine = {
  name: string;
  rooms: string[][];
  stale?: boolean;
  /** The published runtime's state; the machine's follows unless given. */
  runtime?: string;
  host?: string;
};

function groupingOf(
  connections: readonly WorldRuntimeConnection[],
  perRuntime = false,
): HostGrouping {
  const groups = connections.map((connection, index) => {
    const machine = index === 0 ? "local" : `ssh:${connection.label}`;
    return {
      key: perRuntime ? `runtime:${connection.connectionId}` : machine,
      host: machine,
      label: connection.label,
      members: [
        {
          connection_id: connection.connectionId,
          runtime: "herdr" as const,
          label: connection.label,
        },
      ],
    };
  });
  return {
    grouping: perRuntime ? "runtime" : "machine",
    hosts: groups.map(({ host, label, members }) => ({
      key: host,
      label,
      members,
    })),
    groups,
    endpoints: [],
  };
}

function published(
  connections: readonly WorldRuntimeConnection[],
  machines: readonly Machine[],
  extra: Record<string, unknown>[] = [],
) {
  return [
    ...connections.map((connection, index) => {
      const machine = machines[index]!;
      const runtime = machine.runtime ?? "ready";
      return {
        host_id: index === 0 ? "local" : `ssh:${connection.label}`,
        type: index === 0 ? "local" : "ssh",
        label: connection.label,
        connection_ids: [connection.connectionId],
        state:
          machine.host ??
          (runtime === "ready"
            ? "ready"
            : runtime === "absent"
              ? "empty"
              : "degraded"),
        runtimes: [
          {
            connection_id: connection.connectionId,
            kind: "herdr",
            version: "0.0.0",
            installed: runtime !== "absent",
            state: runtime,
            generation: 1,
            ...(runtime === "error" ? { error: { message: "refused" } } : {}),
            stale: runtime !== "ready",
            actionable: runtime === "ready",
          },
        ],
        installable_runtimes: [],
      };
    }),
    ...extra,
  ];
}

function sceneOf(
  machines: readonly Machine[],
  options: Partial<IslesSceneInput> & {
    extraHosts?: Record<string, unknown>[];
    perRuntime?: boolean;
  } = {},
) {
  const connections = machines.map((machine, index) =>
    islesSceneConnection(machine.name, machine.rooms, {
      isDefault: index === 0,
      stale: machine.stale,
    }),
  );
  const grouping = groupingOf(connections, options.perRuntime);
  const world = readWorldObject(connections, connections[0]!.connectionId);
  const office = createTownBuildings()(
    createOfficeProjector(TOWN_PRESENTATION_BOUNDS)(world, 0, null),
    grouping,
  );
  const hosts = readPublishedHosts(
    published(connections, machines, options.extraHosts),
  );
  const layout = layoutIslands(islandInputs(office, grouping, hosts));
  const look = createTownLookResolver(() => ({}));
  const scene = islesScene({
    office,
    layout,
    grouping,
    hosts,
    colors: {},
    asking: new Set(),
    held: new Set(),
    pinnedDesks: new Set(),
    quiet: new Set(),
    since: { blocked: new Map(), done: new Map() },
    look: (agent) => look(agent, agent.key),
    ...options,
  });
  return { scene, office, layout, connections };
}

describe("bridges and gates", () => {
  test("a ready machine's bridge is one lit lane through an open gate", () => {
    const { scene, layout } = sceneOf([
      { name: "home", rooms: [["working"]] },
      { name: "far", rooms: [["working"]] },
    ]);
    expect(scene.bridges).toHaveLength(1);
    const [bridge] = scene.bridges;
    expect(bridge!.from).toBe(layout.islands[0]!.key);
    expect(bridge!.gate).toBe("open");
    expect(bridge!.disagree).toBe(false);
    expect(bridge!.lanes.map((lane) => lane.lamp)).toEqual(["lit"]);
  });

  test("a runtime that is not ready shows its lane: dim on its way, dark with its error when down", () => {
    const { scene } = sceneOf([
      { name: "home", rooms: [["working"]] },
      { name: "coming", rooms: [["working"]], runtime: "reconnecting" },
      { name: "down", rooms: [["working"]], runtime: "error" },
    ]);
    const coming = scene.bridges.find(({ island }) =>
      island.includes("coming"),
    )!;
    expect(coming.disagree).toBe(true);
    expect(coming.gate).toBe("half");
    expect(coming.lanes[0]!.lamp).toBe("dim");
    const down = scene.bridges.find(({ island }) => island.includes("down"))!;
    expect(down.lanes[0]).toMatchObject({ lamp: "dark", error: "refused" });
    expect(down.gateText).toBe("degraded");
  });

  test("an absent runtime has no lane and is listed as not installed", () => {
    const { scene } = sceneOf([
      { name: "home", rooms: [["working"]] },
      { name: "bare", rooms: [["working"]], runtime: "absent" },
    ]);
    const bare = scene.bridges[0]!;
    expect(bare.lanes).toEqual([]);
    expect(bare.notInstalled).toEqual(["herdr"]);
    expect(bare.gate).toBe("empty");
  });

  test("on a per-runtime island the gate shows its runtime's state, never the machine's", () => {
    const { scene } = sceneOf(
      [
        { name: "home", rooms: [["working"]] },
        {
          name: "fine",
          rooms: [["working"]],
          runtime: "ready",
          host: "degraded",
        },
      ],
      { perRuntime: true },
    );
    const fine = scene.bridges[0]!;
    expect(fine.gate).toBe("open");
    expect(fine.gateText).toBe("ready");
  });

  test("a machine with no runtime installed has an island with no rooms and an empty gate", () => {
    const { scene, layout } = sceneOf(
      [{ name: "home", rooms: [["working"]] }],
      {
        extraHosts: [
          {
            host_id: "ssh:bare",
            type: "ssh",
            label: "bare",
            connection_ids: [],
            state: "empty",
            runtimes: [],
            installable_runtimes: [{ kind: "herdr", label: "Herdr" }],
          },
        ],
      },
    );
    const key = publishedHostIslandKey("ssh:bare");
    expect(layout.islands.find((island) => island.key === key)?.plots).toEqual(
      [],
    );
    const bridge = scene.bridges.find(({ island }) => island === key)!;
    expect(bridge.gate).toBe("empty");
    expect(bridge.installable).toEqual([{ kind: "herdr", label: "Herdr" }]);
  });
});

describe("houses and windows", () => {
  test("a window shows its desk's most urgent mark, a working screen, or none", () => {
    const { scene, office } = sceneOf([
      { name: "home", rooms: [["blocked", "working", "idle", "done"]] },
    ]);
    const room = office.rooms[0]!;
    const look = scene.plots.get(room.key)!;
    expect(look.windows).toEqual(["blocked", "working", null, "done"]);
  });

  test("an asking agent's window outranks working and a finish", () => {
    const { scene, office } = sceneOf([
      { name: "home", rooms: [["working", "done"]] },
    ]);
    const room = office.rooms[0]!;
    expect(scene.plots.get(room.key)!.windows).toEqual(["working", "done"]);
    const asked = sceneOf([{ name: "home", rooms: [["working", "done"]] }], {
      asking: new Set(scene.agents.map((agent) => agent.key)),
    });
    expect(asked.scene.plots.get(room.key)!.windows).toEqual(["ask", "ask"]);
  });

  test("a room's chosen colour paints its house; a stale room greys", () => {
    const live = sceneOf([{ name: "home", rooms: [["working"]] }]);
    const room = live.office.rooms[0]!;
    const coloured = sceneOf([{ name: "home", rooms: [["working"]] }], {
      colors: { [townRoomColorKey(room)]: "teal" },
    });
    expect(coloured.scene.plots.get(room.key)!.colour).toBe(
      TERMINAL_COLOR_HEX.teal,
    );
    expect(coloured.scene.plots.get(room.key)!.grey).toBe(false);
    const stale = sceneOf([
      { name: "home", rooms: [["working"]] },
      { name: "cached", rooms: [["working"]], stale: true },
    ]);
    const cached = stale.office.rooms.find((entry) =>
      entry.key.includes("cached"),
    )!;
    expect(stale.scene.plots.get(cached.key)!.grey).toBe(true);
    expect(
      stale.scene.greyIslands.has(
        stale.layout.islands.find((island) => island.key.includes("cached"))!
          .key,
      ),
    ).toBe(true);
    expect(stale.scene.greyIslands.size).toBe(1);
  });
});

describe("agents on islands", () => {
  test("agents stand where the shared rules place them, with Town's marks", () => {
    const { scene } = sceneOf([
      {
        name: "home",
        rooms: [["blocked", "done", "idle", "working", "unknown"]],
      },
    ]);
    const byStatus = new Map(
      scene.agents.map((agent) => [agent.status, agent]),
    );
    expect(byStatus.get("blocked")!.place).toEqual({ kind: "queue", slot: 0 });
    expect(byStatus.get("done")!.place).toEqual({ kind: "queue", slot: 1 });
    expect(byStatus.get("idle")!.place).toEqual({ kind: "lounge", spot: 0 });
    expect(byStatus.get("working")!.place).toEqual({ kind: "desk", cue: null });
    expect(byStatus.get("blocked")!.mark).toBe("blocked");
    expect(byStatus.get("unknown")!.mark).toBe("unknown");
    expect(scene.loungeSpots.get(scene.agents[0]!.island)).toBe(3);
  });

  test("past the queue, blocked agents wait at their desks and the reception counts them", () => {
    const { scene } = sceneOf([
      {
        name: "home",
        rooms: [
          Array.from({ length: 6 }, () => "blocked"),
          Array.from({ length: 6 }, () => "blocked"),
        ],
      },
    ]);
    const island = scene.agents[0]!.island;
    expect(scene.receptions.get(island)).toEqual({
      queued: RECEPTION_QUEUE_SLOTS,
      overflow: 12 - RECEPTION_QUEUE_SLOTS,
    });
    expect(
      scene.agents.filter((agent) => agent.place.kind === "desk"),
    ).toHaveLength(12 - RECEPTION_QUEUE_SLOTS);
  });

  test("the reception filter and a pinned desk keep agents seated", () => {
    const first = sceneOf([{ name: "home", rooms: [["blocked", "idle"]] }]);
    const [blocked, idle] = first.scene.agents;
    const kept = sceneOf([{ name: "home", rooms: [["blocked", "idle"]] }], {
      held: new Set([blocked!.key]),
      pinnedDesks: new Set(
        first.office.rooms[0]!.desks.map((desk) => desk.key),
      ),
    });
    for (const agent of kept.scene.agents)
      expect(agent.place.kind).toBe("desk");
    expect(idle!.place.kind).toBe("lounge");
  });

  test("a stale agent greys and cannot be opened", () => {
    const { scene } = sceneOf([
      { name: "home", rooms: [["working"]] },
      { name: "cached", rooms: [["working"]], stale: true },
    ]);
    const cached = scene.agents.find((agent) =>
      agent.island.includes("cached"),
    )!;
    expect(cached.grey).toBe(true);
    expect(cached.actionable).toBe(false);
    const live = scene.agents.find((agent) => agent.island.includes("home"))!;
    expect(live.grey).toBe(false);
  });
  test("pinned-only: an agent the presented World leaves out neither stands nor lights its window", () => {
    const rooms = [["working", "blocked"]];
    const all = sceneOf([{ name: "home", rooms }]);
    const kept = all.office.roster[0]!.agent;
    const { scene } = sceneOf([{ name: "home", rooms }], {
      shown: (nodeId) => nodeId === kept.nodeId,
    });
    expect(scene.agents.map((agent) => agent.key)).toEqual([kept.key]);
    // The houses stay; only the left-out agent's window goes dark.
    expect([...scene.plots.keys()]).toEqual([...all.scene.plots.keys()]);
    const lit = (plots: typeof scene.plots) =>
      [...plots.values()].flatMap((plot) => plot.windows).filter(Boolean)
        .length;
    expect(lit(scene.plots)).toBeLessThan(lit(all.scene.plots));
  });

  test("a view-only agent carries why, and every fact its peek reads keys the scene", () => {
    const { scene, office } = sceneOf([
      { name: "home", rooms: [["working", "idle"]] },
    ]);
    const key = islesSceneKey(scene);
    // The same facts make the same key.
    expect(
      islesSceneKey(
        sceneOf([{ name: "home", rooms: [["working", "idle"]] }]).scene,
      ),
    ).toBe(key);
    const agent = office.roster[0]!.agent as OfficeAgent;
    Object.assign(agent, {
      viewOnly: { reason: "foreign", message: "Watch only", watch: true },
    });
    const watched = sceneOf([{ name: "home", rooms: [["working", "idle"]] }], {
      office,
    }).scene;
    expect(watched.agents.find((one) => one.key === agent.key)!.viewOnly).toBe(
      "Watch only",
    );
    expect(islesSceneKey(watched)).not.toBe(key);
    // Status and actionable alone, too: nothing else about the agent moves.
    const first = scene.agents[0]!;
    for (const change of [
      { status: "done" as const },
      { actionable: !first.actionable },
    ]) {
      const changed = {
        ...scene,
        agents: [{ ...first, ...change }, ...scene.agents.slice(1)],
      };
      expect(islesSceneKey(changed)).not.toBe(key);
    }
  });
});
