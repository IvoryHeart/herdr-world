import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAgentsPort } from "../storage/agent-store";
import type { StorageRequest } from "../storage/world-protocol";
import { openWorldWriter } from "../storage/world-writer";
import { createAgentRecords } from "./agent-records";
import type { WorldConnectionSnapshot } from "./snapshot-types";
import { withNames } from "../../../shared/worldNames";
import { createWorldRenames } from "../service/world-rename";
import { moveSide } from "./agent-move-sides";
import { moveAgentAcross, type MoveSide } from "./agent-move";
import { BoardStore, emptyBoardDocument } from "./board-store";

/**
 * Agent names both ways (world-one-object 5.2, world-agent-identity 8.2):
 * World's stored name wins over the runtime's until the runtime changes its
 * own name for the seat, which the record then follows, with one history
 * entry naming the runtime.
 */

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

type Renamed = { agent: string; from: string; to: string; runtime: string };

function world(runtime = "herdr") {
  const root = mkdtempSync(join(tmpdir(), "agent-names-"));
  roots.push(root);
  const writer = openWorldWriter(
    join(root, "world.sqlite"),
    join(root, "ledger.json"),
    1_000,
    "synthetic",
  );
  let now = 1_000;
  const port = createAgentsPort(
    writer.read().agents ?? [],
    async <T>(request: StorageRequest) => {
      const [result] = writer.batch([{ ticket: 0, request }], (now += 1));
      if (result!.error) throw new Error(result!.error);
      return result!.result as T;
    },
  );
  const renamed: Renamed[] = [];
  let published: () => void = () => {};
  const records = createAgentRecords({
    port: () => port,
    adapter: () => runtime,
    isCurrent: () => true,
    publish: () => published(),
    log: (message) => {
      throw new Error(message);
    },
    renamed: (change) => renamed.push(change),
  });
  return {
    port,
    records,
    renamed,
    /** Observe a listing and wait for the commit it causes. */
    async observe(
      panes: Record<string, unknown>[],
      tabs: Record<string, unknown>[],
    ) {
      const committed = new Promise<void>((resolve) => (published = resolve));
      records.observeComplete("studio", 1, panes, tabs);
      await committed;
    },
    /** Observe a listing that changes no record. */
    observeQuietly(
      panes: Record<string, unknown>[],
      tabs: Record<string, unknown>[],
    ) {
      records.observeComplete("studio", 1, panes, tabs);
    },
    close() {
      port.close();
      writer.close();
    },
  };
}

const herdrPane = {
  terminal_id: "t1",
  pane_id: "p1",
  tab_id: "tab1",
  agent: "claude",
  name: "claude",
};
const herdrTab = (label: string) => ({ tab_id: "tab1", label, name: label });
const connection = (
  panes: Record<string, unknown>[],
  tabs: Record<string, unknown>[],
): WorldConnectionSnapshot =>
  ({
    connection_id: "studio",
    state: "ready",
    stale: false,
    generation: 1,
    snapshot_generation: 1,
    snapshot: { rooms: [], tabs, panes, agents: [] },
  }) as unknown as WorldConnectionSnapshot;

test("a move carries World's stored name after its runtime rename mirror failed", async () => {
  const w = world();
  try {
    let panes = [
      {
        ...herdrPane,
        workspace_id: "w1",
        agent_status: "idle",
        agent_session: { kind: "id", value: "session-1" },
      },
    ];
    const tabs = [herdrTab("Old name")];
    const named = () => withNames({ panes, tabs, agents: [] });
    await w.observe(panes, tabs);
    const lease = {
      generation: 1,
      isCurrent: () => true,
      runtime: {
        sshHost: () => null,
        tabAutoRenamer: { markManualRename: () => {} },
        operations: {
          listWorkspaces: async () => ({
            workspaces: [{ workspace_id: "w1" }],
          }),
          listTabs: async () => ({ tabs }),
          listTerminals: async () => ({ panes }),
          listAgents: async () => ({
            agents: [{ ...herdrPane, name: "Old name" }],
          }),
          getAgent: async () => ({ agent: undefined }),
        },
        tui: {
          async call(method: string) {
            if (method === "tab.rename")
              throw new Error("synthetic mirror failure");
            if (method === "pane.close") panes = [];
            return {};
          },
        },
      },
    };
    const board = new BoardStore({
      read: emptyBoardDocument,
      commit: () => {},
    });
    const services = {
      connectionManager: {
        has: (id: string) => id === "studio",
        readyRuntimeLease: () => lease,
      },
      board: () => board,
      worldSnapshots: {
        topology: () => ({ rooms: [], ...named() }),
        snapshot: async () => {
          const rows = named();
          return w.records.publish([connection(rows.panes, rows.tabs)]);
        },
      },
    } as unknown as Parameters<typeof moveSide>[0];
    const logs: string[] = [];
    const renames = createWorldRenames({
      connectionManager: services.connectionManager,
      core: () => undefined,
      snapshots: services.worldSnapshots!,
      agents: () => w.port,
      log: (message) => logs.push(message),
    });
    expect(
      await renames.send({
        id: "rename-before-move",
        entity: {
          kind: "tab",
          connection_id: "studio",
          generation: 1,
          tab_id: "tab1",
        },
        field: "name",
        expected: "Old name",
        value: "Reviewer",
      }),
    ).toBe("stored");
    expect(logs).toEqual([
      "World rename did not reach the runtime: Error: synthetic mirror failure",
    ]);
    expect(tabs[0]!.label).toBe("Old name");
    const labels: string[] = [];
    const destination: MoveSide = {
      machine: "",
      rows: async () => ({ workspaces: ["w2"], panes: [], names: new Map() }),
      admit: async () => ({ admitted: null }),
      session: async () => "session-1",
      shellBusy: async () => false,
      pinned: () => false,
      start: async (request) => {
        labels.push(request.label);
        return { tab_id: "tab2", pane_id: "p2", terminal_id: "t2" };
      },
      close: async () => ({}),
      pin: async () => [],
    };
    const outcome = await moveAgentAcross(
      {
        side: (id) =>
          id === "studio" ? moveSide(services, id, 1) : destination,
        board: () => board,
        publishBoardChanged: () => {},
        publishWorldInvalidation: () => {},
      },
      {
        source: {
          connection_id: "studio",
          generation: 1,
          workspace_id: "w1",
          tab_id: "tab1",
          pane_id: "p1",
          terminal_id: "t1",
          color_key: "studio:tab1",
        },
        destination: {
          connection_id: "core",
          generation: 2,
          workspace_id: "w2",
        },
      },
    );
    expect(outcome.status).toBe("moved");
    expect(labels).toEqual(["Reviewer"]);
  } finally {
    w.close();
  }
});

test("a stored name wins over the runtime's until the runtime renames the seat", async () => {
  const w = world();
  try {
    await w.observe([herdrPane], [herdrTab("main")]);
    const [agent] = w.port.list();
    await w.port.rename(agent!.id, { name: "Reviewer", mirror: "main" });

    // A read from before the runtime write still shows "main": World's
    // name stays, and the runtime's shows as out of date.
    w.observeQuietly([herdrPane], [herdrTab("main")]);
    let reply = w.records.publish([
      connection([herdrPane], [herdrTab("main")]),
    ]);
    expect(reply.agents[0]).toMatchObject({
      name: "Reviewer",
      runtime_name: "main",
    });
    expect(reply.connections[0]!.snapshot!.panes[0]!.name).toBe("Reviewer");
    expect(reply.connections[0]!.snapshot!.tabs[0]!.name).toBe("Reviewer");

    // The runtime took World's name: it agrees now, with no history entry.
    await w.observe([herdrPane], [herdrTab("Reviewer")]);
    expect(w.port.list()[0]!.name).toEqual({
      name: "Reviewer",
      mirror: "Reviewer",
    });
    expect(w.renamed).toEqual([]);

    // Renamed in Herdr: the record follows the runtime, one entry.
    await w.observe([herdrPane], [herdrTab("Planner")]);
    expect(w.port.list()[0]!.name).toEqual({
      name: "Planner",
      mirror: "Planner",
    });
    expect(w.renamed).toEqual([
      {
        agent: agent!.id,
        from: "Reviewer",
        to: "Planner",
        connectionId: "studio",
        runtime: "herdr",
      } as Renamed,
    ]);
    reply = w.records.publish([connection([herdrPane], [herdrTab("Planner")])]);
    expect(reply.agents[0]!.name).toBe("Planner");
    expect(reply.agents[0]!.runtime_name).toBeUndefined();
  } finally {
    w.close();
  }
});

test("a name a person gave in World wins over the desk's, even the harness's own", async () => {
  const w = world();
  try {
    // An agent the runtime named "designer-2", at a desk a person named
    // "Designer" (shared/worldNames.ts gave the row the desk's name).
    const designer = {
      ...herdrPane,
      agent_name: "designer-2",
      name: "Designer",
    };
    await w.observe([herdrPane], [herdrTab("Designer")]);
    const [agent] = w.port.list();

    // Renamed in World to "Claude" and then "claude": each is kept while
    // the runtime write is pending and after the runtime shows it.
    let before = "Designer";
    for (const name of ["Claude", "claude"]) {
      await w.port.rename(agent!.id, { name, mirror: before });
      w.observeQuietly([herdrPane], [herdrTab(before)]);
      let reply = w.records.publish([
        connection([designer], [herdrTab(before)]),
      ]);
      expect(reply.agents[0]!.name).toBe(name);
      expect(reply.connections[0]!.snapshot!.panes[0]!.name).toBe(name);
      expect(reply.connections[0]!.snapshot!.tabs[0]!.name).toBe(name);

      await w.observe([herdrPane], [herdrTab(name)]);
      expect(w.port.list()[0]!.name).toEqual({ name, mirror: name });
      reply = w.records.publish([
        connection([{ ...designer, name: "designer-2" }], [herdrTab(name)]),
      ]);
      expect(reply.agents[0]!.name).toBe(name);
      expect(reply.agents[0]!.runtime_name).toBeUndefined();
      expect(reply.connections[0]!.snapshot!.panes[0]!.name).toBe(name);
      expect(reply.connections[0]!.snapshot!.tabs[0]!.name).toBe(name);
      before = name;
    }
    expect(w.renamed).toEqual([]);
  } finally {
    w.close();
  }
});

test("a tab seating two agents is no agent's name", async () => {
  const w = world();
  try {
    const second = { ...herdrPane, terminal_id: "t2", pane_id: "p2" };
    await w.observe([herdrPane, second], [herdrTab("pair")]);
    const agent = w.port
      .list()
      .find((each) => each.seat?.terminal_id === "t1")!;
    await w.port.rename(agent.id, { name: "Left", mirror: null });
    w.observeQuietly([herdrPane, second], [herdrTab("renamed pair")]);
    const reply = w.records.publish([
      connection([herdrPane, second], [herdrTab("renamed pair")]),
    ]);
    expect(w.port.list().find((each) => each.id === agent.id)!.name).toEqual({
      name: "Left",
      mirror: null,
    });
    // The tab keeps its own name; only the agent's row takes World's.
    expect(reply.connections[0]!.snapshot!.tabs[0]!.name).toBe("renamed pair");
    expect(
      reply.connections[0]!.snapshot!.panes.find(
        (row) => row.terminal_id === "t1",
      )!.name,
    ).toBe("Left");
  } finally {
    w.close();
  }
});

test("herdr-core: the where caption's tab part is the seat's runtime name", async () => {
  const w = world("herdr-core");
  const core = (where?: string) => ({
    terminal_id: "hc1",
    pane_id: "hc1",
    tab_id: "hc:room:tab",
    runtime: "herdr-core",
    agent: "codex",
    ...(where ? { where_tab: where } : {}),
  });
  try {
    await w.observe([core()], []);
    const [agent] = w.port.list();
    // No runtime name yet: World's name is where the seat starts.
    await w.port.rename(agent!.id, { name: "Builder", mirror: null });
    await w.observe([core("Builder")], []);
    expect(w.port.list()[0]!.name).toEqual({
      name: "Builder",
      mirror: "Builder",
    });
    await w.observe([core("Fixer")], []);
    expect(w.port.list()[0]!.name).toEqual({ name: "Fixer", mirror: "Fixer" });
    expect(w.renamed.map((each) => [each.from, each.to, each.runtime])).toEqual(
      [["Builder", "Fixer", "herdr-core"]],
    );
  } finally {
    w.close();
  }
});

test("a rename of an unknown or ended agent is refused and stores nothing", async () => {
  const w = world();
  try {
    await expect(
      w.port.rename("a-missing", { name: "X", mirror: null }),
    ).rejects.toThrow();
    expect(w.port.list()).toEqual([]);
  } finally {
    w.close();
  }
});
