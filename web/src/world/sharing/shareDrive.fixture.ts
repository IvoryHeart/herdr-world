import type {
  PublishedSharedTerminal,
  WorldShareDrivers,
} from "../../../../shared/shareDrivers";
import {
  type ShareTask,
  samePerson,
  shareTasksOf,
  type WorldShareTasks,
} from "../../../../shared/shareTasks";
import { me, other, published, task } from "./shareTask.fixture";
import {
  allowedShareDriverActions,
  driveRefusal,
  SHARED_INPUT_ACTIONS,
  type SharedInputDecisions,
  scopesFor,
  sharedOccupant,
} from "../../../../shared/shareDriverRules";
import type { ShareDriveTarget } from "./shareDriveModel";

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
      actions: [],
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

/**
 * The drivers with the actions World's service would publish for `target`,
 * from the same rules and in the same sentences as its dispatch check
 * (`server/src/share/drivers/gate.ts`), for view tests that have no service.
 */
export function served(
  drivers: WorldShareDrivers | null,
  tasks: WorldShareTasks | undefined,
  target: ShareDriveTarget,
): WorldShareDrivers | null {
  const list = tasks && shareTasksOf(tasks, target.connectionId);
  const terminal = target.terminal;
  if (!drivers || !tasks || !list || terminal === null) return drivers;
  const { me } = tasks;
  return {
    hosts: drivers.hosts.map((host) => {
      if (host.state !== "ready") return host;
      const entry = host.terminals.find(
        (each) => each.terminal === terminal,
      ) ?? { terminal, revision: 0 };
      const occupant = sharedOccupant(list.tasks, terminal, target.agent);
      const { offers, whyNot } = allowedShareDriverActions(entry, me, occupant);
      const { driver } = entry;
      const mine = driver && !driver.lapsed && samePerson(driver.by, me);
      const decide = (key: keyof SharedInputDecisions): string | null => {
        if (!mine)
          return driver && !driver.lapsed && !samePerson(driver.by, me)
            ? `${driver.by.name} is driving this terminal; one driver at a time.`
            : "Take this terminal to drive it first: only a shared terminal's driver can type into it.";
        const missing = scopesFor(SHARED_INPUT_ACTIONS[key], occupant).filter(
          (scope) => !driver.scopes.includes(scope),
        );
        if (missing.length)
          return missing.includes("drive:approve")
            ? "You drive this agent for prompts only; its questions wait for its owner."
            : "You drive this terminal for approvals only, so World sends it no prompts or typing.";
        return driveRefusal(entry, me, driver.scopes, occupant);
      };
      return {
        ...host,
        actions: [
          {
            terminal,
            offers,
            why_not: whyNot,
            input: {
              prompt: decide("prompt"),
              approve: decide("approve"),
              keys: decide("keys"),
            },
          },
        ],
      };
    }),
  };
}
