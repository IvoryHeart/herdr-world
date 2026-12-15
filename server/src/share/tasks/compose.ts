/**
 * A share's tasks composed over the service (openspec share-world, tasks 2.5
 * and 2.6): the watch that reads each shared container's tasks file
 * (`watch.ts`, made by `world/world-watches.ts`), this World's person, the
 * task commands and the task-bound runs, all over the shared containers'
 * own connections and core hosts. `world.snapshot` publishes `published()`
 * as `share_tasks`; `world.command` sends `commands`; `world.core.launch`
 * claims through `runs`.
 */

import type { Person, WorldShareTasks } from "../../../../shared/shareTasks";
import type { LedgerStore } from "../../world/world-ledger";
import { randomName } from "../random-name";
import { createShareTaskCommands } from "./commands";
import type { ShareSource } from "../source";
import { sharePerson } from "../person";
import { createShareTaskRuns } from "./runs";
import type { ShareTaskWatch } from "./watch";
import { createTaskAttempts } from "./attempts";

/** What a share's tasks need from the composed service. */
export type ShareTasksServicePorts = ShareSource & {
  /** The title suffix this World's person chose in Settings, if any. */
  titleSuffix(): Promise<string | undefined>;
  now(): number;
  ledger(): LedgerStore;
  /** Publish World's values under a new revision. */
  publish(): void;
  log(message: string): void;
};

/** See the module note. */
export function composeShareTasks(ports: ShareTasksServicePorts) {
  const { world, keep } = ports.identity;
  let me: Person = sharePerson(world, "");
  const named = async () => {
    try {
      me = sharePerson(world, (await ports.titleSuffix()) ?? "");
    } catch (error) {
      ports.log(`World kept its share name: ${String(error)}`);
    }
    return me;
  };
  /** This World's person, once its identity is stored: from now on it is used. */
  const person = async () => {
    await keep();
    return named();
  };
  const common = {
    now: ports.now,
    person,
    generation: ports.hosts.generation,
    host: ports.hosts.host,
    watch: ports.watch,
    ledger: ports.ledger,
    publish: () => ports.publish(),
    log: ports.log,
  };
  const attempts = createTaskAttempts(common);
  // Each read also settles this World's own task attempts left unsettled.
  ports.watch.settleAttemptsWith(async (target, host, read) =>
    attempts.settleRead(target, host, await person(), read),
  );
  return {
    commands: createShareTaskCommands({
      ...common,
      attempts,
      newTaskId: () => `t-${randomName(8)}`,
    }),
    runs: createShareTaskRuns(common),
    /** What every share command acts through, the driver commands included. */
    ports: common,
    /** This World's person for another World to keep; throws if it can't be stored. */
    person,
    /** This World's person, as last known. */
    me: () => me,
    /** Read this World's name again before a publication (async settings). */
    refreshPerson: named,
    /** Every shared container's task list, with this World's person. */
    published: (
      connections: Parameters<ShareTaskWatch["published"]>[0],
    ): WorldShareTasks => ports.watch.published(connections, me),
  };
}

export type ShareTasksService = ReturnType<typeof composeShareTasks>;
