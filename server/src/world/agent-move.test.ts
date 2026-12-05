import { afterEach, describe, expect, test } from "bun:test";
import type { AgentAddress } from "../../../shared/agentMove";
import type { TerminalRow } from "../adapters/runtime-ports";
import { withNames } from "../../../shared/worldNames";
import { createCoreRoom, launchCore } from "../herdr-core/operations";
import { moveCore } from "../herdr-core/town-move";
import { boardRefusingRehome } from "../rpc/agent-move";
import { coreWorld } from "../herdr-core/testing/core-world";
import {
  moveAgentAcross,
  type AgentMoveDeps,
  type MoveSide,
} from "./agent-move";
import { followCoreDeskMove, moveSide } from "./agent-move-sides";
import { createMoveSettle } from "./move-settle";
import {
  relationsOf,
  type TerminalRef,
  terminalKey,
  withInheritedColors,
} from "../../../shared/relations";
import {
  resolveTerminalColor,
  tabCardKey,
} from "../../../shared/terminalColor";
import { rehomeAgent } from "./agent-rehome";
import { BoardStore, emptyBoardDocument } from "./board-store";
import type { BoardOp } from "./board-types";

const text = (value: unknown) => (typeof value === "string" ? value : "");

const source: AgentAddress = {
  connection_id: "tui",
  generation: 1,
  workspace_id: "w1",
  tab_id: "w1:t1",
  pane_id: "p1",
  terminal_id: "term-1",
  color_key: "tui:w1:t1",
};
const destination = {
  connection_id: "core",
  generation: 2,
  workspace_id: "c1",
};

function side(id: string, panes: TerminalRow[], log: string[]): MoveSide {
  return {
    machine: "",
    rows: async () => ({
      workspaces: ["w1", "c1"],
      panes,
      names: new Map([["p1", "Ada"]]),
    }),
    admit: async () => ({ admitted: `${id}-root-only` }),
    session: async () => "session-1",
    shellBusy: async () => false,
    pinned: () => true,
    async start(request) {
      const argv = [request.kind ?? "shell", ...request.args].join(" ");
      log.push(`start ${id} ${argv} in ${request.cwd}`);
      return { tab_id: "c1:t5", pane_id: "c5", terminal_id: "c5" };
    },
    async close(pane, admitted) {
      log.push(`close ${id} ${pane.pane_id}${admitted ? ` ${admitted}` : ""}`);
      return {};
    },
    async pin(desk) {
      log.push(`pin ${id} ${desk.terminal_id}`);
      return [];
    },
  };
}

/** The core fixture's rows after World's naming publication. */
function corePublication(w: Awaited<ReturnType<typeof coreWorld>>) {
  return {
    async snapshot() {
      const rows = await w.rows();
      const { agents = [] } = await w.lease().runtime.operations.listAgents();
      return {
        connections: [
          {
            connection_id: "box",
            generation: w.lease().generation,
            snapshot_generation: w.lease().generation,
            stale: false,
            snapshot: withNames({ ...rows, agents }),
          },
        ],
      };
    },
  };
}

function setup(status = "idle", extra: TerminalRow[] = []) {
  const log: string[] = [];
  const ops: BoardOp[] = [];
  const pane: TerminalRow = {
    pane_id: "p1",
    terminal_id: "term-1",
    tab_id: "w1:t1",
    workspace_id: "w1",
    agent: "claude",
    agent_status: status,
    cwd: "/synthetic/project",
  };
  const sides: Record<string, MoveSide> = {
    tui: side("tui", [pane, ...extra], log),
    core: side("core", [], log),
  };
  const deps: AgentMoveDeps = {
    side: (id) => sides[id] ?? null,
    board: (() => ({
      get: emptyBoardDocument,
      async patch(plan: (d: unknown) => BoardOp[] | null) {
        ops.push(...(plan(emptyBoardDocument()) ?? []));
        return { revision: ops.length };
      },
    })) as unknown as AgentMoveDeps["board"],
    publishBoardChanged: () => {},
    publishWorldInvalidation: () => {},
  };
  return { deps, log, ops, sides, pane };
}

/** Change the original while the new copy starts. */
function duringStart(
  sides: Record<string, MoveSide>,
  change: () => void,
): void {
  const start = sides.core!.start;
  sides.core!.start = async (request) => {
    const started = await start(request);
    change();
    return started;
  };
}

test("an idle agent resumes on the other runtime before its original closes", async () => {
  const { deps, log, ops } = setup();
  const result = await moveAgentAcross(deps, { source, destination });
  expect(result).toMatchObject({
    status: "moved",
    target: { connection_id: "core", tab_id: "c1:t5", terminal_id: "c5" },
  });
  expect(log).toEqual([
    "start core claude --resume session-1 in /synthetic/project",
    "pin core c5",
    "close tui p1 tui-root-only",
  ]);
  expect(ops.at(-1)).toMatchObject({ op: "agent.rehome", from: source });
});

test('a moved desk carries the name World shows, not a bare "agent"', async () => {
  const labelOf = async (
    names: [string, string][],
    label: string | null,
    agent?: string,
    derived?: string,
  ) => {
    const { deps, sides, pane } = setup();
    if (agent === undefined) delete pane.agent;
    else pane.agent = agent;
    const published = withNames({
      panes: [pane],
      tabs:
        label === null
          ? []
          : [{ tab_id: "w1:t1", label, label_derived_from: derived }],
      agents: names.map(([pane_id, name]) => ({ pane_id, name })),
    });
    sides.tui!.rows = async () => ({
      workspaces: ["w1", "c1"],
      panes: [pane],
      names: new Map(
        published.panes.map((row) => [text(row.pane_id), text(row.name)]),
      ),
      tabs: published.tabs,
    });
    const started: string[] = [];
    const start = sides.core!.start;
    sides.core!.start = async (request) => {
      started.push(request.label);
      return start(request);
    };
    expect(
      await moveAgentAcross(deps, { source, destination, fresh: true }),
    ).toMatchObject({ status: "moved" });
    return started;
  };
  // The desk's given label, else the agent's own name, else its harness;
  // a default title (a bare number, the harness) is not a name, and an
  // unnamed shell carries none.
  expect(await labelOf([["p1", "Ada"]], "reviewer", "claude")).toEqual([
    "reviewer",
  ]);
  expect(await labelOf([["p1", "Ada"]], "claude", "claude")).toEqual(["Ada"]);
  expect(await labelOf([["p1", ""]], "Tab 2", "claude")).toEqual(["claude"]);
  expect(await labelOf([], "2", "claude")).toEqual(["claude"]);
  expect(await labelOf([], "build")).toEqual(["build"]);
  expect(await labelOf([], "3")).toEqual([""]);
  expect(await labelOf([], "Tab 3")).toEqual([""]);
  expect(await labelOf([], "api", undefined, "room")).toEqual([""]);
  expect(await labelOf([], null)).toEqual([""]);
});

test("an agent asking its startup question is refused in plain words", async () => {
  const { deps, sides, pane, log } = setup("blocked");
  sides.tui!.rows = async () => ({
    workspaces: ["w1", "c1"],
    panes: [pane],
    names: new Map([["p1", "reviewer"]]),
    tabs: [{ tab_id: "w1:t1", label: "reviewer" }],
  });
  expect(await moveAgentAcross(deps, { source, destination })).toEqual({
    status: "refused",
    reason: "busy",
    message:
      "reviewer is asking a question on its screen (an update or startup question, for example). Answer it there, then move it.",
  });
  expect(log).toEqual([]);
});

test("busy, many-pane and same-runtime moves are refused and nothing starts", async () => {
  const cases = [
    [setup("working"), "busy", "Ada is working. Let it finish, then move it."],
    [
      setup("blocked"),
      "busy",
      "Ada is asking a question on its screen (an update or startup question, for example). Answer it there, then move it.",
    ],
    [
      setup("idle", [{ pane_id: "p2", terminal_id: "t2", tab_id: "w1:t1" }]),
      "split",
      "Only a desk with one terminal moves between runtimes.",
    ],
  ] as const;
  for (const [{ deps, log }, reason, message] of cases) {
    expect(await moveAgentAcross(deps, { source, destination })).toEqual({
      status: "refused",
      reason,
      message,
    });
    expect(log).toEqual([]);
  }
  const { deps } = setup();
  expect(
    await moveAgentAcross(deps, {
      source,
      destination: { ...destination, connection_id: "tui" },
    }),
  ).toMatchObject({ status: "refused" });
});

test("a failed start closes only the partial new agent and keeps the original", async () => {
  const { deps, log, ops, sides } = setup();
  sides.core!.start = async () => ({ message: "No harness.", pane_id: "c5" });
  expect(await moveAgentAcross(deps, { source, destination })).toEqual({
    status: "refused",
    reason: "start_failed",
    message: "Ada didn't start there: No harness. It still runs where it was.",
  });
  expect(log).toEqual(["close core c5"]);
  expect(ops.some((op) => op.op === "agent.rehome")).toBe(false);
});

test("without a conversation to resume it asks, then starts fresh in the same folder", async () => {
  const { deps, log, sides } = setup();
  sides.tui!.session = async () => null;
  expect(await moveAgentAcross(deps, { source, destination })).toEqual({
    status: "confirm",
    message:
      "World can't find Ada's conversation, so it starts fresh there in the same folder. Its conversation won't continue. Move it anyway?",
  });
  expect(log).toEqual([]);
  expect(
    await moveAgentAcross(deps, { source, destination, fresh: true }),
  ).toMatchObject({ status: "moved" });
  expect(log).toEqual([
    "start core claude in /synthetic/project",
    "pin core c5",
    "close tui p1 tui-root-only",
  ]);
});

test("a plain terminal moves as a new shell once confirmed; a busy one is refused", async () => {
  const { deps, log, sides, pane, ops } = setup();
  delete pane.agent;
  pane.agent_status = "unknown";
  sides.tui!.rows = async () => ({
    workspaces: ["w1", "c1"],
    panes: [pane],
    names: new Map(),
  });
  expect(await moveAgentAcross(deps, { source, destination })).toMatchObject({
    status: "confirm",
    message: expect.stringContaining("starts again as a new shell"),
  });
  sides.tui!.shellBusy = async () => true;
  expect(
    await moveAgentAcross(deps, { source, destination, fresh: true }),
  ).toEqual({
    status: "refused",
    reason: "busy",
    message: "This terminal is running a program. Let it finish, then move it.",
  });
  expect(log).toEqual([]);
  sides.tui!.shellBusy = async () => false;
  expect(
    await moveAgentAcross(deps, { source, destination, fresh: true }),
  ).toMatchObject({ status: "moved" });
  expect(log[0]).toBe("start core shell in /synthetic/project");
  expect(ops.at(-1)).toMatchObject({ op: "agent.rehome", from: source });
});

test("a Board that refuses the undo still drops the copy and says where the desk is", async () => {
  const { deps, log, sides } = setup();
  sides.tui!.close = async () => {
    throw new Error("Refused.");
  };
  const patch = deps.board().patch;
  let patches = 0;
  deps.board = (() => ({
    get: emptyBoardDocument,
    patch: async (plan: never) => {
      if (++patches > 2) throw new Error("storage unavailable");
      return patch(plan);
    },
  })) as unknown as AgentMoveDeps["board"];
  const result = await moveAgentAcross(deps, { source, destination });
  expect(result).toEqual({
    status: "refused",
    reason: "close_failed",
    message:
      "Ada didn't close where it was: Refused. It still runs there. Its desk details stay on the new copy: storage unavailable.",
  });
  expect(log.at(-1)).toBe("close core c5");
});

test("rehoming carries colour, pin, strings and spawn links to the new address", () => {
  const document = emptyBoardDocument();
  const to: AgentAddress = {
    ...destination,
    tab_id: "c1:t5",
    pane_id: "c5",
    terminal_id: "c5",
    color_key: "core:c1:t5",
  };
  document.layout.colors[source.color_key] = "teal";
  document.layout.desk_pins[source.color_key] = { cell: null };
  document.relations.spawns.push({
    child: { connection_id: "tui", terminal_id: "child" },
    parent: { connection_id: "tui", terminal_id: "term-1" },
    source: "token",
    generation: 1,
    observed_at: 1,
  });
  rehomeAgent(document, source, to);
  expect(document.layout.colors).toEqual({ "core:c1:t5": "teal" });
  expect(Object.keys(document.layout.desk_pins)).toEqual(["core:c1:t5"]);
  expect(document.relations.spawns[0]).toMatchObject({
    parent: { connection_id: "core", terminal_id: "c5" },
    moved_from: [{ connection_id: "tui", terminal_id: "term-1" }],
  });
});

test("an original that changes while the copy starts stays, and the copy goes", async () => {
  for (const change of ["working", "split", "gone"] as const) {
    const { deps, log, ops, sides, pane } = setup();
    const rows = await sides.tui!.rows();
    duringStart(sides, () => {
      if (change === "working") pane.agent_status = "working";
      if (change === "split")
        rows.panes.push({ pane_id: "p2", terminal_id: "t2", tab_id: "w1:t1" });
      if (change === "gone") rows.panes.length = 0;
    });
    sides.tui!.rows = async () => rows;
    const result = await moveAgentAcross(deps, { source, destination });
    expect(result).toMatchObject({ status: "refused" });
    expect((result as { message: string }).message).toContain(
      "It still runs where it was.",
    );
    expect(log.filter((line) => line.startsWith("close"))).toEqual([
      "close core c5",
    ]);
    expect(ops.some((op) => op.op === "agent.rehome")).toBe(false);
  }
});

test("a refused close (a child started meanwhile) undoes the desk and drops the copy", async () => {
  const { deps, log, ops, sides } = setup();
  sides.tui!.close = async (pane, admitted) => {
    log.push(`close tui ${pane.pane_id} ${admitted}`);
    throw new Error("A new agent would end with it.");
  };
  const result = await moveAgentAcross(deps, { source, destination });
  expect(result).toEqual({
    status: "refused",
    reason: "close_failed",
    message:
      "Ada didn't close where it was: A new agent would end with it. It still runs there.",
  });
  expect(log.slice(-2)).toEqual([
    "close tui p1 tui-root-only",
    "close core c5",
  ]);
  const rehomes = ops.filter((op) => op.op === "agent.rehome");
  expect(rehomes).toHaveLength(2);
  expect(rehomes[1]).toMatchObject({ to: source });
});

test("an unconfirmed close reports both may run; a failed cleanup says the copy may", async () => {
  const one = setup();
  one.sides.tui!.close = async () => ({
    uncertain: "core didn't confirm it ended.",
  });
  expect(
    await moveAgentAcross(one.deps, { source, destination }),
  ).toMatchObject({
    status: "uncertain",
    target: { connection_id: "core", terminal_id: "c5" },
    message:
      "Ada runs in its new room, but the original may still be running: core didn't confirm it ended.",
  });

  const two = setup();
  two.sides.core!.start = async () => ({
    message: "Not ready.",
    pane_id: "c5",
  });
  two.sides.core!.close = async () => {
    throw new Error("lost reply");
  };
  expect(await moveAgentAcross(two.deps, { source, destination })).toEqual({
    status: "refused",
    reason: "start_failed",
    message:
      "Ada didn't start there: Not ready. It still runs where it was. The new copy there may still be running: close it there.",
  });
});

test("a moved child keeps the colour it inherited from its parent", () => {
  const document = emptyBoardDocument();
  const parent = { connection_id: "tui", terminal_id: "term-parent" };
  document.layout.colors["tui:w1:t0"] = "teal";
  document.relations.spawns.push({
    child: { connection_id: "tui", terminal_id: "term-1" },
    parent,
    source: "token",
    generation: 1,
    observed_at: 1,
  });
  const to: AgentAddress = {
    ...destination,
    tab_id: "c1:t5",
    pane_id: "c5",
    terminal_id: "c5",
    color_key: "core:c1:t5",
  };
  const place = (
    connectionId: string,
    workspaceId: string,
    tabId: string,
    paneId: string,
  ) => ({
    connectionId,
    workspaceId,
    tabId,
    paneId,
    workspaceIds: new Set([workspaceId]),
  });
  const colourOf = (child: TerminalRef, tab: ReturnType<typeof place>) => {
    const observations = [
      { connection_id: "tui", generation: 1, current: true, panes: [] },
      { connection_id: "core", generation: 2, current: true, panes: [] },
    ];
    const places = new Map([
      [terminalKey(parent), place("tui", "w1", "w1:t0", "p0")],
      [terminalKey(child), tab],
    ]);
    const colors = withInheritedColors(
      document.layout.colors,
      relationsOf(document.relations, observations),
      places,
    );
    return resolveTerminalColor(colors, tab).color;
  };
  expect(
    colourOf(
      { connection_id: "tui", terminal_id: "term-1" },
      place("tui", "w1", "w1:t1", "p1"),
    ),
  ).toBe("teal");
  rehomeAgent(document, source, to);
  expect(
    colourOf(
      { connection_id: "core", terminal_id: "c5" },
      place("core", "c1", "c1:t5", "c5"),
    ),
  ).toBe("teal");
});

test("every start, recheck, close and cleanup outcome leaves one owner of the desk and says what may still run", async () => {
  const starts = ["ready", "failed", "failed-partial"] as const;
  // The original turns busy while the copy starts, or while it is pinned.
  const rechecks = ["same", "working", "working-at-pin"] as const;
  const closes = ["ended", "uncertain", "refused", "failed-but-gone"] as const;
  const cleanups = ["ended", "uncertain", "throws"] as const;
  let runs = 0;
  for (const start of starts)
    for (const recheck of rechecks)
      for (const close of closes)
        for (const cleanup of cleanups) {
          const { deps, ops, sides, pane } = setup();
          let original = true;
          let copy = false;
          const rows = sides.tui!.rows;
          sides.tui!.rows = async () => {
            const now = await rows();
            return { ...now, panes: original ? now.panes : [] };
          };
          sides.core!.pin = async () => {
            if (recheck === "working-at-pin") pane.agent_status = "working";
            return [];
          };
          sides.core!.start = async () => {
            if (start === "ready") {
              copy = true;
              if (recheck === "working") pane.agent_status = "working";
              return { tab_id: "c1:t5", pane_id: "c5", terminal_id: "c5" };
            }
            copy = start === "failed-partial";
            return {
              message: "Not ready.",
              ...(copy ? { pane_id: "c5" } : {}),
            };
          };
          sides.core!.close = async () => {
            if (cleanup === "throws") throw new Error("lost");
            if (cleanup === "uncertain") return { uncertain: "?" };
            copy = false;
            return {};
          };
          sides.tui!.close = async () => {
            if (close === "refused") throw new Error("Refused.");
            original = false;
            if (close === "failed-but-gone") throw new Error("lost");
            if (close === "uncertain") return { uncertain: "?" };
            return {};
          };
          const label = `${start}/${recheck}/${close}/${cleanup}`;
          const result = await moveAgentAcross(deps, { source, destination });
          // The desk is wherever the last rehome put it.
          const desk =
            ops.filter((op) => op.op === "agent.rehome").at(-1)?.to
              .connection_id ?? "tui";
          const message = ("message" in result && result.message) || "";
          if (result.status === "moved") {
            expect([label, original, copy, desk]).toEqual([
              label,
              false,
              true,
              "core",
            ]);
          } else if (result.status === "uncertain") {
            expect([label, copy, desk]).toEqual([label, true, "core"]);
            expect(message).toContain("may still be running");
          } else {
            expect([label, original, desk]).toEqual([label, true, "tui"]);
            expect(message).toContain("still runs");
            // A copy left behind is always named.
            expect([label, message.includes("may still be running")]).toEqual([
              label,
              copy,
            ]);
          }
          runs++;
        }
  expect(runs).toBe(108);
});

describe("closing a herdr-core original (real kill path)", () => {
  const worlds: Awaited<ReturnType<typeof coreWorld>>[] = [];
  afterEach(async () => {
    for (const w of worlds.splice(0)) await w.dispose();
  });
  async function coreSide() {
    const w = await coreWorld();
    worlds.push(w);
    await w.connect();
    const room = await createCoreRoom(
      w.lease(),
      w.topology,
      "A",
      "/srv/example/a",
    );
    await launchCore(
      w.lease(),
      {
        workspaceId: room.workspace_id,
        kind: "claude",
        label: "Ada",
        text: "",
      },
      {
        topology: w.topology,
        resolveExecutable: async (kind) => `/opt/example/bin/${kind}`,
      },
    );
    await w.synchronize();
    const services = {
      connectionManager: { has: () => false },
      worldSnapshots: corePublication(w),
      coreControl: {
        manager: w.core.manager,
        topology: w.topology,
        hostRuntime: () => ({ sshHost: () => null }),
        host: () => null,
      },
      board: () => ({ get: emptyBoardDocument }),
    } as unknown as Parameters<typeof moveSide>[0];
    const side = moveSide(services, "box", w.lease().generation)!;
    const pane = { pane_id: "", terminal_id: "t1" } as TerminalRow;
    const admitted = await side.admit(pane);
    expect(admitted).toMatchObject({
      admitted: { terminals: [{ address: "t1" }] },
    });
    return { w, side, admitted: (admitted as { admitted: unknown }).admitted };
  }

  test("a child started after admission refuses the close; both stay", async () => {
    const { w, side, admitted } = await coreSide();
    const child = w.fake.create({
      parent: "t1",
      die_with_parent: true,
      name: "late",
    });
    await w.synchronize();
    await expect(
      side.close({ pane_id: "", terminal_id: "t1" }, admitted),
    ).rejects.toThrow("Nothing was ended.");
    expect(w.fake.terminal("t1")!.state).toBe("live");
    expect(w.fake.terminal(child)!.state).toBe("live");
  });

  test("a lost kill reply is reported as uncertain, not as closed", async () => {
    const { w, side, admitted } = await coreSide();
    w.fake.dropNextWriteReply = true;
    w.fake.onCall = (method) => {
      if (method === "terminal.kill")
        queueMicrotask(() => w.fake.kill(w.socket));
    };
    expect(
      await side.close({ pane_id: "", terminal_id: "t1" }, admitted),
    ).toEqual({ uncertain: "core didn't confirm it ended." });
  });
});

test("a herdr-core original moves to a Herdr TUI room and closes there", async () => {
  const w = await coreWorld();
  try {
    await w.connect();
    const room = await createCoreRoom(
      w.lease(),
      w.topology,
      "A",
      "/srv/example/a",
    );
    await launchCore(
      w.lease(),
      {
        workspaceId: room.workspace_id,
        kind: "claude",
        label: "Ada",
        text: "",
      },
      {
        topology: w.topology,
        resolveExecutable: async (kind) => `/opt/example/bin/${kind}`,
      },
    );
    w.fake.status("t1", "idle");
    await w.synchronize();
    const services = {
      connectionManager: { has: () => false },
      worldSnapshots: corePublication(w),
      coreControl: {
        manager: w.core.manager,
        topology: w.topology,
        hostRuntime: () => ({
          sshHost: () => null,
          agentSessions: () => ({
            knownSession: async () => ({ id: "session-1", holder: "" }),
          }),
        }),
        host: () => null,
      },
      board: () => ({ get: emptyBoardDocument }),
    } as unknown as Parameters<typeof moveSide>[0];
    const core = moveSide(services, "box", w.lease().generation)!;
    const { workspaces, panes } = await core.rows();
    const pane = panes.find((row) => row.terminal_id === "t1")!;
    const log: string[] = [];
    const tui = side("tui", [], log);
    const { deps } = setup();
    deps.side = (id) => (id === "box" ? core : id === "tui" ? tui : null);
    const outcome = await moveAgentAcross(deps, {
      source: {
        connection_id: "box",
        generation: w.lease().generation,
        workspace_id: room.workspace_id,
        tab_id: String(pane.tab_id),
        pane_id: "t1",
        terminal_id: "t1",
        color_key: tabCardKey("box", String(pane.tab_id), new Set(workspaces)),
      },
      destination: { connection_id: "tui", generation: 1, workspace_id: "w1" },
    });
    expect(outcome).toMatchObject({ status: "moved" });
    expect(log[0]).toStartWith("start tui claude --resume session-1");
    await w.synchronize();
    expect(w.fake.terminal("t1")!.state).not.toBe("live");
    // Its desk went with it (#1620): core keeps the ended terminal, so World
    // removes it from Herdr's shared layout, and its now empty tab too.
    const { tabs = [] } = await w.lease().runtime.operations.listTabs();
    expect(tabs.map((tab) => tab.tab_id)).not.toContain(pane.tab_id);
    expect(JSON.stringify(w.fake.document("herdr-app").value)).not.toContain(
      '"t1"',
    );
  } finally {
    await w.dispose();
  }
});

test("a core desk that was split goes with its last agent: no empty row stays behind", async () => {
  const w = await coreWorld();
  try {
    await w.connect();
    const room = await createCoreRoom(
      w.lease(),
      w.topology,
      "A",
      "/srv/example/a",
    );
    for (const label of ["Ada", "Bo", "Cy"])
      await launchCore(
        w.lease(),
        { workspaceId: room.workspace_id, kind: "claude", label, text: "" },
        {
          topology: w.topology,
          resolveExecutable: async (kind) => `/opt/example/bin/${kind}`,
        },
      );
    await w.synchronize();
    const operations = () => w.lease().runtime.operations;
    const tabOf = async (terminal: string) =>
      String(
        ((await operations().listTerminals()).panes ?? []).find(
          (row) => row.terminal_id === terminal,
        )!.tab_id,
      );
    const desk = await tabOf("t1");
    const other = await tabOf("t3");
    // Bo joins Ada's desk, then moves on to Cy's: Ada's desk was split.
    for (const tab_id of [desk, other]) {
      expect(
        await moveCore(w.lease(), {
          kind: "pane",
          pane_id: "t2",
          tab_id,
          workspace_id: room.workspace_id,
        }),
      ).toMatchObject({ status: "moved" });
      await w.synchronize();
    }
    w.fake.status("t1", "idle");
    await w.synchronize();
    const services = {
      connectionManager: { has: () => false },
      worldSnapshots: corePublication(w),
      coreControl: {
        manager: w.core.manager,
        topology: w.topology,
        hostRuntime: () => ({
          sshHost: () => null,
          agentSessions: () => ({
            knownSession: async () => ({ id: "session-1", holder: "" }),
          }),
        }),
        host: () => null,
      },
      board: () => ({ get: emptyBoardDocument }),
    } as unknown as Parameters<typeof moveSide>[0];
    const core = moveSide(services, "box", w.lease().generation)!;
    const { workspaces } = await core.rows();
    const { deps } = setup();
    deps.side = (id) =>
      id === "box" ? core : id === "tui" ? side("tui", [], []) : null;
    expect(
      await moveAgentAcross(deps, {
        source: {
          connection_id: "box",
          generation: w.lease().generation,
          workspace_id: room.workspace_id,
          tab_id: desk,
          pane_id: "t1",
          terminal_id: "t1",
          color_key: tabCardKey("box", desk, new Set(workspaces)),
        },
        destination: {
          connection_id: "tui",
          generation: 1,
          workspace_id: "w1",
        },
      }),
    ).toMatchObject({ status: "moved" });
    await w.synchronize();
    const { tabs = [] } = await operations().listTabs();
    expect(tabs.map((tab) => tab.tab_id)).not.toContain(desk);
    // Cy's desk keeps both its agents.
    expect(tabs.find((tab) => tab.tab_id === other)).toMatchObject({
      pane_count: 2,
    });
    expect(JSON.stringify(w.fake.document("herdr-app").value)).not.toContain(
      '"t1"',
    );
  } finally {
    await w.dispose();
  }
});

test("an ended core agent takes only its own pane: a desk that still holds another pane stays, and a copy that exits at once leaves no desk", async () => {
  const w = await coreWorld();
  try {
    await w.connect();
    const room = await createCoreRoom(
      w.lease(),
      w.topology,
      "A",
      "/srv/example/a",
    );
    const launch = (label: string) =>
      launchCore(
        w.lease(),
        { workspaceId: room.workspace_id, kind: "claude", label, text: "" },
        {
          topology: w.topology,
          resolveExecutable: async (kind) => `/opt/example/bin/${kind}`,
        },
      );
    await launch("Ada");
    await launch("Bo");
    await w.synchronize();
    const operations = () => w.lease().runtime.operations;
    const tabs = async () => (await operations().listTabs()).tabs ?? [];
    const tabOf = async (terminal: string) =>
      String(
        ((await operations().listTerminals()).panes ?? []).find(
          (row) => row.terminal_id === terminal,
        )!.tab_id,
      );
    // Bo joins Ada's desk: one desk with two agents.
    const desk = await tabOf("t1");
    expect(
      await moveCore(w.lease(), {
        kind: "pane",
        pane_id: "t2",
        tab_id: desk,
        workspace_id: room.workspace_id,
      }),
    ).toMatchObject({ status: "moved" });
    await w.synchronize();
    expect(await tabOf("t2")).toBe(desk);
    const services = {
      connectionManager: { has: () => false },
      worldSnapshots: corePublication(w),
      coreControl: {
        manager: w.core.manager,
        topology: w.topology,
        hostRuntime: () => ({ sshHost: () => null }),
        // The harness is found where core runs (resolveCoreExecutable).
        host: () => ({
          run: async () => ({ code: 0, stdout: "/opt/example/bin/claude\n" }),
        }),
      },
      board: () => ({ get: emptyBoardDocument }),
    } as unknown as Parameters<typeof moveSide>[0];
    const core = moveSide(services, "box", w.lease().generation)!;
    const rows = await core.rows();
    // A move between runtimes refuses a desk with two agents: both stay.
    const { deps } = setup();
    deps.side = (id) => (id === "box" ? core : side("tui", [], []));
    expect(
      await moveAgentAcross(deps, {
        source: {
          connection_id: "box",
          generation: w.lease().generation,
          workspace_id: room.workspace_id,
          tab_id: desk,
          pane_id: "t2",
          terminal_id: "t2",
          color_key: tabCardKey("box", desk, new Set(rows.workspaces)),
        },
        destination: {
          connection_id: "tui",
          generation: 1,
          workspace_id: "w1",
        },
      }),
    ).toMatchObject({ status: "refused", reason: "split" });
    // Bo ends there (the close a move uses): the desk stays with Ada.
    const admitted = await core.admit({ terminal_id: "t2" } as TerminalRow);
    expect(
      await core.close(
        { pane_id: "t2", terminal_id: "t2" },
        (admitted as { admitted: unknown }).admitted,
      ),
    ).toEqual({});
    await w.synchronize();
    expect(w.fake.terminal("t2")!.state).not.toBe("live");
    expect((await tabs()).find((tab) => tab.tab_id === desk)).toMatchObject({
      pane_count: 1,
    });
    expect(await tabOf("t1")).toBe(desk);
    const document = JSON.stringify(w.fake.document("herdr-app").value);
    expect(document).toContain('"t1"');
    expect(document).not.toContain('"t2"');
    // A copy that exits as it starts (a failed move or resume) leaves no
    // empty desk behind either: it ends while World waits for it.
    const starting = moveSide(
      services,
      "box",
      w.lease().generation,
      async () => {
        w.fake.finish("t3");
        await w.synchronize();
      },
    )!;
    const before = (await tabs()).length;
    expect(
      await starting.start({
        workspaceId: room.workspace_id,
        kind: "claude",
        label: "Cy",
        args: [],
      }),
    ).toMatchObject({ message: "It exited at once.", pane_id: "t3" });
    expect((await tabs()).length).toBe(before);
  } finally {
    await w.dispose();
  }
});

test("a desk with no agent, moved into a core room, stays a desk there: named, placed and kept", async () => {
  const w = await coreWorld();
  try {
    await w.connect();
    const room = await createCoreRoom(
      w.lease(),
      w.topology,
      "A",
      "/srv/example/a",
    );
    await w.synchronize();
    const services = {
      connectionManager: { has: () => false },
      worldSnapshots: corePublication(w),
      coreControl: {
        manager: w.core.manager,
        topology: w.topology,
        hostRuntime: () => ({ sshHost: () => null }),
        host: () => null,
      },
      board: () => ({ get: emptyBoardDocument }),
    } as unknown as Parameters<typeof moveSide>[0];
    const core = moveSide(services, "box", w.lease().generation)!;
    // A Herdr TUI desk "build" whose only terminal is an idle shell.
    const log: string[] = [];
    const { deps, pane } = setup();
    delete pane.agent;
    pane.agent_status = "unknown";
    const tui = side("tui", [pane], log);
    tui.rows = async () => ({
      workspaces: ["w1"],
      panes: [pane],
      names: new Map(),
      tabs: [{ tab_id: "w1:t1", label: "build", name: "build" }],
    });
    deps.side = (id) => (id === "box" ? core : id === "tui" ? tui : null);
    const outcome = await moveAgentAcross(deps, {
      source,
      destination: {
        connection_id: "box",
        generation: w.lease().generation,
        workspace_id: room.workspace_id,
      },
      fresh: true,
    });
    expect(outcome).toMatchObject({ status: "moved" });
    expect(log).toContain("close tui p1 tui-root-only");
    await w.synchronize();
    const terminal = (
      (await w.lease().runtime.operations.listTerminals()).panes ?? []
    ).find((row) => !row.agent);
    expect(terminal).toMatchObject({ workspace_id: room.workspace_id });
    const { tabs = [] } = await w.lease().runtime.operations.listTabs();
    expect(tabs.find((tab) => tab.tab_id === terminal!.tab_id)).toMatchObject({
      workspace_id: room.workspace_id,
      label: "build",
      pane_count: 1,
    });
    expect(w.fake.terminal(String(terminal!.terminal_id))!.keep).toBe(true);
  } finally {
    await w.dispose();
  }
});

test("a Herdr TUI original closes as a whole pane, so Herdr closes its tab with its last pane", async () => {
  const calls: Array<[string, unknown]> = [];
  let panes: TerminalRow[] = [
    { pane_id: "p1", terminal_id: "term-1", tab_id: "w1:t1" },
  ];
  const lease = {
    generation: 1,
    isCurrent: () => true,
    runtime: {
      sshHost: () => null,
      operations: {
        listWorkspaces: async () => ({ workspaces: [{ workspace_id: "w1" }] }),
        listTabs: async () => ({ tabs: [] }),
        listTerminals: async () => ({ panes }),
        listAgents: async () => ({ agents: [] }),
      },
      tui: {
        async call(method: string, params: unknown) {
          calls.push([method, params]);
          // Herdr 0.9.5 (isolated session, 2026-12-02): closing a tab's
          // last pane closes the tab, and a room's last tab the room.
          if (method === "pane.close") panes = [];
          return {};
        },
      },
    },
  };
  const services = {
    connectionManager: { has: () => true, readyRuntimeLease: () => lease },
    board: () => ({ get: emptyBoardDocument }),
  } as unknown as Parameters<typeof moveSide>[0];
  const tui = moveSide(services, "tui", 1, async () => {})!;
  expect(await tui.close({ pane_id: "p1", terminal_id: "term-1" })).toEqual({});
  expect(calls).toEqual([["pane.close", { pane_id: "p1" }]]);
});

test("a herdr-core desk moved to another core room is refused with why; it keeps running and its Board colour and pin stay", async () => {
  const w = await coreWorld();
  try {
    await w.connect();
    const a = await createCoreRoom(
      w.lease(),
      w.topology,
      "A",
      "/srv/example/a",
    );
    const b = await createCoreRoom(
      w.lease(),
      w.topology,
      "B",
      "/srv/example/b",
    );
    await launchCore(
      w.lease(),
      { workspaceId: a.workspace_id, kind: "claude", label: "Ada", text: "" },
      {
        topology: w.topology,
        resolveExecutable: async (kind) => `/opt/example/bin/${kind}`,
      },
    );
    w.fake.status("t1", "idle");
    await w.synchronize();
    const initial = emptyBoardDocument();
    const board = new BoardStore({ read: () => initial, commit: () => {} });
    const services = {
      connectionManager: { has: () => false },
      worldSnapshots: corePublication(w),
      coreControl: {
        manager: w.core.manager,
        topology: w.topology,
        hostRuntime: () => ({ sshHost: () => null }),
        host: () => null,
      },
      board: () => board,
      publishBoardChanged: () => {},
    } as unknown as Parameters<typeof moveSide>[0];
    const generation = w.lease().generation;
    const core = moveSide(services, "box", generation)!;
    const { workspaces, panes } = await core.rows();
    const pane = panes.find((row) => row.terminal_id === "t1")!;
    const key = tabCardKey("box", String(pane.tab_id), new Set(workspaces));
    await board.patch([
      { op: "card.color", key, color: "teal" },
      { op: "desk.pin", key, cell: null },
    ]);
    const { deps, log } = setup();
    deps.side = (id) => (id === "box" ? core : null);
    deps.board = (() => board) as unknown as AgentMoveDeps["board"];
    const outcome = await moveAgentAcross(deps, {
      source: {
        connection_id: "box",
        generation,
        workspace_id: a.workspace_id,
        tab_id: String(pane.tab_id),
        pane_id: "t1",
        terminal_id: "t1",
        color_key: key,
      },
      destination: {
        connection_id: "box",
        generation,
        workspace_id: b.workspace_id,
      },
    });
    // World can't edit Herdr's shared layout yet, and a relabel is no move.
    expect(outcome).toMatchObject({
      status: "moved",
    });
    expect(log).toEqual([]);
    await w.synchronize();
    expect(w.fake.terminal("t1")!.state).toBe("live");
    expect(w.fake.calls.some((c) => c.method === "terminal.label")).toBe(true);
    const { layout } = board.get();
    const after = await core.rows();
    const nextTab = String(after.panes.find((p) => p.pane_id === "t1")!.tab_id);
    const nextKey = tabCardKey("box", nextTab, new Set(after.workspaces));
    expect(layout.colors).toEqual({ [nextKey]: "teal" });
    expect(Object.keys(layout.desk_pins)).toEqual([nextKey]);
  } finally {
    await w.dispose();
  }
});

test("a core terminal is idle only while its own shell is alone in front", async () => {
  const w = await coreWorld();
  try {
    await w.connect();
    const shell = w.fake.create({});
    const sleeper = w.fake.create({ argv: ["/bin/sleep", "3600"] });
    w.fake.foreground(sleeper, {
      pid: w.fake.terminal(sleeper)!.pid,
      name: "sleep",
      argv: ["/bin/sleep", "3600"],
    });
    await w.synchronize();
    const services = {
      connectionManager: { has: () => false },
      worldSnapshots: corePublication(w),
      coreControl: {
        manager: w.core.manager,
        topology: w.topology,
        hostRuntime: () => ({ sshHost: () => null }),
        host: () => null,
      },
      board: () => ({ get: emptyBoardDocument }),
    } as unknown as Parameters<typeof moveSide>[0];
    const core = moveSide(services, "box", w.lease().generation)!;
    const busy = (terminal_id: string) =>
      core.shellBusy({ pane_id: terminal_id, terminal_id } as TerminalRow);
    expect(await busy(shell)).toBe(false);
    expect(await busy(sleeper)).toBe(true);
  } finally {
    await w.dispose();
  }
});

test("a TUI shell that exits at once is not taken as ready", async () => {
  const calls: string[] = [];
  let panes: TerminalRow[] = [];
  const lease = {
    generation: 1,
    isCurrent: () => true,
    runtime: {
      sshHost: () => null,
      operations: {
        listWorkspaces: async () => ({ workspaces: [{ workspace_id: "w1" }] }),
        listTabs: async () => ({ tabs: [] }),
        listTerminals: async () => ({ panes }),
        listAgents: async () => ({ agents: [] }),
      },
      tui: {
        async call(method: string) {
          calls.push(method);
          if (method === "tab.create")
            return {
              tab: { tab_id: "w1:t9" },
              root_pane: { pane_id: "p9", terminal_id: "term-9" },
            };
          return {
            process_info: { shell_pid: 7, foreground_process_group_id: 7 },
          };
        },
      },
    },
  };
  const services = {
    connectionManager: { has: () => true, readyRuntimeLease: () => lease },
    board: () => ({ get: emptyBoardDocument }),
  } as unknown as Parameters<typeof moveSide>[0];
  const tui = moveSide(services, "tui", 1, async () => {})!;
  const request = { workspaceId: "w1", kind: null, label: "sh", args: [] };
  expect(await tui.start(request)).toEqual({
    message: "Its shell exited at once.",
    pane_id: "p9",
  });
  panes = [{ pane_id: "p9", terminal_id: "term-9", tab_id: "w1:t9" }];
  expect(await tui.start(request)).toEqual({
    tab_id: "w1:t9",
    pane_id: "p9",
    terminal_id: "term-9",
  });
  expect(calls).toEqual(["tab.create", "tab.create", "pane.process_info"]);
});

test("an agent moves again and again, both ways, keeping its colour, pin and conversation", async () => {
  // Two runtimes with two rooms each; panes and pins live where each runtime
  // keeps them: Herdr TUI pins on the Board, core pins on the terminal.
  const panes: Record<string, TerminalRow[]> = { tui: [], core: [] };
  const rooms: Record<string, string[]> = {
    tui: ["w1", "w2"],
    core: ["c1", "c2"],
  };
  const corePinned = new Set<string>();
  const sessions = new Map<string, string>();
  const log: string[] = [];
  let next = 0;
  const initial = emptyBoardDocument();
  initial.layout.colors[source.color_key] = "teal";
  initial.layout.desk_pins[source.color_key] = { cell: null };
  const board = new BoardStore({ read: () => initial, commit: () => {} });
  const runtime = (id: string): MoveSide => ({
    ...side(id, [], log),
    rows: async () => ({
      workspaces: rooms[id]!,
      panes: panes[id]!,
      names: new Map(panes[id]!.map((pane) => [text(pane.pane_id), "Ada"])),
    }),
    session: async (pane) => sessions.get(text(pane.terminal_id)) ?? null,
    pinned: (pane, colorKey) =>
      id === "core"
        ? corePinned.has(text(pane.terminal_id))
        : Boolean(board.get().layout.desk_pins[colorKey]),
    async start(request) {
      const n = ++next;
      const pane: TerminalRow = {
        pane_id: `${id}-p${n}`,
        terminal_id: `${id}-term-${n}`,
        tab_id: `${request.workspaceId}:t${n}`,
        workspace_id: request.workspaceId,
        agent: request.kind ?? undefined,
        agent_status: "idle",
        cwd: request.cwd,
      };
      // The resumed harness keeps the conversation it was given.
      const resumed = request.args[request.args.indexOf("--resume") + 1];
      if (resumed) sessions.set(text(pane.terminal_id), resumed);
      log.push(`start ${id} ${request.args.join(" ")}`);
      panes[id]!.push(pane);
      return {
        tab_id: text(pane.tab_id),
        pane_id: text(pane.pane_id),
        terminal_id: text(pane.terminal_id),
      };
    },
    async close(pane) {
      panes[id] = panes[id]!.filter((row) => row.pane_id !== pane.pane_id);
      return {};
    },
    async pin(desk) {
      if (id === "core") {
        corePinned.add(desk.terminal_id);
        return [];
      }
      return [{ op: "desk.pin", key: desk.color_key, cell: null }];
    },
  });
  const sides: Record<string, MoveSide> = {
    tui: runtime("tui"),
    core: runtime("core"),
  };
  const deps: AgentMoveDeps = {
    side: (id) => sides[id] ?? null,
    board: (() => board) as unknown as AgentMoveDeps["board"],
    publishBoardChanged: () => {},
    publishWorldInvalidation: () => {},
  };
  panes.tui!.push({
    pane_id: source.pane_id,
    terminal_id: source.terminal_id,
    tab_id: source.tab_id,
    workspace_id: source.workspace_id,
    agent: "claude",
    agent_status: "idle",
    cwd: "/synthetic/project",
  });
  sessions.set(source.terminal_id, "session-1");

  let at: AgentAddress = source;
  const route = [
    ["core", 2, "c1"],
    ["tui", 1, "w2"],
    ["core", 2, "c2"],
    ["tui", 1, "w1"],
    ["core", 2, "c1"],
  ] as const;
  for (const [connection_id, generation, workspace_id] of route) {
    const result = await moveAgentAcross(deps, {
      source: at,
      destination: { connection_id, generation, workspace_id },
    });
    expect(result).toMatchObject({
      status: "moved",
      target: { connection_id, workspace_id },
    });
    at = (result as { target: AgentAddress }).target;
    // One agent, at its new address, after every move.
    expect(
      [...panes.tui!, ...panes.core!].map((pane) => pane.terminal_id),
    ).toEqual([at.terminal_id]);
    const { layout } = board.get();
    expect(layout.colors).toEqual({ [at.color_key]: "teal" });
    // The pin follows: on the Board (a core desk's saved rank there), and on
    // core as the terminal's own pin.
    expect(Object.keys(layout.desk_pins)).toEqual([at.color_key]);
    if (connection_id === "core")
      expect(corePinned.has(at.terminal_id)).toBe(true);
  }
  // Every start resumed the same conversation; nothing asked to start fresh.
  expect(log).toEqual(route.map(([id]) => `start ${id} --resume session-1`));
});

describe("harness semantics (probe 2026-11-23: Claude re-attaches, Codex locks)", () => {
  test("a copy that reports another conversation forked: it goes, the original closes first, one conversation continues", async () => {
    const { deps, log, ops, sides } = setup();
    // The first copy came up as a new conversation; a later resume, once the
    // original has closed, keeps the conversation it was given.
    let copies = 0;
    const start = sides.core!.start;
    sides.core!.start = async (request) => {
      copies++;
      return start(request);
    };
    sides.core!.rows = async () => ({
      workspaces: ["c1"],
      panes: [{ pane_id: "c5", terminal_id: "c5", tab_id: "c1:t5" }],
      names: new Map(),
    });
    sides.core!.session = async () =>
      copies === 1 ? "session-forked" : "session-1";
    const result = await moveAgentAcross(deps, { source, destination });
    expect(result).toMatchObject({
      status: "moved",
      target: { connection_id: "core", terminal_id: "c5" },
    });
    expect(log).toEqual([
      "start core claude --resume session-1 in /synthetic/project",
      "close core c5",
      "close tui p1 tui-root-only",
      "start core claude --resume session-1 in /synthetic/project",
      "pin core c5",
    ]);
    expect(ops.filter((op) => op.op === "agent.rehome")).toHaveLength(1);
  });

  test("Codex closes before its copy resumes, so its conversation is never open twice", async () => {
    const { deps, log, pane } = setup();
    pane.agent = "codex";
    const result = await moveAgentAcross(deps, { source, destination });
    expect(result).toMatchObject({ status: "moved" });
    expect(log).toEqual([
      "close tui p1 tui-root-only",
      "start core codex resume session-1 in /synthetic/project",
      "pin core c5",
    ]);
  });

  test("a Codex move that lands while the Board refuses its desk says the desk details stayed behind", async () => {
    const { deps, log, ops, pane } = setup();
    pane.agent = "codex";
    // The testing switch (?moveBoardRefuses=1) refuses only the rehome: the
    // spawn links kept before the close still land.
    const result = await moveAgentAcross(
      { ...deps, board: boardRefusingRehome(deps.board) },
      { source, destination },
    );
    expect(result).toEqual({
      status: "moved",
      target: expect.objectContaining({
        connection_id: "core",
        terminal_id: "c5",
      }),
      message:
        "Its desk details stayed behind: the Board refused the change (testing switch). Its colour, pin and links stay on its old desk.",
    });
    expect(log).toEqual([
      "close tui p1 tui-root-only",
      "start core codex resume session-1 in /synthetic/project",
      "pin core c5",
    ]);
    expect(ops.some((op) => op.op === "agent.rehome")).toBe(false);
  });

  test("a Codex copy that fails to start resumes back where it was; when that fails too, the message says how to resume it", async () => {
    const one = setup();
    one.pane.agent = "codex";
    one.sides.core!.start = async () => ({ message: "No harness." });
    one.sides.tui!.start = async (request) => {
      one.log.push(`start tui ${request.kind} ${request.args.join(" ")}`);
      return { tab_id: "w1:t8", pane_id: "p8", terminal_id: "term-8" };
    };
    const result = await moveAgentAcross(one.deps, { source, destination });
    expect(result).toEqual({
      status: "refused",
      reason: "start_failed",
      message: "Ada didn't start there: No harness. It resumed where it was.",
    });
    expect(one.log).toEqual([
      "close tui p1 tui-root-only",
      "start tui codex resume session-1",
      "pin tui term-8",
    ]);
    expect(one.ops.at(-1)).toMatchObject({
      op: "agent.rehome",
      from: source,
      to: { connection_id: "tui", terminal_id: "term-8" },
    });

    const two = setup();
    two.pane.agent = "codex";
    two.sides.core!.start = async () => ({ message: "No harness." });
    two.sides.tui!.start = async () => ({ message: "Herdr refused." });
    expect(await moveAgentAcross(two.deps, { source, destination })).toEqual({
      status: "refused",
      reason: "resume_failed",
      message:
        "Ada didn't start there: No harness. It didn't resume where it was either: Herdr refused. Its conversation is saved: run `codex resume session-1` in /synthetic/project to continue it.",
    });
  });

  test("a host that reconnects just before a Codex close is a refusal, and nothing closes", async () => {
    const { deps, log, pane, sides } = setup();
    pane.agent = "codex";
    const rows = sides.tui!.rows;
    let reads = 0;
    sides.tui!.rows = async () => {
      if (++reads > 1) throw new Error("The host reconnected.");
      return rows();
    };
    expect(await moveAgentAcross(deps, { source, destination })).toEqual({
      status: "refused",
      reason: "reconnected",
      message: "The host reconnected. It still runs where it was.",
    });
    expect(log).toEqual([]);
  });
});

describe("a moved agent resumes its conversation on the new runtime (#1620)", () => {
  const RESUME: Record<string, string> = {
    claude: "--resume session-1",
    codex: "resume session-1",
  };
  const worlds: Awaited<ReturnType<typeof coreWorld>>[] = [];
  afterEach(async () => {
    for (const w of worlds.splice(0)) await w.dispose();
  });

  /**
   * A synthetic herdr-core host running `harness` in room A (as t1 when
   * `seated`), whose Codex home keeps the rollouts in `saved`. A copy it
   * starts comes up idle, as its harness does.
   */
  async function coreHost(
    harness: string,
    { seated, saved }: { seated: boolean; saved: Set<string> },
  ) {
    const w = await coreWorld();
    worlds.push(w);
    await w.connect();
    const room = await createCoreRoom(
      w.lease(),
      w.topology,
      "A",
      "/srv/example/a",
    );
    const executable = `/opt/example/bin/${harness}`;
    if (seated) {
      await launchCore(
        w.lease(),
        {
          workspaceId: room.workspace_id,
          kind: harness,
          label: "Ada",
          text: "",
        },
        { topology: w.topology, resolveExecutable: async () => executable },
      );
      w.fake.status("t1", "idle");
    }
    await w.synchronize();
    const lookups: string[] = [];
    const services = {
      connectionManager: { has: () => false },
      worldSnapshots: corePublication(w),
      coreControl: {
        manager: w.core.manager,
        topology: w.topology,
        hostRuntime: () => ({
          sshHost: () => null,
          agentSessions: () => ({
            knownSession: async () => ({ id: "session-1", holder: "" }),
          }),
          agentSessionFiles: {
            async findCodexSessionById(id: string) {
              lookups.push(id);
              return saved.has(id)
                ? { path: `/synthetic/codex/rollout-${id}.jsonl` }
                : null;
            },
          },
        }),
        host: () => ({
          run: async () => ({ code: 0, stdout: `${executable}\n` }),
        }),
      },
      board: () => ({ get: emptyBoardDocument }),
    } as unknown as Parameters<typeof moveSide>[0];
    const operations = () => w.lease().runtime.operations;
    const core = moveSide(services, "box", w.lease().generation, async () => {
      for (const pane of (await operations().listTerminals()).panes ?? [])
        if (w.fake.terminal(String(pane.terminal_id))!.status === null)
          w.fake.status(String(pane.terminal_id), "idle");
      await w.synchronize();
    })!;
    const address = async (): Promise<AgentAddress> => {
      const { workspaces, panes } = await core.rows();
      const tab = String(panes.find((row) => row.terminal_id === "t1")!.tab_id);
      return {
        connection_id: "box",
        generation: w.lease().generation,
        workspace_id: room.workspace_id,
        tab_id: tab,
        pane_id: "t1",
        terminal_id: "t1",
        color_key: tabCardKey("box", tab, new Set(workspaces)),
      };
    };
    const at = {
      connection_id: "box",
      generation: w.lease().generation,
      workspace_id: room.workspace_id,
    };
    return { w, core, address, at, lookups, operations };
  }

  for (const harness of ["claude", "codex"])
    test(`${harness}: from a Herdr TUI desk to herdr-core and back, each copy resumes the same conversation`, async () => {
      const host = await coreHost(harness, {
        seated: false,
        saved: new Set(["session-1"]),
      });
      const { deps, log, pane, sides } = setup();
      pane.agent = harness;
      deps.side = (id) =>
        id === "box" ? host.core : id === "tui" ? sides.tui! : null;
      // Herdr TUI → herdr-core.
      expect(
        await moveAgentAcross(deps, { source, destination: host.at }),
      ).toMatchObject({ status: "moved", target: { connection_id: "box" } });
      expect(log).toContain("close tui p1 tui-root-only");
      const moved = (
        (await host.operations().listTerminals()).panes ?? []
      ).find((row) => row.agent === harness);
      expect(moved).toMatchObject({ terminal_id: "t1", agent: harness });
      const copy = host.w.fake.terminal("t1")!;
      expect(copy.state).toBe("live");
      // Core starts the harness through the login shell; its own argv ends it.
      const resume = RESUME[harness]!.split(" ");
      expect(copy.argv.slice(-1 - resume.length)).toEqual([
        `/opt/example/bin/${harness}`,
        ...resume,
      ]);
      // herdr-core → Herdr TUI: the copy there resumes it too.
      log.length = 0;
      sides.tui!.rows = async () => ({
        workspaces: ["w1"],
        panes: [],
        names: new Map(),
      });
      expect(
        await moveAgentAcross(deps, {
          source: await host.address(),
          destination: {
            connection_id: "tui",
            generation: 1,
            workspace_id: "w1",
          },
        }),
      ).toMatchObject({ status: "moved", target: { connection_id: "tui" } });
      expect(log[0]).toStartWith(`start tui ${harness} ${RESUME[harness]}`);
      await host.w.synchronize();
      expect(host.w.fake.terminal("t1")!.state).not.toBe("live");
    });

  test("a fresh Codex agent that saved no conversation yet is never lost: World asks first, and only a confirmed move starts it fresh", async () => {
    const host = await coreHost("codex", { seated: true, saved: new Set() });
    const log: string[] = [];
    const { deps } = setup();
    deps.side = (id) =>
      id === "box" ? host.core : id === "tui" ? side("tui", [], log) : null;
    const request = {
      source: await host.address(),
      destination: { connection_id: "tui", generation: 1, workspace_id: "w1" },
    };
    // It holds thread session-1, but Codex has written no rollout for it, so
    // `codex resume session-1` would fail on both runtimes.
    expect(await moveAgentAcross(deps, request)).toEqual({
      status: "confirm",
      message:
        "Ada has no saved conversation yet, so it starts fresh there in the same folder. Move it anyway?",
    });
    expect(host.lookups).toEqual(["session-1"]);
    expect(log).toEqual([]);
    expect(host.w.fake.terminal("t1")!.state).toBe("live");
    expect(
      await moveAgentAcross(deps, { ...request, fresh: true }),
    ).toMatchObject({ status: "moved" });
    expect(log[0]).toBe("start tui codex in /srv/example/a");
    await host.w.synchronize();
    expect(host.w.fake.terminal("t1")!.state).not.toBe("live");
  });

  test("a Herdr TUI side asks its host's files whether a Codex conversation is saved", async () => {
    const asked: string[] = [];
    const lease = {
      generation: 1,
      isCurrent: () => true,
      runtime: {
        sshHost: () => null,
        operations: {},
        tui: { call: async () => ({}) },
        agentSessionFiles: {
          async findCodexSessionById(id: string) {
            asked.push(id);
            return id === "kept" ? { path: "/synthetic/rollout.jsonl" } : null;
          },
        },
      },
    };
    const services = {
      connectionManager: { has: () => true, readyRuntimeLease: () => lease },
      board: () => ({ get: emptyBoardDocument }),
    } as unknown as Parameters<typeof moveSide>[0];
    const tui = moveSide(services, "tui", 1, async () => {})!;
    expect(await tui.saved!("codex", "kept")).toBe(true);
    expect(await tui.saved!("codex", "fresh")).toBe(false);
    // Claude's own files can't tell here; its move starts first, so a failed
    // resume leaves it where it was.
    expect(await tui.saved!("claude", "fresh")).toBe(true);
    expect(asked).toEqual(["kept", "fresh"]);
  });
});

test("two connections of one Herdr move the desk natively: nothing closes or restarts", async () => {
  const { deps, log, sides } = setup();
  // A startup default (tui) and a saved profile (tui-saved) of one socket.
  sides["tui-saved"] = side("tui-saved", [], log);
  sides.tui!.moveDesk = async (request) => {
    log.push(`native ${request.tab_id} -> ${request.workspace_id}`);
    return {
      status: "moved",
      tab_id: "w2:t1",
      workspace_id: request.workspace_id,
      panes: [{ previous: "p1", current: "p1" }],
    };
  };
  deps.sameRuntime = (a, b) => a.startsWith("tui") && b.startsWith("tui");
  const result = await moveAgentAcross(deps, {
    source,
    destination: {
      connection_id: "tui-saved",
      generation: 1,
      workspace_id: "w2",
    },
  });
  expect(result).toEqual({
    status: "moved",
    target: {
      ...source,
      workspace_id: "w2",
      tab_id: "w2:t1",
      color_key: "tui:w2:t1",
    },
  });
  expect(log).toEqual(["native w1:t1 -> w2"]);
});

test("a Herdr TUI desk pinned under another view of its Herdr reads as pinned, and that pin is dropped once it moves", () => {
  const document = emptyBoardDocument();
  document.layout.desk_pins["anchor:w1:t1"] = { cell: null };
  const lease = {
    generation: 1,
    isCurrent: () => true,
    runtime: {
      sshHost: () => null,
      operations: {},
      tui: { call: async () => ({}) },
    },
  };
  const services = {
    connectionManager: { has: () => true, readyRuntimeLease: () => lease },
    board: () => ({ get: () => document }),
  } as unknown as Parameters<typeof moveSide>[0];
  const view = moveSide(services, "view", 1, async () => {}, [
    "anchor",
    "view",
  ])!;
  const pane = { pane_id: "p1", terminal_id: "term-1" } as TerminalRow;
  expect(view.pinned(pane, "view:w1:t1")).toBe(true);
  expect(view.unpinAliases!("view:w1:t1")).toEqual([
    { op: "desk.unpin", key: "anchor:w1:t1" },
  ]);
});

test("an agent that just moved refuses another move until it settles, and every step is logged", async () => {
  let now = 1_000;
  const { deps, log } = setup();
  const lines: [string, Record<string, unknown>][] = [];
  deps.settle = createMoveSettle(() => now, 20_000);
  deps.log = (step, fields) => lines.push([step, fields]);
  const first = await moveAgentAcross(deps, { source, destination });
  expect(first).toMatchObject({ status: "moved" });
  const moved = (first as { target: AgentAddress }).target;
  expect(lines.map(([step]) => step)).toEqual([
    "admit",
    "start",
    "recheck",
    "rehome",
    "recheck",
    "close",
    "outcome",
  ]);
  expect(lines.at(-1)![1]).toMatchObject({
    from: "tui#1",
    tab: "w1:t1",
    terminal: "term-1",
    to: "core#2",
    outcome: "moved",
    at: "core#2",
    at_terminal: "c5",
  });
  const back = { connection_id: "tui", generation: 1, workspace_id: "w1" };
  log.length = 0;
  expect(
    await moveAgentAcross(deps, { source: moved, destination: back }),
  ).toEqual({
    status: "refused",
    reason: "settling",
    message:
      "This agent just moved. Give it 20 s to settle, then move it again.",
  });
  expect(log).toEqual([]);
  expect(lines.at(-1)![1]).toMatchObject({
    outcome: "refused",
    reason: "settling",
  });
  now += 20_000;
  // Settled: the move is admitted again (this fake core has no rows, so it
  // then finds the agent gone; that is not a settle refusal).
  expect(
    await moveAgentAcross(deps, { source: moved, destination: back }),
  ).toMatchObject({ status: "refused", reason: "gone" });
});

test("a chain with a native core→core leg keeps one desk on the Board: colour and pin follow every hop", async () => {
  // TUI w1 → core c1 → (native) core c2 → TUI w2 → core c1.
  const panes: Record<string, TerminalRow[]> = { tui: [], core: [] };
  const rooms: Record<string, string[]> = {
    tui: ["w1", "w2"],
    core: ["c1", "c2"],
  };
  const corePinned = new Set<string>();
  const sessions = new Map<string, string>();
  let next = 0;
  const initial = emptyBoardDocument();
  initial.layout.colors[source.color_key] = "teal";
  initial.layout.desk_pins[source.color_key] = { cell: null };
  const board = new BoardStore({ read: () => initial, commit: () => {} });
  const log: string[] = [];
  const runtime = (id: string): MoveSide => ({
    ...side(id, [], log),
    rows: async () => ({
      workspaces: rooms[id]!,
      panes: panes[id]!,
      names: new Map(panes[id]!.map((pane) => [text(pane.pane_id), "Ada"])),
    }),
    session: async (pane) => sessions.get(text(pane.terminal_id)) ?? null,
    pinned: (pane, colorKey) =>
      id === "core"
        ? corePinned.has(text(pane.terminal_id))
        : Boolean(board.get().layout.desk_pins[colorKey]),
    async start(request) {
      const n = ++next;
      const tab_id =
        id === "core"
          ? `${request.workspaceId}:tab:world-b${n}`
          : `${request.workspaceId}:t${n}`;
      const pane: TerminalRow = {
        pane_id: `${id}-p${n}`,
        terminal_id: `${id}-term-${n}`,
        tab_id,
        workspace_id: request.workspaceId,
        agent: request.kind ?? undefined,
        agent_status: "idle",
        cwd: request.cwd,
      };
      sessions.set(text(pane.terminal_id), request.args.at(-1)!);
      log.push(`start ${id} ${request.workspaceId}`);
      panes[id]!.push(pane);
      return {
        tab_id,
        pane_id: text(pane.pane_id),
        terminal_id: text(pane.terminal_id),
      };
    },
    async close(pane) {
      panes[id] = panes[id]!.filter((row) => row.pane_id !== pane.pane_id);
      return {};
    },
    async pin(desk) {
      if (id === "core") {
        corePinned.add(desk.terminal_id);
        return [];
      }
      return [{ op: "desk.pin", key: desk.color_key, cell: null }];
    },
  });
  const sides: Record<string, MoveSide> = {
    tui: runtime("tui"),
    core: runtime("core"),
  };
  // core's own desk move: a new tab ID, the same terminal, Board follows.
  sides.core!.moveDesk = async (request) => {
    const pane = panes.core!.find((row) => row.tab_id === request.tab_id)!;
    const before = { workspaces: rooms.core!, panes: [{ ...pane }] };
    const moved = {
      status: "moved" as const,
      tab_id: `${request.workspace_id}:tab:world-b${++next}`,
      workspace_id: request.workspace_id,
      panes: [{ previous: text(pane.pane_id), current: text(pane.pane_id) }],
    };
    pane.tab_id = moved.tab_id;
    pane.workspace_id = moved.workspace_id;
    log.push(`native core ${request.workspace_id}`);
    await followCoreDeskMove(
      { board: () => board, publishBoardChanged: () => {} } as never,
      { connection_id: "core", generation: 2, tab_id: request.tab_id },
      before,
      moved,
      rooms.core!,
    );
    return moved;
  };
  const deps: AgentMoveDeps = {
    side: (id) => sides[id] ?? null,
    board: (() => board) as unknown as AgentMoveDeps["board"],
    publishBoardChanged: () => {},
    publishWorldInvalidation: () => {},
  };
  panes.tui!.push({
    pane_id: source.pane_id,
    terminal_id: source.terminal_id,
    tab_id: source.tab_id,
    workspace_id: source.workspace_id,
    agent: "claude",
    agent_status: "idle",
    cwd: "/synthetic/project",
  });
  sessions.set(source.terminal_id, "session-1");
  let at: AgentAddress = source;
  const route = [
    ["core", 2, "c1"],
    ["core", 2, "c2"],
    ["tui", 1, "w2"],
    ["core", 2, "c1"],
  ] as const;
  for (const [connection_id, generation, workspace_id] of route) {
    const result = await moveAgentAcross(deps, {
      source: at,
      destination: { connection_id, generation, workspace_id },
    });
    expect(result).toMatchObject({
      status: "moved",
      target: { connection_id, workspace_id },
    });
    at = (result as { target: AgentAddress }).target;
    const { layout } = board.get();
    // One desk, at its current key: no orphan from the native leg.
    expect(layout.colors).toEqual({ [at.color_key]: "teal" });
    expect(Object.keys(layout.desk_pins)).toEqual([at.color_key]);
  }
  expect(log).toEqual([
    "start core c1",
    "native core c2",
    "start tui w2",
    "start core c1",
  ]);
});
