/**
 * Ending what a person may have left running in a shared container
 * (openspec share-world, D15, task 7.3; review R2-A2 and R2-C1). Ending their
 * logins ends neither the programs those logins started nor anything else:
 * in `box`, the account both people share, World can't tell one person's
 * programs from another's. Stopping the container is the only way it has to
 * end them all.
 *
 * What World owes is stored with the grant change that shut the person out
 * (`ShareRecord.containment`: stop or remove, and the engine's id of that
 * very container), in the same write, so it holds from that moment, across
 * a failure and across World restarting. While it is owed, no run may use a
 * person's token there, active runs' access ends, the container can't be
 * shared or opened again, and nobody logs in. World does exactly what was
 * owed to exactly that container, tries again every minute until the engine
 * says it is done or that container is gone (a new one under its name is
 * left alone), and only then clears it.
 */
import { CONTAINER_ENGINE_LABELS } from "../../../../shared/containerEngine";
import { ContainerGone } from "../../containers/placement";
import type { Scheduler } from "../../service/ports";
import type {
  ContainmentDue,
  ShareChange,
  ShareRecord,
  SharesPort,
} from "../../storage/share-store";
import type { OwnContainer } from "./commands";
import { changeOf } from "./share-record";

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
  shares: SharesPort;
  containers: ContainmentPorts;
  /** The engine's id of the share's container World runs now, if it knows it. */
  instance(share: ShareRecord): string | undefined;
  scheduler: Scheduler;
  publish(): void;
  /** What is owed changed: runs look at whether they may go on, at once. */
  runsChanged(): void;
  log(message: string): void;
}) {
  /** Shares whose containment is owed, by uid; read from the store. */
  const owed = new Map<string, ShareRecord>();
  /** Those World tried and could not end yet. */
  const failed = new Set<string>();
  const trying = new Map<string, Promise<boolean>>();
  let timer: { cancel(): void } | null = null;
  let stopped = false;

  const note = (share: ShareRecord) => {
    if (share.containment) owed.set(share.uid, share);
    else {
      owed.delete(share.uid);
      failed.delete(share.uid);
    }
  };
  // What was owed when World last stopped holds from the start, before
  // anything else of sharing runs.
  for (const share of ports.shares.list()) note(share);

  /** Clears what was owed, now that it is done; false if the store refused. */
  async function clear(uid: string): Promise<boolean> {
    const share = ports.shares.get(uid);
    if (!share?.containment) {
      if (share) note(share);
      return true;
    }
    try {
      note(
        await ports.shares.put(share.revision, {
          ...changeOf(share),
          containment: null,
        }),
      );
      return true;
    } catch (error) {
      ports.log(`A shared container's stop was not recorded: ${String(error)}`);
      return false;
    }
  }

  /** Does what is owed for one share, once at a time; true once it is done. */
  function attempt(uid: string): Promise<boolean> {
    const going = trying.get(uid);
    if (going) return going;
    const done = (async () => {
      const share = ports.shares.get(uid);
      const due = share?.containment;
      if (!share || !due) return clear(uid);
      const { engine, shareId, access } = share;
      try {
        await ports.containers[due.how]({
          engine,
          shareId,
          access,
          ...(due.instance ? { id: due.instance } : {}),
        });
      } catch (error) {
        // Removed outside World, or another container has the name now:
        // nothing of the one owed runs any more, and the new one is left be.
        if (!(error instanceof ContainerGone)) {
          failed.add(uid);
          ports.log(`A shared container was not ended: ${String(error)}`);
          return false;
        }
      }
      return clear(uid);
    })().finally(() => trying.delete(uid));
    trying.set(uid, done);
    return done;
  }

  function again() {
    if (stopped || timer || owed.size === 0) return;
    timer = ports.scheduler.schedule(async () => {
      timer = null;
      for (const uid of [...owed.keys()]) await attempt(uid);
      if (stopped) return;
      ports.publish();
      ports.runsChanged();
      again();
    }, CONTAIN_AGAIN_MS);
  }

  return {
    /**
     * What a grant change that shuts the person out owes their container,
     * to store with that change; null when nothing they started can run.
     */
    due(share: ShareRecord, how: ContainmentDue["how"]): ContainmentDue | null {
      if (share.role !== "owner") return null;
      // The very instance the person could use; by its name when World
      // doesn't know it, so a stop still happens.
      return { how, instance: ports.instance(share) ?? null };
    },
    /**
     * Right after the change that owes it was stored, before anything else:
     * from now on no run there may spend, and nobody is let in.
     */
    owe(saved: ShareRecord): void {
      note(saved);
      if (saved.containment) ports.runsChanged();
    },
    /** Then ends the container; false while it may still run. */
    async end(saved: ShareRecord): Promise<boolean> {
      note(saved);
      if (!saved.containment) return true;
      ports.runsChanged();
      const done = await attempt(saved.uid);
      if (done) ports.runsChanged();
      else again();
      ports.publish();
      return done;
    },
    /** Picks up what was owed when World last stopped, and does it. */
    async resume(): Promise<void> {
      if (owed.size === 0) return;
      ports.runsChanged();
      for (const uid of [...owed.keys()]) await attempt(uid);
      ports.publish();
      ports.runsChanged();
      again();
    },
    /** Why a share's container is not ended yet, or null. */
    problem(uid: string): string | null {
      const share = owed.get(uid);
      if (!share) return null;
      return failed.has(uid)
        ? `${CONTAINER_ENGINE_LABELS[share.engine]} couldn't stop the container, so what they started in it may still run. World tries again every minute.`
        : "World is stopping the container, so nothing they started in it runs on.";
    },
    /** Whether a container still may run what someone shut out started. */
    holds: ({ engine, shareId }: OwnContainer): boolean =>
      [...owed.values()].some(
        (share) => share.engine === engine && share.shareId === shareId,
      ),
    stop() {
      stopped = true;
      timer?.cancel();
      timer = null;
    },
  };
}

export type Containment = ReturnType<typeof createContainment>;

/** A change that also stores what it owes the container (or nothing). */
export const owing = (
  change: ShareChange,
  due: ContainmentDue | null,
): ShareChange => (due ? { ...change, containment: due } : change);
