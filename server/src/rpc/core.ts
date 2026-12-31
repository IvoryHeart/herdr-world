import { randomUUID } from "node:crypto";
import { publishedCatalog } from "./launcher-probe";
import { moveCore } from "../herdr-core/town-move";
import type { PublishedConversations } from "../agent/published-conversation";
import { apartmentResumeLaunch } from "../world/apartment-resume";
import { isLocalCoreAddress } from "../../../shared/coreAddress";
import { profileLaunch } from "../agent/profile-launch";
import {
  claimLaunchFile,
  launchFileOwner,
  launchedProfile,
  resolveLaunchAttach,
} from "../agent/profile-attach";
import {
  coreFiles,
  coreHarnessRunner,
  hostHarnessKinds,
} from "../agent/host-harnesses";
import { coreHarnessNames } from "../herdr-core/harness";
import type { ConnectionManager } from "../connections/manager";
import type { CoreHost } from "../herdr-core/host";
import {
  coreHarnessReadiness,
  coreHostForProfile,
  resolveCoreExecutable,
} from "../herdr-core/host";
import type { CoreConnectionProfile } from "../connections/profiles";
import { createCoreConnections } from "../herdr-core/connections";
import { memoryCoreTopologyPort } from "../storage/core-topology";
import { inspectWorkspacePath } from "../workspace/path";
import {
  closeCoreRoom,
  CoreOperationRefused,
  coreRoomTerminals,
  createCoreRoom,
  killCore,
  launchCore,
  parseCoreKillConfirmation,
  planCoreKill,
} from "../herdr-core/operations";
import type { CoreConnectionRuntime } from "../herdr-core/runtime";
import {
  createCoreWorktree,
  listCoreWorktrees,
  openCoreWorktree,
  removeCoreWorktree,
} from "../herdr-core/worktrees";
import {
  type CoreHostRuntime,
  coreHostRuntimes,
} from "../herdr-core/host-runtime";
import type { ReadyRuntimeLease } from "../connections/manager";
import { defaultGuiSettings, type GuiSettings } from "../config/gui-settings";
import type { CoreTopologyPort } from "../storage/core-topology";
import type { BridgeRpcContext } from "./context";
import { settlingMessage } from "../world/move-settle";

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
};

/**
 * herdr-core for the composed service: connections World never starts (it
 * observes, starts and ends terminals there), World's layout of each core
 * (M1: SQLite, or memory for test doubles) and the world.core.* services.
 */
type CoreConnectionsArgs = Parameters<typeof createCoreConnections>[0];
export function composeCore(
  args: Omit<CoreConnectionsArgs, "topology" | "profiles"> & {
    /** The profile service: core profiles in full, for where each runs. */
    profiles(): Omit<
      ReturnType<CoreConnectionsArgs["profiles"]>,
      "coreList"
    > & {
      coreList(): Array<CoreConnectionProfile & { state: string }>;
    };
    topology?: CoreTopologyPort;
    /** The service's settings (repository hooks, worktree commands). */
    readSettings?(): Promise<GuiSettings>;
    /** World's published conversations, which Chat reads. */
    conversations?: PublishedConversations;
  },
) {
  const topology = args.topology ?? memoryCoreTopologyPort();
  const { readSettings, conversations, ...connections } = args;
  const core = createCoreConnections({
    ...connections,
    topology: () => topology,
  });
  const host = (connectionId: string) => {
    const profile = args
      .profiles()
      .coreList()
      .find((item) => item.id === connectionId);
    return profile ? coreHostForProfile(profile) : null;
  };
  const rpc: CoreRpcServices = {
    manager: core.manager,
    topology,
    host,
    hostRuntime: coreHostRuntimes({
      host,
      conversations,
      onHostFailure: (message) => args.logger.warn(message),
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
  return { core, rpc };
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
        const host = core.host(connectionId);
        // The core's own file API on its host (agent-university D5).
        const files = coreFiles(lease.runtime);
        const runner =
          host && files ? coreHarnessRunner(files, host.windows) : null;
        let launchFile: string | undefined;
        let note: string | undefined;
        const launched = await launchCore(
          lease,
          {
            workspaceId: String(p.workspace_id ?? ""),
            kind: launch ? launch.kind : null,
            label: launch
              ? launch.label
              : String(p.label ?? "Shell")
                  .trim()
                  .slice(0, 64),
            ...(launch?.args ? { args: launch.args } : {}),
            text: launch ? launch.text : "",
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
        );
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
        if (request.kind === "desk") {
          const commands = rpc.services.worldCommands;
          if (!commands)
            throw new CoreOperationRefused("World commands are unavailable.");
          const before = await coreDeskRows(lease);
          const source = before.panes.find(
            (pane) => pane.tab_id === request.tab_id,
          );
          if (!source)
            throw new CoreOperationRefused("The desk changed; look again.");
          const command = await commands.submit({
            id: `core-move-${randomUUID()}`,
            entity: {
              kind: "tab",
              connection_id: connectionId,
              generation: lease.generation,
              tab_id: request.tab_id,
            },
            field: "placement",
            expected:
              typeof p.expected_source_workspace_id === "string"
                ? p.expected_source_workspace_id
                : String(source.workspace_id),
            value: request.workspace_id,
            options: { allow_close_room: p.allow_close_room === true },
          });
          return reply(
            command.result ?? {
              status: "failed",
              rolled_back: false,
              topology_known: false,
              message:
                command.detail ??
                "The move outcome is unknown; read World again.",
            },
          );
        }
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
          terminal_id: request.pane_id,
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
