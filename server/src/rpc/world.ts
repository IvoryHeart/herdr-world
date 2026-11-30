import { handleAgentMoveRpc } from "./agent-move";
import { handleBoardElementsRpc } from "./board-elements";
import { featureMethods } from "../features/catalog";
import { planBoardPatch } from "../world/board-plan";
import { parseObservationBase } from "../world/observation-v1";
import { pruneSnapshotAppearance } from "../world/appearance-prune";
import {
  legacyAppearanceObservations,
  legacyAppearanceObservationOps,
} from "../world/appearance-observation";
import { handleCoreWatchRpc } from "./core-watch";
import { handleBinRpc } from "./bin";
import { handleCoreRpc } from "./core";
import { handleFloatRpc } from "./float";
import { handleIdeRpc } from "./ide";
import { handleCoreSharedRpc } from "./core-shared";
import { profileWrite } from "../agent/profile-store";
import { recordSpawnClaims } from "../world/relations";
import { WorldSnapshotAdmission } from "../bridge/world-snapshot-admission";
import { sendWorldSnapshotReply } from "../bridge/world-snapshot-reply";
import { BoardConflictError, clientBoardOps } from "../world/board-store";
import type { BridgeRpcContext } from "./context";
import { worldRuntimeLease } from "../world/runtime-lease";
import { parseWorldCommand } from "../world/commands";
import { parseSettingCommand } from "../world/setting-commands";
import { legacyTownMasterTarget } from "../../../shared/worldProfiles";
import type { ObservedSnapshots } from "./context";
import type { TerminalSettings } from "../agent/terminal-settings";

/**
 * Upload a legacy browser Town master name: "held" when World already has a
 * Town master, "invalid" for no usable name, "unmatched" when no single
 * current agent has that name (the browser keeps it for a later load), else
 * the terminal World picked is assigned.
 * @internal exported for the cross-view test
 */
export async function claimLegacyTownMaster(
  name: unknown,
  settings: Pick<TerminalSettings, "settled" | "setMaster">,
  snapshots: ObservedSnapshots | null,
) {
  if ((await settings.settled()).town_master) return { legacy: "held" };
  if (typeof name !== "string" || !name.trim() || name.length > 64)
    return { legacy: "invalid" };
  if (!snapshots) return { legacy: "unmatched" };
  const target = legacyTownMasterTarget(
    name,
    (await snapshots.snapshot({})).connections,
  );
  if (!target) return { legacy: "unmatched" };
  await settings.setMaster({ terminal: target, replace: false });
  return { legacy: "assigned" };
}

/** Aggregate World methods: snapshot, board document, profiles, watchlist (world.*). */
export function handleWorldRpc(
  rpc: BridgeRpcContext,
): false | Promise<false | void> {
  const { method } = rpc;
  const feature = featureMethods.has(method)
    ? rpc.services.featureRpc?.get(method)
    : undefined;
  if (feature) return (async () => feature(rpc))();
  if (!method.startsWith("world.")) return false;
  return dispatchWorldRpc(rpc);
}

async function dispatchWorldRpc(rpc: BridgeRpcContext): Promise<false | void> {
  const { id, method, params, req, sendError, sendReply, ws } = rpc;
  const {
    bindBoardRecipients,
    board,
    clients,
    connectionManager,
    logger,
    profiles,
    terminalSettings,
    publishBoardChanged,
    publishProfilesChanged,
    publishWatchlistChanged,
    publishWorldInvalidation,
    safeSend,
    snapshotAdmission,
    worldSnapshots,
    worldWatchlist,
    worldCli,
  } = rpc.services;
  if (method === "world.focused.observe") {
    try {
      rpc.services.focusedAcquisition.declare(ws, params);
      sendReply({ id, result: { ok: true } }, method);
    } catch (error) {
      sendError(`${method}-error`, error);
    }
    return;
  }
  if (method === "world.agent.move") return handleAgentMoveRpc(rpc);
  if (method.startsWith("world.focus.")) {
    try {
      const focus = rpc.services.focus;
      if (!focus) throw new Error("Focus is unavailable");
      const p = (params ?? {}) as { minutes?: unknown };
      const result =
        method === "world.focus.get"
          ? focus.get()
          : method === "world.focus.start"
            ? await focus.begin(p.minutes)
            : method === "world.focus.end"
              ? await focus.end()
              : null;
      if (!result) throw new Error("unknown focus operation");
      sendReply({ id, result }, "world-focus");
    } catch (error) {
      sendError("world-focus-error", error);
    }
    return;
  }
  if (method === "world.core.seen" || method === "world.core.favourite")
    return handleCoreSharedRpc(rpc);
  if (
    method === "world.core.watch" ||
    method === "world.core.unwatch" ||
    method === "world.core.input" ||
    method === "world.core.hold"
  )
    return handleCoreWatchRpc(rpc);
  if (method.startsWith("world.bin.")) return handleBinRpc(rpc);
  if (method.startsWith("world.core.")) return handleCoreRpc(rpc);
  if (method.startsWith("world.float.")) return handleFloatRpc(rpc);
  if (method.startsWith("world.ide.")) return handleIdeRpc(rpc);
  if (method === "world.command") {
    try {
      const setting = parseSettingCommand(params);
      if (setting) {
        const settings = rpc.services.settingCommands;
        if (!settings) throw new Error("World commands are unavailable");
        sendReply({ id, result: await settings.submit(setting) }, method);
        return;
      }
      const commands = rpc.services.worldCommands;
      if (!commands) throw new Error("World commands are unavailable");
      sendReply(
        { id, result: await commands.submit(parseWorldCommand(params)) },
        method,
      );
    } catch (error) {
      sendError("world-command-error", error);
    }
    return;
  }
  if (method === "world.snapshot") {
    const runtimeFor = (connectionId: string, generation: number) =>
      worldRuntimeLease(rpc.services, connectionId, generation);
    const isCurrent = (connectionId: string, generation: number) =>
      Boolean(runtimeFor(connectionId, generation));
    let transfer: ReturnType<WorldSnapshotAdmission["open"]> | undefined;
    try {
      const base = parseObservationBase(params);
      const snapshots = worldSnapshots;
      if (!snapshots) throw new Error("World snapshot service is unavailable");
      if (
        req.accept_world_snapshot_chunks === true &&
        req.accept_world_snapshot_chunk_admission === true
      )
        transfer = snapshotAdmission.open(ws, id);
      const beforeAppearanceRead = board().get();
      const snapshot = await snapshots.snapshot(params);
      void pruneSnapshotAppearance(
        board(),
        beforeAppearanceRead,
        snapshot,
        (connectionId, generation) => {
          const resolved = runtimeFor(connectionId, generation);
          return resolved
            ? {
                call: () => resolved.lease.runtime.operations.listTerminals(),
                isCurrent: resolved.isCurrent,
              }
            : null;
        },
        publishBoardChanged,
      ).catch((error) =>
        logger.warn("World could not prune absent appearance", {
          detail: String(error),
        }),
      );
      await recordSpawnClaims(
        board(),
        snapshot,
        publishBoardChanged,
        logger,
        rpc.services.clock.now(),
        isCurrent,
      );
      try {
        const observations = legacyAppearanceObservations(snapshot);
        let changed = false;
        const document = await board().patch(
          planBoardPatch([observations], (current) => {
            const appearanceOps = legacyAppearanceObservationOps(
              current,
              observations,
              isCurrent,
            );
            changed = appearanceOps.length > 0;
            return changed ? appearanceOps : null;
          }),
        );
        if (changed) publishBoardChanged(document.revision);
      } catch (error) {
        logger.warn("World could not bind legacy tab colours", {
          detail: String(error),
        });
      }
      await sendWorldSnapshotReply(
        id,
        snapshots.observation.reply(snapshot, base),
        req.accept_world_snapshot_chunks === true,
        (payload) => safeSend(ws, payload, "world-snapshot"),
        () => clients.has(ws),
        transfer?.wait,
      );
    } catch (error) {
      sendError("world-snapshot-error", error);
    } finally {
      transfer?.close();
    }
    return;
  }
  if (
    method === "world.asks.get" ||
    method === "world.ask.answer" ||
    method === "world.ask.dismiss" ||
    method === "world.ask.deliveries.get" ||
    method === "world.ask.delivery.get" ||
    method === "world.ask.delivery.resend" ||
    method === "world.ask.delivery.close"
  ) {
    try {
      sendReply({ id, result: await worldCli.rpc(method, params) }, method);
    } catch (error) {
      sendError(`${method}-error`, error);
    }
    return;
  }
  if (method.startsWith("world.board.elements."))
    return handleBoardElementsRpc(rpc);
  if (method === "world.board.get") {
    try {
      const document = board().get();
      await rpc.services.bindings?.settled();
      sendReply({ id, result: document }, "world-board-get");
    } catch (error) {
      sendError("world-board-get-error", error);
    }
    return;
  }
  if (method === "world.board.patch") {
    try {
      let ops: import("../world/board-store").BoardOp[] = [];
      let observed = new Map<
        string,
        import("../world/board-recipient").ObservedAgent
      >();
      const prepare = planBoardPatch(
        [params],
        (document: import("../world/board-store").BoardDocument) => {
          if (!rpc.requestIsCurrent())
            throw new Error("Board request is no longer current");
          ({ ops, observed } = clientBoardOps(
            (params as { ops?: unknown } | undefined)?.ops,
            document,
          ));
          return ops;
        },
      );
      const revision = (params as { revision?: unknown } | undefined)?.revision;
      if (
        revision !== undefined &&
        (!Number.isSafeInteger(revision) || Number(revision) < 0)
      )
        throw new Error("invalid Board revision");
      const result = await (revision === undefined
        ? board().patch(prepare)
        : board().patchIf(Number(revision), prepare));
      if (!result)
        throw new BoardConflictError(
          "The Board changed. Review the current Group before editing again.",
          board().get(),
        );
      publishBoardChanged(result.revision);
      await rpc.services.bindings?.settled();
      sendReply({ id, result: { document: result } }, "world-board-patch");
      void bindBoardRecipients(ops, observed).catch((error) =>
        logger.warn("Board could not record a string's agent", {
          detail: String(error),
        }),
      );
    } catch (error) {
      if (error instanceof BoardConflictError)
        sendReply(
          { id, result: { conflict: error.message, document: error.document } },
          "world-board-patch",
        );
      else sendError("world-board-patch-error", error);
    }
    return;
  }
  if (method === "world.profiles.get") {
    try {
      sendReply(
        { id, result: await terminalSettings().settled() },
        "world-profiles-get",
      );
    } catch (error) {
      sendError("world-profiles-get-error", error);
    }
    return;
  }
  if (method === "world.town_master.set") {
    try {
      const legacy = (params as { legacy_name?: unknown } | undefined)
        ?.legacy_name;
      if (legacy !== undefined) {
        // A browser's legacy Town master name: World picks the terminal
        // (world-one-object 12.1) and never replaces a holder.
        sendReply(
          {
            id,
            result: await claimLegacyTownMaster(
              legacy,
              terminalSettings(),
              worldSnapshots,
            ),
          },
          "world-town-master-set",
        );
        return;
      }
      const result = await terminalSettings().setMaster(params ?? {});
      sendReply({ id, result }, "world-town-master-set");
    } catch (error) {
      sendError("world-town-master-set-error", error);
    }
    return;
  }
  const profilesWrite = profileWrite(method);
  if (profilesWrite) {
    try {
      await profilesWrite(profiles(), params);
      const result = terminalSettings().get();
      publishProfilesChanged(result.revision);
      sendReply({ id, result }, "world-profiles-write");
    } catch (error) {
      sendError("world-profiles-write-error", error);
    }
    return;
  }
  if (method === "world.watchlist.list") {
    sendReply({ id, result: worldWatchlist.list() }, "world-watchlist-list");
    return;
  }
  if (method === "world.watchlist.pin" || method === "world.watchlist.unpin") {
    try {
      const identity = params as Record<string, unknown> | undefined;
      const connectionId = identity?.connection_id;
      const generation = identity?.connection_generation;
      const terminalId = identity?.terminal_id;
      if (
        typeof connectionId !== "string" ||
        !connectionId ||
        !Number.isSafeInteger(generation) ||
        (generation as number) < 0 ||
        typeof terminalId !== "string" ||
        !terminalId
      ) {
        throw new Error("invalid World watch identity");
      }
      if (rpc.services.persistentMarks) {
        if (
          method === "world.watchlist.unpin" &&
          identity?.watch_id !== undefined &&
          (typeof identity.watch_id !== "string" ||
            !identity.watch_id ||
            identity.watch_id.length > 512)
        )
          throw new Error("invalid World watch capture");
        const watch = {
          connection_id: connectionId,
          connection_generation: generation as number,
          terminal_id: terminalId,
          ...(method === "world.watchlist.unpin" &&
          typeof identity?.watch_id === "string"
            ? { watch_id: identity.watch_id }
            : {}),
        };
        const before = worldWatchlist.list().revision;
        if (method === "world.watchlist.unpin")
          await rpc.services.persistentMarks.unpin(watch);
        else
          await rpc.services.persistentMarks.mutate(
            watch,
            (draft) => {
              draft.watchlist.pin({
                ...watch,
                label:
                  typeof identity?.label === "string"
                    ? identity.label
                    : "Watch",
              });
            },
            "terminal",
          );
        sendReply(
          {
            id,
            result: {
              ...worldWatchlist.list(),
              changed: worldWatchlist.list().revision !== before,
            },
          },
          "world-watchlist",
        );
        return;
      }
      if (method === "world.watchlist.unpin") {
        const result = worldWatchlist.unpin({
          connection_id: connectionId,
          connection_generation: generation as number,
          terminal_id: terminalId,
        });
        if (result.changed) {
          publishWorldInvalidation(connectionId, generation as number);
          publishWatchlistChanged(result.revision);
        }
        sendReply(
          { id, result: { ...worldWatchlist.list(), changed: result.changed } },
          "world-watchlist-unpin",
        );
        return;
      }
      const lease = connectionManager.readyRuntimeLease(connectionId);
      if (!lease || lease.generation !== generation || !lease.isCurrent()) {
        throw new Error("World watch target is unavailable");
      }
      const paneResult = await lease.runtime.operations.listTerminals(
        {},
        { timeoutMs: 5_000 },
      );
      const panes = (paneResult as { panes?: unknown })?.panes;
      const matches = Array.isArray(panes)
        ? panes.filter(
            (pane) =>
              pane &&
              typeof pane === "object" &&
              (pane as Record<string, unknown>).terminal_id === terminalId,
          )
        : [];
      if (!lease.isCurrent() || matches.length !== 1) {
        throw new Error("World watch target is unavailable");
      }
      const result = worldWatchlist.pin({
        connection_id: connectionId,
        connection_generation: generation as number,
        terminal_id: terminalId,
        label: typeof identity?.label === "string" ? identity.label : "Watch",
      });
      if (result.changed) {
        publishWorldInvalidation(connectionId, generation as number);
        publishWatchlistChanged(result.revision);
      }
      sendReply(
        { id, result: { ...worldWatchlist.list(), changed: result.changed } },
        "world-watchlist-pin",
      );
    } catch (error) {
      sendError("world-watchlist-error", error);
    }
    return;
  }
  if (method.startsWith("world.")) {
    sendError(
      "unknown-world-method",
      new Error(`unknown bridge-global method: ${method}`),
    );
    return;
  }
  return false;
}
