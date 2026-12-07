import type { ContainerEngineId } from "../../../../shared/containerEngine";
import { bridge } from "../../api";
import {
  type ContainersList,
  parseContainersList,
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
};

type Call = (
  method: string,
  params: Record<string, unknown>,
) => Promise<unknown>;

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
  };
}

export const bridgeContainersClient = containersClientOver((method, params) =>
  bridge.call(method, params),
);
