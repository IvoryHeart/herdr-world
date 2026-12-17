/**
 * The Town scale scene: a synthetic World at the owner's maximum scale
 * (3 hosts, 8 rooms per host, 11–15 desks per room, 1–4 panes per desk) with
 * a fixed mix of working, asking, blocked, finished, idle and unknown agents.
 *
 * Every name, path and identifier is synthetic. The scene is deterministic so
 * the legibility report (docs/design/town-at-scale.md) and its captures can be
 * reproduced. Open it in a running World with `?scene=town-scale`.
 */

import type { Pane, Tab, Workspace } from "../../types";
import type {
  WorldRuntimeConnection,
  WorldRuntimeSnapshot,
} from "../runtimeStore";
import { withNames } from "../../../../shared/worldNames";
import { withStatuses } from "../../../../shared/agentStatus";
import { hostAuthority, withFacts } from "../../../../shared/worldFacts";
import { topologyCoverage } from "../../../../server/src/world/snapshot-records";
import type { TownStep, TownStepKind } from "../spatial/steps";

export const TOWN_SCALE_SCENE = "town-scale";

const HOSTS = ["atlas", "nova", "zephyr"] as const;
const ROOMS = [
  [
    "orbit",
    "harbor",
    "lantern",
    "meadow",
    "quarry",
    "summit",
    "tidepool",
    "vale",
  ],
  ["beacon", "canyon", "delta", "ember", "fjord", "grove", "haven", "isle"],
  [
    "juniper",
    "kestrel",
    "lagoon",
    "mesa",
    "nectar",
    "oasis",
    "prairie",
    "ridge",
  ],
] as const;
/** Desks per room, 11–15, so rooms differ in length. */
const DESKS = [15, 11, 13, 14, 12, 15, 11, 13] as const;
const DESK_NAMES = [
  "api",
  "auth",
  "billing",
  "build",
  "cache",
  "docs",
  "e2e",
  "ingest",
  "lint",
  "migrate",
  "notify",
  "perf",
  "release",
  "search",
  "ui",
] as const;
const HARNESSES = ["claude", "codex", "pi"] as const;

/**
 * An agent's state in the scene. Asking and blocked are both Herdr's
 * `blocked` (the agent waits for a person); their task summaries differ.
 */
export type TownScaleState =
  | "working"
  | "asking"
  | "blocked"
  | "done"
  | "idle"
  | "unknown";

/** Cumulative weights out of 100 for an agent's state. */
const MIX: readonly [TownScaleState, number][] = [
  ["working", 46],
  ["asking", 52],
  ["blocked", 56],
  ["done", 68],
  ["idle", 88],
  ["unknown", 100],
];
const SUMMARY: Record<TownScaleState, string | undefined> = {
  working: "Implementing the change",
  asking: "Asks: allow running the migration?",
  blocked: "Blocked: CI failing on the lint step",
  done: "Finished: pull request ready",
  idle: undefined,
  unknown: undefined,
};

/** A fixed linear congruential sequence: the same scene on every load. */
function sequence(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function stateFor(roll: number): TownScaleState {
  const value = roll * 100;
  return MIX.find(([, upTo]) => value < upTo)![0];
}

function herdrStatus(state: TownScaleState) {
  return state === "asking" ? "blocked" : state;
}

/**
 * Every `QUIET_EVERY`th working agent of a host has gone quiet (#1130): its
 * session last moved 15–40 minutes before the page loaded, so the Town
 * board's "quiet 10 m+" line counts them and a 30-minute threshold keeps
 * fewer. Other agents carry no activity time and are never quiet.
 */
const QUIET_EVERY = 8;
const quietMinutes = (n: number) => 15 + ((n * 11) % 26);

function host(
  index: number,
  random: () => number,
  loadedAt: number | undefined,
): WorldRuntimeConnection {
  const name = HOSTS[index]!;
  let working = 0;
  const workspaces: Workspace[] = [];
  const tabs: Tab[] = [];
  const panes: Pane[] = [];
  ROOMS[index]!.forEach((room, r) => {
    const workspaceId = `${name}-${room}`;
    const deskCount = DESKS[(r + index * 3) % DESKS.length]!;
    let roomPanes = 0;
    for (let d = 0; d < deskCount; d++) {
      const tabId = `${workspaceId}-t${d}`;
      // 1–4 panes: most desks are one agent with a shell or two beside it.
      const paneCount = 1 + Math.floor(random() * 4);
      // Seat 0 is an agent on most desks; a second agent sometimes shares one.
      const agentSeats = new Set<number>();
      if (random() < 0.8) agentSeats.add(0);
      if (paneCount > 1 && random() < 0.2) agentSeats.add(1);
      let deskStatus = "unknown";
      for (let p = 0; p < paneCount; p++) {
        const agent = agentSeats.has(p);
        const state = agent ? stateFor(random()) : null;
        const status = state ? herdrStatus(state) : "unknown";
        if (status === "working" || deskStatus === "unknown")
          deskStatus = status;
        const quiet =
          loadedAt !== undefined &&
          state === "working" &&
          working++ % QUIET_EVERY === QUIET_EVERY - 1;
        panes.push({
          pane_id: `${tabId}-p${p}`,
          terminal_id: `${tabId}-term${p}`,
          workspace_id: workspaceId,
          tab_id: tabId,
          focused: p === 0,
          cwd: `/synthetic/${room}`,
          agent: agent
            ? HARNESSES[Math.floor(random() * HARNESSES.length)]!
            : "",
          agent_status: status,
          task_summary: state ? SUMMARY[state] : undefined,
          ...(quiet
            ? { last_activity_at: loadedAt - quietMinutes(working) * 60_000 }
            : {}),
          revision: 1,
        });
      }
      roomPanes += paneCount;
      tabs.push({
        tab_id: tabId,
        workspace_id: workspaceId,
        number: d + 1,
        label: DESK_NAMES[d % DESK_NAMES.length]!,
        focused: d === 0,
        pane_count: paneCount,
        agent_status: deskStatus,
      });
    }
    workspaces.push({
      workspace_id: workspaceId,
      number: r + 1,
      label: room,
      focused: r === 0,
      pane_count: roomPanes,
      tab_count: deskCount,
      active_tab_id: `${workspaceId}-t0`,
      cwd: `/synthetic/${room}`,
      agent_status: "working",
    });
  });
  // The scene stands in for World's publication, so its rows carry what
  // World publishes: names, statuses and facts, and its authority
  // (shared/worldNames.ts, shared/agentStatus.ts, shared/worldFacts.ts).
  const rows = { workspaces, tabs, panes, agents: [] } as unknown as Parameters<
    typeof withNames
  >[0] &
    Parameters<typeof withFacts>[0];
  return {
    connectionId: `scene-${name}`,
    label: name,
    source: "saved-profile",
    isDefault: index === 0,
    state: "ready",
    generation: 1,
    snapshotGeneration: 1,
    stale: false,
    actionable: true,
    authority: hostAuthority({
      state: "ready",
      actionable: true,
      stale: false,
      generation: 1,
      snapshot_generation: 1,
    }),
    snapshot: publishSceneSnapshot(rows),
  };
}

/**
 * The scene's rows as World publishes them: names, statuses, terminal facts
 * and coverage. The scene stands in for the service, so it republishes after
 * every change it makes (the runtime's renames and moves).
 */
export function publishSceneSnapshot(rows: {
  workspaces: unknown[];
  tabs: unknown[];
  panes: unknown[];
  agents?: unknown[];
}): WorldRuntimeSnapshot {
  const base = { agents: [], ...rows } as unknown as Parameters<
    typeof withFacts
  >[0] &
    Parameters<typeof withNames>[0];
  const named = withFacts(
    withStatuses(withNames(base)) as typeof base,
  ) as unknown as WorldRuntimeSnapshot & {
    workspaces: Record<string, unknown>[];
    tabs: Record<string, unknown>[];
    panes: Record<string, unknown>[];
  };
  const coverage = topologyCoverage(
    named.workspaces,
    named.tabs,
    named.panes,
    named.workspaces,
  );
  return {
    ...named,
    coverage: {
      workspaces: coverage.workspaces,
      tabs: coverage.tabs,
      panes: coverage.panes,
      agentPanes: coverage.agent_panes,
      status: coverage.status,
      byWorkspace: coverage.by_workspace.map((room) => ({
        workspaceId: room.workspace_id,
        tabs: room.tabs,
        panes: room.panes,
        agentPanes: room.agent_panes,
        status: room.status,
      })),
    },
  } as unknown as WorldRuntimeSnapshot;
}

/**
 * The scene's three synthetic hosts, identical on every call. Given the
 * page's load time, some working agents have gone quiet before it.
 */
export function townScaleConnections(
  loadedAt?: number,
): WorldRuntimeConnection[] {
  const random = sequence(0x7363616c);
  return HOSTS.map((_, index) => host(index, random, loadedAt));
}

/** The page-local synthetic scenes: Town's scale and the World preview. */
export type SyntheticScene = typeof TOWN_SCALE_SCENE | "world-preview";

/** The synthetic scene this page asked for (`?scene=`), or null. */
export function syntheticScene(search: string): SyntheticScene | null {
  const scene = new URLSearchParams(search).get("scene");
  return scene === TOWN_SCALE_SCENE || scene === "world-preview" ? scene : null;
}

/**
 * Whether this page runs a synthetic scene (`?scene=town-scale`, or the
 * World view's `?scene=world-preview`, scale/previewFixture.ts): its hosts,
 * steps, lens facts and usage are the scene's.
 */
export function townScaleSceneRequested(search: string) {
  return syntheticScene(search) !== null;
}

/** Whether a connection is one of the scale scene's synthetic hosts. */
export function townScaleSceneConnection(connectionId: string) {
  return HOSTS.some((name) => connectionId === `scene-${name}`);
}

const SCENE_TASKS = [
  "Fix login redirect",
  "Add retry to the sync job",
  "Speed up the search index",
  "Tidy the billing tests",
  "Write the release notes",
  "Migrate the cache keys",
  "Trim the bundle size",
] as const;
/**
 * The scene's current steps and how many minutes each has run: a mix of
 * edits, tests, commands, reads and thinking, with a few long ones (a 14
 * minute test run, a 12 minute command, an 8 minute read) that show their
 * time in amber. One kind in ten is a tool Town does not know: no glyph.
 */
const SCENE_STEPS: readonly [TownStepKind | null, number][] = [
  ["edit", 1],
  ["test", 14],
  ["command", 2],
  ["read", 0],
  ["think", 0],
  ["test", 3],
  ["web", 1],
  ["agent", 6],
  ["command", 12],
  ["read", 8],
  ["edit", 0],
  [null, 0],
];

/**
 * A scene agent's synthetic step: its kind, task and start, minutes before
 * the page loaded (`loadedAt`), so timers move on as the page stays open.
 * Steps follow the desk order, so the first room's second desk runs the
 * long test.
 */
export function townScaleStep(
  paneId: string,
  loadedAt: number,
): TownStep | null {
  const match = /^([a-z]+)-([a-z]+)-t(\d+)-p(\d+)$/.exec(paneId);
  if (!match) return null;
  const host = HOSTS.indexOf(match[1] as (typeof HOSTS)[number]);
  const room = host < 0 ? -1 : ROOMS[host]!.indexOf(match[2] as never);
  if (room < 0) return null;
  const desk = Number(match[3]);
  const seat = Number(match[4]);
  const [kind, minutes] =
    SCENE_STEPS[(desk + 7 * seat + 3 * room + host) % SCENE_STEPS.length]!;
  if (!kind) return null;
  return {
    kind,
    since:
      kind === "think"
        ? null
        : loadedAt - minutes * 60_000 - ((desk * 13 + seat * 7) % 50) * 1000,
    task: SCENE_TASKS[(desk + room) % SCENE_TASKS.length]!,
  };
}
