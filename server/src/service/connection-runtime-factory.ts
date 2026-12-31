import { rmSync } from "node:fs";
import type { ConnectionRuntimeContext } from "../connections/manager";
import {
  connectionIdentityForProfile,
  type ConnectionProfileService,
  type StartupLocalProfile,
} from "../connections/profile-service";
import { transportLossHandlers } from "../connections/profile-probe";
import type { TuiConnectionProfile } from "../connections/profiles";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import { connectionTaskPush } from "../notifications/task-push";
import type { createWebPushService } from "../notifications/web-push";
import { herdrEventName } from "../utils/herdr-events";
import type { serverLogger } from "../utils/logger";
import { afterHerdrClose } from "../world/board-closing";
import type { BoardStorePort } from "../world/board-store";
import { relayHerdrEvent, type createBrowserClients } from "./clients";
import type { createServiceForwards } from "./forward-service";
import type { WorldServiceDeps } from "./ports";
import { profileRuntimeConfig } from "./profile-runtime-config";
import type { WorldStorage } from "./storage";
import type {
  composeAgentRecords,
  createPublishedConversations,
} from "./world-agents";
import type { createWorldAskPeers } from "./world-ask-peers";
import type { composeWorldPublication } from "./world-commands";

/** What a runtime needs of the connection catalogue. */
export type RuntimeProfiles = Pick<
  ConnectionProfileService,
  "list" | "coreList"
> &
  Parameters<typeof transportLossHandlers>[0];

/**
 * How the service builds each Herdr connection's runtime, and where what the
 * runtime reports goes: World's revision, the Board, alerts and browsers.
 */
export function connectionRuntimeFactory(
  deps: Pick<
    WorldServiceDeps,
    "config" | "clock" | "scheduler" | "adapters"
  > & {
    settings: WorldStorage["settings"];
    storage: Pick<WorldStorage, "runtimeStatus">;
    logger: typeof serverLogger;
    conversations: ReturnType<typeof createPublishedConversations>;
    forwards: ReturnType<typeof createServiceForwards>;
    browsers: ReturnType<typeof createBrowserClients>;
    askPeers: Pick<ReturnType<typeof createWorldAskPeers>, "observeAlert">;
    webPush: Pick<ReturnType<typeof createWebPushService>, "notify">;
    agentRecords: Pick<ReturnType<typeof composeAgentRecords>, "placeClosed">;
    /** World's publication; undefined while World is starting. */
    world(): ReturnType<typeof composeWorldPublication> | undefined;
    /** The connection catalogue, composed after this factory. */
    profiles(): RuntimeProfiles;
    board(): BoardStorePort;
    publishBoardChanged(revision: number): void;
    publishWorldInvalidation(
      connectionId: string,
      connectionGeneration: number,
      kind?: "late" | import("../connections/types").RuntimeEventInvalidation,
    ): void;
  },
) {
  const { config, clock, scheduler, adapters, settings, storage } = deps;
  const { logger, conversations, forwards, askPeers, webPush } = deps;
  const { agentRecords, board, publishBoardChanged } = deps;
  const { publishWorldInvalidation } = deps;
  const { safeSend, broadcast, clientLabel, markRpcError } = deps.browsers;
  return function runtimeFactoryForProfile(
    profile: TuiConnectionProfile | StartupLocalProfile,
  ) {
    const identity = connectionIdentityForProfile(profile);
    return (context: ConnectionRuntimeContext) => {
      const profileConfig = profileRuntimeConfig(profile, config);
      let runtime: LegacyConnectionRuntime;
      try {
        runtime = adapters.herdr.createRuntime({
          clock,
          scheduler,
          identity,
          connectionGeneration: context.generation,
          conversations: conversations.port,
          config: profileConfig,
          settings,
          runtimeStatus: storage.runtimeStatus,
          forwards: forwards.registry,
          logger: logger.child("connection"),
          safeSend,
          broadcast,
          clientLabel,
          markRpcError,
          taskNotificationSource: config.taskNotificationSource,
          // Herdr's agent auto-rename, as a World rename command.
          renameTab: async (tab_id, seen, label) => {
            const world = deps.world();
            if (!world) throw new Error("World is starting");
            const { generation } = context;
            const tab = { connection_id: identity.id, generation, tab_id };
            const entity = { kind: "tab" as const, ...tab };
            await world.autoRenameTab(entity, seen, label);
          },
          onTaskEvent: (event) => {
            if (context.isCurrent()) askPeers.observeAlert(event);
            webPush.notify(
              connectionTaskPush(
                event,
                identity.id,
                context.generation,
                [...deps.profiles().list(), ...deps.profiles().coreList()],
                identity.label,
              ),
              context.isCurrent,
            );
          },
          onEvent: (event, eventIdentity, kind) => {
            if (!context.isCurrent()) return;
            publishWorldInvalidation(
              eventIdentity.id,
              context.generation,
              kind,
            );
            afterHerdrClose(
              board(),
              eventIdentity.id,
              herdrEventName(event),
              event,
              {
                call: (rpc, rpcParams) =>
                  runtime.tui.call(rpc, rpcParams, 10_000),
                isCurrent: context.isCurrent,
                changed: publishBoardChanged,
                placeClosed: (kind, id) =>
                  agentRecords.placeClosed(eventIdentity.id, kind, id),
              },
            );
            relayHerdrEvent(
              logger,
              broadcast,
              eventIdentity.id,
              event,
              context.generation,
            );
          },
          ...transportLossHandlers(
            deps.profiles(),
            profile.id,
            context,
            Boolean(profileConfig.sshHost),
          ),
        });
      } catch (error) {
        if (profileConfig.ownedRuntimeDirectory) {
          rmSync(profileConfig.ownedRuntimeDirectory, {
            recursive: true,
            force: true,
          });
        }
        throw error;
      }
      return runtime;
    };
  };
}
