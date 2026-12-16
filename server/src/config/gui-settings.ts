import { normalizeTitleSuffix } from "../../../shared/instanceName";
import { isShareWorld } from "../../../shared/shareTasks";
import { dirname } from "node:path";
import { mkdirSync } from "node:fs";
import { rename, rm, writeFile } from "node:fs/promises";
import {
  LEGACY_DEFAULT_CONNECTION_ID,
  STARTUP_DEFAULT_CONNECTION_ID,
} from "../connections/types";
import { serverLogger } from "../utils/logger";
import { sourceCheckoutPath as workspaceSourceCheckoutPath } from "../workspace/utils";

export type GuiRepoSettings = {
  worktree_hooks_enabled?: boolean;
  /** Absolute directory that new worktrees of this repository are created in. */
  worktree_directory?: string;
  /** Shell command that creates new worktrees; overrides the global default. */
  worktree_command?: string;
  /** Shell command that removes worktrees; overrides the global default. */
  worktree_remove_command?: string;
  custom?: Record<string, unknown>;
};

export type WorkspaceAutoSyncStatus =
  | "updated"
  | "up_to_date"
  | "skipped"
  | "failed";

export type GuiWorkspaceAutoSyncSettings = {
  enabled: boolean;
  interval_minutes: number;
  checkout_path?: string;
  host?: string;
  last_run_at?: string;
  last_status?: WorkspaceAutoSyncStatus;
  last_message?: string;
  last_branch?: string;
};

export type GuiSettings = {
  version: 1;
  title_suffix?: string;
  auto_rename_agent_tabs?: boolean;
  /** Default worktree command for repositories without their own. */
  worktree_command?: string;
  /** Default worktree removal command for repositories without their own. */
  worktree_remove_command?: string;
  repositories: Record<string, GuiRepoSettings>;
  workspace_auto_sync: Record<string, GuiWorkspaceAutoSyncSettings>;
  terminal_transport?: Record<string, { surface_codecs: boolean }>;
  /**
   * Who this World is to the people it shares with (`share/world-id.ts`);
   * absent until it first shares. No settings answer carries it.
   */
  share_world_id?: string;
  custom: Record<string, unknown>;
  /**
   * Browser-agnostic interface preferences, namespaced by key (for example
   * `keyboardShortcuts`). The server never interprets a value: the frontend
   * owns each schema and validates on read, so a preference can change shape
   * without a server release. Kept here rather than in `localStorage` so one
   * user carries the same interface across every browser they open.
   */
  ui: Record<string, unknown>;
};

/** Namespaces are addressed by RPC, so keep them to unmistakable identifiers. */
const UI_SETTING_KEY_RE = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
/** A preference is configuration, not storage; refuse anything of size. */
export const UI_SETTING_MAX_BYTES = 64 * 1024;

export function uiSettingKeyIsValid(key: unknown): key is string {
  return typeof key === "string" && UI_SETTING_KEY_RE.test(key);
}

/** Rejects values that cannot round-trip through settings.json, or are huge. */
export function uiSettingValueError(value: unknown): string | null {
  if (value === undefined) return null;
  let encoded: string;
  try {
    encoded = JSON.stringify(value) ?? "";
  } catch {
    return "Preference value must be JSON-serializable.";
  }
  if (!encoded) return "Preference value must be JSON-serializable.";
  const bytes = Buffer.byteLength(encoded, "utf8");
  if (bytes > UI_SETTING_MAX_BYTES) {
    return `Preference value is ${bytes} bytes; the limit is ${UI_SETTING_MAX_BYTES}.`;
  }
  return null;
}

export const DEFAULT_WORKSPACE_AUTO_SYNC_INTERVAL_MINUTES = 10;

export function defaultGuiSettings(): GuiSettings {
  return {
    version: 1,
    title_suffix: "",
    auto_rename_agent_tabs: true,
    repositories: {},
    workspace_auto_sync: {},
    terminal_transport: {},
    custom: {},
    ui: {},
  };
}

function storedTitleSuffix(value: unknown): string {
  try {
    return normalizeTitleSuffix(value ?? "");
  } catch {
    return "";
  }
}

/** Returns a trimmed absolute directory, or undefined when unset or invalid. */
export function normalizeWorktreeDirectory(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim().replace(/(?<=.)\/+$/, "");
  return trimmed.startsWith("/") ? trimmed : undefined;
}

export const WORKTREE_COMMAND_MAX_LENGTH = 4096;

/** Returns a trimmed command template, or undefined when unset or invalid. */
export function normalizeWorktreeCommand(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed &&
    trimmed.length <= WORKTREE_COMMAND_MAX_LENGTH &&
    !trimmed.includes("\0")
    ? trimmed
    : undefined;
}

/** The repository's worktree command, else the global default. */
export function worktreeCommandFor(
  settings: GuiSettings,
  repoKey?: string | null,
): string | undefined {
  return (
    (repoKey ? settings.repositories[repoKey]?.worktree_command : undefined) ??
    settings.worktree_command
  );
}

/** The repository's worktree removal command, else the global default. */
export function worktreeRemoveCommandFor(
  settings: GuiSettings,
  repoKey?: string | null,
): string | undefined {
  return (
    (repoKey
      ? settings.repositories[repoKey]?.worktree_remove_command
      : undefined) ?? settings.worktree_remove_command
  );
}

function normalizeGuiSettings(
  raw: unknown,
  runtimeStatusMigrated = false,
): GuiSettings {
  const obj = raw && typeof raw === "object" ? (raw as any) : {};
  const repositories =
    obj.repositories && typeof obj.repositories === "object"
      ? obj.repositories
      : {};
  const normalizedRepos: Record<string, GuiRepoSettings> = {};
  for (const [key, value] of Object.entries(repositories)) {
    if (!value || typeof value !== "object") continue;
    const repo = value as any;
    normalizedRepos[key] = {
      worktree_hooks_enabled:
        typeof repo.worktree_hooks_enabled === "boolean"
          ? repo.worktree_hooks_enabled
          : undefined,
      worktree_directory: normalizeWorktreeDirectory(repo.worktree_directory),
      worktree_command: normalizeWorktreeCommand(repo.worktree_command),
      worktree_remove_command: normalizeWorktreeCommand(
        repo.worktree_remove_command,
      ),
      custom:
        repo.custom && typeof repo.custom === "object"
          ? (repo.custom as Record<string, unknown>)
          : undefined,
    };
  }
  const workspaceAutoSync =
    obj.workspace_auto_sync && typeof obj.workspace_auto_sync === "object"
      ? obj.workspace_auto_sync
      : {};
  const normalizedWorkspaceAutoSync: Record<
    string,
    GuiWorkspaceAutoSyncSettings
  > = {};
  for (const [key, value] of Object.entries(workspaceAutoSync)) {
    if (!value || typeof value !== "object") continue;
    const entry = value as any;
    normalizedWorkspaceAutoSync[key] = {
      enabled: entry.enabled === true,
      interval_minutes:
        typeof entry.interval_minutes === "number" &&
        Number.isFinite(entry.interval_minutes) &&
        entry.interval_minutes >= 1
          ? Math.round(entry.interval_minutes)
          : DEFAULT_WORKSPACE_AUTO_SYNC_INTERVAL_MINUTES,
      checkout_path:
        typeof entry.checkout_path === "string"
          ? entry.checkout_path
          : undefined,
      host: typeof entry.host === "string" ? entry.host : undefined,
      ...(!runtimeStatusMigrated
        ? {
            last_run_at:
              typeof entry.last_run_at === "string"
                ? entry.last_run_at
                : undefined,
            last_status: [
              "updated",
              "up_to_date",
              "skipped",
              "failed",
            ].includes(entry.last_status)
              ? (entry.last_status as WorkspaceAutoSyncStatus)
              : undefined,
            last_message:
              typeof entry.last_message === "string"
                ? entry.last_message
                : undefined,
            last_branch:
              typeof entry.last_branch === "string"
                ? entry.last_branch
                : undefined,
          }
        : {}),
    };
  }
  return {
    version: 1,
    title_suffix: storedTitleSuffix(obj.title_suffix),
    auto_rename_agent_tabs:
      typeof obj.auto_rename_agent_tabs === "boolean"
        ? obj.auto_rename_agent_tabs
        : true,
    worktree_command: normalizeWorktreeCommand(obj.worktree_command),
    worktree_remove_command: normalizeWorktreeCommand(
      obj.worktree_remove_command,
    ),
    repositories: normalizedRepos,
    workspace_auto_sync: normalizedWorkspaceAutoSync,
    terminal_transport: Object.fromEntries(
      Object.entries(obj.terminal_transport ?? {}).flatMap(([key, value]) =>
        value &&
        typeof value === "object" &&
        typeof (value as { surface_codecs?: unknown }).surface_codecs ===
          "boolean"
          ? [
              [
                key,
                {
                  surface_codecs: (value as { surface_codecs: boolean })
                    .surface_codecs,
                },
              ],
            ]
          : [],
      ),
    ),
    share_world_id: isShareWorld(obj.share_world_id)
      ? obj.share_world_id
      : undefined,
    custom:
      obj.custom && typeof obj.custom === "object"
        ? (obj.custom as Record<string, unknown>)
        : {},
    ui:
      obj.ui && typeof obj.ui === "object" && !Array.isArray(obj.ui)
        ? Object.fromEntries(
            Object.entries(obj.ui as Record<string, unknown>).filter(
              ([key, value]) =>
                uiSettingKeyIsValid(key) && uiSettingValueError(value) === null,
            ),
          )
        : {},
  };
}

/** One World service's settings file, with its cache and write queue. */
export type GuiSettingsStore = {
  readonly path: string;
  read(): Promise<GuiSettings>;
  /**
   * Serialize configuration read-modify-write so concurrent RPC edits retain
   * each other. Runtime status has its own SQLite port after migration.
   */
  update(
    update: (current: GuiSettings) => GuiSettings | Promise<GuiSettings>,
    shouldCommit?: () => boolean,
  ): Promise<GuiSettings>;
  /**
   * Refuse every later write, then settle once the queued writes finish:
   * the service that owns this file is stopping.
   */
  close(): Promise<void>;
};

export function createGuiSettingsStore(
  path: string,
  options: {
    /** Set only after the worker has imported legacy history. */ runtimeStatusMigrated?: boolean;
  } = {},
): GuiSettingsStore {
  let cached: GuiSettings | null = null;
  let mutationQueue: Promise<void> = Promise.resolve();
  let temporaryFileSequence = 0;
  let closed = false;

  async function read(): Promise<GuiSettings> {
    if (cached) return cached;
    const file = Bun.file(path);
    if (!(await file.exists())) {
      cached = defaultGuiSettings();
      return cached;
    }
    try {
      cached = normalizeGuiSettings(
        JSON.parse(await file.text()),
        options.runtimeStatusMigrated,
      );
    } catch (e) {
      serverLogger.child("settings").warn("ignoring invalid settings", {
        path,
        error: e,
      });
      cached = defaultGuiSettings();
    }
    return cached;
  }

  async function persist(
    settings: GuiSettings,
    shouldCommit: () => boolean,
  ): Promise<GuiSettings> {
    const temporaryPath = `${path}.${process.pid}.${++temporaryFileSequence}.tmp`;
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    const normalized = normalizeGuiSettings(
      settings,
      options.runtimeStatusMigrated,
    );
    try {
      if (!shouldCommit()) throw new Error("settings update cancelled");
      await writeFile(
        temporaryPath,
        `${JSON.stringify(normalized, null, 2)}\n`,
        { mode: 0o600, flag: "wx" },
      );
      if (!shouldCommit()) throw new Error("settings update cancelled");
      await rename(temporaryPath, path);
    } catch (error) {
      await rm(temporaryPath, { force: true }).catch(() => undefined);
      throw error;
    }
    cached = normalized;
    return normalized;
  }

  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = mutationQueue.then(operation);
    mutationQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  return {
    path,
    read,
    update: (update, shouldCommit = () => true) =>
      enqueue(async () => {
        if (closed) throw new Error("World storage is closed");
        // A close while this update runs cancels it before it commits.
        const open = () => !closed && shouldCommit();
        const current = await read();
        if (!open()) throw new Error("settings update cancelled");
        const next = await update(current);
        if (!open()) throw new Error("settings update cancelled");
        return persist(next, open);
      }),
    close() {
      closed = true;
      return mutationQueue;
    },
  };
}

export function terminalSurfaceCodecsEnabled(
  settings: GuiSettings,
  connectionId = STARTUP_DEFAULT_CONNECTION_ID,
): boolean {
  const configured =
    settings.terminal_transport?.[connectionId] ??
    (connectionId === STARTUP_DEFAULT_CONNECTION_ID
      ? settings.terminal_transport?.[LEGACY_DEFAULT_CONNECTION_ID]
      : undefined);
  return configured?.surface_codecs !== false;
}

export function connectionSettingsPrefix(connectionId?: string | null): string {
  return connectionId && connectionId !== STARTUP_DEFAULT_CONNECTION_ID
    ? `connection:${encodeURIComponent(connectionId)}:`
    : "";
}

export function repoSettingsKey(
  rawRepoKey: string,
  host?: string | null,
  connectionId?: string | null,
): string {
  return `${connectionSettingsPrefix(connectionId)}${host ? `ssh:${host}` : "local"}:${rawRepoKey}`;
}

export function workspaceRepoSettingsKey(
  workspace: any,
  host?: string | null,
  connectionId?: string | null,
): string | null {
  const raw =
    (typeof workspace?.worktree?.repo_key === "string" &&
      workspace.worktree.repo_key) ||
    (typeof workspace?.worktree?.repo_root === "string" &&
      workspace.worktree.repo_root) ||
    workspaceSourceCheckoutPath(workspace);
  return raw ? repoSettingsKey(raw, host, connectionId) : null;
}

export function workspaceAutoSyncSettingsKey(
  checkoutPath: string,
  host?: string | null,
  connectionId?: string | null,
): string | null {
  const path = checkoutPath.trim();
  return path ? repoSettingsKey(path, host, connectionId) : null;
}

export async function repoWorktreeHooksEnabled(
  readSettings: () => Promise<GuiSettings>,
  repoKey?: string | null,
): Promise<boolean> {
  if (!repoKey) return true;
  const settings = await readSettings();
  return settings.repositories[repoKey]?.worktree_hooks_enabled !== false;
}

export async function repoWorktreeDirectory(
  readSettings: () => Promise<GuiSettings>,
  repoKey?: string | null,
): Promise<string | undefined> {
  if (!repoKey) return undefined;
  const settings = await readSettings();
  return settings.repositories[repoKey]?.worktree_directory;
}
