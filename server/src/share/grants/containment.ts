/**
 * Ending what a person may have left running in a shared container
 * (openspec share-world, D15, task 7.3). Ending their logins ends neither
 * the programs those logins started nor anything else: everyone in the
 * container is one account, so World can't tell one person's programs from
 * another's. Stopping the container is the only way it has to end them all.
 *
 * A stop that fails is not the end of it: the share says so for as long as
 * it lasts, World tries again every minute, and the container can't be
 * shared with anyone meanwhile.
 */
import { CONTAINER_ENGINE_LABELS } from "../../../../shared/containerEngine";
import { ContainerGone } from "../../containers/placement";
import type { Scheduler } from "../../service/ports";
import type { ShareRecord } from "../../storage/share-store";
import type { OwnContainer } from "./commands";

/** @internal How long until a stop that failed is tried again. */
export const CONTAIN_AGAIN_MS = 60_000;

export type ContainmentPorts = {
  /** Stops it; its workspace is kept. */
  stop(container: OwnContainer): Promise<void>;
  /** Removes it and its host; the workspace volume is kept. */
  destroy(container: OwnContainer): Promise<void>;
};

/** Whether this person could have started anything in the container. */
export const mayHaveStarted = ({ grant }: ShareRecord): boolean =>
  grant.scopes.includes("join") && grant.loginKey !== null;

export function createContainment(ports: {
  containers: ContainmentPorts;
  scheduler: Scheduler;
  publish(): void;
  log(message: string): void;
}) {
  /** The shares whose container could not be ended, by their id. */
  const loose = new Map<string, ShareRecord>();
  let timer: { cancel(): void } | null = null;
  let stopped = false;

  async function tryToEnd(share: ShareRecord, how: "stop" | "destroy") {
    const { engine, shareId, access } = share;
    try {
      await ports.containers[how]({ engine, shareId, access });
      return true;
    } catch (error) {
      // Removed outside World: nothing of it runs any more.
      if (error instanceof ContainerGone) return true;
      ports.log(`A shared container was not ended: ${String(error)}`);
      return false;
    }
  }
  function again() {
    timer ??= ports.scheduler.schedule(async () => {
      for (const [uid, share] of [...loose])
        if (await tryToEnd(share, "stop")) loose.delete(uid);
      timer = null;
      if (stopped) return;
      ports.publish();
      if (loose.size > 0) again();
    }, CONTAIN_AGAIN_MS);
  }

  return {
    /** Ends the container; false while it may still run. */
    async end(
      share: ShareRecord,
      how: "stop" | "destroy" = "stop",
    ): Promise<boolean> {
      if (await tryToEnd(share, how)) {
        loose.delete(share.uid);
        return true;
      }
      loose.set(share.uid, share);
      if (!stopped) again();
      return false;
    },
    /** Why a share's container is not ended yet, or null. */
    problem(uid: string): string | null {
      const share = loose.get(uid);
      return share
        ? `${CONTAINER_ENGINE_LABELS[share.engine]} couldn't stop the container, so what they started in it may still run. World tries again every minute.`
        : null;
    },
    /** Whether a container still may run what someone shut out started. */
    holds: ({ engine, shareId }: OwnContainer): boolean =>
      [...loose.values()].some(
        (share) => share.engine === engine && share.shareId === shareId,
      ),
    stop() {
      stopped = true;
      timer?.cancel();
    },
  };
}

export type Containment = ReturnType<typeof createContainment>;
