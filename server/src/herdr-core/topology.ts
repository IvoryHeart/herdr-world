import type {
  RuntimeReader,
  RuntimeRow,
  TerminalRow,
  WorkspaceRow,
} from "../adapters/runtime-ports";
import { createHash } from "node:crypto";
import { CoreUnavailableError } from "./client";
import {
  harnessInvocation,
  harnessName,
  mayWrapHarness,
  type HarnessInvocation,
} from "./harness";
import type { ForegroundGroupReader } from "./process-group";
import type { CoreMirror, CoreMirrorTerminal } from "./mirror";
import { coreSpawnedBy, coreSummaryOf } from "./labels";
import { coreRecipientToken } from "./recipient";
import { coreOccupantFingerprint } from "./occupant";
import { isAbsoluteCoreFolder } from "./run-params";
import type {
  CoreRoomCheckout,
  CoreTopologyDocument,
  CoreTopologyRoom,
} from "./layout";
import type { CoreAppLayout, CoreAppSpace, CoreAppTab } from "./app-layout";
import {
  SPAWNED_BY_TERMINAL_TOKEN,
  SPAWNED_BY_TOKEN,
} from "../../../shared/relations";
import {
  coreTurn,
  isFavourite,
  sharedSeen,
  waitsWithoutResult,
} from "./shared-state";

/**
 * World's read model of one core: the same rows the TUI runtime lists, so
 * Town, Desk, Board and Needs you show core agents with no second code path.
 *
 * - Rooms are Herdr's shared app layout (`herdr-app`, app-layout.ts): its
 *   spaces and tabs, in its order, hold the terminals it lists. A terminal
 *   it does not list shares a room with others in the same working folder,
 *   named after that folder; one with no folder is unplaced. Labels, `where`
 *   captions and spawn parents never place a terminal.
 * - Only live terminals on this core. Linked machines' terminals (`m/tN`)
 *   are discovery only and never become actionable rows.
 * - Status is core's OSC 7501 word, with Herdr's shared seen rule
 *   (`herdr.seen`) deciding done versus idle, checked against the process
 *   (`coreDeskStatus`): a live headless run works, and a report whose
 *   harness has gone from the terminal is stale.
 */
export const CORE_UNPLACED_WORKSPACE = "hc:unplaced";
/**
 * World's own float shells carry this label (its value is their room). They
 * are a view's scratch shell, not a desk: they never join the read model.
 */
export const CORE_FLOAT_LABEL = "world.float";
const SPACE_PREFIX = "hc:space:";
const FOLDER_PREFIX = "hc:folder:";
const TAB_SUFFIX = ":tab:";
const DEFAULT_TAB = "main";
const MAX_LABEL = 120;
/** The name of an app space core gives no name and World can derive none for. */
export const CORE_UNNAMED_SPACE = "Herdr space";

export type CoreAgentStatus =
  | "working"
  | "idle"
  | "blocked"
  | "done"
  | "unknown";

function text(value: unknown, max = MAX_LABEL): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** The program's own 7501 root report, or null when it reports none. */
export function coreStatusReport(record: CoreMirrorTerminal) {
  const status = object(record.status);
  const word = text(status?.state, 32);
  if (!status || !word) return null;
  return {
    word,
    kind: text(status.kind, 32),
    app: text(status.app, 64),
    title: text(status.title),
    message: text(status.msg, 240),
  };
}

/**
 * World's own seen rule for terminals no Herdr client has labelled yet
 * (`herdr.seen` absent, which is not 0): every turn that had already ended
 * when this World first saw the terminal counts as seen, as Herdr's desktop
 * app treats an agent it first lists. It is kept per core across reconnects
 * of one World service, so a turn that ends while World is disconnected is
 * still news. World never raises it: looking is shared through
 * `herdr.seen`.
 */
export class CoreFirstSight {
  private coreId: string | null = null;
  private readonly turns = new Map<string, number>();

  /** Records terminals seen in a snapshot or a `created`/`restarted` event. */
  observe(coreId: string, records: readonly unknown[]): void {
    if (coreId !== this.coreId) {
      this.coreId = coreId;
      this.turns.clear();
    }
    for (const value of records) {
      const record = object(value);
      if (typeof record?.address !== "string" || this.turns.has(record.address))
        continue;
      this.turns.set(record.address, coreTurn(record));
    }
  }

  /** A removed address is never reused by core. */
  forget(address: string): void {
    this.turns.delete(address);
  }

  turn(address: string): number | null {
    return this.turns.get(address) ?? null;
  }
}

/**
 * Herdr's display rule (desktop app `docs/labels.md`): blocked or error
 * needs you; working is working; otherwise done when the turn is above the
 * shared `herdr.seen`, else idle. Without a shared seen, World's own first
 * sight stands in for it. No word at all is unknown: core never guesses.
 * One exception: a harness that says `done` when a turn has a result and
 * now says idle has none (`waitsWithoutResult`). Codex's start ends a turn
 * that way, and a desk World just started (`herdr.seen=0`) is idle, ready
 * for its first message, not done.
 */
export function coreAgentStatus(
  record: CoreMirrorTerminal,
  firstSight: number | null = null,
): CoreAgentStatus {
  const word = coreStatusReport(record)?.word;
  if (!word) return "unknown";
  if (word === "working") return "working";
  if (word === "blocked" || word === "error") return "blocked";
  if (waitsWithoutResult(record)) return "idle";
  const turn = coreTurn(record);
  const seen = sharedSeen(record) ?? firstSight ?? turn;
  return turn > seen ? "done" : "idle";
}

/**
 * The harness in a terminal: what runs in it now (or, while its group
 * cannot be read, what World last saw run there), else its report's, else
 * (World's memory of the desk) the one that just left it. A process that
 * runs there outranks a report, and a report a departed process left
 * (`seen.stale`) names nobody: the agent that left keeps the desk's
 * identity for its walk away, never an older reporter.
 */
export function coreHarness(
  record: CoreMirrorTerminal,
  group: readonly (readonly string[])[] | null = null,
  seen: CoreDeskSeen = NOTHING_SEEN,
): string | null {
  const running =
    coreDeskProcess(record, group).running?.harness ?? seen.held?.harness;
  if (running) return running;
  const report = seen.stale ? null : coreStatusReport(record);
  const reported = harnessName(report?.app);
  if (reported) return reported;
  if (seen.left) return seen.left;
  // A program that speaks 7501 is an agent even if no list names it.
  return report ? (report.app?.toLowerCase() ?? "agent") : null;
}

/** What the terminal's processes show of an agent, as evidence. */
export type CoreDeskProcess = {
  /** The harness running in the foreground: its leader, else the group member nearest it. */
  running: HarnessInvocation | null;
  /**
   * No harness runs there, for certain: the group was read, or its leader
   * (not a shell or interpreter) cannot be hiding one.
   */
  gone: boolean;
};

/**
 * The agent process in a terminal's foreground, as Herdr's TUI finds it
 * (the job's leader first, then its other processes): `group` lists the
 * leader's group members, nearest first, when the host could read them.
 */
export function coreDeskProcess(
  record: CoreMirrorTerminal,
  group: readonly (readonly string[])[] | null = null,
): CoreDeskProcess {
  const foreground = object(record.foreground);
  if (!foreground) {
    const running = harnessInvocation(record.argv);
    return { running, gone: false };
  }
  const leader =
    harnessInvocation(foreground.argv) ??
    (harnessName(foreground.name)
      ? { harness: harnessName(foreground.name)!, headless: false }
      : null);
  if (leader) return { running: leader, gone: false };
  for (const argv of group ?? []) {
    const member = harnessInvocation(argv);
    if (member) return { running: member, gone: false };
  }
  return {
    running: null,
    gone: group !== null || !mayWrapHarness(foreground, record.pid),
  };
}

/** What World remembers of one desk (`CoreDeskMemory.observe`). */
export type CoreDeskSeen = {
  /**
   * The harness World saw running here, now gone while the same foreground
   * leader (its wrapper) stays in front: the agent between headless calls.
   */
  left: string | null;
  /** The report is the one a departed process left: it speaks for nobody now. */
  stale: boolean;
  /**
   * The harness World last saw run here, while the host cannot read the
   * foreground group now: no evidence it left, so it still runs there.
   */
  held: HarnessInvocation | null;
};
const NOTHING_SEEN: CoreDeskSeen = { left: null, stale: false, held: null };

/** The desk's process evidence, with a harness `seen` holds through an unread group. */
export function coreDeskHeld(
  desk: CoreDeskProcess,
  seen: CoreDeskSeen,
): CoreDeskProcess {
  return !desk.running && seen.held
    ? { running: seen.held, gone: false }
    : desk;
}

/**
 * What World saw of each desk's agent process, so a process that leaves
 * neither drops its agent at once nor lends its report to the next one.
 *
 * - While a wrapper (`bash run.sh`) stays in front, a harness World saw run
 *   inside it stays the desk's agent after it exits: the agent walks to the
 *   bar instead of vanishing, and is there between headless calls. A new
 *   foreground leader (the wrapper ended, a shell is back) forgets it, as a
 *   directly started agent is forgotten when it exits.
 * - A process leaves only on evidence (`desk.gone`): a foreground group the
 *   host could not read keeps what World last saw, harness and headless
 *   alike (`held`), ahead of any report.
 * - The report standing when World saw the process leave is that process's:
 *   it is stale until the report changes, so a replacement that never
 *   reports is unknown (or, headless, working), never the departed one's
 *   word.
 *
 * Observation is process evidence only, read at each projection; a process
 * that starts and ends between two reads is never seen.
 */
export class CoreDeskMemory {
  private readonly desks = new Map<
    string,
    {
      leader: number | null;
      invocation: HarnessInvocation;
      present: boolean;
      staleReport: string | null;
    }
  >();

  observe(record: CoreMirrorTerminal, desk: CoreDeskProcess): CoreDeskSeen {
    const pid = object(record.foreground)?.pid;
    const leader = typeof pid === "number" ? pid : null;
    const report = JSON.stringify(record.status ?? null);
    let seen = this.desks.get(record.address);
    if (seen && seen.leader !== leader) {
      this.desks.delete(record.address);
      seen = undefined;
    }
    if (seen && seen.staleReport !== null && seen.staleReport !== report)
      seen.staleReport = null;
    const running = desk.running;
    if (running) {
      if (seen) {
        seen.invocation = running;
        seen.present = true;
      } else
        this.desks.set(record.address, {
          leader,
          invocation: running,
          present: true,
          staleReport: null,
        });
    } else if (seen?.present && desk.gone) {
      // Only confirmed absence: a group World could not read is no evidence.
      seen.present = false;
      seen.staleReport = report;
    }
    if (!seen) return NOTHING_SEEN;
    return {
      left: seen.present ? null : seen.invocation.harness,
      stale: seen.staleReport === report,
      held: seen.present && !running ? seen.invocation : null,
    };
  }

  /** Forgets desks that are no longer live terminals. */
  retain(addresses: ReadonlySet<string>): void {
    for (const address of this.desks.keys())
      if (!addresses.has(address)) this.desks.delete(address);
  }
}

/**
 * A desk's status: its program's report checked against the process. A
 * headless run (`claude -p`, `codex exec`) works for as long as it lives,
 * report or none. A report speaks only for the harness that runs there: one
 * a departed process left (`seen.stale`), or one naming another harness
 * than the one running, is no report. With nothing running, a known
 * harness's working or waiting report is stale and reads idle, as does the
 * agent World saw leave: the agent leaves its desk. Otherwise the report
 * decides, and with none the status is unknown.
 */
export function coreDeskStatus(
  record: CoreMirrorTerminal,
  desk: CoreDeskProcess,
  firstSight: number | null = null,
  seen: CoreDeskSeen = NOTHING_SEEN,
): CoreAgentStatus {
  const reportedHarness = harnessName(coreStatusReport(record)?.app);
  const foreign =
    desk.running !== null &&
    reportedHarness !== null &&
    reportedHarness !== desk.running.harness;
  const reported =
    seen.stale || foreign ? "unknown" : coreAgentStatus(record, firstSight);
  if (desk.running?.headless && reported !== "blocked") return "working";
  if (
    desk.gone &&
    (seen.left || reportedHarness) &&
    (reported === "working" ||
      reported === "blocked" ||
      (seen.left && reported === "unknown"))
  )
    return "idle";
  return reported;
}

/**
 * Whether a terminal's foreground leader is a shell or interpreter that may
 * run an agent in its group, out of core's sight: World then reads the
 * group on the host, and again while it leads.
 */
export function coreHidesAgent(record: CoreMirrorTerminal): boolean {
  const foreground = object(record.foreground);
  return Boolean(
    foreground &&
      mayWrapHarness(foreground, record.pid) &&
      !coreDeskProcess(record).running,
  );
}

type Placement =
  | {
      kind: "app";
      space: CoreAppSpace;
      tab: CoreAppTab;
      /** The tab's place in its space (0-based): an unnamed tab's name. */
      ordinal: number;
    }
  | { kind: "folder"; path: string }
  | { kind: "unplaced" };

type Membership = ReadonlyMap<
  string,
  { space: CoreAppSpace; tab: CoreAppTab; ordinal: number }
>;

/** Each local terminal's place in Herdr's app layout: its first tab there. */
function membershipOf(app: CoreAppLayout | null): Membership {
  const member = new Map<
    string,
    { space: CoreAppSpace; tab: CoreAppTab; ordinal: number }
  >();
  for (const space of app?.spaces ?? [])
    space.tabs.forEach((tab, ordinal) => {
      for (const address of tab.terminals)
        if (!member.has(address)) member.set(address, { space, tab, ordinal });
    });
  return member;
}

/**
 * Where a terminal shows: its tab in Herdr's shared app layout, else the
 * room of its working folder, else the core's unnamed room. Labels, the
 * `where` caption, World's legacy layout and parentage never place one.
 */
function placementOf(
  record: CoreMirrorTerminal,
  membership: Membership,
): Placement {
  const member = membership.get(record.address);
  if (member) return { kind: "app", ...member };
  const path = coreFolderPath(record.cwd);
  return path ? { kind: "folder", path } : { kind: "unplaced" };
}

/**
 * An absolute folder on the core's host, which need not share World's OS.
 * Preserve its native spelling; remove trailing separators except at a root.
 */
export function coreFolderPath(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length > 4096 ||
    !isAbsoluteCoreFolder(value)
  )
    return null;
  if (/^[A-Za-z]:[\\/]/.test(value)) {
    const path = value.replace(/[\\/]+$/, "");
    return path.length === 2 ? value.slice(0, 3) : path;
  }
  if (value.startsWith("\\\\")) return value.replace(/[\\/]+$/, "");
  return value.replace(/\/+$/, "") || "/";
}

/** A space ID the app chose that every World consumer accepts as is. */
const PLAIN_SPACE_ID = /^[A-Za-z0-9._-]{1,64}$/;

/** A short stable digest: room IDs stay bounded and native-ID safe. */
function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

/**
 * The workspace ID of a space of Herdr's shared layout. An ID outside the
 * native-ID characters or bounds is digested (`h:` can't be a plain ID).
 */
function coreSpaceWorkspaceId(id: string): string {
  return SPACE_PREFIX + (PLAIN_SPACE_ID.test(id) ? id : `h:${digest(id)}`);
}

/**
 * The workspace ID of the room grouping one working folder's terminals: a
 * digest of the folder, since a path holds characters and lengths that
 * World's native-ID checks refuse. The folder itself is the row's `cwd`.
 */
export function coreFolderWorkspaceId(path: string): string {
  return FOLDER_PREFIX + digest(coreFolderPath(path) ?? path);
}

function addressOrder(a: string, b: string) {
  return Number(a.slice(1)) - Number(b.slice(1));
}

/** The workspace and tab a placement shows in. */
function placeIds(place: Placement): { workspaceId: string; tabId: string } {
  const workspaceId =
    place.kind === "app"
      ? coreSpaceWorkspaceId(place.space.id)
      : place.kind === "folder"
        ? coreFolderWorkspaceId(place.path)
        : CORE_UNPLACED_WORKSPACE;
  return {
    workspaceId,
    tabId: `${workspaceId}${TAB_SUFFIX}${place.kind === "app" ? place.tab.id : DEFAULT_TAB}`,
  };
}

/** Local live terminals that are desks (World's float shells are not). */
function deskTerminals(terminals: readonly CoreMirrorTerminal[]) {
  return terminals.filter(
    (record) =>
      !record.remote &&
      record.state === "live" &&
      record.labels?.[CORE_FLOAT_LABEL] === undefined,
  );
}

/**
 * The room (World workspace) a live local terminal sits in, as the read model
 * places it, or null when it is not one of its rows.
 */
export function coreRoomOf(
  terminals: readonly CoreMirrorTerminal[],
  address: string,
  app: CoreAppLayout | null = null,
): string | null {
  const record = deskTerminals(terminals).find(
    (candidate) => candidate.address === address,
  );
  if (!record) return null;
  return placeIds(placementOf(record, membershipOf(app))).workspaceId;
}

/** Where a terminal core just started shows, before any document names it. */
export function corePlaceOfRecord(
  record: { address: string; cwd?: unknown },
  app: CoreAppLayout | null,
): { workspaceId: string; tabId: string } {
  return placeIds(placementOf(record as CoreMirrorTerminal, membershipOf(app)));
}

/**
 * A worktree room's folder, in the TUI's workspace shape: Files, Git,
 * hooks and Ranger read a room's checkout from `worktree`, as they read a
 * Herdr workspace's.
 */
export function coreCheckoutFields(
  checkout: CoreRoomCheckout | undefined,
): Pick<WorkspaceRow, "cwd" | "worktree"> {
  if (!checkout) return {};
  const repoName = checkout.source.replace(/\/+$/, "").split("/").pop() || "";
  return {
    cwd: checkout.path,
    worktree: {
      checkout_path: checkout.path,
      repo_root: checkout.source,
      ...(repoName ? { repo_name: repoName } : {}),
      ...(checkout.branch ? { branch: checkout.branch } : {}),
      // The repository's own checkout opened as a room is not a linked one.
      is_linked_worktree: checkout.path !== checkout.source,
    },
  };
}

export type CoreTopology = {
  workspaces: WorkspaceRow[];
  tabs: RuntimeRow[];
  panes: TerminalRow[];
  agents: RuntimeRow[];
};

/** What a read-model workspace ID names on a core. */
export type CoreRoomKind =
  /** The core's room for terminals with no folder (and its empty start room). */
  | { kind: "main" }
  /** A space of Herdr's shared app layout (as last read). */
  | { kind: "app"; space: CoreAppSpace }
  /**
   * One working folder's room; `rooms` are World's legacy rooms (M1) for
   * that folder, which carry a worktree's checkout.
   */
  | { kind: "folder"; path: string; rooms: CoreTopologyRoom[] };

/**
 * The room a read-model workspace ID names, if it is one of this core's:
 * a space of the layout last read, else a folder World opened a room for or
 * a local terminal works in.
 */
export function coreRoomOfWorkspace(
  world: CoreTopologyDocument | null,
  app: CoreAppLayout | null,
  workspaceId: string,
  terminals: readonly CoreMirrorTerminal[],
): CoreRoomKind | null {
  if (workspaceId === CORE_UNPLACED_WORKSPACE) return { kind: "main" };
  if (workspaceId.startsWith(SPACE_PREFIX)) {
    const space = app?.spaces.find(
      (each) => coreSpaceWorkspaceId(each.id) === workspaceId,
    );
    return space ? { kind: "app", space } : null;
  }
  if (!workspaceId.startsWith(FOLDER_PREFIX)) return null;
  const rooms = world?.rooms ?? [];
  const folders = [
    ...rooms.map(legacyFolder),
    ...terminals.map((record) =>
      record.remote ? null : coreFolderPath(record.cwd),
    ),
  ];
  const path = folders.find(
    (each) => each !== null && coreFolderWorkspaceId(each) === workspaceId,
  );
  if (!path) return null;
  return {
    kind: "folder",
    path,
    rooms: rooms.filter((room) => legacyFolder(room) === path),
  };
}

/** The folder a legacy room (M1) stands for: its checkout, else its folder. */
function legacyFolder(room: CoreTopologyRoom): string | null {
  return coreFolderPath(room.checkout?.path ?? room.folder);
}

/** Why World cannot rename or close a room now (shown on its controls). */
export const CORE_ROOM_REFUSALS = {
  space:
    "This room is a space in Herdr's shared layout. World can't edit that layout yet: rename or close it in the Herdr app, and World follows.",
  folder:
    "This room is named after the folder its agents work in. Naming rooms needs edits to Herdr's shared layout, which World can't make yet.",
  unavailable:
    "Herdr's shared layout can't be read right now, so this space can't be changed from World.",
} as const;

export type CoreTopologyOptions = {
  firstSight?: Pick<CoreFirstSight, "turn">;
  /** World's legacy layout of this core (M1): worktree checkouts only. */
  world?: CoreTopologyDocument | null;
  /** Herdr's shared app layout (`herdr-app`) as last read, or null. */
  app?: CoreAppLayout | null;
  /** The layout can't be read now: what is shown is the last one read. */
  appUnavailable?: boolean;
  coreId?: string;
  occupancy?(address: string): number | null;
  now?: number;
  /** The host's read of a foreground group, for a core on this machine. */
  foregroundGroup?: ForegroundGroupReader;
  /** World's memory of each desk's agent process, kept by the runtime. */
  desks?: CoreDeskMemory;
  /** World's derived names for unnamed spaces, kept by the runtime. */
  roomNames?: CoreRoomNames;
};

export function coreTopology(
  terminals: readonly CoreMirrorTerminal[],
  name: string,
  options: CoreTopologyOptions | Pick<CoreFirstSight, "turn"> = {},
): CoreTopology {
  // The empty start room is named after its core: never an empty name.
  const coreName = name.trim() || "herdr-core";
  const {
    firstSight = { turn: () => null },
    world = null,
    app = null,
    appUnavailable = false,
    coreId = world?.core_id ?? "",
    now = Date.now(),
    occupancy,
    foregroundGroup,
    desks,
    roomNames,
  }: CoreTopologyOptions = "turn" in options
    ? { firstSight: options }
    : options;
  const local = deskTerminals(terminals).sort((a, b) =>
    addressOrder(a.address, b.address),
  );
  const byAddress = new Map(local.map((record) => [record.address, record]));
  desks?.retain(new Set(byAddress.keys()));
  const membership = membershipOf(app);
  const workspaces = new Map<string, WorkspaceRow>();
  const tabs = new Map<string, RuntimeRow>();
  // Rooms with no name of their own, and the evidence World names them by.
  const unnamed = new Set<string>();
  const evidence = new Map<string, SpaceEvidence>();
  const spaceRefusal = appUnavailable
    ? CORE_ROOM_REFUSALS.unavailable
    : CORE_ROOM_REFUSALS.space;
  // Herdr's spaces lead, in the app's order, even when empty.
  for (const space of app?.spaces ?? []) {
    const id = coreSpaceWorkspaceId(space.id);
    const explicit = text(space.name);
    workspaces.set(id, {
      workspace_id: id,
      label: explicit ?? CORE_UNNAMED_SPACE,
      focused: false,
      ...(coreFolderPath(space.folder) ? { cwd: space.folder } : {}),
      rename_refusal: spaceRefusal,
      close_refusal: spaceRefusal,
    });
    // Seed tabs in document order before counting live local panes. Empty
    // and linked-only tabs remain visible without gaining terminal authority.
    for (const [ordinal, tab] of space.tabs.entries()) {
      const tabId = `${id}${TAB_SUFFIX}${tab.id}`;
      tabs.set(tabId, {
        tab_id: tabId,
        workspace_id: id,
        label: text(tab.name) ?? String(ordinal + 1),
        focused: false,
        pane_count: 0,
      });
    }
    if (explicit) continue;
    unnamed.add(id);
    // Its first terminal's folder, else its own, else a tab's name.
    const first = space.tabs
      .flatMap((tab) => tab.terminals)
      .map((address) => byAddress.get(address))
      .find(Boolean);
    const facts: SpaceEvidence = {
      folder:
        folderName(text(first?.cwd, 4096)) ??
        folderName(text(space.folder, 4096)),
      tab: space.tabs.map((tab) => text(tab.name)).find(Boolean) ?? null,
      agent: null,
    };
    if (facts.folder || facts.tab) evidence.set(id, facts);
  }
  // A folder room is named by its folder: World's legacy worktree rooms
  // keep their checkout's facts there, even while empty.
  const folderRoom = (path: string, room?: CoreTopologyRoom) => {
    const id = coreFolderWorkspaceId(path);
    const known = workspaces.get(id);
    if (known) {
      if (room?.checkout && !known.worktree)
        Object.assign(known, coreCheckoutFields(room.checkout));
      return;
    }
    workspaces.set(id, {
      workspace_id: id,
      label: folderName(path) ?? path,
      focused: false,
      cwd: path,
      ...(room?.checkout ? coreCheckoutFields(room.checkout) : {}),
      rename_refusal: CORE_ROOM_REFUSALS.folder,
    });
    const folder = folderName(path);
    if (folder) {
      unnamed.add(id);
      evidence.set(id, { folder, tab: null, agent: null });
    }
  };
  for (const room of world?.rooms ?? []) {
    const path = legacyFolder(room);
    if (path) folderRoom(path, room);
  }
  const panes: TerminalRow[] = [];
  const agents: RuntimeRow[] = [];
  for (const record of local) {
    const place = placementOf(record, membership);
    const { workspaceId, tabId } = placeIds(place);
    if (place.kind === "folder") folderRoom(place.path);
    else if (place.kind === "unplaced" && !workspaces.has(workspaceId))
      workspaces.set(workspaceId, {
        workspace_id: workspaceId,
        // No folder to name it by: the core's own room, as when empty.
        label: coreName,
        focused: false,
        rename_refusal: CORE_ROOM_REFUSALS.folder,
      });
    // Herdr's tab rows count their panes; Town hands over only a lone one.
    const tab = tabs.get(tabId);
    if (tab) tab.pane_count = Number(tab.pane_count) + 1;
    else
      tabs.set(tabId, {
        tab_id: tabId,
        workspace_id: workspaceId,
        // An app tab's name, else its place in its space, as the app shows
        // it; a folder room's desk takes the room's name (below).
        label:
          place.kind === "app"
            ? (text(place.tab.name) ?? String(place.ordinal + 1))
            : "",
        focused: false,
        pane_count: 1,
      });
    const report = coreStatusReport(record);
    const foreground = object(record.foreground);
    const group =
      foregroundGroup && typeof foreground?.pid === "number"
        ? foregroundGroup(
            foreground.pid,
            Array.isArray(foreground.argv) &&
              typeof foreground.argv[0] === "string"
              ? foreground.argv[0]
              : undefined,
          )
        : null;
    const read = coreDeskProcess(record, group);
    const seen = desks?.observe(record, read) ?? NOTHING_SEEN;
    const desk = coreDeskHeld(read, seen);
    const harness = coreHarness(record, group, seen);
    const cwd = text(record.cwd, 4096);
    const foregroundCwd = text(foreground?.cwd, 4096);
    // An unnamed space with no folder evidence yet: its oldest agent.
    if (unnamed.has(workspaceId) && !evidence.has(workspaceId) && harness)
      evidence.set(workspaceId, {
        folder: null,
        tab: null,
        agent: text(record.name, 64) ?? harness,
      });
    // Spawn stamps (M7): core's own parent for a child it started, else
    // World's display stamp. Both are display relations.
    const parent =
      typeof record.parent === "string" && byAddress.has(record.parent)
        ? record.parent
        : coreSpawnedBy(record);
    const summary = coreId ? coreSummaryOf(coreId, record, now) : null;
    // The terminal's own name in core ("build shell"): World's views label a
    // plain terminal with it (#1390); an agent's name comes with its row below.
    const name = text(record.name, 64);
    const pane: TerminalRow = {
      pane_id: record.address,
      terminal_id: record.address,
      workspace_id: workspaceId,
      tab_id: tabId,
      focused: false,
      runtime: "herdr-core",
      ...(name ? { label: name } : {}),
      ...(cwd ? { cwd } : {}),
      ...(foregroundCwd ? { foreground_cwd: foregroundCwd } : {}),
      ...(parent && parent !== record.address
        ? {
            tokens: {
              [SPAWNED_BY_TOKEN]: parent,
              [SPAWNED_BY_TERMINAL_TOKEN]: parent,
            },
          }
        : {}),
      agent_status: harness
        ? coreDeskStatus(record, desk, firstSight.turn(record.address), seen)
        : "unknown",
    };
    // The program at this address, as a verified core caller's asks name it
    // (ask-caller.ts): Town puts a question on the desk of that program only.
    const occupant = coreId
      ? coreOccupantFingerprint(
          coreId,
          record,
          occupancy?.(record.address) ?? 1,
        )
      : null;
    if (occupant) pane.core_occupant_fingerprint = occupant;
    panes.push(pane);
    if (!harness) continue;
    pane.agent = harness;
    // The program a person addresses when they reply (delivery.ts): World
    // sends only while this still names what runs there.
    const recipient = coreId
      ? coreRecipientToken(
          coreId,
          record,
          "occupancy" in options ? options.occupancy?.(record.address) : null,
        )
      : null;
    if (recipient) pane.core_recipient = recipient;
    if (summary) pane.task_summary = summary.text;
    // The program's own words for why it waits: Needs you shows them.
    if (report?.word === "blocked" && report.kind)
      pane.blocked_kind = report.kind;
    if (report?.message) pane.status_message = report.message;
    // What a World view needs to share seen and favourite with Herdr's apps.
    if (report) {
      pane.turn = coreTurn(record);
      const seen = sharedSeen(record);
      if (seen !== null) pane.seen_turn = seen;
    }
    if (isFavourite(record)) pane.favourite = true;
    const title = text(record.title);
    agents.push({
      pane_id: record.address,
      terminal_id: record.address,
      agent: harness,
      ...(name ? { name } : {}),
      ...(title ? { terminal_title: title } : {}),
      agent_status: pane.agent_status,
    });
  }
  (roomNames ?? new CoreRoomNames()).name(
    coreId,
    workspaces,
    unnamed,
    evidence,
  );
  // A folder room's one desk reads as its room.
  for (const tab of tabs.values())
    if (tab.label === "")
      tab.label = String(workspaces.get(String(tab.workspace_id))?.label ?? "");
  // A core always offers a room to start in: with nothing else, an empty
  // one named after the core, so a new agent can start in core on first sight.
  if (workspaces.size === 0)
    workspaces.set(CORE_UNPLACED_WORKSPACE, {
      workspace_id: CORE_UNPLACED_WORKSPACE,
      label: coreName,
      focused: false,
    });
  return {
    workspaces: [...workspaces.values()],
    tabs: [...tabs.values()],
    panes,
    agents,
  };
}

type SpaceEvidence = {
  folder: string | null;
  tab: string | null;
  agent: string | null;
};

/** A folder's last path segment, or null for a root or an empty path. */
function folderName(path: string | null): string | null {
  if (!path) return null;
  return text(
    path
      .replace(/[\\/]+$/, "")
      .split(/[\\/]/)
      .pop(),
  );
}

type DerivedFrom = "folder" | "tab" | "agent";

/**
 * World's display names for the app spaces core gives no name (#1103) and
 * for folder rooms, kept for one core while each room lasts, so a name holds
 * as agents come and go, in its room or another.
 *
 * - A room is named once: an app space from its first terminal's folder,
 *   else its own folder, else a tab's name, else its oldest agent; a folder
 *   room from its folder. With no evidence yet it stays `Herdr space` and is
 *   named when evidence comes.
 * - A name already taken in this core gets a number (`api`, `api 2`), in
 *   room order, so plates stay distinct. A space keeps its number when
 *   another room leaves; it is named again only when a room's own name
 *   comes to read the same.
 * - A space that is gone, or now has a name of its own, is forgotten.
 *
 * Display only: the row says where its name came from (`label_derived_from`)
 * and core's space stays unnamed and the app's.
 */
export class CoreRoomNames {
  private readonly names = new Map<
    string,
    { label: string; from: DerivedFrom }
  >();
  private coreId: string | null = null;

  name(
    coreId: string,
    workspaces: ReadonlyMap<string, WorkspaceRow>,
    unnamed: ReadonlySet<string>,
    evidence: ReadonlyMap<string, SpaceEvidence>,
  ): void {
    // Another core (or a restarted one) has spaces of its own.
    if (coreId !== this.coreId) this.names.clear();
    this.coreId = coreId;
    for (const id of this.names.keys())
      if (!unnamed.has(id) || !workspaces.has(id)) this.names.delete(id);
    const key = (label: string) => label.toLocaleLowerCase();
    const taken = new Set<string>();
    for (const [id, row] of workspaces)
      if (!unnamed.has(id) && typeof row.label === "string")
        taken.add(key(row.label));
    // Names already given hold first, unless a room's own name now reads
    // the same.
    for (const [id, name] of this.names)
      if (taken.has(key(name.label))) this.names.delete(id);
      else taken.add(key(name.label));
    for (const [id, row] of workspaces) {
      if (!unnamed.has(id)) continue;
      let name = this.names.get(id);
      if (!name) {
        const seen = evidence.get(id);
        const from: DerivedFrom | null = seen?.folder
          ? "folder"
          : seen?.tab
            ? "tab"
            : seen?.agent
              ? "agent"
              : null;
        if (!from || !seen) continue;
        const base = seen[from]!;
        let label = base;
        for (let n = 2; taken.has(key(label)); n += 1) label = `${base} ${n}`;
        taken.add(key(label));
        name = { label, from };
        this.names.set(id, name);
      }
      row.label = name.label;
      row.label_derived_from = name.from;
    }
  }
}

/** When the next shown summary expires: the read model changes then. */
export function nextCoreSummaryExpiry(
  coreId: string,
  terminals: readonly CoreMirrorTerminal[],
  now: number,
): number | null {
  let next: number | null = null;
  for (const record of terminals) {
    if (record.remote || record.state !== "live") continue;
    const summary = coreSummaryOf(coreId, record, now);
    if (summary && (next === null || summary.expiresMs < next))
      next = summary.expiresMs;
  }
  return next;
}

export type CoreReadModelSource = {
  readonly mirror: CoreMirror;
  readonly actionable: boolean;
  coreName(): string;
  firstSight?: Pick<CoreFirstSight, "turn">;
  /** World's own layout of this core and the core's ID, when known. */
  world?(): CoreTopologyDocument | null;
  /** Herdr's shared app layout to show, and whether it is unreadable now. */
  app?(): CoreAppLayout | null;
  appUnavailable?(): boolean;
  coreId?(): string | null;
  now?(): number;
  foregroundGroup?: ForegroundGroupReader;
  desks?: CoreDeskMemory;
  roomNames?: CoreRoomNames;
};

/**
 * World's rows for one core, only while its observation is current. A
 * retired or unbaselined mirror refuses: World then shows the last
 * observation as stale and never as current (the model's `ready`).
 */
export function coreReadModel(source: CoreReadModelSource): CoreTopology {
  if (!source.actionable)
    throw new CoreUnavailableError("herdr-core observation is not current");
  return coreTopology(source.mirror.terminals(), source.coreName(), {
    firstSight: source.firstSight,
    world: source.world?.() ?? null,
    app: source.app?.() ?? null,
    appUnavailable: source.appUnavailable?.() ?? false,
    coreId: source.coreId?.() ?? undefined,
    now: source.now?.(),
    occupancy: (address) => source.mirror.occupancy(address),
    foregroundGroup: source.foregroundGroup,
    desks: source.desks,
    roomNames: source.roomNames,
  });
}

/** The TUI runtime's list operations, answered by `coreReadModel`. */
export function coreRuntimeReader(source: CoreReadModelSource): RuntimeReader {
  // World reads the four lists together, synchronously: one cut serves all.
  let cut: CoreTopology | null = null;
  const read = () => {
    if (!cut) {
      cut = coreReadModel(source);
      queueMicrotask(() => {
        cut = null;
      });
    }
    return cut;
  };
  return {
    listWorkspaces: async () => ({ workspaces: read().workspaces }),
    listTabs: async () => ({ tabs: read().tabs }),
    listTerminals: async () => ({ panes: read().panes }),
    listAgents: async () => ({ agents: read().agents }),
  };
}
