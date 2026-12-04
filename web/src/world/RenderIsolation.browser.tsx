// First: React DOM must report its commits to the probe, and the page runs
// on test time (testing/testClock.ts).
import {
  commitCount,
  committedProps,
  recordCommits,
  watchRenderRegions,
  type CommitRecord,
} from "./testing/renderProbe";
import { clock } from "./testing/installLightTownRenderer";
import { createRoot } from "react-dom/client";
import { bridge, type BridgeControlMsg, type BridgeHello } from "../api";
import { __storeTesting, emptyServerSessionState, store } from "../store";
import { initializeLayoutPreferences } from "../layoutPreferences";
import { initializeShortcutPreferences } from "../shortcutPreferences";
import type { Pane, Tab, Workspace } from "../types";
import type { BoardDocument } from "./board/boardDocument";
import { worldRuntimeStore } from "./runtimeStore";
import { publishedConnection } from "./testing/publishedNames";
import { withTestClock } from "./testing/testClock";
import { installTownMasterFixture } from "./testing/townMasterFixture";
import { quietGreetingForTest } from "./townMasterGreeting";
import { useStableCallback } from "./useStableCallback";
import type { WorldObject } from "./worldObject";
import WorldFoundationApp from "./WorldFoundationApp";
import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/vendor.css";
import "./world.css";

/**
 * Agent window isolation (#634): with stable synthetic data, opening an
 * agent window and streaming its Chat must commit only the window, never the
 * World view underneath it. Positive controls change what the view shows
 * (an entity, the selection, the runtime) and must still render it.
 */

quietGreetingForTest();
const failures: string[] = [];
window.addEventListener("error", (event) =>
  failures.push(`Uncaught: ${event.error?.stack ?? event.message}`),
);
const view = location.pathname.replace(/^\//, "") || "town";

const workspace: Workspace = {
  workspace_id: "w",
  number: 1,
  label: "Fixture room",
  focused: true,
  pane_count: 2,
  tab_count: 2,
  agent_status: "idle",
  active_tab_id: "t",
};
const tab: Tab = {
  tab_id: "t",
  workspace_id: "w",
  number: 1,
  label: "Builder",
  focused: true,
  pane_count: 1,
  agent_status: "idle",
};
const otherTab: Tab = { ...tab, tab_id: "u", number: 2, label: "Scout" };
const pane: Pane = {
  pane_id: "p",
  workspace_id: "w",
  tab_id: "t",
  terminal_id: "terminal-builder",
  cwd: "/srv/example",
  focused: true,
  agent: "codex",
  agent_name: "Builder",
  agent_status: "idle",
  revision: 1,
};
const otherPane: Pane = {
  ...pane,
  pane_id: "q",
  tab_id: "u",
  terminal_id: "terminal-scout",
  focused: false,
  agent_name: "Scout",
};
let tabs = [tab, otherTab];
const panes = [pane, otherPane];
let runtimeGeneration = 7;
let revision = 1;
const board: BoardDocument = {
  version: 1,
  revision: 1,
  layout: { anchors: {}, offsets: {}, pinned: {}, folded: [], colors: {} },
  notes: [],
  strings: [],
  relations: { spawns: [], groups: [] },
};

// The Chat transcript: a stream appends to it.
const at = "2026-01-01T12:00:00.000Z";
let records = [
  { id: "1", role: "user", text: "Synthetic request", timestamp: at },
  { id: "2", role: "assistant", text: "Synthetic answer one", timestamp: at },
];
let historyRevision = 1;

function snapshot() {
  const status = {
    working: 0,
    idle: panes.length,
    blocked: 0,
    done: 0,
    unknown: 0,
  };
  return {
    revision,
    observed_at: revision,
    connections: [
      publishedConnection({
        connection_id: "fixture",
        label: "Fixture host",
        source: "test",
        is_default: true,
        state: "ready",
        generation: runtimeGeneration,
        snapshot_generation: runtimeGeneration,
        stale: false,
        actionable: true,
        snapshot: {
          workspaces: [{ ...workspace, tab_count: tabs.length }],
          tabs,
          panes,
          agents: [],
          coverage: {
            workspaces: 1,
            tabs: tabs.length,
            panes: panes.length,
            agent_panes: panes.length,
            status,
            by_workspace: [
              {
                workspace_id: "w",
                tabs: tabs.length,
                panes: panes.length,
                agent_panes: panes.length,
                status,
              },
            ],
          },
        },
      } as never),
    ],
  };
}

// The service's observation reply (server/src/world/observation-v1.ts): a
// host the replica already holds is confirmed by its token, so the replica
// keeps its object, as it does against a real service.
const incarnation = "render-isolation-service";
const tokens = new Map<string, string>();
type Base = {
  service_incarnation: string;
  hosts: { connection_id: string; generation: number; token: string }[];
};
function observation(base: Base | undefined) {
  const result = snapshot();
  return {
    ...result,
    service_incarnation: incarnation,
    connections: result.connections.map((connection: any) => {
      const key = JSON.stringify([
        connection.snapshot_generation,
        connection.snapshot,
      ]);
      let token = tokens.get(key);
      if (!token) tokens.set(key, (token = `token-${tokens.size + 1}`));
      const held =
        base?.service_incarnation === incarnation
          ? base.hosts.find(
              (host) => host.connection_id === connection.connection_id,
            )
          : undefined;
      if (
        held?.token === token &&
        held.generation === connection.generation &&
        held.generation === connection.snapshot_generation
      ) {
        const confirmation: Record<string, unknown> = { ...connection };
        delete confirmation.snapshot;
        return { ...confirmation, token, unchanged: true };
      }
      return { ...connection, token };
    }),
  };
}

/** The agent reads windows made, with the runtime generation each named. */
const opened: { paneId: unknown; generation: number }[] = [];
const rpc = async (
  method: string,
  params: Record<string, unknown> = {},
): Promise<unknown> => {
  switch (method) {
    case "world.snapshot":
      return observation(params.base as Base | undefined);
    case "world.board.get":
      return structuredClone(board);
    case "workspace.list":
      return { workspaces: [workspace] };
    case "tab.list":
      return { tabs };
    case "pane.list":
      return { panes };
    case "pane.get":
      return { pane: panes.find((p) => p.pane_id === params.pane_id) };
    case "world.watches.get":
      return { records: [] };
    case "agent_session.get":
      return {
        status: "ok",
        agent: "codex",
        pane_id: params.pane_id,
        path: "/synthetic/session.jsonl",
        session: { value: "synthetic-session" },
        updated_at: at,
      };
    case "agent_history.get":
      return {
        history_version: 2,
        mode: "snapshot",
        cursor: { epoch: "fixture-chat", revision: historyRevision },
        window_limit: 200,
        status: "ok",
        agent: "codex",
        pane_id: params.pane_id,
        workspace_id: "w",
        tab_id: "t",
        updated_at: at,
        path: "/synthetic/session.jsonl",
        entries: records,
      };
    case "agent_conversation.latest":
      return {
        conversation_version: 1,
        pane_id: params.pane_id,
        agent: "codex",
        agent_status: "idle",
        session_binding: "reported",
        session_fingerprint: "a".repeat(64),
        session_label: "Synthetic session",
        status: "ok",
        unavailable: null,
        latest: records[records.length - 1],
      };
    case "agent_conversation.steps":
      return { steps: [] };
    case "agent_commands.get":
      return { commands: [] };
    default:
      return {};
  }
};
const controls = new Set<(push: BridgeControlMsg) => void>();
Object.assign(bridge, {
  _hello: {
    hello: true,
    bridge_protocol_version: 2,
    default_connection_id: "fixture",
    service_incarnation: incarnation,
    capabilities: {
      connection_id: true,
      connection_runtime_generation: true,
      world_observation_v1: true,
    },
  } as BridgeHello,
  call: rpc,
  // A client is qualified by its host's runtime generation: one for an
  // older generation is no longer current.
  connection: (connectionId: string, generation: number) => ({
    connectionId,
    generation,
    serverRuntimeGeneration: runtimeGeneration,
    isCurrent: () => generation === runtimeGeneration,
    acceptsServerGeneration: (value: number) => value === runtimeGeneration,
    call: (method: string, params: Record<string, unknown> = {}) => {
      if (method === "agent_history.get")
        opened.push({ paneId: params.pane_id, generation });
      return rpc(method, params);
    },
    onEvent: () => () => {},
    onControl: () => () => {},
  }),
  onControl: (listener: (push: BridgeControlMsg) => void) => {
    controls.add(listener);
    return () => controls.delete(listener);
  },
  onEvent: () => () => {},
  onStatus: () => () => {},
});
installTownMasterFixture();
initializeLayoutPreferences();
initializeShortcutPreferences();
store.init = () => {};

function storeState() {
  __storeTesting.replaceState({
    ...store.get(),
    ...emptyServerSessionState(1),
    status: "connected",
    catalogueReady: true,
    activeConnectionId: "fixture",
    defaultConnectionId: "fixture",
    connectionGeneration: 1,
    serverRuntimeGeneration: runtimeGeneration,
    navigationMode: "shared",
    connections: [
      {
        id: "fixture",
        label: "Fixture host",
        source: "test",
        is_default: true,
        state: "ready",
        generation: runtimeGeneration,
      },
    ],
    workspaces: [workspace],
    tabs,
    panes,
    lastRefresh: revision,
  });
}
async function publish() {
  revision++;
  await withTestClock(clock, worldRuntimeStore.refresh());
  storeState();
}

/** The view's root component: Town, Board or Desk, by its own props. */
const isViewRoot = (props: Record<string, unknown>) =>
  "world" in props &&
  ("onOpenInspectorView" in props ||
    "onSelect" in props ||
    "onReveal" in props);
watchRenderRegions([
  { name: "view", selector: ".world-view-stage", root: isViewRoot },
  { name: "window", selector: ".world-window-surface, .workspace-inspector" },
]);

function viewProps(): Record<string, any> {
  const props = committedProps(".world-view-stage", isViewRoot);
  if (!props) throw new Error("No World view mounted");
  return props;
}

const until = async (done: () => boolean, message: string, limit = 5000) => {
  Object.assign(window, { __renderIsolationStage: message });
  try {
    await clock.until(done, message, limit);
  } catch (error) {
    const runtime = worldRuntimeStore.get();
    throw new Error(
      `${message} (World revision ${runtime.revision}, ${runtime.status}${runtime.error ? `: ${runtime.error}` : ""})`,
      { cause: error },
    );
  }
};
/** Advance test time until nothing has committed for half a second. */
async function settle(what: string) {
  let seen = commitCount();
  let last = clock.now();
  for (let waited = 0; waited < 20_000; waited += 100) {
    await clock.advance(100);
    if (commitCount() !== seen) {
      seen = commitCount();
      last = clock.now();
    } else if (clock.now() - last >= 500) return;
  }
  throw new Error(`World kept committing after ${what}`);
}

type PhaseReport = {
  phase: string;
  commits: number;
  viewCommits: {
    index: number;
    renders: number;
    changedProps: string[];
    sources: string[];
    names: string[];
  }[];
  windowRenders: number;
};
const report: PhaseReport[] = [];
async function phase(name: string, act: () => Promise<void>) {
  const stop = recordCommits(name);
  let failed: unknown = null;
  try {
    await act();
  } catch (error) {
    failed = error;
  }
  const commits: CommitRecord[] = stop();
  const viewCommits = commits
    .filter((commit) => commit.regions.view!.renders > 0)
    .map((commit) => ({
      index: commit.index,
      renders: commit.regions.view!.renders,
      changedProps: commit.regions.view!.changedProps,
      sources: commit.regions.view!.sources,
      names: [...new Set(commit.regions.view!.names)].slice(0, 12),
    }));
  const entry = {
    phase: name,
    commits: commits.length,
    viewCommits,
    windowRenders: commits.reduce(
      (sum, commit) => sum + commit.regions.window!.renders,
      0,
    ),
  };
  // A failed phase still reports what it committed.
  report.push(entry);
  if (failed) throw failed;
  return entry;
}

const chatShows = (text: string) =>
  [...document.querySelectorAll(".workspace-inspector")].some((el) =>
    el.textContent?.includes(text),
  );
const leafOf = (paneId: string) =>
  (viewProps().world as WorldObject).leaves.find(
    (leaf) => leaf.pane.pane_id === paneId,
  )!;
const check = (ok: boolean, message: string) => {
  if (!ok) failures.push(message);
};

/** Each view commit in a phase changed one of these props of the view. */
function onlyFor(entry: PhaseReport, allowed: string[]) {
  for (const commit of entry.viewCommits)
    check(
      commit.changedProps.some((key) => allowed.includes(key)),
      `${view} ${entry.phase}: the view rendered in commit ${commit.index} ` +
        `(${commit.renders} components from ${commit.sources.join(", ")}) ` +
        `though only ${JSON.stringify(commit.changedProps)} changed`,
    );
}
/** A positive control: the view rendered with this prop changed. */
function rendered(entry: PhaseReport, key: string) {
  check(
    entry.viewCommits.some((commit) => commit.changedProps.includes(key)),
    `${view} ${entry.phase}: the view did not render with a new ${key}`,
  );
}

async function run() {
  await withTestClock(clock, worldRuntimeStore.refresh());
  storeState();
  createRoot(document.body.appendChild(document.createElement("div"))).render(
    <WorldFoundationApp />,
  );
  await until(() => {
    try {
      return (viewProps().world as WorldObject).leaves.length === 2;
    } catch {
      return false;
    }
  }, `${view} mounted with the fixture's agents`);
  await settle("mount");
  const builder = leafOf("p").id;
  // The view's callbacks as first rendered: they must stay the same
  // functions and still reach the latest World (checked at the end).
  const retained = viewProps();

  // Opening the window selects its agent in Town and Board, and the Desk's
  // reading pane shows it at desktop width: those commits are the view's.
  // Anything else the window does is the window's alone.
  const open = await phase("open", async () => {
    if (view === "town") retained.onOpenInspectorView(builder, "history");
    else retained.onOpen(builder);
    await until(
      () => chatShows("Synthetic answer one"),
      "Agent window shows its Chat",
    );
    await settle("open");
  });
  onlyFor(open, ["selectedId", "reading"]);
  if (view !== "desk") rendered(open, "selectedId");
  else if (innerWidth > 980) rendered(open, "reading");

  // A streaming Chat renders only its window.
  const stream = await phase("stream", async () => {
    for (const word of ["two", "three", "four"]) {
      records = [
        ...records,
        {
          id: String(records.length + 1),
          role: "assistant",
          text: `Synthetic answer ${word}`,
          timestamp: at,
        },
      ];
      historyRevision++;
      for (const listener of controls)
        listener({
          type: "agent_conversation_changed",
          connection_id: "fixture",
          connection_generation: runtimeGeneration,
          pane_id: "p",
        } as BridgeControlMsg);
      await until(
        () => chatShows(`Synthetic answer ${word}`),
        `Chat streamed answer ${word}`,
      );
    }
    await settle("stream");
  });
  check(
    stream.windowRenders > 0,
    `${view} stream: the Chat window never rendered`,
  );
  onlyFor(stream, []);

  // Positive controls: what the view shows still renders it.
  const entity = await phase("entity", async () => {
    tabs = tabs.map((t) =>
      t.tab_id === "u" ? { ...t, label: "Scout renamed" } : t,
    );
    await publish();
    await until(
      () => leafOf("q").tabLabel === "Scout renamed",
      "the view shows the renamed agent",
    ).catch((error) => {
      const leaf = leafOf("q");
      throw new Error(
        `${error.message}; Scout shows ${JSON.stringify([leaf.name, leaf.tabLabel, leaf.label])}`,
      );
    });
    await settle("entity");
  });
  rendered(entity, "world");

  if (view !== "desk") {
    const selection = await phase("selection", async () => {
      const scout = leafOf("q").id;
      viewProps().onSelect(scout);
      await until(
        () => viewProps().selectedId === scout,
        "the view selects Scout",
      );
      await settle("selection");
    });
    rendered(selection, "selectedId");
  }

  const runtime = await phase("runtime", async () => {
    runtimeGeneration = 8;
    await publish();
    await until(
      () => leafOf("q").generation === 8,
      "the view shows the new runtime generation",
    );
    await settle("runtime");
  });
  rendered(runtime, "world");

  // The first-rendered callbacks are still the view's, and open the agent
  // of the latest World: Scout, renamed, on the new runtime generation.
  const current = viewProps();
  for (const key of [
    "onOpen",
    "onOpenInspectorView",
    "onSelect",
    "onOpenFiles",
  ])
    if (key in retained)
      check(
        retained[key] === current[key],
        `${view}: the view's ${key} changed identity`,
      );
  const scout = leafOf("q");
  const before = opened.length;
  if (view === "town") retained.onOpenInspectorView(scout.id, "history");
  else retained.onOpen(scout.id);
  await until(
    () => opened.slice(before).some((call) => call.paneId === "q"),
    "the retained callback opens Scout",
  );
  check(
    opened
      .slice(before)
      .every((call) => call.paneId === "q" && call.generation === 8),
    `${view}: the retained callback read ${JSON.stringify(opened.slice(before))}, not Scout on runtime generation 8`,
  );
  await settle("retained callback");

  // The retained-callback seam itself: one identity, the latest handler,
  // arguments and result passed through.
  const seam = await stableCallbackSeam();
  if (seam) failures.push(seam);
}

async function stableCallbackSeam(): Promise<string | null> {
  const seen: ((a: number, b: string) => string)[] = [];
  function Probe({ tag }: { tag: string }) {
    seen.push(useStableCallback((a: number, b: string) => `${tag}:${a}:${b}`));
    return null;
  }
  const root = createRoot(document.createElement("div"));
  root.render(<Probe tag="first" />);
  await until(() => seen.length === 1, "stable callback probe rendered");
  root.render(<Probe tag="latest" />);
  await until(() => seen.length === 2, "stable callback probe rendered again");
  await clock.advance(16);
  const result = seen[0]!(7, "x");
  root.unmount();
  if (seen[0] !== seen[1]) return "useStableCallback changed identity";
  if (result !== "latest:7:x")
    return `useStableCallback returned ${JSON.stringify(result)}, not the latest handler's result`;
  return null;
}

void run()
  .catch((error) => failures.push(String(error?.stack ?? error)))
  .finally(() =>
    fetch("/result", {
      method: "POST",
      body: JSON.stringify({ failures, report }),
    }),
  );
