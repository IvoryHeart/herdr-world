import { coreLaunchFileArgv } from "./launch-file";
import {
  appIntentIds,
  appSpaceId,
  captionAppPlacement,
  CoreLayoutPartial,
  CoreLayoutRefused,
  editAppDocument,
  folderName,
  serializeCoreLayout,
} from "./app-layout-edit";
import { coreSpaceWorkspaceId } from "./room-identity";
import { deliverLaunchBrief } from "./launch-brief";
import { redactSecretEnv } from "./run-params";
import { coreShellArgv } from "./shell";
import { randomBytes, randomUUID } from "node:crypto";
import { agentNameFor, AGENT_KIND } from "../../../shared/agentProfile";
import type { ReadyRuntimeLease } from "../connections/manager";
import {
  type CoreRoomCheckout,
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
import { CORE_SPAWNED_BY_LABEL } from "./labels";
import type { CoreMirrorTerminal } from "./mirror";
import type { CoreConnectionRuntime } from "./runtime";
import {
  CORE_ROOM_REFUSALS,
  type CoreRoomKind,
  coreFolderPath,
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
  /** A harness kind, or null for the host's plain shell. */
  kind: string | null;
  label: string;
  /** Native arguments after the executable, given the agent's name. */
  args?: string[] | ((agentName: string) => string[]);
  text: string;
  /**
   * Environment for this run only (a harness token). Values go to core's
   * `terminal.run` `env` and nowhere else: never a file, a log, a store, a
   * snapshot or an error message (`redactSecretEnv`). Keys may be shown.
   */
  secretEnv?: Record<string, string>;
  /** The terminal whose agent asked for this one: a display stamp only. */
  spawnedBy?: string;
  /** The folder to start in, instead of the room's (an agent move's own). */
  cwd?: string;
  /**
   * Resolve the arguments in the folder the launch starts in, or throw to
   * refuse it with that message before anything starts
   * (agent/profile-attach.ts). A `file` is the launch's per-launch file:
   * the launch waits for it and core keeps it beside the terminal
   * (launch-file.ts).
   */
  prepare?(cwd: string | undefined): Promise<
    Pick<CoreLaunchRequest, "args"> & {
      file?: { name: string; content: string };
    }
  >;
  /**
   * Give a plain shell its own desk in the room, kept as an agent is: a
   * desk World moves here from another runtime stays a desk (#1620).
   */
  place?: boolean;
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
 * Starts an agent (placed in Herdr's apps, kept running) or a plain shell
 * (unplaced) in core, and adopts agents into the shared app document.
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
  const placed = kind !== null || request.place === true;
  const spawnedBy =
    request.spawnedBy && liveLocal(lease).has(request.spawnedBy)
      ? request.spawnedBy
      : undefined;
  const tabLabel = label || (kind ?? "Shell");
  const labels: Record<string, string> = {
    // A terminal a client starts has seen nothing yet (labels.md).
    ...(placed ? { "herdr.seen": "0" } : {}),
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
  let launchArgs = request.args;
  let launchFile: { name: string; content: string } | undefined;
  if (request.prepare)
    try {
      const prepared = await request.prepare(cwd);
      launchArgs = prepared.args ?? launchArgs;
      launchFile = prepared.file;
    } catch (error) {
      return { status: "failed", runtime, message: (error as Error).message };
    }
  const taken = new Set(
    lease.runtime.core.mirror
      .terminals()
      .filter((t) => !t.remote && t.state === "live")
      .map((t) => (typeof t.name === "string" ? t.name : ""))
      .filter(Boolean),
  );
  let name = kind ? agentNameFor(label || kind, taken) : undefined;
  let record: CoreTerminalRecord | null = null;
  for (let attempt = 0; attempt < 8 && !record; attempt += 1) {
    const args =
      typeof launchArgs === "function"
        ? launchArgs(name ?? "")
        : (launchArgs ?? []);
    try {
      record = await lease.runtime.run(fence, {
        argv: executable
          ? coreShellArgv([
              ...(launchFile ? coreLaunchFileArgv([]) : []),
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
        ...(request.secretEnv && Object.keys(request.secretEnv).length
          ? { env: request.secretEnv }
          : {}),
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
        return {
          status: "failed",
          runtime,
          message: redactSecretEnv(error.message, request.secretEnv),
        };
      // core: `name_taken`, "a live terminal is already named …".
      if (
        error instanceof CoreRpcError &&
        name &&
        error.kind === "name_taken"
      ) {
        taken.add(name);
        name = agentNameFor(label || kind || "agent", taken);
        continue;
      }
      return {
        status: "failed",
        runtime,
        message: redactSecretEnv(
          `herdr-core did not start it: ${(error as Error).message}`,
          request.secretEnv,
        ),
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
  if (launchFile)
    try {
      await lease.runtime.launchFile(fence, address, launchFile);
    } catch (error) {
      lease.runtime.layoutChanged();
      return { status: "failed", runtime, message: (error as Error).message };
    }
  let place = corePlaceOfRecord(
    { address, cwd: record.cwd ?? cwd },
    lease.runtime.appLayout.layout,
  );
  let notPlaced: string | null = null;
  if (placed) {
    const ids = appIntentIds();
    const spaceId = room.kind === "app" ? room.space.id : appSpaceId();
    const appTab = `world-${tabId}`;
    try {
      const program = CoreOperationFence.admit(lease, address, null, {
        foreground: false,
      });
      const layout = await serializeCoreLayout(lease, () =>
        editAppDocument(
          lease,
          (initial) => {
            if (room.kind === "app" && !initial.space(spaceId))
              throw new CoreLayoutRefused("The requested space disappeared.");
            return (document) => {
              if (room.kind === "app" && !document.space(spaceId))
                throw new CoreLayoutRefused("The requested space disappeared.");
              const at = document.place(address);
              if (at && (at.space !== spaceId || at.tab !== appTab))
                throw new CoreLayoutRefused(
                  "Herdr already adopted the new terminal elsewhere.",
                );
              document.adopt(
                spaceId,
                appTab,
                address,
                ids,
                tabLabel,
                // No placeholder space name: Herdr names it from its folder.
                "",
                typeof record.cwd === "string" ? record.cwd : cwd,
              );
            };
          },
          [address],
        ),
      );
      program.check("publication");
      place = corePlaceOfRecord({ address, cwd }, layout);
      if (
        place.workspaceId !== coreSpaceWorkspaceId(spaceId) ||
        place.tabId !== `${coreSpaceWorkspaceId(spaceId)}:tab:${appTab}`
      )
        throw new CoreLayoutPartial(
          "The new desk changed in Herdr before readback.",
        );
      await captionAppPlacement(lease, [address], layout, () =>
        program.check("dispatch"),
      );
    } catch (error) {
      notPlaced = `Started, but shared placement did not finish: ${(error as Error).message}`;
    }
  }
  lease.runtime.layoutChanged();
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
    placed: placed && !notPlaced,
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

/**
 * Creates a space in Herdr's shared document with a name, a folder or both.
 */
export async function createCoreRoom(
  lease: Lease,
  topology: CoreTopologyPort,
  label: string,
  /** A folder on the core's host the caller already resolved. */
  folder?: string,
): Promise<{ workspace_id: string; label: string }> {
  // A blank name writes none: Herdr names the space from its folder.
  const name = label.trim().slice(0, CORE_TOPOLOGY_LIMITS.label);
  const path = coreFolderPath(folder);
  if (!name && !path)
    throw new CoreOperationRefused("A room needs a name or a folder.");
  const spaceId = appSpaceId();
  const layout = await serializeCoreLayout(lease, () =>
    editAppDocument(lease, () => (document) => {
      document.ensureSpace(spaceId, name, path ?? "");
    }),
  );
  if (!layout.spaces.some((s) => s.id === spaceId))
    throw new CoreLayoutPartial("The created space was not observed.");
  await topology.update(coreIdOf(lease), (current) => ({
    ...current,
    app_migration: {
      ...(current.app_migration ?? {
        schema: 2,
        terminals: [],
        rooms: {},
        tabs: {},
        created_tabs: [],
      }),
      created_spaces: [
        ...(current.app_migration?.created_spaces ?? []),
        spaceId,
      ],
    },
  }));
  return {
    workspace_id: coreSpaceWorkspaceId(spaceId),
    label: name || folderName(path),
  };
}

/**
 * Explicit owner rename: compare the displayed app name before changing it.
 */
export async function renameCoreRoom(
  lease: Lease,
  topology: CoreTopologyPort,
  workspaceId: string,
  label: string,
): Promise<void> {
  if (!label.trim()) throw new CoreOperationRefused("A room needs a name.");
  const room = roomOf(lease, topology, workspaceId);
  if (room.kind !== "app")
    throw new CoreOperationRefused(CORE_ROOM_REFUSALS.folder);
  const expected = room.space.name;
  const name = label.trim().slice(0, CORE_TOPOLOGY_LIMITS.label);
  const layout = await serializeCoreLayout(lease, () =>
    editAppDocument(lease, () => (document) => {
      const target = document.space(room.space.id);
      if (!target || ((target.name ?? "") !== expected && target.name !== name))
        throw new CoreLayoutRefused(
          "The space name changed in Herdr. Look again before renaming it.",
        );
      target.name = name;
    }),
  );
  if (layout.spaces.find((s) => s.id === room.space.id)?.name !== name)
    throw new CoreLayoutPartial(
      "The name changed again in Herdr before readback.",
    );
}

/**
 * The shared space World opens a checkout in (P4). `opened` is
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
  // The existence check, the shared space and its metadata acknowledgement
  // run as one serialized step, so a concurrent open of the same checkout
  // reuses the committed space instead of creating a second one.
  return serializeCoreLayout(lease, async () => {
    const existing = topology
      .get(coreId)
      .rooms.find((r) => r.checkout?.path === checkout.path);
    const committed =
      existing && topology.get(coreId).app_migration?.rooms[existing.id];
    if (
      committed &&
      lease.runtime.appLayout.layout?.spaces.some((s) => s.id === committed)
    )
      return {
        workspace_id: coreSpaceWorkspaceId(committed),
        label,
        opened: false,
      };
    const spaceId = appSpaceId();
    const id = existing?.id ?? newCoreLayoutId("r");
    await editAppDocument(lease, () => (document) => {
      document.ensureSpace(spaceId, name, checkout.path);
    });
    await topology.update(coreId, (current) => ({
      ...current,
      rooms: [
        ...current.rooms.filter((r) => r.id !== id),
        { id, label: name, checkout, tabs: [] },
      ],
      app_migration: {
        ...(current.app_migration ?? {
          schema: 2,
          terminals: [],
          rooms: {},
          tabs: {},
          created_spaces: [],
          created_tabs: [],
        }),
        rooms: { ...current.app_migration?.rooms, [id]: spaceId },
        created_spaces: [
          ...(current.app_migration?.created_spaces ?? []),
          spaceId,
        ],
      },
    }));
    lease.runtime.layoutChanged();
    return {
      workspace_id: coreSpaceWorkspaceId(spaceId),
      label: name,
      opened: !existing,
    };
  });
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
  const saved = topology.get(coreIdOf(lease));
  const opened =
    room?.kind === "app"
      ? saved.rooms.find(
          (r) =>
            r.checkout && saved.app_migration?.rooms[r.id] === room.space.id,
        )
      : room?.kind === "folder"
        ? room.rooms.find((r) => r.checkout)
        : undefined;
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
  const saved = topology.get(coreId);
  const spaceId = saved.app_migration?.rooms[roomId];
  if (spaceId && saved.app_migration?.created_spaces.includes(spaceId))
    await serializeCoreLayout(lease, () =>
      editAppDocument(lease, (initial) => {
        // Removing a checkout is not consent to delete app tabs added there.
        // Leave any populated shared space for an explicit space-close action.
        if (initial.space(spaceId)?.tabs?.length) return () => {};
        const original = JSON.stringify(initial.space(spaceId));
        return (document) => {
          const space = document.space(spaceId);
          if (!space) return;
          if (JSON.stringify(space) !== original)
            throw new CoreLayoutRefused(
              "The worktree space changed in Herdr and was preserved.",
            );
          document.raw.spaces.splice(document.raw.spaces.indexOf(space), 1);
        };
      }),
    );
  await topology.update(coreId, (current) => ({
    ...current,
    rooms: current.rooms.filter((r) => r.id !== roomId),
  }));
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
  if (room.kind === "app") {
    const original = lease.runtime.appLayout.layout;
    const raw = (
      original?.raw as { spaces?: Array<{ id: string }> }
    )?.spaces?.find((s) => s.id === room.space.id);
    const expected = JSON.stringify(raw);
    const targets = await coreRoomTerminals(lease, workspaceId);
    const result = targets.length
      ? await killCore(lease, targets, confirmation)
      : { killed: [], uncertain: [], alsoEnded: [] };
    if (result.uncertain.length) return result;
    await serializeCoreLayout(lease, () =>
      editAppDocument(lease, () => (document) => {
        const current = document.space(room.space.id);
        if (!current || JSON.stringify(current) !== expected)
          throw new CoreLayoutPartial(
            "Terminals ended, but the space changed in Herdr and was left intact.",
          );
        document.raw.spaces.splice(document.raw.spaces.indexOf(current), 1);
      }),
    );
    return result;
  }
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
      const next = current;
      next.rooms = next.rooms.filter((r) => r.app_space || !ids.has(r.id));
      return next;
    });
    lease.runtime.layoutChanged();
  }
  return outcome;
}
