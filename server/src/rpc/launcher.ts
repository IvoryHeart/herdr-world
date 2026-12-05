import { apartmentResumeLaunch } from "../world/apartment-resume";
import { planBoardPatch } from "../world/board-plan";
import { moveWorkspaceIds } from "../world/move-workspace-ids";
import { stampLaunchParent } from "../herdr/spawn-stamp";
import { recordLaunchSpawn } from "../world/relations";
import { SPAWN_TOKEN_SOURCE } from "../../../shared/relations";
import { tabCardKey } from "../../../shared/terminalColor";
import { agentNameFor } from "../../../shared/agentProfile";
import { openHarnessLogin } from "../agent/harness-readiness";
import { launchAgent } from "../agent/launch";
import { checkoutPath } from "../workspace/utils";
import { profileLaunch, withClaudeLimitsTap } from "../agent/profile-launch";
import {
  claimLaunchFile,
  launchFileOwner,
  LaunchRefused,
  launchedProfile,
  resolveLaunchAttach,
  typedLaunchLine,
} from "../agent/profile-attach";
import { sameHostCoreRunner, tuiHarnessRunner } from "../agent/host-harnesses";
import type { ConnectionRpcContext } from "./context";
import { probeLauncher } from "./launcher-probe";
import { claudeTapRuntime } from "../usage/claude-tap";
import { claudeLaunchTapArgs } from "../usage/claude-launch-settings";

/** The launcher on one connection: harness readiness, login, catalog and start (launcher.*). */
export function handleLauncherRpc(
  rpc: ConnectionRpcContext,
): false | Promise<false | void> {
  const { method } = rpc;
  if (
    !(
      method === "launcher.readiness" ||
      method === "launcher.login" ||
      method === "launcher.catalog" ||
      method === "launcher.start"
    )
  )
    return false;
  return dispatchLauncherRpc(rpc);
}

async function dispatchLauncherRpc(
  rpc: ConnectionRpcContext,
): Promise<false | void> {
  const {
    id,
    method,
    params,
    requestIsCurrent,
    route,
    sendError,
    sendReply,
    connection,
  } = rpc;
  const {
    board,
    logger,
    profiles,
    terminalSettings,
    publishBoardChanged,
    publishWorldInvalidation,
  } = rpc.services;
  const { tui, sshHost } = connection;
  // The launcher: kinds and readiness on this host, and a new agent in a new
  // tab, from a profile or a quick pick of a kind (agent/launch.ts).
  // Installed and logged in, per supported harness, from each harness's own
  // status command (agent/harness-readiness.ts). Onboarding uses it too.
  if (method === "launcher.readiness") {
    try {
      const { readiness } = await probeLauncher(
        rpc,
        rpc.connection.runProcessWithCodeTimeout,
      );
      sendReply({ id, result: { readiness } }, method);
    } catch (error) {
      sendError(`${method}-error`, error);
    }
    return;
  }
  if (method === "launcher.login") {
    try {
      const p = (params ?? {}) as Record<string, unknown>;
      const result = await openHarnessLogin(
        (rpc, rpcParams) => tui.call(rpc, rpcParams, 10_000),
        {
          workspace_id: String(p.workspace_id ?? ""),
          kind: String(p.kind ?? ""),
          windows: sshHost()
            ? connection.remotePlatform === "windows"
            : process.platform === "win32",
          isCurrent: requestIsCurrent,
        },
      );
      sendReply({ id, result }, method);
    } catch (error) {
      sendError(`${method}-error`, error);
    } finally {
      if (route.scope === "connection" && route.isCurrent())
        publishWorldInvalidation(route.connectionId, route.generation);
    }
    return;
  }
  if (method === "launcher.catalog") {
    try {
      const result = await probeLauncher(
        rpc,
        rpc.connection.runProcessWithCodeTimeout,
      );
      sendReply({ id, result }, method);
    } catch (error) {
      sendError(`${method}-error`, error);
    }
    return;
  }
  if (method === "launcher.start") {
    try {
      const p = (params ?? {}) as Record<string, unknown>;
      const profileId = typeof p.profile_id === "string" ? p.profile_id : "";
      const profile = profileId ? profiles().profile(profileId) : null;
      if (profileId && !profile)
        throw new Error("That profile no longer exists.");
      const call = (rpc: string, rpcParams: Record<string, unknown>) =>
        tui.call(rpc, rpcParams, 70_000);
      const resume =
        typeof p.resume_resident === "string" ? p.resume_resident : null;
      const host = sshHost();
      const windows = host
        ? connection.remotePlatform === "windows"
        : process.platform === "win32";
      // herdr-core's file API where World has core on this host, else
      // plain commands over this connection's SSH (agent-university D5).
      const runner =
        sameHostCoreRunner(rpc.services.coreControl, host, windows) ??
        tuiHarnessRunner({
          ...(host ? { host } : {}),
          windows,
          run: connection.runProcessWithCodeTimeout,
          runInput: connection.runProcessWithInputTimeout,
        });
      const label = String(p.label ?? "")
        .trim()
        .slice(0, 64);
      // The room's project folder on this host, asked once when first
      // needed: the new tab starts there, never in Herdr's default (home).
      let asked: Promise<string> | null = null;
      const folder = () =>
        (asked ??= roomFolder(call, String(p.workspace_id ?? "")));
      // What the profile names, resolved on this host in this room, or
      // refused before anything starts (agent-university D7).
      let prepared: Awaited<ReturnType<typeof resolveLaunchAttach>> | null =
        null;
      if (profile && !resume)
        try {
          prepared = await resolveLaunchAttach(profile, {
            runner,
            cwd: await folder(),
            hostLabel: host ?? "this computer",
          });
        } catch (error) {
          if (!(error instanceof LaunchRefused)) throw error;
          sendReply(
            { id, result: { status: "failed", message: error.message } },
            method,
          );
          return;
        }
      const launch = resume
        ? apartmentResumeLaunch(
            rpc.services.apartments?.apartments.get(resume),
            route.scope === "connection" ? route.connectionId : "",
          )
        : profileLaunch(
            profile ? launchedProfile(profile, prepared) : null,
            {
              kind: String(p.kind ?? ""),
              label,
              text: String(p.text ?? "").slice(0, 16_000),
            },
            prepared?.attach,
          );
      const tapRuntime =
        launch.kind === "claude"
          ? await claudeTapRuntime({
              host,
              windows,
              run: connection.runProcessWithCodeTimeout,
            })
          : null;
      const tapArgs = tapRuntime
        ? await claudeLaunchTapArgs({
            runtime: tapRuntime,
            host,
            windows,
            run: connection.runProcessWithCodeTimeout,
          })
        : undefined;
      const started = withClaudeLimitsTap(launch, tapRuntime, tapArgs);
      // Herdr types the launch into the pane's shell: a line longer than
      // its terminal takes runs from a per-launch script instead (D7).
      const startName = agentNameFor(label || started.kind);
      const startArgs =
        typeof started.args === "function"
          ? started.args(startName)
          : (started.args ?? []);
      let typed: string | null = null;
      try {
        typed = await typedLaunchLine(
          runner,
          {
            binary: started.kind,
            args: startArgs,
            ...(prepared?.platform ? { platform: prepared.platform } : {}),
          },
          (reason) =>
            new LaunchRefused(
              `${profile?.name ?? "This agent"} was not started on ${host ?? "this computer"}: ${reason}`,
            ),
        );
      } catch (error) {
        if (!(error instanceof LaunchRefused)) throw error;
        sendReply(
          { id, result: { status: "failed", message: error.message } },
          method,
        );
        return;
      }
      const cwd = await folder();
      let result: Awaited<ReturnType<typeof launchAgent>> & {
        note?: string;
      } = await launchAgent(call, {
        workspace_id: String(p.workspace_id ?? ""),
        ...(cwd ? { cwd } : {}),
        ...started,
        ...(typed ? { args: startArgs, typed } : {}),
        isCurrent: requestIsCurrent,
      });
      // What the start left out (the host's harness files could not be read).
      if (prepared?.note && result.status !== "failed")
        result = { ...result, note: prepared.note };
      // The per-launch MCP file lives as long as its terminal.
      if (prepared?.file && result.terminal_id)
        await claimLaunchFile(
          runner,
          prepared.file,
          result.terminal_id,
          launchFileOwner(rpc.services.worldKey, route.connectionId),
        )
          .then(() =>
            rpc.services.launchClaimed?.(
              route.connectionId,
              result.terminal_id!,
            ),
          )
          .catch((error: unknown) =>
            logger.warn("World could not tie a launch file to its agent", {
              detail: String(error),
            }),
          );
      if (
        profile &&
        result.terminal_id &&
        result.pane_id &&
        route.scope === "connection" &&
        requestIsCurrent()
      ) {
        let settingsSaved = false;
        try {
          await terminalSettings().assign(
            {
              connection_id: route.connectionId,
              connection_generation: route.generation,
              pane_id: result.pane_id,
              terminal_id: result.terminal_id,
            },
            profile,
          );
          settingsSaved = true;
          if (profile.color && result.tab_id) {
            const tabId = result.tab_id,
              terminalId = result.terminal_id;
            const workspaceIds = await moveWorkspaceIds(call, {
              workspace_id: String(p.workspace_id ?? ""),
            });
            if (!requestIsCurrent())
              throw new Error(
                "Launch runtime changed before saving appearance",
              );
            publishBoardChanged(
              (
                await board().patch(
                  planBoardPatch(
                    [p, profile, result, [...workspaceIds]],
                    () => {
                      if (!requestIsCurrent())
                        throw new Error(
                          "Launch runtime changed before saving appearance",
                        );
                      return [
                        {
                          op: "appearance.set",
                          target: {
                            connection_id: route.connectionId,
                            kind: "tab",
                            native_id: tabId,
                            witness: [terminalId],
                            color_key: tabCardKey(
                              route.connectionId,
                              tabId,
                              workspaceIds,
                            ),
                          },
                          fields: { color: profile.color },
                        },
                      ];
                    },
                  ),
                )
              ).revision,
            );
          }
        } catch (error) {
          if (!settingsSaved) {
            result = {
              ...result,
              status: "failed",
              message: `Agent started, but its profile settings were not saved: ${error instanceof Error ? error.message : String(error)}`,
            };
          }
          logger.warn("A launched agent kept no profile record", {
            detail: String(error),
          });
        }
      }
      // A Board note's agent spawned this one: stamp it so World groups them,
      // and record the claim now; a read only confirms it (world-one-object 11.1).
      const parent =
        result.pane_id && requestIsCurrent()
          ? await stampLaunchParent(
              (rpc, rpcParams) => tui.call(rpc, rpcParams, 10_000),
              p,
              result.pane_id,
              logger,
            )
          : null;
      if (parent && result.terminal_id && route.scope === "connection")
        await recordLaunchSpawn(
          board(),
          {
            child: {
              connection_id: route.connectionId,
              terminal_id: result.terminal_id,
            },
            parent: {
              connection_id: route.connectionId,
              terminal_id: parent.terminal_id,
            },
            source: SPAWN_TOKEN_SOURCE,
            generation: route.generation,
            observed_at: rpc.services.clock.now(),
          },
          publishBoardChanged,
        ).catch((error) =>
          logger.warn("World could not record the spawn it launched", {
            detail: String(error),
          }),
        );
      sendReply({ id, result }, method);
    } catch (error) {
      sendError(`${method}-error`, error);
    } finally {
      if (route.scope === "connection" && route.isCurrent())
        publishWorldInvalidation(route.connectionId, route.generation);
    }
    return;
  }
  return false;
}

/**
 * The room's folder, where an agent started in it works: its checkout (or
 * its own folder) as Herdr reports the workspace, else its focused pane's.
 * Herdr's tab.create without one opens the home folder.
 */
async function roomFolder(
  call: (method: string, params: Record<string, unknown>) => Promise<unknown>,
  workspaceId: string,
): Promise<string> {
  const absolute = (value: unknown) =>
    typeof value === "string" && /^(\/|[A-Za-z]:[\\/])/.test(value)
      ? value
      : "";
  try {
    const got = (await call("workspace.get", {
      workspace_id: workspaceId,
    })) as { workspace?: unknown } | null;
    const folder = absolute(checkoutPath(got?.workspace ?? got));
    if (folder) return folder;
  } catch {
    // An older Herdr without workspace.get: the panes say where it is.
  }
  try {
    const listed = (await call("pane.list", { workspace_id: workspaceId })) as {
      panes?: { workspace_id?: unknown; focused?: unknown; cwd?: unknown }[];
    };
    const panes = (listed?.panes ?? []).filter(
      (pane) => pane.workspace_id === workspaceId,
    );
    return absolute((panes.find((pane) => pane.focused) ?? panes[0])?.cwd);
  } catch {
    return "";
  }
}
