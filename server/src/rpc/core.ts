import { isLocalCoreAddress } from "../../../shared/coreAddress";
import {
  coreFiles,
  coreHarnessRunner,
  hostHarnessKinds,
} from "../agent/host-harnesses";
import {
  claimLaunchFile,
  launchedProfile,
  launchFileOwner,
  resolveLaunchAttach,
} from "../agent/profile-attach";
import { profileLaunch } from "../agent/profile-launch";
import type { PublishedConversations } from "../agent/published-conversation";
import { defaultGuiSettings, type GuiSettings } from "../config/gui-settings";
import type {
  ConnectionManager,
  ReadyRuntimeLease,
} from "../connections/manager";
import type { PublicCoreConnectionProfile } from "../connections/profiles";
import { createCoreConnections } from "../herdr-core/connections";
import { coreHarnessNames } from "../herdr-core/harness";
import type { CoreHost } from "../herdr-core/host";
import {
  coreHarnessReadiness,
  coreHostForProfile,
  resolveCoreExecutable,
} from "../herdr-core/host";
import {
  type CoreHostRuntime,
  coreHostRuntimes,
} from "../herdr-core/host-runtime";
import {
  CoreOperationRefused,
  closeCoreRoom,
  coreRoomTerminals,
  createCoreRoom,
  killCore,
  launchCore,
  parseCoreKillConfirmation,
  planCoreKill,
} from "../herdr-core/operations";
import type { CoreConnectionRuntime } from "../herdr-core/runtime";
import { SharedRouteSlot } from "../herdr-core/share-route";
import { sharedRouteFolder } from "../herdr-core/ssh-forward";
import { moveCore } from "../herdr-core/town-move";
import {
  createCoreWorktree,
  listCoreWorktrees,
  openCoreWorktree,
  removeCoreWorktree,
} from "../herdr-core/worktrees";
import { vaultHarnessToken } from "../integrations/harness-tokens";
import type { Scheduler } from "../service/clock";
import { type SendModelCall, sendModelCall } from "../share/broker/broker";
import { openSharedRun, runTerminalState } from "../share/broker/launch";
import {
  createRunBrokers,
  type OpenRun,
  type RunBrokers,
} from "../share/broker/runs";
import { SharedInputGate } from "../share/drivers/gate";
import type { SharedRunToken } from "../share/harness/types";
import { createWorldKeys, type WorldKeys } from "../share/keys/world-keys";
import { startLoginProcess } from "../share/login/process";
import {
  type SharedRunPlan,
  SharedRunRefused,
  sharedRunPlan,
} from "../share/run-env";
import {
  claimShareTaskRun,
  type ShareTaskRunClaim,
  settleShareTaskRun,
} from "../share/tasks/runs";
import type { CoreTopologyPort } from "../storage/core-topology";
import { memoryCoreTopologyPort } from "../storage/core-topology";
import { inspectWorkspacePath } from "../workspace/path";
import { followCoreDeskMove } from "../world/agent-move-sides";
import { apartmentResumeLaunch } from "../world/apartment-resume";
import { settlingMessage } from "../world/move-settle";
import type { BridgeRpcContext } from "./context";
import { publishedCatalog } from "./launcher-probe";

/** A core connection's rooms and terminals, as a desk move reads them. */
async function coreDeskRows(lease: ReadyRuntimeLease<CoreConnectionRuntime>) {
  const operations = lease.runtime.operations;
  const [{ workspaces = [] }, { panes = [] }] = await Promise.all([
    operations.listWorkspaces(),
    operations.listTerminals(),
  ]);
  return {
    workspaces: workspaces.map((row) => String(row.workspace_id ?? "")),
    panes,
  };
}

/** What the world.core.* handlers act through. */
export type CoreRpcServices = {
  manager: ConnectionManager<CoreConnectionRuntime>;
  topology: CoreTopologyPort;
  /** Files, Git, hooks and worktrees of a core connection's generation (P4). */
  hostRuntime(lease: ReadyRuntimeLease<CoreConnectionRuntime>): CoreHostRuntime;
  /** Where the core of a connection runs, for finding executables. */
  host(connectionId: string): CoreHost | null;
  /** Whether a connection is a shared container (share-world D5). */
  sharedHost(connectionId: string): boolean;
  /** This World's own token for a harness; it never leaves the service. */
  sharedRunToken(harness: string): SharedRunToken | undefined;
  /** The model calls World makes for runs in a shared container (D5). */
  runBrokers?: RunBrokers;
  /** Who may type into a shared container (share-world D9). */
  sharedInput?: SharedInputGate;
  /** The ways into containers other people share (share-world D14). */
  sharedRoutes?: {
    slot: SharedRouteSlot;
    /** A new private folder for one share's known-hosts file. */
    makeFolder(uid: string): string;
    /** World's own SSH key and agent: every share container's login. */
    keys: WorldKeys;
  };
};

/**
 * herdr-core for the composed service: connections World never starts (it
 * observes, starts and ends terminals there), World's layout of each core
 * (M1: SQLite, or memory for test doubles) and the world.core.* services.
 */
type CoreConnectionsArgs = Parameters<typeof createCoreConnections>[0];
export function composeCore(
  args: Omit<
    CoreConnectionsArgs,
    "topology" | "profiles" | "sharedInput" | "sharedRoutes"
  > & {
    /** The profile service: core profiles in full, for where each runs. */
    profiles(): Omit<
      ReturnType<CoreConnectionsArgs["profiles"]>,
      "coreList"
    > & {
      coreList(): Array<PublicCoreConnectionProfile & { state: string }>;
    };
    topology?: CoreTopologyPort;
    /** The service's settings (repository hooks, worktree commands). */
    readSettings?(): Promise<GuiSettings>;
    /** World's published conversations, which Chat reads. */
    conversations?: PublishedConversations;
    /** The Vault file a shared run's token is read from; none in test doubles. */
    vaultPath?: string;
    scheduler: Scheduler;
    /** Makes a run's model calls; only tests send them elsewhere. */
    sendModelCall?: SendModelCall;
  },
) {
  const topology = args.topology ?? memoryCoreTopologyPort();
  const { readSettings, conversations, vaultPath, scheduler, ...connections } =
    args;
  const sharedInput = new SharedInputGate();
  const sharedRoutes = new SharedRouteSlot();
  // Made only when a share container is first reached; ended with World.
  const worldKeys = createWorldKeys();
  const runBrokers = createRunBrokers({
    start: startLoginProcess,
    send: args.sendModelCall ?? sendModelCall,
    scheduler,
    terminal: (at, terminal) => runTerminalState(core.manager)(at, terminal),
  });
  const core = createCoreConnections({
    ...connections,
    observed(connectionId, generation) {
      runBrokers.changed();
      args.observed?.(connectionId, generation);
    },
    sharedInput: sharedInput.refusal,
    sharedRoutes,
    worldKeys,
    topology: () => topology,
  });
  const host = (connectionId: string) => {
    const profile = args
      .profiles()
      .coreList()
      .find((item) => item.id === connectionId);
    return profile ? coreHostForProfile(profile, { sharedRoutes }) : null;
  };
  const rpc: CoreRpcServices = {
    manager: core.manager,
    topology,
    host,
    runBrokers,
    sharedInput,
    sharedRoutes: {
      slot: sharedRoutes,
      makeFolder: sharedRouteFolder,
      keys: worldKeys,
    },
    sharedHost: (connectionId) =>
      args
        .profiles()
        .coreList()
        .some((item) => item.id === connectionId && item.type === "container"),
    sharedRunToken: (harness) =>
      vaultPath ? vaultHarnessToken(vaultPath, harness) : undefined,
    hostRuntime: coreHostRuntimes({
      host,
      conversations,
      onUploadCleanupError: (error) =>
        args.logger.warn("core upload cleanup failed", {
          error: (error as Error)?.message ?? String(error),
        }),
      readSettings: async (id) =>
        core.fixture.settingsFor(
          id,
          await (readSettings ?? (async () => defaultGuiSettings()))(),
        ),
    }),
  };
  const stop = async () => {
    await runBrokers.stop();
    await core.stop();
    await worldKeys.stop();
  };
  return { core: { ...core, stop }, rpc };
}

function addresses(value: unknown): string[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > 64)
    throw new CoreOperationRefused("Name the terminals to end.");
  return value.map((item) => {
    if (typeof item !== "string" || !isLocalCoreAddress(item))
      throw new CoreOperationRefused("Name the terminals to end.");
    return item;
  });
}

/**
 * Control of herdr-core connections (world.core.*). Each request names its
 * connection and the runtime generation it saw; the lease is taken only
 * from the core manager, so a TUI connection can never answer it.
 */
export async function handleCoreRpc(rpc: BridgeRpcContext): Promise<void> {
  const { id, method, params, sendReply, sendError } = rpc;
  const p = (params ?? {}) as Record<string, unknown>;
  const reply = (result: unknown): void => {
    sendReply({ id, result }, "world-core");
  };
  const core = rpc.services.coreControl;
  try {
    if (!core) throw new CoreOperationRefused("herdr-core is not available.");
    const connectionId = String(p.connection_id ?? "");
    if (!core.manager.has(connectionId))
      throw new CoreOperationRefused("That host is not a herdr-core host.");
    const lease = core.manager.readyRuntimeLease(connectionId);
    if (
      !lease ||
      lease.generation !== p.connection_generation ||
      !lease.isCurrent()
    )
      throw new CoreOperationRefused(
        "The host's herdr-core reconnected; look again and retry.",
      );
    const worktreeDeps = () => ({
      topology: core.topology,
      host: core.hostRuntime(lease),
    });
    const invalidate = () => {
      if (lease.isCurrent())
        rpc.services.publishWorldInvalidation(connectionId, lease.generation);
    };
    switch (method) {
      case "world.core.catalog": {
        // Every harness Herdr integrates, and whether this host has it: the
        // launcher offers the installed ones (core runs any program).
        const host = core.host(connectionId);
        if (!host)
          throw new CoreOperationRefused("World cannot reach that host");
        // The same harnesses and read World publishes for this host
        // (launcher-probe.ts): the registry's and every one core recognises.
        return reply(
          await publishedCatalog(
            { services: rpc.services, connectionId },
            lease.generation,
            async () => hostHarnessKinds(coreHarnessNames()),
            (kinds) => coreHarnessReadiness(host, kinds),
          ),
        );
      }
      case "world.core.launch": {
        const profileId = typeof p.profile_id === "string" ? p.profile_id : "";
        const profile = profileId
          ? rpc.services.profiles().profile(profileId)
          : null;
        if (profileId && !profile)
          throw new CoreOperationRefused("That profile no longer exists.");
        const shell = p.shell === true;
        const resume =
          typeof p.resume_resident === "string" ? p.resume_resident : null;
        const launch = shell
          ? null
          : resume
            ? apartmentResumeLaunch(
                rpc.services.apartments?.apartments.get(resume),
                connectionId,
              )
            : profileLaunch(profile ?? null, {
                kind: String(p.kind ?? ""),
                label: String(p.label ?? "")
                  .trim()
                  .slice(0, 64),
                text: String(p.text ?? "").slice(0, 16_000),
              });
        // In a shared container a harness runs only headless, started
        // directly, and World makes its model calls with this World's own
        // token, which never enters the container (share-world D5).
        let sharedRun: SharedRunPlan | undefined;
        // A run on a share task: its owner's, or a helper's who chose to
        // help, one at a time, in the task's worktree (share-world D6).
        let taskRun: ShareTaskRunClaim | null = null;
        let access: OpenRun | null = null;
        const host = core.host(connectionId);
        try {
          const sharedHost = core.sharedHost(connectionId);
          sharedRun = sharedRunPlan(
            {
              sharedHost,
              kind: launch ? launch.kind : null,
              profile: profile !== null,
              resume: resume !== null,
              prompt: launch ? launch.text : "",
            },
            { token: core.sharedRunToken },
          );
          const at = {
            connection_id: connectionId,
            generation: lease.generation,
          };
          taskRun = await claimShareTaskRun(rpc.services.shareTasks, {
            sharedHost,
            at,
            taskId: p.share_task,
            help: p.help === true,
          });
          if (sharedRun)
            access = await openSharedRun(sharedRun, {
              brokers: core.runBrokers,
              at,
              host,
              token: core.sharedRunToken,
              standing: (id) =>
                rpc.services.sharing?.service?.standing(id) ?? (() => true),
              uncontained: (id) =>
                rpc.services.sharing?.service?.uncontained(id) ?? false,
              claim: taskRun,
            });
        } catch (error) {
          if (error instanceof SharedRunRefused)
            throw new CoreOperationRefused(error.message);
          throw error;
        }
        // The core's own file API on its host (agent-university D5).
        const files = coreFiles(lease.runtime);
        const runner =
          host && files ? coreHarnessRunner(files, host.windows) : null;
        let launchFile: string | undefined;
        let note: string | undefined;
        /** The folder the run's terminal starts in: the run starts there too. */
        let runCwd: string | undefined;
        const launched = await launchCore(
          lease,
          {
            workspaceId: String(p.workspace_id ?? ""),
            ...(taskRun ? { cwd: taskRun.cwd } : {}),
            kind: launch ? launch.kind : null,
            label: launch
              ? launch.label
              : String(p.label ?? "Shell")
                  .trim()
                  .slice(0, 64),
            // The terminal shows the run, which the relay starts under the
            // starter's own account once the terminal is there (D17).
            ...(sharedRun && access
              ? {
                  text: "",
                  program: access.terminal,
                  prepare: async (cwd: string | undefined) => {
                    runCwd = cwd;
                    return {};
                  },
                }
              : {
                  ...(launch?.args ? { args: launch.args } : {}),
                  text: launch ? launch.text : "",
                }),
            ...(typeof p.parent_pane_id === "string"
              ? { spawnedBy: p.parent_pane_id }
              : {}),
            // A shell started as a desk of the room (world.create) is
            // placed there; an agent always is.
            ...(p.place === true ? { place: true } : {}),
            // What the profile names, resolved on the core's host in the
            // room's folder, or refused before start (agent-university D7).
            ...(profile && launch && !resume
              ? {
                  prepare: async (cwd: string | undefined) => {
                    if (!runner)
                      throw new Error("World cannot reach that host");
                    // Core keeps the per-launch file beside the
                    // terminal (towns-per-host D4).
                    const prepared = await resolveLaunchAttach(profile, {
                      runner,
                      cwd: cwd ?? "",
                      hostLabel: host?.destination ?? "this computer",
                      put: lease.runtime.offers("terminal.put"),
                    });
                    launchFile = prepared.file;
                    note = prepared.note;
                    return {
                      args: profileLaunch(
                        launchedProfile(profile, prepared),
                        { kind: "", label: "", text: "" },
                        prepared.attach,
                      ).args,
                      ...(prepared.put ? { file: prepared.put } : {}),
                    };
                  },
                }
              : {}),
          },
          {
            topology: core.topology,
            resolveExecutable: (kind) => {
              if (!host) throw new Error("World cannot reach that host");
              return resolveCoreExecutable(host, kind);
            },
          },
        ).catch((error: unknown) => {
          access?.end();
          throw error;
        });
        // An uncertain start keeps no access: nobody knows its terminal.
        if ("terminal_id" in launched)
          await access?.started(launched.terminal_id, runCwd).catch(() => {
            note = "World couldn't start the run in its terminal.";
          });
        else access?.end();
        await settleShareTaskRun(taskRun, launched);
        // What the start left out (the host's harness files could not be read).
        const result =
          note && launched.status !== "failed"
            ? { ...launched, note }
            : launched;
        // The per-launch MCP file lives as long as its terminal.
        if (runner && launchFile && "terminal_id" in result)
          await claimLaunchFile(
            runner,
            launchFile,
            result.terminal_id,
            launchFileOwner(rpc.services.worldKey, connectionId),
          )
            .then(() =>
              rpc.services
                .hostHarnesses?.()
                ?.claimed(connectionId, result.terminal_id),
            )
            .catch((error: unknown) =>
              rpc.services.logger?.warn(
                "World could not tie a launch file to its agent",
                { detail: String(error) },
              ),
            );
        invalidate();
        return reply(result);
      }
      case "world.core.move": {
        const request = {
          kind: p.kind === "desk" ? ("desk" as const) : ("pane" as const),
          tab_id: String(p.tab_id ?? ""),
          pane_id: String(p.pane_id ?? ""),
          workspace_id: String(p.workspace_id ?? ""),
        };
        const log = rpc.services.logger?.child("agent-move");
        const fields = {
          from: `${connectionId}#${lease.generation}`,
          kind: request.kind,
          tab: request.tab_id,
          ...(request.kind === "pane"
            ? { pane: request.pane_id }
            : { room: request.workspace_id }),
        };
        // One move per agent until it settles (world/move-settle.ts).
        const moving = {
          connection_id: connectionId,
          ...(request.kind === "desk"
            ? { tab_id: request.tab_id }
            : { terminal_id: request.pane_id }),
        };
        const settling = rpc.services.moveSettle?.wait(moving) ?? 0;
        if (settling) {
          log?.warn("move outcome", {
            ...fields,
            outcome: "refused",
            reason: "settling",
          });
          return reply({
            status: "refused",
            reason: "stale",
            message: settlingMessage("This desk", settling),
          });
        }
        const before =
          request.kind === "desk" ? await coreDeskRows(lease) : null;
        const result = await moveCore(lease, request);
        if (result.status === "moved") {
          rpc.services.moveSettle?.mark({
            connection_id: connectionId,
            tab_id: result.tab_id,
          });
          for (const pane of result.panes)
            rpc.services.moveSettle?.mark({
              connection_id: connectionId,
              terminal_id: pane.current,
            });
        }
        // Core gives a moved desk a new tab ID: its Board facts follow.
        const revision =
          before && result.status === "moved"
            ? await followCoreDeskMove(
                {
                  board: rpc.services.board,
                  publishBoardChanged: rpc.services.publishBoardChanged,
                },
                {
                  connection_id: connectionId,
                  generation: lease.generation,
                  tab_id: request.tab_id,
                },
                before,
                result,
                (await coreDeskRows(lease).catch(() => before)).workspaces,
              ).catch((error: unknown) => {
                log?.warn("move rehome", {
                  ...fields,
                  outcome: "failed",
                  message: String(error),
                });
                return null;
              })
            : null;
        (result.status === "moved" ? log?.info : log?.warn)?.call(
          log,
          "move outcome",
          {
            ...fields,
            outcome: result.status,
            ...(result.status === "moved"
              ? {
                  at_tab: result.tab_id,
                  room_at: result.workspace_id,
                  revision,
                }
              : { message: result.message }),
            ...(result.status === "refused" ? { reason: result.reason } : {}),
          },
        );
        invalidate();
        return reply(result);
      }
      case "world.core.kill_plan": {
        const targets =
          typeof p.workspace_id === "string"
            ? await coreRoomTerminals(lease, p.workspace_id)
            : addresses(p.terminals);
        return reply(await planCoreKill(lease, targets));
      }
      case "world.core.kill": {
        const outcome = await killCore(
          lease,
          addresses(p.terminals),
          parseCoreKillConfirmation(p.confirmation),
        );
        invalidate();
        return reply(outcome);
      }
      case "world.core.room.create": {
        // A folder is checked on the core's host, as a Herdr workspace's.
        let folder: string | undefined;
        if (typeof p.folder === "string" && p.folder.trim()) {
          const host = core.hostRuntime(lease);
          const info = await inspectWorkspacePath(
            p.folder,
            {
              host: host.sshHost(),
              remotePlatform: host.remotePlatform,
              runProcessWithCodeTimeout: host.runProcessWithCodeTimeout,
            },
            false,
          );
          if (info.error)
            throw new CoreOperationRefused(`${info.error} ${info.path}`);
          if (!lease.isCurrent())
            throw new CoreOperationRefused(
              "The host's herdr-core reconnected; look again and retry.",
            );
          folder = info.path;
        }
        reply(
          await createCoreRoom(
            lease,
            core.topology,
            String(p.label ?? ""),
            folder,
          ),
        );
        return invalidate();
      }
      case "world.core.room.close": {
        const outcome = await closeCoreRoom(
          lease,
          core.topology,
          String(p.workspace_id ?? ""),
          parseCoreKillConfirmation(p.confirmation),
        );
        invalidate();
        return reply(outcome);
      }
      case "world.core.worktree.list":
        return reply(
          await listCoreWorktrees(
            lease,
            worktreeDeps(),
            String(p.workspace_id ?? ""),
          ),
        );
      case "world.core.worktree.create": {
        const result = await createCoreWorktree(lease, worktreeDeps(), {
          workspaceId: String(p.workspace_id ?? ""),
          branch: String(p.branch ?? ""),
        });
        invalidate();
        return reply(result);
      }
      case "world.core.worktree.open": {
        const result = await openCoreWorktree(lease, worktreeDeps(), {
          workspaceId: String(p.workspace_id ?? ""),
          path: String(p.path ?? ""),
        });
        invalidate();
        return reply(result);
      }
      case "world.core.worktree.remove": {
        const result = await removeCoreWorktree(lease, worktreeDeps(), {
          workspaceId: String(p.workspace_id ?? ""),
          force: p.force === true,
          confirmation:
            p.confirmation === undefined
              ? null
              : parseCoreKillConfirmation(p.confirmation),
        });
        invalidate();
        return reply(result);
      }
      default:
        throw new CoreOperationRefused("Unknown herdr-core operation.");
    }
  } catch (error) {
    if (error instanceof CoreOperationRefused && error.plan) {
      // The confirmation fell out of date: send the plan as it is now.
      sendReply(
        { id, error: { message: error.message, plan: error.plan } },
        "world-core-error",
      );
      return;
    }
    sendError("world-core-error", error);
  }
}
