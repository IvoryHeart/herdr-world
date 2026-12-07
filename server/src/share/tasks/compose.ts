/**
 * A share's tasks composed over the service (openspec share-world, tasks 2.5
 * and 2.6): the watch that reads each shared container's tasks file
 * (`watch.ts`, made by `world/world-watches.ts`), this World's person, the
 * task commands and the task-bound runs, all over the shared containers'
 * own connections and core hosts. `world.snapshot` publishes `published()`
 * as `share_tasks`; `world.command` sends `commands`; `world.core.launch`
 * claims through `runs`.
 */

import { randomBytes } from "node:crypto";
import type { Person, WorldShareTasks } from "../../../../shared/shareTasks";
import type { LedgerStore } from "../../world/world-ledger";
import { createShareTaskCommands } from "./commands";
import type { ShareTaskHosts } from "./hosts";
import { sharePerson } from "./person";
import { createShareTaskRuns } from "./runs";
import type { ShareTaskWatch } from "./watch";

/** What World's watches provide: the tasks files' watch and their hosts. */
export type ShareTasksSource = {
  watch: ShareTaskWatch;
  hosts: ShareTaskHosts;
  /** This World's instance key (`launchWorldKey`). */
  worldKey: string;
};

/** What a share's tasks need from the composed service. */
export type ShareTasksServicePorts = ShareTasksSource & {
  /** The title suffix this World's person chose in Settings, if any. */
  titleSuffix(): Promise<string | undefined>;
  now(): number;
  ledger(): LedgerStore;
  /** Publish World's values under a new revision. */
  publish(): void;
  log(message: string): void;
};

/** A task id: `t-` and eight random lowercase letters or digits. */
function newShareTaskId(): string {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  return `t-${[...randomBytes(8)].map((byte) => alphabet[byte % alphabet.length]).join("")}`;
}

/** See the module note. */
export function composeShareTasks(ports: ShareTasksServicePorts) {
  let me: Person = sharePerson(ports.worldKey, "");
  const person = async () => {
    try {
      me = sharePerson(ports.worldKey, (await ports.titleSuffix()) ?? "");
    } catch (error) {
      ports.log(`World kept its share name: ${String(error)}`);
    }
    return me;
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
  return {
    commands: createShareTaskCommands({ ...common, newTaskId: newShareTaskId }),
    runs: createShareTaskRuns(common),
    /** Read this World's name again before a publication (async settings). */
    refreshPerson: person,
    /** Every shared container's task list, with this World's person. */
    published: (
      connections: Parameters<ShareTaskWatch["published"]>[0],
    ): WorldShareTasks => ports.watch.published(connections, me),
  };
}

export type ShareTasksService = ReturnType<typeof composeShareTasks>;
