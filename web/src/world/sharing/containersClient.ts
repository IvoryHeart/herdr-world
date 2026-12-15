import type { ContainerEngineId } from "../../../../shared/containerEngine";
import type { ShareNetwork } from "../../../../shared/containerShare";
import { bridge } from "../../api";
import {
  type ContainersWords,
  type CopyInItem,
  type CopyInReply,
  parseContainersWords,
  parseCopyIn,
  parseStarted,
  type SharedContainer,
} from "./containersReply";
import { type ImageBuildOutcome, parseImageBuild } from "./imageBuildReply";
import {
  parseUpdateApplied,
  parseUpdatePreview,
  type UpdateApplied,
  type UpdateExpected,
  type UpdatePreview,
  type UpdateRequest,
} from "./updateReply";

/**
 * What a person chose for one share, and the engine the dialog showed when
 * they confirmed it: sent as is, never resolved from World's current
 * default, which another window may have changed since (R3-12).
 */
export type StartShare = {
  engine: ContainerEngineId;
  shareId: string;
  logins: string[];
  limits: { memoryMb?: number; cpus?: number; pids?: number };
  /** Outbound network; none unless the person chose internet access. */
  network: ShareNetwork;
};

export type ContainersClient = {
  /** Asks World to look at the engines now; answers its fixed words once the look is published. */
  list(): Promise<ContainersWords>;
  start(share: StartShare): Promise<SharedContainer>;
  /** Builds the shared container's image on one engine; answers once it ended. */
  buildImage(engine: ContainerEngineId): Promise<ImageBuildOutcome>;
  cancelBuild(): Promise<void>;
  /** Starts a stopped container again as it was made. */
  startAgain(container: SharedContainer): Promise<SharedContainer>;
  stop(container: SharedContainer): Promise<void>;
  /** Removes the container; its workspace volume stays. */
  remove(container: SharedContainer): Promise<void>;
  /** Copies the items into a running container; one outcome per item. */
  copyIn(container: SharedContainer, items: CopyInItem[]): Promise<CopyInReply>;
  /** What a push or pull would change; nothing is changed. */
  previewUpdate(
    container: SharedContainer,
    request: UpdateRequest,
  ): Promise<UpdatePreview>;
  /** Applies a previewed update, carrying the values the preview read. */
  applyUpdate(
    container: SharedContainer,
    request: UpdateRequest,
    expected: UpdateExpected,
  ): Promise<UpdateApplied>;
};

type Call = (
  method: string,
  params: Record<string, unknown>,
  timeoutMs?: number,
) => Promise<unknown>;

/**
 * The browser's default wait is 30 seconds. One copied branch may take
 * minutes (the service allows a repository's transfer 5 minutes and its
 * clone 2), and a copy carries up to 20 items, so this call waits 30 minutes.
 * A push or pull moves one item and waits as long.
 * @internal Tests read the wait; the page uses it through `copyIn`, `previewUpdate` and `applyUpdate`.
 */
export const COPY_IN_TIMEOUT_MS = 30 * 60 * 1000;

/** A little longer than the 30 minutes the service gives a build, so its own answer arrives. */
const BUILD_TIMEOUT_MS = 31 * 60 * 1000;

const on = (engine: ContainerEngineId) => ({ engine });

/**
 * A client over one `call`. Every change says the person acted in the
 * browser (`user_action`); removal also says they confirmed it.
 * @internal The call is injected by tests; the page uses `bridgeContainersClient`.
 */
export function containersClientOver(call: Call): ContainersClient {
  return {
    list: async () =>
      parseContainersWords(await call("world.containers.list", {})),
    start: async ({ engine, shareId, logins, limits, network }) =>
      parseStarted(
        await call("world.containers.start", {
          ...on(engine),
          share_id: shareId,
          access: "shared-account",
          logins,
          network,
          ...(limits.memoryMb === undefined
            ? {}
            : { memory_mb: limits.memoryMb }),
          ...(limits.cpus === undefined ? {} : { cpus: limits.cpus }),
          ...(limits.pids === undefined ? {} : { pids: limits.pids }),
          user_action: true,
        }),
      ),
    buildImage: async (engine) =>
      parseImageBuild(
        await call(
          "world.containers.build_image",
          { ...on(engine), user_action: true },
          BUILD_TIMEOUT_MS,
        ),
      ),
    cancelBuild: async () => {
      await call("world.containers.build_cancel", { user_action: true });
    },
    startAgain: async (container) =>
      parseStarted(
        await call("world.containers.start_again", {
          ...on(container.engine),
          name: container.name,
          id: container.id,
          user_action: true,
        }),
      ),
    stop: async (container) => {
      await call("world.containers.stop", {
        ...on(container.engine),
        name: container.name,
        id: container.id,
        user_action: true,
      });
    },
    remove: async (container) => {
      await call("world.containers.destroy", {
        ...on(container.engine),
        name: container.name,
        id: container.id,
        user_action: true,
        confirmed: true,
      });
    },
    copyIn: async (container, items) =>
      parseCopyIn(
        await call(
          "world.containers.copy_in",
          {
            ...on(container.engine),
            name: container.name,
            id: container.id,
            items,
            user_action: true,
          },
          COPY_IN_TIMEOUT_MS,
        ),
        items.length,
      ),
    previewUpdate: async (container, { direction, item }) =>
      parseUpdatePreview(
        await call(
          `world.containers.${direction}_preview`,
          {
            ...on(container.engine),
            name: container.name,
            id: container.id,
            item,
            user_action: true,
          },
          COPY_IN_TIMEOUT_MS,
        ),
        direction,
      ),
    applyUpdate: async (container, { direction, item }, expected) =>
      parseUpdateApplied(
        await call(
          `world.containers.${direction}`,
          {
            ...on(container.engine),
            name: container.name,
            id: container.id,
            item,
            expected,
            user_action: true,
            confirmed: true,
          },
          COPY_IN_TIMEOUT_MS,
        ),
        direction,
      ),
  };
}

export const bridgeContainersClient = containersClientOver(
  (method, params, timeoutMs) => bridge.call(method, params, timeoutMs),
);
