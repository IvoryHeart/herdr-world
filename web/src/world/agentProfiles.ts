import { harnessName } from "../../../shared/harnessLabels";
import { worldAct } from "../../../shared/worldActions";
import { useEffect, useSyncExternalStore } from "react";
import type { WorldCreated } from "../../../shared/worldCreated";
import { bridge } from "../api";
import { coreCatalog } from "./coreControl";
import {
  HARNESS_CHOICES,
  type AgentLook,
  type AgentProfile,
} from "../../../shared/agentProfile";
import {
  parseHarnessReadiness,
  type HarnessReadiness,
} from "../../../shared/harnessReadiness";
export type { HarnessReadiness } from "../../../shared/harnessReadiness";
import type { ChimeSettings } from "../../../shared/chimes";
import {
  harnessStatusText,
  hostHarness,
  type WorldHostHarnesses,
} from "../../../shared/hostHarnesses";
import type { TownLook } from "./town/townSprites";
import type { AgentStartFrom } from "./agentStarts";

/**
 * The browser's view of the service's agent profiles, the launcher's calls
 * and the events that open the launcher and the profile editor from any
 * World view (Town, Board, Spaces, settings).
 */

export type ProfileAssignment = {
  connection_id: string;
  terminal_id: string;
  profile_id: string;
  profile_name?: string;
};
export type TerminalKey = { connection_id: string; terminal_id: string };
export type TerminalTarget = TerminalKey & {
  connection_generation: number;
  pane_id: string;
};
export type ProfilesDocument = {
  version: 1;
  revision: number;
  profiles: AgentProfile[];
  assignments: ProfileAssignment[];
  chimes: ChimeSettings;
  /** The one Town master, assigned only by the owner. */
  town_master: TerminalKey | null;
};
type State = { document: ProfilesDocument | null; error: string | null };

let state: State = { document: null, error: null };
const listeners = new Set<() => void>();
let users = 0;
let unlisten: (() => void)[] = [];

function set(next: State) {
  state = next;
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const get = () => state;
/** The profiles last read, for code outside React (Town's renderer). */
export const profilesSnapshot = () => state.document;

export async function refreshProfiles() {
  try {
    const document = (await bridge.call(
      "world.profiles.get",
    )) as ProfilesDocument;
    if (document?.version === 1 && Array.isArray(document.profiles))
      set({ document, error: null });
  } catch (error) {
    set({
      ...state,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Profiles, kept current while any view uses them. */
export function useAgentProfiles() {
  useEffect(() => {
    users += 1;
    if (users === 1) {
      unlisten = [
        bridge.onControl((control) => {
          if (
            control.type === "world_profiles_changed" &&
            (control.revision ?? 0) > (state.document?.revision ?? -1)
          )
            void refreshProfiles();
        }),
        bridge.onStatus((status) => {
          if (status === "connected") void refreshProfiles();
        }),
      ];
      void refreshProfiles();
    }
    return () => {
      users -= 1;
      if (users) return;
      for (const off of unlisten) off();
      unlisten = [];
    };
  }, []);
  return useSyncExternalStore(subscribe, get, get);
}

async function write(method: string, params: Record<string, unknown>) {
  const document = (await bridge.call(method, params)) as ProfilesDocument;
  set({ document, error: null });
  return document;
}
export const saveProfile = (profile: AgentProfile) =>
  write("world.profiles.save", { profile });
export const deleteProfile = (id: string) =>
  write("world.profiles.delete", { id });
export const saveChimes = (chimes: ChimeSettings) =>
  write("world.chimes.save", { chimes });
/** Give the Town master role to a terminal (null clears it). */
export const setTownMaster = (
  terminal: TerminalTarget | null,
  replace = false,
) => write("world.town_master.set", { terminal, replace });

/** Where a new agent starts: one workspace on one host's current runtime. */
export type LaunchTarget = {
  connectionId: string;
  generation: number;
  workspaceId: string;
  workspaceLabel: string;
  /** A herdr-core room; world.launch runs it on that core. */
  runtime?: "herdr-core";
};
export type LaunchOutcome = {
  status: "sent" | "started" | "uncertain" | "failed";
  message?: string;
  /** What the start left out, and why (harness files could not be read). */
  note?: string;
  tab_id?: string;
  pane_id?: string;
  terminal_id?: string;
  agent_name?: string;
  /** The terminal it started, on the room's connection and generation. */
  created?: WorldCreated;
};

/**
 * What a launch or login that did not open its terminal leaves in the
 * dialog: the reason and the terminal it created, qualified by the host it
 * ran on, so opening it later never reads another room's host.
 */
export type RetainedOutcome = {
  message: string;
  failed: boolean;
  terminal: {
    connectionId: string;
    runtimeGeneration: number;
    terminalId: string;
  } | null;
  /** A login's command, for the user to copy and run in that terminal. */
  command?: string;
};
export const retainedOutcome = (
  target: LaunchTarget,
  result: {
    status: string;
    message?: string;
    terminal_id?: string;
    command?: string;
  },
): RetainedOutcome => ({
  message: result.message ?? "",
  failed: result.status === "failed",
  terminal: result.terminal_id
    ? {
        connectionId: target.connectionId,
        runtimeGeneration: target.generation,
        terminalId: result.terminal_id,
      }
    : null,
  ...(result.command ? { command: result.command } : {}),
});

export type LauncherCatalog = {
  kinds: string[];
  readiness: HarnessReadiness[];
};

/** Kinds and harness readiness on a host. */
export async function launcherCatalog(
  target: Pick<LaunchTarget, "connectionId" | "generation" | "runtime"> & {
    workspaceId?: string;
  },
): Promise<LauncherCatalog> {
  if (target.runtime === "herdr-core")
    return parseLauncherCatalog(await coreCatalog(target));
  const result = (await bridge
    .connection(target.connectionId, target.generation)
    .call(
      "launcher.catalog",
      { workspace_id: target.workspaceId ?? "" },
      30_000,
    )) as Partial<LauncherCatalog> | null;
  return parseLauncherCatalog(result);
}

/** An older or malformed reply cannot turn unavailable evidence into absence. */
export function parseLauncherCatalog(value: unknown): LauncherCatalog {
  const result =
    value && typeof value === "object"
      ? (value as Partial<LauncherCatalog>)
      : null;
  const strings = (value: unknown) =>
    Array.isArray(value)
      ? value.filter((v): v is string => typeof v === "string")
      : [];
  const kinds = [...new Set(strings(result?.kinds))].slice(0, 40);
  const rows = Array.isArray(result?.readiness) ? result.readiness : [];
  return {
    kinds,
    readiness: kinds.map((kind) => {
      const matches = rows.filter(
        (row) => row && typeof row === "object" && row.kind === kind,
      );
      return parseHarnessReadiness(
        kind,
        matches.length === 1 ? matches[0] : null,
      );
    }),
  };
}

/** Open a small tab running the harness's own login command. */
export async function openHarnessLogin(target: LaunchTarget, kind: string) {
  return (await bridge
    .connection(target.connectionId, target.generation)
    .call(
      "world.act",
      worldAct("launcher.login", { workspace_id: target.workspaceId, kind }),
      30_000,
    )) as {
    tab_id: string;
    pane_id: string;
    terminal_id: string;
    /** The line for the user to run in that tab; World types nothing. */
    command: string;
  };
}

/** What a launch asks for besides where it runs. */
type LaunchChoice = {
  profileId?: string;
  kind?: string;
  label: string;
  text: string;
  /** The agent that started this one; the service stamps the spawn. */
  parent?: { paneId: string; terminalId?: string };
  /** Resume this Apartments resident instead (its harness's own resume). */
  resumeResident?: string;
  /**
   * Run on a shared container's task (share-world D6), or, with `help`,
   * as a helper on it; the service claims the task's one run first.
   */
  shareTask?: { id: string; help: boolean };
};

/** The `world.launch` request for a start: the one shape every caller sends. */
export const launchParams = (
  target: Pick<LaunchTarget, "connectionId" | "generation" | "workspaceId">,
  choice: LaunchChoice,
) => ({
  connection_id: target.connectionId,
  connection_generation: target.generation,
  workspace_id: target.workspaceId,
  profile_id: choice.profileId ?? "",
  kind: choice.kind ?? "",
  label: choice.label,
  text: choice.text,
  ...(choice.resumeResident ? { resume_resident: choice.resumeResident } : {}),
  ...(choice.parent
    ? {
        parent_pane_id: choice.parent.paneId,
        ...(choice.parent.terminalId
          ? { parent_terminal_id: choice.parent.terminalId }
          : {}),
      }
    : {}),
  ...(choice.shareTask
    ? { share_task: choice.shareTask.id, help: choice.shareTask.help }
    : {}),
});

/** How long a start may take: host resolution, run, observation and the first send. */
export const LAUNCH_TIMEOUT_MS = 150_000;

/**
 * Start an agent in a room: one World route (world-one-object 11.2) on the
 * room's own connection and generation. The service runs it on that host's
 * runtime, Herdr or herdr-core, and records it in World's history.
 */
export async function launchAgent(
  target: LaunchTarget,
  choice: LaunchChoice,
): Promise<LaunchOutcome> {
  const outcome = (await bridge.call(
    "world.launch",
    launchParams(target, choice),
    LAUNCH_TIMEOUT_MS,
  )) as LaunchOutcome;
  // Every view that starts an agent shows what its start left out.
  const note = typeof outcome?.note === "string" ? outcome.note : "";
  if (note) startNoteSink?.(note);
  return outcome;
}

/**
 * Where a start's note is shown: the app's notice, set by the store (which
 * imports this module, so this one cannot import it).
 */
let startNoteSink: ((note: string) => void) | null = null;
export function setStartNoteSink(sink: ((note: string) => void) | null) {
  startNoteSink = sink;
}

export const WORLD_AGENT_LAUNCH_EVENT = "herdr-world:agent-launch";
export const WORLD_AGENT_PROFILES_EVENT = "herdr-world:agent-profiles";

/**
 * Open the launcher for a workspace, optionally with a profile chosen;
 * `from` says where it was asked for, which Town's arrival starts from.
 */
export function requestAgentLaunch(
  target: Partial<LaunchTarget>,
  from?: AgentStartFrom,
) {
  window.dispatchEvent(
    new CustomEvent<Partial<LaunchTarget> & { from?: AgentStartFrom }>(
      WORLD_AGENT_LAUNCH_EVENT,
      { detail: from ? { ...target, from } : target },
    ),
  );
}
/**
 * While Town shows, the University takes the profile editor in place, as a
 * diploma (agent-university D8); null outside Town.
 */
let diplomaInTown: ((profileId?: string) => boolean) | null = null;

/** Town's University takes the editor while it shows; returns the undo. */
export function takeProfileEditorInTown(open: (profileId?: string) => boolean) {
  diplomaInTown = open;
  return () => {
    if (diplomaInTown === open) diplomaInTown = null;
  };
}

/**
 * Open the profile editor: in Town, the University's diploma in place;
 * from anywhere else (Settings, Board, Desk, the launcher), a window.
 */
export function openProfileEditor(profileId?: string) {
  if (diplomaInTown?.(profileId)) return;
  window.dispatchEvent(
    new CustomEvent<string | undefined>(WORLD_AGENT_PROFILES_EVENT, {
      detail: profileId,
    }),
  );
}

const HAIR_STYLE_INDEX = {
  short: 0,
  long: 1,
  cap: 2,
  bun: 3,
  shaved: 4,
} as const;
export function townLookOf(look: AgentLook): TownLook {
  return {
    skin: look.skin,
    hair: look.hair,
    shirt: look.shirt,
    pants: look.pants,
    style: HAIR_STYLE_INDEX[look.hair_style],
    outfit: look.outfit,
    accessory: look.accessory,
  };
}

/** A harness's one display name (shared/harnessLabels.ts), as every view shows it. */
export const harnessLabel = harnessName;

/** The rank a model or effort confers (agent-university D4). */
const RANKS: Record<string, string> = {
  haiku: "Bachelor",
  low: "Bachelor",
  sonnet: "Master",
  medium: "Master",
  opus: "Doctor",
  high: "Doctor",
};

/**
 * A diploma's degree, read from the profile: the rank its model or effort
 * confers and its field from its name ("Reviewer" reads "Review"). A
 * harness World maps no options for has no rank (D4): "<Name>, <field>".
 */
export function diplomaDegree(
  profile: Pick<AgentProfile, "name" | "harness" | "model" | "effort">,
): { rank: string | null; field: string } {
  const name = profile.name.trim() || "Unnamed";
  const stem = name.replace(/(?:er|or)$/i, "");
  const field = stem.length >= 5 ? stem : name;
  const rank = HARNESS_CHOICES[profile.harness]
    ? (RANKS[profile.model] ?? RANKS[profile.effort] ?? null)
    : null;
  return { rank, field };
}

/**
 * A profile harness's note on one host, from World's one published harness
 * list (`harnesses` in world.snapshot), the same fact the University's
 * floors and the CLI show: null when it is installed and signed in.
 */
export function profileHarnessNote(
  kind: string,
  host: WorldHostHarnesses | null,
): { blocked: boolean; text: string; login: boolean } | null {
  const row = hostHarness(host, kind);
  if (!row) return null;
  if (row.state === "ready" && row.readiness?.logged_in === true) return null;
  return {
    blocked: row.state === "not-installed",
    text: harnessStatusText(row),
    login: row.state === "logged-out",
  };
}

/** What the user needs to know before starting a harness on this host. */
export function readinessNote(
  kind: string,
  catalog: LauncherCatalog | null,
): { blocked: boolean; text: string; login: boolean } | null {
  if (!catalog) return null;
  if (!catalog.kinds.includes(kind))
    return {
      blocked: true,
      text: "Not supported by this host's Herdr",
      login: false,
    };
  const ready = catalog.readiness.find((r) => r.kind === kind);
  if (!ready || ready.installed === null)
    return {
      blocked: false,
      text:
        ready?.probe.state === "unsupported"
          ? "Readiness is not checked on Windows"
          : ready?.probe.reason === "timeout"
            ? "Readiness unknown (check timed out) — Check again"
            : ready?.probe.reason === "probe-failed"
              ? "Readiness unknown (check failed) — Check again"
              : "Readiness unknown — Check again",
      login: false,
    };
  if (ready.installed === false)
    return { blocked: true, text: "Not installed on this host", login: false };
  if (ready.logged_in === false)
    return { blocked: false, text: "Logged out", login: ready.can_log_in };
  if (ready.logged_in === null)
    return {
      blocked: false,
      text:
        ready.probe.reason === "auth-unsupported"
          ? "Installed; login check not supported"
          : "Login status unknown — Check again",
      login: false,
    };
  return null;
}
