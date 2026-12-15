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
 * A World's clocks: wall time (`now`) and elapsed time (`elapsed`, which
 * only moves forward and stands still while its computer sleeps). A test that
 * sets no elapsed time runs both on `now`.
 */
export type WorldClock = { now: number; elapsed?: number };

/** One World on the shared container. */
export function shareWorld(
  box: FakeContainer,
  me: Person,
  clock: WorldClock,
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
  const hosts = {
    shared: (id: string) => id === BOX.connection_id,
    generation: (id: string) => (id === BOX.connection_id ? generation : null),
    host: (id: string) => (id === BOX.connection_id ? box : null),
  };
  const publish = () => {
    published += 1;
  };
  const { watch, drivers } = shareSource(
    { scheduler, now: () => clock.now, watching: () => watching, publish },
    hosts,
    { world: me.world, keep: async () => {} },
  );
  const ports = {
    now: () => clock.now,
    elapsed: () => clock.elapsed ?? clock.now,
    person: async () => me,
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
    /** World's published list of the box, with the terminals it shows live. */
    look: (panes: Panes = []) => watch.published(connections(panes), me),
    driving,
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
export function twoWorlds(ids: string[] = [], clockB?: WorldClock) {
  const box = fakeContainer({ repositories: ["checkout-api"] });
  const clock: WorldClock = { now: 1_000 };
  return {
    box,
    clock,
    a: shareWorld(box, DEV_A, clock, ids),
    b: shareWorld(box, DEV_B, clockB ?? clock),
  };
}
