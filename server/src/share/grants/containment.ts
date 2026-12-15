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

/**
 * The container to end: the share's, and, when World knows it, the engine's
 * id of the very instance the person could use. A container made again
 * under the name since is another, and is never ended in its place (R2-C2).
 */
export type ContainedInstance = OwnContainer & { id?: string };

export type ContainmentPorts = {
  /** Stops it; its workspace is kept. */
  stop(container: ContainedInstance): Promise<void>;
  /** Removes it and its host; the workspace volume is kept. */
  destroy(container: ContainedInstance): Promise<void>;
};

/** Whether this person could have started anything in the container. */
export const mayHaveStarted = ({ grant }: ShareRecord): boolean =>
  grant.scopes.includes("join") && grant.loginKey !== null;

export function createContainment(ports: {
  containers: ContainmentPorts;
  /** The engine's id of the share's container World runs now, if it knows it. */
  instance(share: ShareRecord): string | undefined;
  scheduler: Scheduler;
  publish(): void;
  log(message: string): void;
}) {
  /**
   * The shares whose container could not be ended, by their id, each with
   * the instance it was: a retry ends that one or finds it gone.
   */
  const loose = new Map<string, { share: ShareRecord; id?: string }>();
  let timer: { cancel(): void } | null = null;
  let stopped = false;

  async function tryToEnd(
    { share, id }: { share: ShareRecord; id?: string },
    how: "stop" | "destroy",
  ) {
    const { engine, shareId, access } = share;
    try {
      await ports.containers[how]({
        engine,
        shareId,
        access,
        ...(id ? { id } : {}),
      });
      return true;
    } catch (error) {
      // Removed outside World, or made again since: nothing of the one the
      // person could use runs any more.
      if (error instanceof ContainerGone) return true;
      ports.log(`A shared container was not ended: ${String(error)}`);
      return false;
    }
  }
  function again() {
    timer ??= ports.scheduler.schedule(async () => {
      for (const [uid, held] of [...loose])
        if (await tryToEnd(held, "stop")) loose.delete(uid);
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
      // The instance is the one held from the first try: a later retry
      // never reaches a container made since.
      const held = loose.get(share.uid) ?? {
        share,
        id: ports.instance(share),
      };
      if (await tryToEnd(held, how)) {
        loose.delete(share.uid);
        return true;
      }
      loose.set(share.uid, held);
      if (!stopped) again();
      return false;
    },
    /** Why a share's container is not ended yet, or null. */
    problem(uid: string): string | null {
      const share = loose.get(uid)?.share;
      return share
        ? `${CONTAINER_ENGINE_LABELS[share.engine]} couldn't stop the container, so what they started in it may still run. World tries again every minute.`
        : null;
    },
    /** Whether a container still may run what someone shut out started. */
    holds: ({ engine, shareId }: OwnContainer): boolean =>
      [...loose.values()].some(
        ({ share }) => share.engine === engine && share.shareId === shareId,
      ),
    stop() {
      stopped = true;
      timer?.cancel();
    },
  };
}

export type Containment = ReturnType<typeof createContainment>;
