/**
 * Two Worlds on one fake shared container for share task tests: each with
 * its own person, ledger, watch and commands, both reaching the same tasks
 * file, as Dev A's and Dev B's Worlds do.
 */

import type { Person } from "../../../../../shared/shareTasks";
import { WorldLedger } from "../../../world/world-ledger";
import { createShareTaskCommands } from "../commands";
import { createShareTaskRuns } from "../runs";
import { ShareTaskWatch } from "../watch";
import { type FakeContainer, fakeContainer, fakeScheduler } from "./container";

export const DEV_A: Person = { world: "a1b2c3d4e5f60718", name: "Dev A" };
export const DEV_B: Person = { world: "b1b2c3d4e5f60718", name: "Dev B" };
export const BOX = { connection_id: "share-box", generation: 3 };

/** One World on the shared container. */
export function shareWorld(
  box: FakeContainer,
  me: Person,
  clock: { now: number },
  ids: string[] = [],
) {
  const scheduler = fakeScheduler();
  const ledger = new WorldLedger("/nonexistent/ledger.json", {
    persist: false,
  });
  let published = 0;
  const logs: string[] = [];
  let generation = BOX.generation;
  const watch = new ShareTaskWatch({
    scheduler,
    now: () => clock.now,
    watching: () => true,
    shared: (id) => id === BOX.connection_id,
    host: (id) => (id === BOX.connection_id ? box : null),
    publish: () => {
      published += 1;
    },
  });
  const ports = {
    now: () => clock.now,
    person: async () => me,
    generation: (id: string) => (id === BOX.connection_id ? generation : null),
    host: (id: string) => (id === BOX.connection_id ? box : null),
    watch,
    ledger: () => ledger,
    publish: () => {
      published += 1;
    },
    log: (message: string) => logs.push(message),
  };
  const commands = createShareTaskCommands({
    ...ports,
    newTaskId: () => ids.shift() ?? "t-00000000",
  });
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
    look: (terminals: string[] = []) =>
      watch.published(
        [
          {
            ...BOX,
            snapshot: {
              panes: terminals.map((terminal_id) => ({ terminal_id })),
            },
          },
        ],
        me,
      ),
  };
}

/** Dev A's and Dev B's Worlds on one container holding `checkout-api`. */
export function twoWorlds(ids: string[] = []) {
  const box = fakeContainer({ repositories: ["checkout-api"] });
  const clock = { now: 1_000 };
  return {
    box,
    clock,
    a: shareWorld(box, DEV_A, clock, ids),
    b: shareWorld(box, DEV_B, clock),
  };
}
