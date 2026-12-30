import { resolveRepoSettingsKey } from "../worktree/settings-key";
import type { HostResources } from "../adapters/runtime-ports";
import type { RuntimeStatusPort } from "../storage/runtime-status";
import { commandReplies } from "../verbs/replies";
import {
  WorktreeHookConfigError,
  type createWorktreeHookRunner,
} from "../worktree/worktree-hooks";
import type { ServerWebSocket } from "bun";
import {
  CONNECTION_CHANGED_DURING_REQUEST,
  serializeConnectionEnvelope,
} from "../connections/protocol";
import { LEGACY_DEFAULT_CONNECTION_ID } from "../connections/types";
import {
  connectionSettingsPrefix,
  DEFAULT_WORKSPACE_AUTO_SYNC_INTERVAL_MINUTES,
  type GuiRepoSettings,
  type GuiSettings,
  type GuiSettingsStore,
  normalizeWorktreeCommand,
  normalizeWorktreeDirectory,
  repoWorktreeDirectory,
  repoWorktreeHooksEnabled,
  terminalSurfaceCodecsEnabled,
  uiSettingKeyIsValid,
  uiSettingValueError,
  workspaceAutoSyncSettingsKey,
  WORKTREE_COMMAND_MAX_LENGTH,
} from "../config/gui-settings";
import { worktreeCommandTemplateError } from "../worktree/command-template";
import {
  checkoutPath as workspaceCheckoutPath,
  sourceCheckoutPath as workspaceSourceCheckoutPath,
} from "../workspace/utils";

/** The refusal for a worktree command template, if any. */
function worktreeCommandRefusal(
  raw: string,
  command: string | undefined,
): string | undefined {
  if (raw && !command) return INVALID_WORKTREE_COMMAND;
  return command ? worktreeCommandTemplateError(command) : undefined;
}

const INVALID_WORKTREE_COMMAND = `worktree_command must be at most ${WORKTREE_COMMAND_MAX_LENGTH} characters without NUL bytes`;

type ReadWorktreeHooks = ReturnType<
  typeof createWorktreeHookRunner
>["readWorktreeHooks"];

export function createSettingsRpcHandler(args: {
  connectionId?: string;
  connectionGeneration?: number;
  runtimeStatus: Pick<RuntimeStatusPort, "get">;
  /** The service's settings file. */
  settings: Pick<GuiSettingsStore, "path" | "read" | "update">;
  resources: HostResources;
  sshHost: () => string | undefined;
  runGit?: import("../workspace/file-types").RunProcessWithCodeTimeout;
  readWorktreeHooks: ReadWorktreeHooks;
  resolveWorkspaceGitRoot: (workspaceId: string) => Promise<{
    workspace: any;
    root: string;
  }>;
  workspaceAutoSyncIsRunning: (key: string) => boolean;
  onWorkspaceAutoSyncSettingsChanged: (key: string, enabled: boolean) => void;
  onAgentAutoRenameSettingsChanged?: () => void;
  onTerminalTransportSettingsChanged?: (enabled: boolean) => void;
  safeSend: (
    ws: ServerWebSocket<unknown>,
    payload: string,
    context?: string,
  ) => boolean;
  markRpcError: (
    ws: ServerWebSocket<unknown>,
    id: string | null | undefined,
    detail?: string,
  ) => void;
}) {
  // Project status only into wire replies; configuration callbacks stay file-only.
  const projectSettings = (settings: GuiSettings): GuiSettings => ({
    ...settings,
    workspace_auto_sync: Object.fromEntries(
      Object.entries(settings.workspace_auto_sync).map(([key, entry]) => [
        key,
        { ...entry, ...args.runtimeStatus.get(key) },
      ]),
    ),
  });
  const readSettings = async () => projectSettings(await args.settings.read());
  const updateSettings: GuiSettingsStore["update"] = async (
    update,
    shouldCommit,
  ) => projectSettings(await args.settings.update(update, shouldCommit));
  const serialize = (message: Record<string, unknown>) =>
    args.connectionId
      ? serializeConnectionEnvelope(
          args.connectionId,
          message,
          args.connectionGeneration,
        )
      : JSON.stringify(message);

  async function repoSettingsKey(workspace: any) {
    return resolveRepoSettingsKey(
      workspace,
      args.sshHost(),
      args.connectionId,
      await readSettings(),
      args.runGit,
    );
  }

  async function worktreeCommandReply(key: string | null) {
    const settings = await readSettings();
    return {
      worktree_command:
        (key ? settings.repositories[key]?.worktree_command : undefined) ??
        null,
      default_worktree_command: settings.worktree_command ?? null,
      worktree_remove_command:
        (key
          ? settings.repositories[key]?.worktree_remove_command
          : undefined) ?? null,
      default_worktree_remove_command: settings.worktree_remove_command ?? null,
    };
  }

  function ownsSettingsKey(key: string): boolean {
    const host = args.sshHost();
    const prefix = `${connectionSettingsPrefix(args.connectionId)}${host ? `ssh:${host}` : "local"}:`;
    return key.startsWith(prefix);
  }

  return async function handleSettingsRpc(
    ws: ServerWebSocket<unknown>,
    id: string,
    method: string,
    params: Record<string, unknown>,
    requestIsCurrent: () => boolean = () => true,
    /** A World action's outcome (world-one-object 14.1, rpc-dispatch.ts). */
    outcome?: (failure?: string) => void,
  ) {
    const { fail, reply } = commandReplies({
      id,
      method,
      current: requestIsCurrent,
      error: (message) => args.markRpcError(ws, id, message),
      send: (message, context) => {
        outcome?.(
          message.error
            ? String((message.error as { message?: unknown }).message)
            : undefined,
        );
        return args.safeSend(ws, serialize(message), context);
      },
    });
    try {
      if (!requestIsCurrent()) return fail(CONNECTION_CHANGED_DURING_REQUEST);
      if (method === "settings.agent_auto_rename.get") {
        const settings = await readSettings();
        return reply({
          enabled: settings.auto_rename_agent_tabs !== false,
        });
      }
      if (method === "settings.agent_auto_rename.update") {
        if (
          typeof params.enabled !== "boolean" ||
          Object.keys(params).some((key) => key !== "enabled")
        )
          return fail(
            "settings.agent_auto_rename.update requires only a boolean enabled",
          );
        const enabled = params.enabled;
        const settings = await updateSettings(
          (current) => ({
            ...current,
            auto_rename_agent_tabs: enabled,
          }),
          requestIsCurrent,
        );
        args.onAgentAutoRenameSettingsChanged?.();
        return reply({
          enabled: settings.auto_rename_agent_tabs !== false,
        });
      }
      if (method === "settings.terminal_transport.get") {
        const settings = await readSettings();
        return reply({
          surface_codecs: terminalSurfaceCodecsEnabled(
            settings,
            args.connectionId,
          ),
        });
      }
      if (method === "settings.terminal_transport.update") {
        if (
          typeof params.surface_codecs !== "boolean" ||
          Object.keys(params).some((key) => key !== "surface_codecs")
        )
          return fail(
            "settings.terminal_transport.update requires only a boolean surface_codecs",
          );
        const enabled = params.surface_codecs;
        const connectionId = args.connectionId ?? LEGACY_DEFAULT_CONNECTION_ID;
        let changed = false;
        const settings = await updateSettings((current) => {
          changed =
            terminalSurfaceCodecsEnabled(current, connectionId) !== enabled;
          return {
            ...current,
            terminal_transport: {
              ...current.terminal_transport,
              [connectionId]: { surface_codecs: enabled },
            },
          };
        }, requestIsCurrent);
        if (changed) args.onTerminalTransportSettingsChanged?.(enabled);
        return reply({
          surface_codecs: terminalSurfaceCodecsEnabled(settings, connectionId),
        });
      }
      if (method === "settings.get") {
        const settings = await readSettings();
        return reply({ settings, path: args.settings.path });
      }
      if (method === "settings.worktree_directory.get") {
        const workspaceId = String(params.workspace_id ?? "");
        if (!workspaceId) {
          return fail("settings.worktree_directory.get requires workspace_id");
        }
        const workspaceResult = await args.resources.getWorkspace({
          workspace_id: workspaceId,
        });
        const key = await repoSettingsKey(workspaceResult?.workspace);
        return reply({
          workspace_id: workspaceId,
          key,
          worktree_directory:
            (await repoWorktreeDirectory(readSettings, key)) ?? null,
        });
      }
      if (method === "settings.worktree_hooks.get") {
        const workspaceId = String(params.workspace_id ?? "");
        if (!workspaceId) {
          return fail("settings.worktree_hooks.get requires workspace_id");
        }
        const workspaceResult = await args.resources.getWorkspace({
          workspace_id: workspaceId,
        });
        const workspace = workspaceResult?.workspace;
        if (!workspace?.worktree && !workspaceCheckoutPath(workspace)) {
          return reply({
            workspace_id: workspaceId,
            key: null,
            enabled: true,
            hooks: {},
            config_path: null,
            config_source: null,
            paseo_path: null,
            error: "workspace has no worktree metadata",
          });
        }
        const key = await repoSettingsKey(workspace);
        const checkoutPath = workspaceCheckoutPath(workspace);
        const sourceCheckoutPath = workspaceSourceCheckoutPath(workspace);
        let loaded: Awaited<ReturnType<ReadWorktreeHooks>> = null;
        let readError: string | undefined;
        let configPath: string | null = null;
        let configSource: "roamgate" | "paseo" | null = null;
        try {
          loaded = await args.readWorktreeHooks(
            checkoutPath,
            sourceCheckoutPath,
          );
        } catch (e) {
          readError = (e as Error).message;
          if (e instanceof WorktreeHookConfigError) {
            configPath = e.path;
            configSource = e.source;
          }
        }
        configPath = loaded?.path ?? configPath;
        configSource = loaded?.source ?? configSource;
        return reply({
          workspace_id: workspaceId,
          key,
          enabled: await repoWorktreeHooksEnabled(readSettings, key),
          worktree_directory:
            (await repoWorktreeDirectory(readSettings, key)) ?? null,
          ...(await worktreeCommandReply(key)),
          repo_name: workspace?.worktree?.repo_name,
          repo_root: workspace?.worktree?.repo_root,
          checkout_path: checkoutPath,
          source_checkout_path: sourceCheckoutPath,
          config_path: configPath,
          config_source: configSource,
          paseo_path: configSource === "paseo" ? configPath : null,
          hooks: loaded?.config ?? {},
          error: readError,
        });
      }
      if (method === "settings.workspace_auto_sync.get") {
        const workspaceId = String(params.workspace_id ?? "");
        if (!workspaceId) {
          return fail("settings.workspace_auto_sync.get requires workspace_id");
        }
        const { workspace, root } =
          await args.resolveWorkspaceGitRoot(workspaceId);
        const key = workspaceAutoSyncSettingsKey(
          root,
          args.sshHost(),
          args.connectionId,
        );
        if (!key) {
          return fail("workspace has no checkout path");
        }
        const settings = await readSettings();
        const entry = settings.workspace_auto_sync[key];
        const status = args.runtimeStatus.get(key);
        return reply({
          workspace_id: workspaceId,
          workspace_label: workspace?.label,
          checkout_path: root,
          key,
          enabled: entry?.enabled === true,
          interval_minutes:
            entry?.interval_minutes ??
            DEFAULT_WORKSPACE_AUTO_SYNC_INTERVAL_MINUTES,
          last_run_at: status?.last_run_at,
          last_status: status?.last_status,
          last_message: status?.last_message,
          last_branch: status?.last_branch,
          running: args.workspaceAutoSyncIsRunning(key),
        });
      }
      if (method === "settings.workspace_auto_sync.list") {
        const settings = await readSettings();
        return reply({
          configs: Object.entries(settings.workspace_auto_sync)
            .filter(([key]) => ownsSettingsKey(key))
            .map(([key, entry]) => ({
              key,
              ...entry,
              ...args.runtimeStatus.get(key),
              running: args.workspaceAutoSyncIsRunning(key),
            }))
            .sort((a, b) => a.key.localeCompare(b.key)),
          path: args.settings.path,
        });
      }
      if (method === "settings.workspace_auto_sync.update_key") {
        const key = String(params.key ?? "");
        if (!key) {
          return fail("settings.workspace_auto_sync.update_key requires key");
        }
        if (typeof params.enabled !== "boolean") {
          return fail(
            "settings.workspace_auto_sync.update_key requires enabled",
          );
        }
        if (!ownsSettingsKey(key)) {
          return fail(
            "workspace auto-sync config belongs to another connection",
          );
        }
        const enabled = params.enabled;
        const updated = await updateSettings((current) => {
          const existing = current.workspace_auto_sync[key];
          if (!existing) {
            throw new Error(`unknown workspace auto-sync config: ${key}`);
          }
          const entry = { ...existing, enabled };
          return {
            ...current,
            workspace_auto_sync: {
              ...current.workspace_auto_sync,
              [key]: entry,
            },
          };
        }, requestIsCurrent);
        if (!requestIsCurrent()) {
          return fail(CONNECTION_CHANGED_DURING_REQUEST);
        }
        const entry = updated.workspace_auto_sync[key];
        args.onWorkspaceAutoSyncSettingsChanged(key, enabled);
        return reply({ key, ...entry, ...args.runtimeStatus.get(key) });
      }
      if (method === "settings.workspace_auto_sync.update") {
        const workspaceId = String(params.workspace_id ?? "");
        if (!workspaceId) {
          return fail(
            "settings.workspace_auto_sync.update requires workspace_id",
          );
        }
        if (typeof params.enabled !== "boolean") {
          return fail("settings.workspace_auto_sync.update requires enabled");
        }
        const enabled = params.enabled;
        const { workspace, root } =
          await args.resolveWorkspaceGitRoot(workspaceId);
        const key = workspaceAutoSyncSettingsKey(
          root,
          args.sshHost(),
          args.connectionId,
        );
        if (!key) {
          return fail("workspace has no checkout path");
        }
        const updated = await updateSettings((current) => {
          const existing = current.workspace_auto_sync[key];
          const entry = {
            enabled,
            interval_minutes:
              existing?.interval_minutes ??
              DEFAULT_WORKSPACE_AUTO_SYNC_INTERVAL_MINUTES,
            checkout_path: root,
            host: args.sshHost(),
          };
          return {
            ...current,
            workspace_auto_sync: {
              ...current.workspace_auto_sync,
              [key]: entry,
            },
          };
        }, requestIsCurrent);
        if (!requestIsCurrent()) {
          return fail(CONNECTION_CHANGED_DURING_REQUEST);
        }
        const entry = updated.workspace_auto_sync[key];
        args.onWorkspaceAutoSyncSettingsChanged(key, enabled);
        return reply({
          workspace_id: workspaceId,
          workspace_label: workspace?.label,
          key,
          ...entry,
          ...args.runtimeStatus.get(key),
          running: args.workspaceAutoSyncIsRunning(key),
        });
      }
      if (method === "settings.update_repo") {
        const key = String(params.key ?? "");
        if (!key) return fail("settings.update_repo requires key");
        if (!ownsSettingsKey(key)) {
          return fail("repository settings belong to another connection");
        }
        const patch =
          params.settings && typeof params.settings === "object"
            ? (params.settings as Partial<GuiRepoSettings>)
            : {};
        let command: string | undefined;
        if (patch.worktree_command !== undefined) {
          const raw = String(patch.worktree_command ?? "").trim();
          command = normalizeWorktreeCommand(raw);
          const refusal = worktreeCommandRefusal(raw, command);
          if (refusal) return fail(refusal);
        }
        let removeCommand: string | undefined;
        if (patch.worktree_remove_command !== undefined) {
          const raw = String(patch.worktree_remove_command ?? "").trim();
          removeCommand = normalizeWorktreeCommand(raw);
          const refusal = worktreeCommandRefusal(raw, removeCommand);
          if (refusal) return fail(refusal);
        }
        let directory: string | undefined;
        if (patch.worktree_directory !== undefined) {
          const raw = String(patch.worktree_directory ?? "").trim();
          directory = normalizeWorktreeDirectory(raw);
          if (raw && !directory) {
            return fail("worktree_directory must be an absolute path");
          }
        }
        const settings = await updateSettings((current) => {
          const existing = current.repositories[key] ?? {};
          const next: GuiRepoSettings = { ...existing };
          if (typeof patch.worktree_hooks_enabled === "boolean") {
            next.worktree_hooks_enabled = patch.worktree_hooks_enabled;
          }
          if (patch.worktree_directory !== undefined) {
            next.worktree_directory = directory;
          }
          if (patch.worktree_command !== undefined) {
            next.worktree_command = command;
          }
          if (patch.worktree_remove_command !== undefined) {
            next.worktree_remove_command = removeCommand;
          }
          if (patch.custom && typeof patch.custom === "object") {
            next.custom = { ...(existing.custom ?? {}), ...patch.custom };
          }
          return {
            ...current,
            repositories: {
              ...current.repositories,
              [key]: next,
            },
          };
        }, requestIsCurrent);
        const next = settings.repositories[key];
        return reply({ settings, repo: next, key });
      }
      if (method === "settings.worktree_command.update") {
        const raw = String(params.command ?? "").trim();
        const command = normalizeWorktreeCommand(raw);
        const refusal = worktreeCommandRefusal(raw, command);
        if (refusal) return fail(refusal);
        // The removal command changes only when given.
        const rawRemove =
          params.remove_command === undefined
            ? undefined
            : String(params.remove_command ?? "").trim();
        const removeCommand =
          rawRemove === undefined
            ? undefined
            : normalizeWorktreeCommand(rawRemove);
        const removeRefusal =
          rawRemove === undefined
            ? undefined
            : worktreeCommandRefusal(rawRemove, removeCommand);
        if (removeRefusal) return fail(removeRefusal);
        const settings = await updateSettings(
          (current) => ({
            ...current,
            worktree_command: command,
            ...(rawRemove === undefined
              ? {}
              : { worktree_remove_command: removeCommand }),
          }),
          requestIsCurrent,
        );
        return reply({
          worktree_command: settings.worktree_command ?? null,
          worktree_remove_command: settings.worktree_remove_command ?? null,
        });
      }
      return fail(`unknown settings method: ${method}`);
    } catch (e) {
      return fail((e as Error).message);
    }
  };
}

/**
 * Server-wide interface preferences (keyboard shortcuts, World's "Group
 * runtimes") in the service's own settings, available without a ready Herdr
 * connection. Values are bounded JSON with no execution meaning.
 *
 * Every committed update carries a `revision`, increasing in commit order
 * for the life of this service, and `get` answers with a revision no newer
 * than the values it returns. Browsers follow the values through the World
 * publication (service/world-commands.ts), which carries them under its own
 * revision. `only_if_absent: true` stores the value
 * only while the key has none, decided inside the serialized writer, so a
 * browser's one-time migration never replaces a value another browser saved;
 * the answer is the key's value either way, with the value it held before.
 */
export function createUiSettingsRpcHandler(args: {
  readSettings: () => Promise<GuiSettings>;
  updateSettings: GuiSettingsStore["update"];
}) {
  const { readSettings, updateSettings } = args;
  /** The last revision handed to a writer, and the last one committed. */
  let issued = 0;
  let committed = 0;
  return async (method: string, params: Record<string, unknown>) => {
    if (method === "bridge.ui_settings.get") {
      // Read before the settings, so the values are at least this new.
      const revision = committed;
      return { ui: (await readSettings()).ui, revision };
    }
    if (method !== "bridge.ui_settings.update")
      throw new Error("Unknown UI settings method");
    const key = params.key;
    if (!uiSettingKeyIsValid(key))
      throw new Error(
        "UI settings require key matching [A-Za-z][A-Za-z0-9_.-]{0,63}",
      );
    const valueError = uiSettingValueError(params.value);
    if (valueError) throw new Error(valueError);
    const onlyIfAbsent = params.only_if_absent === true;
    let revision = 0;
    let before: unknown = null;
    const settings = await updateSettings((current) => {
      revision = ++issued;
      before = current.ui[key] ?? null;
      if (onlyIfAbsent && current.ui[key] !== undefined) return current;
      const ui = { ...current.ui };
      if (params.value === undefined) delete ui[key];
      else ui[key] = params.value;
      return { ...current, ui };
    });
    committed = Math.max(committed, revision);
    return { key, value: settings.ui[key] ?? null, before, revision };
  };
}
