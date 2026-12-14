import type {
  PublishedSharedTerminal,
  WorldShareDrivers,
} from "../../../../shared/shareDrivers";
import type { ShareTask, WorldShareTasks } from "../../../../shared/shareTasks";
import { me, other, published, task } from "./shareTask.fixture";

export { me, other, task };

/** A task whose run (Dev A's) names the terminal the agent runs in. */
export const runningIn = (terminal: string): ShareTask =>
  task("t-aaaa1111", {
    run: { by: me, help: false, startedAt: 10, terminal },
  });

/** The tasks World published for the shared container `box`, as Dev A. */
export const tasksOf = (tasks: ShareTask[] = []): WorldShareTasks =>
  published(tasks);

/** What World published as `share_drivers` for `box` (generation 4). */
export const driversOf = (
  terminals: PublishedSharedTerminal[] = [],
  state: "ready" | "reading" | "unavailable" = "ready",
): WorldShareDrivers => ({
  hosts: [
    {
      connection_id: "box",
      generation: 4,
      state,
      as_of: 1,
      terminals,
      ...(state === "unavailable" ? { reason: "The container is busy." } : {}),
    },
  ],
});

/** A terminal Dev B drives, with both scopes. */
export const drivenBy = (
  by: typeof me,
  extra: Partial<PublishedSharedTerminal> = {},
): PublishedSharedTerminal => ({
  terminal: "term-1",
  revision: 5,
  driver: { by, scopes: ["drive:prompt", "drive:approve"], lapsed: false },
  ...extra,
});
