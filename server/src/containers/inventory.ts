/**
 * The inventory of World's shared containers, published through World
 * (openspec share-world, D2 and D11): the container engine is the source of
 * record; World reads it and publishes the last read as `share_containers` in
 * `world.snapshot`, so a second Settings window, another browser and every
 * other view show the same containers and image build.
 *
 * It is read (1) after each action, (2) when a view asks to look
 * (`world.containers.list`), and (3) on a bounded watch through the injected
 * scheduler, one read per interval, only while there is a reason to look:
 * this World has a shared container or an active share, an image is being
 * built, or a view asked a short while ago. A person who never shares has
 * none of these, so no engine is ever called for them; and while sharing is
 * off (settings.json `ui.sharing`) the watch is never armed and stops at its
 * next turn.
 */

import type { Scheduler } from "../service/clock";
import type { WorldShareContainers } from "../../../shared/shareContainers";

/**
 * How often the watch reads the engines while there is a reason.
 * @internal Tests drive the watch by it.
 */
export const INVENTORY_INTERVAL_MS = 30_000;
/**
 * How long a view's ask to look keeps the watch going.
 * @internal Tests drive the watch by it.
 */
export const INVENTORY_LOOK_MS = 120_000;

export type InventoryPorts = {
  /** Reads every engine now; the engine's answer, never a guess. */
  read(): Promise<WorldShareContainers>;
  /** A new value was stored: every browser and the CLI hear of a new revision. */
  publish(): void;
  now(): number;
  /** Absent (a test, a World without a scheduler): the watch never runs. */
  scheduler?: Scheduler;
  /** Whether this World has anything shared, apart from what the last read showed. */
  hasShares?(): boolean;
  /** Whether the owner turned sharing on; absent, it is. */
  enabled?(): Promise<boolean>;
};

export type ContainerInventory = ReturnType<typeof createContainerInventory>;

/**
 * Where World's publication finds the inventory: the sharing slot
 * (`share/grants/compose.ts`) plus the containers feature's own inventory,
 * which that feature fills in. Empty without the feature.
 */
export type InventorySlot = {
  containers: Pick<ContainerInventory, "published"> | null;
};

export function createContainerInventory(ports: InventoryPorts) {
  let value: WorldShareContainers | null = null;
  let key = "";
  let lookUntil = 0;
  let running: Promise<void> | null = null;
  let next: Promise<void> | null = null;
  let timer: { cancel(): void } | null = null;
  let stopped = false;

  /** Stores a read; publishes only when it differs from what is published. */
  function adopt(next: WorldShareContainers) {
    const nextKey = JSON.stringify(next);
    if (nextKey === key) return;
    key = nextKey;
    value = next;
    ports.publish();
  }

  /** Whether anything gives a reason to keep looking. */
  function reason(): boolean {
    return (
      (value?.containers.length ?? 0) > 0 ||
      value?.building != null ||
      ports.now() < lookUntil ||
      (ports.hasShares?.() ?? false)
    );
  }

  /** Runs `then` while sharing is on: at once when nothing can turn it off. */
  const whenOn = (then: () => void): Promise<void> | undefined => {
    if (!ports.enabled) {
      then();
      return;
    }
    return ports.enabled().then((on) => {
      if (on) then();
    });
  };

  function arm() {
    if (stopped || timer || !ports.scheduler || !reason()) return;
    timer = ports.scheduler.schedule(() => {
      timer = null;
      void whenOn(() => void refresh().finally(armIfOn));
    }, INVENTORY_INTERVAL_MS);
    // A pending watch alone never keeps the service alive.
    (timer as { unref?(): void }).unref?.();
  }

  /** Arms the watch only while sharing is on. */
  function armIfOn() {
    return whenOn(arm);
  }

  /**
   * Reads the engines now and publishes a change. One read runs at a time; a
   * call made while one runs gets a read that starts after it, so what an
   * action just did is never missed.
   */
  function refresh(): Promise<void> {
    if (!running) {
      running = ports
        .read()
        .then(adopt, () => {
          // A read that fails keeps the last value; the next one tries again.
        })
        .finally(() => {
          running = null;
        });
      return running;
    }
    next ??= running.then(() => {
      next = null;
      return refresh();
    });
    return next;
  }

  return {
    /** The last read, or null before any. */
    published: (): WorldShareContainers | null => value,
    /** After an action: read now. The watch continues while there is a reason. */
    async refresh() {
      await refresh();
      await armIfOn();
    },
    /**
     * A view read the engines itself (`list`): store that read and keep
     * looking a while. A read while sharing is off arms nothing.
     */
    seen(read: WorldShareContainers) {
      return whenOn(() => {
        lookUntil = ports.now() + INVENTORY_LOOK_MS;
        adopt(read);
        arm();
      });
    },
    /** Start watching if sharing is on and this World already has something shared. */
    start() {
      return whenOn(() => {
        if (ports.hasShares?.() && !value) void refresh().finally(arm);
        else arm();
      });
    },
    stop() {
      stopped = true;
      timer?.cancel();
      timer = null;
    },
  };
}
