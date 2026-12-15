/**
 * Two Worlds on one fake shared container for the share's tests: each with
 * its own person, ledger, watches and commands, both reaching the same
 * files, as Dev A's and Dev B's Worlds do.
 */

import type { Person } from "../../../../shared/shareTasks";
import { WorldLedger } from "../../world/world-ledger";
import { composeShareDrivers } from "../drivers/compose";
import { SharedInputGate } from "../drivers/gate";
import type { DriveLimits } from "../grants/drive-limits";
import { shareSource } from "../source";
import { createShareTaskCommands } from "../tasks/commands";
import { createShareTaskRuns } from "../tasks/runs";
import { type FakeContainer, fakeContainer, fakeScheduler } from "./container";

export const DEV_A: Person = { world: "a1b2c3d4e5f60718", name: "Dev A" };
export const DEV_B: Person = { world: "b1b2c3d4e5f60718", name: "Dev B" };
export const BOX = { connection_id: "share-box", generation: 3 };

/**
 * One computer's two clocks: wall time, and elapsed (monotonic) time, which
 * a test moves on its own to model a wall jump or a suspend.
 */
export type TestClock = { now: number; elapsed: number };

/** One World on the shared container. */
export function shareWorld(
  box: FakeContainer,
  me: Person,
  clock: TestClock,
  ids: string[] = [],
  limits: DriveLimits | null = null,
) {
  const scheduler = fakeScheduler();
  const ledger = new WorldLedger("/nonexistent/ledger.json", {
    persist: false,
  });
  let published = 0;
  const logs: string[] = [];
  let generation = BOX.generation;
  let watching = true;
  /** The container the connection reaches now; `replace` makes it another. */
  let current = box;
  /** A test holds World here, after admission, while it reads the person. */
  const hold: { person: Promise<void> | null } = { person: null };
  const hosts = {
    shared: (id: string) => id === BOX.connection_id,
    generation: (id: string) => (id === BOX.connection_id ? generation : null),
    host: (id: string) => (id === BOX.connection_id ? current : null),
  };
  const publish = () => {
    published += 1;
  };
  const { watch, drivers } = shareSource(
    {
      scheduler,
      now: () => clock.now,
      elapsed: () => clock.elapsed,
      watching: () => watching,
      publish,
    },
    hosts,
    { world: me.world, keep: async () => {} },
  );
  const ports = {
    now: () => clock.now,
    person: async () => {
      await hold.person;
      return me;
    },
    generation: hosts.generation,
    host: hosts.host,
    watch,
    ledger: () => ledger,
    publish,
    log: (message: string) => logs.push(message),
  };
  const commands = createShareTaskCommands({
    ...ports,
    newTaskId: () => ids.shift() ?? "t-00000000",
  });
  const gate = new SharedInputGate();
  const driving = composeShareDrivers({
    ...ports,
    watch: drivers,
    me: () => me,
    gate,
    limits: () => limits,
  });
  type Panes = (string | Record<string, unknown>)[];
  /** The box as World publishes it, with the terminals core shows live. */
  const connections = (panes: Panes) => [
    {
      ...BOX,
      generation,
      snapshot: {
        panes: panes.map((pane) =>
          typeof pane === "string" ? { terminal_id: pane } : pane,
        ),
      },
    },
  ];
  return {
    me,
    box,
    clock,
    scheduler,
    ledger,
    watch,
    commands,
    runs: createShareTaskRuns(ports),
    logs,
    published: () => published,
    reconnect: () => {
      generation += 1;
    },
    hold,
    /** The container is removed and made again: another one, a new generation. */
    replace: (next: FakeContainer) => {
      current = next;
      generation += 1;
    },
    /** World's published list of the box, with the terminals it shows live. */
    look: (panes: Panes = []) => watch.published(connections(panes), me),
    driving,
    /** `share_drivers` as World publishes it, with this World's actions. */
    driversShown: (panes: Panes = []) =>
      driving.published(connections(panes)).hosts[0]!,
    drivers,
    gate,
    /** Whether a browser is connected to this World. */
    setWatching: (on: boolean) => {
      watching = on;
    },
    /**
     * One pass of World's watches over both files, each read whose time has
     * come; returns who drives, as published after it.
     */
    async observe(panes: Panes = []) {
      const look = () => {
        watch.published(connections(panes), me);
        return drivers.published(connections(panes)).hosts[0]!;
      };
      look();
      watch.reconcile();
      drivers.reconcile();
      await scheduler.fire();
      return look();
    },
  };
}

/**
 * Dev A's and Dev B's Worlds on one container holding `checkout-api`, on one
 * clock unless Dev B's computer has its own (`clockB`).
 */
export function twoWorlds(ids: string[] = [], clockB?: TestClock) {
  const box = fakeContainer({ repositories: ["checkout-api"] });
  const clock = { now: 1_000, elapsed: 1_000 };
  return {
    box,
    clock,
    a: shareWorld(box, DEV_A, clock, ids),
    b: shareWorld(box, DEV_B, clockB ?? clock),
  };
}
