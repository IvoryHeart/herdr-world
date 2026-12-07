import type { ContainerEngineId } from "../../../../shared/containerEngine";
import { bridge } from "../../api";
import {
  type ContainersList,
  type CopyInItem,
  type CopyInReply,
  parseContainersList,
  parseCopyIn,
  parseStarted,
  type SharedContainer,
} from "./containersReply";

/** What a person chose for one share; the engine is World's own setting. */
export type StartShare = {
  shareId: string;
  logins: string[];
  limits: { memoryMb?: number; cpus?: number; pids?: number };
};

export type ContainersClient = {
  list(): Promise<ContainersList>;
  start(share: StartShare): Promise<SharedContainer>;
  stop(container: SharedContainer): Promise<void>;
  /** Removes the container; its workspace volume stays. */
  remove(container: SharedContainer): Promise<void>;
  /** Copies the items into a running container; one outcome per item. */
  copyIn(container: SharedContainer, items: CopyInItem[]): Promise<CopyInReply>;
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
 * @internal Tests read the wait; the page uses it through `copyIn`.
 */
export const COPY_IN_TIMEOUT_MS = 30 * 60 * 1000;

const on = (engine: ContainerEngineId) => ({ engine });

/**
 * A client over one `call`. Every change says the person acted in the
 * browser (`user_action`); removal also says they confirmed it.
 * @internal The call is injected by tests; the page uses `bridgeContainersClient`.
 */
export function containersClientOver(call: Call): ContainersClient {
  return {
    list: async () =>
      parseContainersList(await call("world.containers.list", {})),
    start: async ({ shareId, logins, limits }) =>
      parseStarted(
        await call("world.containers.start", {
          share_id: shareId,
          access: "shared-account",
          logins,
          ...(limits.memoryMb === undefined
            ? {}
            : { memory_mb: limits.memoryMb }),
          ...(limits.cpus === undefined ? {} : { cpus: limits.cpus }),
          ...(limits.pids === undefined ? {} : { pids: limits.pids }),
          user_action: true,
        }),
      ),
    stop: async (container) => {
      await call("world.containers.stop", {
        ...on(container.engine),
        name: container.name,
        user_action: true,
      });
    },
    remove: async (container) => {
      await call("world.containers.destroy", {
        ...on(container.engine),
        name: container.name,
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
            items,
            user_action: true,
          },
          COPY_IN_TIMEOUT_MS,
        ),
        items.length,
      ),
  };
}

export const bridgeContainersClient = containersClientOver(
  (method, params, timeoutMs) => bridge.call(method, params, timeoutMs),
);
