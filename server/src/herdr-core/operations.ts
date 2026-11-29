import { deliverLaunchBrief } from "./launch-brief";
import { coreShellArgv } from "./shell";
import { randomBytes, randomUUID } from "node:crypto";
import { agentNameFor, AGENT_KIND } from "../../../shared/agentProfile";
import type { ReadyRuntimeLease } from "../connections/manager";
import {
  type CoreRoomCheckout,
  type CoreTopologyDocument,
  type CoreTopologyRoom,
  type CoreTopologyPort,
  CORE_TOPOLOGY_LIMITS,
} from "./layout";
import {
  CoreRpcError,
  type CoreTerminalRecord,
  CoreUnsupportedError,
  CoreWriteUncertainError,
  type CoreWriteMethod,
} from "./client";
import { CoreFenceError, CoreOperationFence } from "./fence";
import {
  type CoreKillConfirmation,
  type CoreKillEntry,
  type CoreKillPlan,
  coreEndedKeys,
  coreKillPlan,
  coreKillRefusal,
  coreKillUnconfirmed,
} from "./kill-plan";
import { CORE_SPAWNED_BY_LABEL, CORE_UNNAMED_SPACE_LABEL } from "./labels";
import type { CoreMirrorTerminal } from "./mirror";
import type { CoreConnectionRuntime } from "./runtime";
import {
  CORE_ROOM_REFUSALS,
  CORE_UNNAMED_SPACE,
  type CoreRoomKind,
  coreFolderPath,
  coreFolderWorkspaceId,
  coreHarness,
  corePlaceOfRecord,
  coreRoomOfWorkspace,
} from "./topology";

type Lease = ReadyRuntimeLease<CoreConnectionRuntime>;

/** A refusal that sent nothing to core; its message is for the person. */
export class CoreOperationRefused extends Error {
  constructor(
    message: string,
    /** The kill as it stands now, when a confirmation fell out of date. */
    readonly plan?: CoreKillPlanView,
  ) {
    super(message);
    this.name = "CoreOperationRefused";
  }
}

function admit(lease: Lease, method: CoreWriteMethod, address?: string) {
  if (!lease.runtime.offers(method))
    throw new CoreOperationRefused(
      `This host's herdr-core does not offer ${method}.`,
    );
  try {
    return CoreOperationFence.admit(lease, address);
  } catch (error) {
    if (error instanceof CoreFenceError)
      throw new CoreOperationRefused(
        address && error.reason === "occupant-gone"
          ? "It has already ended."
          : "The host's herdr-core is not connected right now.",
      );
    throw error;
  }
}

function coreIdOf(lease: Lease): string {
  const coreId = lease.runtime.core.epoch?.coreId;
  if (!coreId)
    throw new CoreOperationRefused(
      "The host's herdr-core is not connected right now.",
    );
  return coreId;
}

/** The mirror's occupancy token: a kill confirmation names this incarnation. */
function occupancyOf(lease: Lease) {
  const mirror = lease.runtime.core.mirror;
  return (address: string) => mirror.occupancy(address);
}

/** A short ID World gives its rooms and tabs (also their app-space IDs). */
function newCoreLayoutId(prefix: "r" | "b"): string {
  return `${prefix}${randomBytes(6).toString("hex")}`;
}

/** Drops terminals core no longer runs, and tabs left with none. */
function pruned(
  doc: CoreTopologyDocument,
  live: ReadonlySet<string>,
): CoreTopologyDocument {
  return {
    ...doc,
    rooms: doc.rooms
      .map((room) => ({
        ...room,
        tabs: room.tabs
          .map((tab) => ({
            ...tab,
            terminals: tab.terminals.filter((a) => live.has(a)),
          }))
          .filter((tab) => tab.terminals.length > 0),
      }))
      // A room standing for an app space exists only while World keeps
      // terminals there; World's own rooms stay, even empty.
      .filter((room) => !room.app_space || room.tabs.length > 0),
  };
}

function liveLocal(lease: Lease): Set<string> {
  return new Set(
    lease.runtime.core.mirror
      .terminals()
      .filter((t) => !t.remote && t.state === "live")
      .map((t) => t.address),
  );
}

// --- Launch (M2, M3) ---------------------------------------------------------

/**
 * How a harness takes its first message on its command line, when it
 * documents one: the program receives it at start, so no input is typed
 * into a terminal that might by then hold something else. Others start
 * without it (the delivery item sends messages through core).
 */
const PROMPT_ARGUMENT: Record<string, (text: string) => string[]> = {
  claude: (text) => [text.startsWith("-") ? ` ${text}` : text],
  codex: (text) => [text.startsWith("-") ? ` ${text}` : text],
};

/**
 * Harnesses that start a new conversation under an ID the caller chooses
 * (Claude Code and pi: `--session-id`, a UUID), so Chat reads it from the
 * first message without a session report from core. Never added when the
 * arguments already choose a session: both refuse the combination. Core
 * never re-runs a kept program (`--keep` replaces it with a shell), so the
 * ID is never reused.
 */
const SESSION_ARGUMENT: Record<string, (id: string) => string[]> = {
  claude: (id) => ["--session-id", id],
  pi: (id) => ["--session-id", id],
};
const CHOOSES_SESSION =
  /^(?:-[cr]|--(?:continue|resume|session|session-id|fork|fork-session|no-session|from-pr))(?:=|$)/;

export type CoreLaunchRequest = {
  /** The read-model room (`workspace_id`) to start it in. */
  workspaceId: string;
  /** Agent CLI starts must carry their task at launch, with no later input. */
  taskAtLaunch?: boolean;
  agentName?: string;
  beforeSend?: () => void;
  /** A harness kind, or null for the host's plain shell. */
  kind: string | null;
  label: string;
  /** Native arguments after the executable, given the agent's name. */
  args?: string[] | ((agentName: string) => string[]);
  text: string;
  /** The terminal whose agent asked for this one: a display stamp only. */
  spawnedBy?: string;
  /** The folder to start in, instead of the room's (an agent move's own). */
  cwd?: string;
};

export type CoreLaunchOutcome =
  | {
      status: "sent" | "started" | "uncertain";
      runtime: "herdr-core";
      workspace_id: string;
      tab_id: string;
      pane_id: string;
      terminal_id: string;
      agent_name?: string;
      /** Shown placed in Herdr's apps (agents), and kept running by them. */
      placed: boolean;
      message?: string;
    }
  | {
      status: "uncertain" | "failed";
      runtime: "herdr-core";
      message: string;
    };

export type CoreLaunchDeps = {
  topology: CoreTopologyPort;
  /** The absolute executable for a harness on the core's host. */
  resolveExecutable(kind: string): Promise<string>;
};

/** The folder a new terminal in a room starts in, like a new TUI tab's. */
function folderOf(lease: Lease, room: CoreRoomKind): string | undefined {
  if (room.kind === "folder") return room.path;
  if (room.kind === "main") return undefined;
  // An app space: the folder of a terminal already there, else its own.
  for (const tab of room.space.tabs)
    for (const address of tab.terminals) {
      const record = lease.runtime.core.mirror.terminal(address);
      const foreground = record?.foreground as { cwd?: unknown } | undefined;
      const cwd =
        coreFolderPath(foreground?.cwd) ?? coreFolderPath(record?.cwd);
      if (cwd) return cwd;
    }
  return coreFolderPath(room.space.folder) ?? undefined;
}

/**
 * The room's name for a launched terminal's caption (the app's for its
 * spaces). A room with no name of its own (shown as `Herdr space` or a name
 * World derived, display only) gets World's placeholder, marked so it never
 * names the space.
 */
async function roomCaptionOf(
  lease: Lease,
  workspaceId: string,
): Promise<{ label: string; placeholder: boolean }> {
  const { workspaces } = await lease.runtime.operations.listWorkspaces();
  const room = (
    workspaces as Array<{
      workspace_id: string;
      label?: unknown;
      label_derived_from?: unknown;
    }>
  ).find((w) => w.workspace_id === workspaceId);
  if (room?.label_derived_from || room?.label === CORE_UNNAMED_SPACE)
    return { label: CORE_UNNAMED_SPACE, placeholder: true };
  return {
    label: typeof room?.label === "string" && room.label ? room.label : "World",
    placeholder: false,
  };
}

/**
 * Starts an agent (placed in Herdr's apps, kept running) or a plain shell
 * (unplaced) in core, and records it in World's layout of that core.
 *
 * The run carries no `caller`, no parent and no notes; `keep` is explicit.
 * The executable is absolute, so no core template of the same name can
 * shadow it. A lost reply is uncertain and is never retried: the program
 * may be running. A name another terminal took meanwhile is refused by
 * core with nothing started, so the next free name is tried.
 */
export async function launchCore(
  lease: Lease,
  request: CoreLaunchRequest,
  deps: CoreLaunchDeps,
): Promise<CoreLaunchOutcome> {
  const runtime = "herdr-core" as const;
  const kind = request.kind;
  if (request.taskAtLaunch && (!kind || !PROMPT_ARGUMENT[kind]))
    return {
      status: "failed",
      runtime,
      message: "This harness cannot receive a task at launch.",
    };
  if (kind !== null && !AGENT_KIND.test(kind))
    return { status: "failed", runtime, message: "Unknown agent kind." };
  let fence: CoreOperationFence<CoreConnectionRuntime>;
  try {
    fence = admit(lease, "terminal.run");
  } catch (error) {
    return { status: "failed", runtime, message: (error as Error).message };
  }
  const coreId = coreIdOf(lease);
  const doc = deps.topology.get(coreId);
  const room = coreRoomOfWorkspace(
    doc,
    lease.runtime.appLayout.layout,
    request.workspaceId,
    lease.runtime.core.mirror.terminals(),
  );
  if (!room)
    return {
      status: "failed",
      runtime,
      message: "That room no longer exists.",
    };
  const label = request.label.trim().slice(0, CORE_TOPOLOGY_LIMITS.label);
  const tabId = newCoreLayoutId("b");
  const placed = kind !== null;
  const spawnedBy =
    request.spawnedBy && liveLocal(lease).has(request.spawnedBy)
      ? request.spawnedBy
      : undefined;
  const tabLabel = label || (kind ?? "Shell");
  // Into an app space: the app's adoption hints and an output caption.
  // Neither places anything; the shared document does, once the app adopts
  // the terminal (World can't write that document yet).
  const caption =
    placed && room.kind === "app"
      ? await roomCaptionOf(lease, request.workspaceId)
      : null;
  const labels: Record<string, string> = {
    // A terminal a client starts has seen nothing yet (labels.md).
    ...(placed ? { "herdr.seen": "0" } : {}),
    ...(caption && room.kind === "app"
      ? {
          "herdr.space": room.space.id,
          "herdr.tab": `world-${tabId}`,
          // The app's caption: the IDs above are not names a person reads.
          where: `${caption.label} / ${tabLabel}`.slice(
            0,
            2 * CORE_TOPOLOGY_LIMITS.label + 3,
          ),
          ...(caption.placeholder ? { [CORE_UNNAMED_SPACE_LABEL]: "1" } : {}),
        }
      : {}),
    ...(spawnedBy ? { [CORE_SPAWNED_BY_LABEL]: spawnedBy } : {}),
  };
  const text = request.text.trim();
  const promptArgument = kind ? PROMPT_ARGUMENT[kind] : undefined;
  const sessionArgument = kind ? SESSION_ARGUMENT[kind] : undefined;
  const sessionId = randomUUID();
  let executable: string | null = null;
  if (kind) {
    try {
      executable = await deps.resolveExecutable(kind);
    } catch (error) {
      return {
        status: "failed",
        runtime,
        message: `${kind} is not installed where this herdr-core runs: ${(error as Error).message}`,
      };
    }
  }
  const cwd = request.cwd ?? folderOf(lease, room);
  const taken = new Set(
    lease.runtime.core.mirror
      .terminals()
      .filter((t) => !t.remote && t.state === "live")
      .map((t) => (typeof t.name === "string" ? t.name : ""))
      .filter(Boolean),
  );
  let name =
    request.agentName ??
    (kind ? agentNameFor(label || kind, taken) : undefined);
  let record: CoreTerminalRecord | null = null;
  for (
    let attempt = 0;
    attempt < (request.taskAtLaunch ? 1 : 8) && !record;
    attempt += 1
  ) {
    const args =
      typeof request.args === "function"
        ? request.args(name ?? "")
        : (request.args ?? []);
    try {
      request.beforeSend?.();
      record = await lease.runtime.run(fence, {
        argv: executable
          ? coreShellArgv([
              executable,
              ...args,
              ...(sessionArgument &&
              !args.some((arg) => CHOOSES_SESSION.test(arg))
                ? sessionArgument(sessionId)
                : []),
              ...(text && promptArgument ? promptArgument(text) : []),
            ])
          : [],
        ...(cwd ? { cwd } : {}),
        labels,
        keep: placed,
        ...(name ? { name } : {}),
      });
    } catch (error) {
      if (error instanceof CoreFenceError)
        return {
          status: "failed",
          runtime,
          message:
            "The host's herdr-core changed before the agent was started; nothing was started.",
        };
      if (error instanceof CoreWriteUncertainError)
        return {
          status: "uncertain",
          runtime,
          message:
            "herdr-core did not answer: the agent may have started. Check the room before trying again.",
        };
      if (error instanceof CoreUnsupportedError)
        return { status: "failed", runtime, message: error.message };
      // core: `name_taken`, "a live terminal is already named …".
      if (
        error instanceof CoreRpcError &&
        name &&
        error.kind === "name_taken" &&
        !request.taskAtLaunch
      ) {
        taken.add(name);
        name = agentNameFor(label || kind || "agent", taken);
        continue;
      }
      return {
        status: "failed",
        runtime,
        message: `herdr-core did not start it: ${(error as Error).message}`,
      };
    }
  }
  if (!record || typeof record.address !== "string")
    return {
      status: "failed",
      runtime,
      message: "herdr-core did not confirm the new terminal.",
    };
  const address = record.address;
  // Where it shows now: its folder's room until Herdr's app places it.
  const place = corePlaceOfRecord(
    { address, cwd: record.cwd ?? cwd },
    lease.runtime.appLayout.layout,
  );
  lease.runtime.layoutChanged();
  const notPlaced =
    room.kind === "app" && place.workspaceId !== request.workspaceId
      ? `World can't add it to Herdr's shared layout yet: it shows in its folder's room until the Herdr app places it.`
      : null;
  const delivery =
    text && kind && !promptArgument
      ? await deliverLaunchBrief(lease, record, text)
      : null;
  return {
    status:
      delivery?.status === "uncertain"
        ? "uncertain"
        : text && (promptArgument || delivery?.status === "sent")
          ? "sent"
          : "started",
    runtime,
    workspace_id: place.workspaceId,
    tab_id: place.tabId,
    pane_id: address,
    terminal_id: address,
    ...(name ? { agent_name: name } : {}),
    placed,
    ...(delivery && delivery.status !== "sent"
      ? {
          message: [
            delivery.status === "uncertain"
              ? `Started, but delivery of the brief is uncertain. ${delivery.message}`
              : delivery.message,
            notPlaced,
          ]
            .filter(Boolean)
            .join(" "),
        }
      : notPlaced
        ? { message: notPlaced }
        : {}),
  };
}

// --- Kills (M7) --------------------------------------------------------------

export type CoreKillPlanEntryView = CoreKillEntry & {
  /** What a person recognises it by: its tab, name or program. */
  label: string;
  /** The room it shows in, when World shows it. */
  room?: string;
};
export type CoreKillPlanView = {
  core_id: string;
  roots: CoreKillPlanEntryView[];
  descendants: CoreKillPlanEntryView[];
};

function describe(
  plan: CoreKillPlan,
  terminals: readonly CoreMirrorTerminal[],
  rooms: (address: string) => { room: string; tab: string } | null,
): CoreKillPlanView {
  const view = (entry: CoreKillEntry): CoreKillPlanEntryView => {
    const record = terminals.find(
      (t) => t.address === entry.address && t.remote === entry.remote,
    );
    const place = entry.remote ? null : rooms(entry.address);
    const harness = record ? coreHarness(record) : null;
    return {
      ...entry,
      // Its own name first: a sub-agent shows in its parent's tab.
      label:
        entry.name ||
        place?.tab ||
        harness ||
        (entry.remote ? `${entry.address} (another machine)` : entry.address),
      ...(place?.room ? { room: place.room } : {}),
    };
  };
  return {
    core_id: plan.coreId,
    roots: plan.roots.map(view),
    descendants: plan.descendants.map(view),
  };
}

/** Where the read model shows each terminal: for naming them in a plan. */
async function placesOf(lease: Lease) {
  const [{ workspaces }, { tabs }, { panes }] = await Promise.all([
    lease.runtime.operations.listWorkspaces(),
    lease.runtime.operations.listTabs(),
    lease.runtime.operations.listTerminals(),
  ]);
  const roomLabel = new Map(
    (workspaces as Array<{ workspace_id: string; label: string }>).map((w) => [
      w.workspace_id,
      w.label,
    ]),
  );
  const tabLabel = new Map(
    (tabs as Array<{ tab_id: string; label?: unknown }>).map((t) => [
      t.tab_id,
      typeof t.label === "string" ? t.label : "",
    ]),
  );
  const byAddress = new Map(
    (panes as Array<{ pane_id: string; workspace_id: string; tab_id: string }>)
      .filter((p) => typeof p.pane_id === "string")
      .map((p) => [
        p.pane_id,
        {
          workspace: p.workspace_id,
          room: roomLabel.get(p.workspace_id) ?? "",
          tab: tabLabel.get(p.tab_id) ?? "",
        },
      ]),
  );
  return (address: string) => byAddress.get(address) ?? null;
}

/** What killing `addresses` ends, named for a confirmation. */
export async function planCoreKill(
  lease: Lease,
  addresses: readonly string[],
): Promise<CoreKillPlanView> {
  admit(lease, "terminal.kill");
  const coreId = coreIdOf(lease);
  const terminals = lease.runtime.core.mirror.terminals();
  return describe(
    coreKillPlan(coreId, terminals, addresses, occupancyOf(lease)),
    terminals,
    await placesOf(lease),
  );
}

/** A confirmation as the browser sends it back. */
export function parseCoreKillConfirmation(
  value: unknown,
): CoreKillConfirmation {
  const input = (value ?? {}) as Record<string, unknown>;
  if (typeof input.core_id !== "string" || !Array.isArray(input.terminals))
    throw new CoreOperationRefused("Confirm which terminals will end.");
  if (input.terminals.length > 512)
    throw new CoreOperationRefused("Too many terminals in one confirmation.");
  return {
    coreId: input.core_id,
    terminals: input.terminals.map((t) => {
      const entry = (t ?? {}) as Record<string, unknown>;
      if (typeof entry.address !== "string")
        throw new CoreOperationRefused("Confirm which terminals will end.");
      return {
        address: entry.address,
        pid: typeof entry.pid === "number" ? entry.pid : null,
        occupant: typeof entry.occupant === "string" ? entry.occupant : null,
        remote: entry.remote === true,
      };
    }),
  };
}

export type CoreKillOutcome = {
  /** Terminals World asked core to end. */
  killed: string[];
  /** Asked, but the reply never came: they may still be running. */
  uncertain: string[];
  /**
   * Ended by core's cascade without confirmation: started under a dying
   * terminal after World's last check (core has no conditional kill, Q11).
   */
  alsoEnded: Array<{ address: string; name: string | null; remote: boolean }>;
};

/**
 * Kills `addresses` only if everything that will end with them is within
 * what the person confirmed, each still the program they saw. The plan is
 * taken again right before each kill, so a child started meanwhile refuses
 * the kill (with the new plan) instead of ending unconfirmed. Core's own
 * cascade then ends the confirmed descendants.
 */
/**
 * Refuses, with the plan as it is now, unless `confirmation` names exactly
 * the terminals that ending `addresses` would end. Nothing is ended.
 */
export async function assertCoreKillConfirmed(
  lease: Lease,
  addresses: readonly string[],
  confirmation: CoreKillConfirmation,
): Promise<void> {
  const coreId = coreIdOf(lease);
  const terminals = lease.runtime.core.mirror.terminals();
  const plan = coreKillPlan(coreId, terminals, addresses, occupancyOf(lease));
  const refusal = coreKillRefusal(plan, confirmation);
  if (refusal)
    throw new CoreOperationRefused(
      `${refusal} Nothing was ended.`,
      describe(plan, terminals, await placesOf(lease)),
    );
}

export async function killCore(
  lease: Lease,
  addresses: readonly string[],
  confirmation: CoreKillConfirmation,
): Promise<CoreKillOutcome> {
  const outcome: CoreKillOutcome = { killed: [], uncertain: [], alsoEnded: [] };
  const endedBefore = coreEndedKeys(lease.runtime.core.mirror.terminals());
  const refuseIfChanged = async () => {
    const coreId = coreIdOf(lease);
    const terminals = lease.runtime.core.mirror.terminals();
    const plan = coreKillPlan(coreId, terminals, addresses, occupancyOf(lease));
    const refusal = coreKillRefusal(plan, confirmation);
    if (refusal)
      throw new CoreOperationRefused(
        outcome.killed.length
          ? `${refusal} The rest was not ended.`
          : `${refusal} Nothing was ended.`,
        describe(plan, terminals, await placesOf(lease)),
      );
    return plan;
  };
  const first = await refuseIfChanged();
  for (const root of first.roots) {
    await refuseIfChanged();
    // Ended meanwhile, for example with an earlier root: nothing to do.
    if (lease.runtime.core.mirror.terminal(root.address)?.state !== "live")
      continue;
    const fence = admit(lease, "terminal.kill", root.address);
    // The program confirmed must be the one killed.
    if (fence.occupant?.pid !== root.pid)
      throw new CoreOperationRefused(
        `${root.name ?? root.address} is running a different program now. Nothing more was ended.`,
      );
    try {
      await lease.runtime.kill(fence);
      outcome.killed.push(root.address);
    } catch (error) {
      if (error instanceof CoreWriteUncertainError) {
        outcome.uncertain.push(root.address);
        continue;
      }
      if (error instanceof CoreFenceError && error.stage === "publication") {
        // Sent and answered; World only lost the right to say more.
        outcome.killed.push(root.address);
        continue;
      }
      if (error instanceof CoreFenceError)
        throw new CoreOperationRefused(
          "The host's herdr-core changed; nothing more was ended.",
        );
      throw error;
    }
  }
  // Core's cascade is its own (Q11): name anything it ended beyond the
  // confirmation rather than report a clean kill.
  if (outcome.killed.length)
    outcome.alsoEnded = coreKillUnconfirmed(
      coreIdOf(lease),
      lease.runtime.core.mirror.terminals(),
      outcome.killed,
      confirmation,
      endedBefore,
      occupancyOf(lease),
    ).map(({ address, name, remote }) => ({ address, name, remote }));
  return outcome;
}

// --- Rooms --------------------------------------------------------------------
//
// Core's rooms are Herdr's shared app layout; terminals it does not list
// group by folder. World can't write that layout yet, so it never makes,
// renames or closes an app space. World's legacy layout (M1) keeps only the
// folders it opened a room for (worktrees, chosen folders): each shows as
// that folder's room, even while empty.

/** The room a read-model workspace ID names now, or a refusal. */
function roomOf(lease: Lease, topology: CoreTopologyPort, workspaceId: string) {
  const room = coreRoomOfWorkspace(
    topology.get(coreIdOf(lease)),
    lease.runtime.appLayout.layout,
    workspaceId,
    lease.runtime.core.mirror.terminals(),
  );
  if (!room) throw new CoreOperationRefused("That room no longer exists.");
  return room;
}

/** Why an app space can't change from World now. */
function spaceRefusal(lease: Lease) {
  return lease.runtime.appLayout.state.kind === "unavailable"
    ? CORE_ROOM_REFUSALS.unavailable
    : CORE_ROOM_REFUSALS.space;
}

/**
 * Opens a folder's room: the room every terminal working there shows in.
 * A room is its folder's, so it needs one; a named room is a space in
 * Herdr's shared layout, which World can't make yet.
 */
export async function createCoreRoom(
  lease: Lease,
  topology: CoreTopologyPort,
  label: string,
  /** A folder on the core's host the caller already resolved. */
  folder?: string,
): Promise<{ workspace_id: string; label: string }> {
  const coreId = coreIdOf(lease);
  const path = coreFolderPath(folder);
  if (!path)
    throw new CoreOperationRefused(
      "On herdr-core a room is a folder's: choose the folder its agents work in. Named spaces need edits to Herdr's shared layout, which World can't make yet; add one in the Herdr app.",
    );
  const name = label.trim().slice(0, CORE_TOPOLOGY_LIMITS.label) || "Room";
  const live = liveLocal(lease);
  await topology.update(coreId, (current) => {
    const next = pruned(current, live);
    if (
      next.rooms.some(
        (r) =>
          !r.app_space && coreFolderPath(r.checkout?.path ?? r.folder) === path,
      )
    )
      return null;
    if (next.rooms.length >= CORE_TOPOLOGY_LIMITS.rooms)
      throw new CoreOperationRefused("This host has too many rooms.");
    next.rooms.push({
      id: newCoreLayoutId("r"),
      label: name,
      folder: path,
      tabs: [],
    });
    return next;
  });
  lease.runtime.layoutChanged();
  return { workspace_id: coreFolderWorkspaceId(path), label: name };
}

/**
 * A room's name is its app space's, or its folder's: World can't rename
 * either until it can edit Herdr's shared layout. Always refused, with why.
 */
export async function renameCoreRoom(
  lease: Lease,
  topology: CoreTopologyPort,
  workspaceId: string,
  label: string,
): Promise<void> {
  if (!label.trim()) throw new CoreOperationRefused("A room needs a name.");
  const room = roomOf(lease, topology, workspaceId);
  throw new CoreOperationRefused(
    room.kind === "app" ? spaceRefusal(lease) : CORE_ROOM_REFUSALS.folder,
  );
}

/**
 * The room World shows a checkout as (P4): its folder's room. `opened` is
 * false when World already had one for that checkout.
 */
export async function coreCheckoutRoom(
  lease: Lease,
  topology: CoreTopologyPort,
  checkout: CoreRoomCheckout,
  label: string,
): Promise<{ workspace_id: string; label: string; opened: boolean }> {
  const coreId = coreIdOf(lease);
  const name = label.trim().slice(0, CORE_TOPOLOGY_LIMITS.label) || "Worktree";
  const live = liveLocal(lease);
  let room: CoreTopologyRoom | undefined;
  let opened = false;
  await topology.update(coreId, (current) => {
    const next = pruned(current, live);
    room = next.rooms.find((r) => r.checkout?.path === checkout.path);
    if (room) return null;
    if (next.rooms.length >= CORE_TOPOLOGY_LIMITS.rooms)
      throw new CoreOperationRefused("This host has too many rooms.");
    room = { id: newCoreLayoutId("r"), label: name, checkout, tabs: [] };
    next.rooms.push(room);
    opened = true;
    return next;
  });
  if (opened) lease.runtime.layoutChanged();
  return {
    workspace_id: coreFolderWorkspaceId(
      coreFolderPath(checkout.path) ?? checkout.path,
    ),
    label: room!.label,
    opened,
  };
}

/** World's worktree room a read-model workspace ID names, if it is one. */
export function coreCheckoutOf(
  lease: Lease,
  topology: CoreTopologyPort,
  workspaceId: string,
): { roomId: string; checkout: CoreRoomCheckout } | null {
  const room = coreRoomOfWorkspace(
    topology.get(coreIdOf(lease)),
    lease.runtime.appLayout.layout,
    workspaceId,
    lease.runtime.core.mirror.terminals(),
  );
  if (room?.kind !== "folder") return null;
  const opened = room.rooms.find((r) => r.checkout);
  return opened?.checkout
    ? { roomId: opened.id, checkout: opened.checkout }
    : null;
}

/** Drops one of World's rooms from its layout (its terminals have ended). */
export async function dropCoreRoom(
  lease: Lease,
  topology: CoreTopologyPort,
  roomId: string,
): Promise<void> {
  const coreId = coreIdOf(lease);
  const live = liveLocal(lease);
  await topology.update(coreId, (current) => {
    const next = pruned(current, live);
    next.rooms = next.rooms.filter((r) => r.app_space || r.id !== roomId);
    return next;
  });
  lease.runtime.layoutChanged();
}

/** The live terminals a read-model room shows, for closing it. */
export async function coreRoomTerminals(
  lease: Lease,
  workspaceId: string,
): Promise<string[]> {
  const { panes } = await lease.runtime.operations.listTerminals();
  return (panes as Array<{ pane_id: string; workspace_id: string }>)
    .filter((p) => p.workspace_id === workspaceId)
    .map((p) => p.pane_id);
}

/**
 * Closes a folder's room (or the core's unplaced one): every terminal it
 * shows ends (under the same confirmation rule as a kill), then World
 * forgets the folder's room. An app space is the app's to close.
 */
export async function closeCoreRoom(
  lease: Lease,
  topology: CoreTopologyPort,
  workspaceId: string,
  confirmation: CoreKillConfirmation,
): Promise<CoreKillOutcome> {
  const coreId = coreIdOf(lease);
  const room = roomOf(lease, topology, workspaceId);
  if (room.kind === "app") throw new CoreOperationRefused(spaceRefusal(lease));
  const addresses = await coreRoomTerminals(lease, workspaceId);
  const outcome = addresses.length
    ? await killCore(lease, addresses, confirmation)
    : { killed: [], uncertain: [], alsoEnded: [] };
  if (outcome.uncertain.length || room.kind !== "folder") return outcome;
  const live = liveLocal(lease);
  for (const address of outcome.killed) live.delete(address);
  const ids = new Set(room.rooms.map((r) => r.id));
  if (ids.size) {
    await topology.update(coreId, (current) => {
      const next = pruned(current, live);
      next.rooms = next.rooms.filter((r) => r.app_space || !ids.has(r.id));
      return next;
    });
    lease.runtime.layoutChanged();
  }
  return outcome;
}
