/**
 * One change World makes to a share's file for a person (openspec
 * share-world, D2; tasks 2.5, 2.6 and 5.1): admitted on the container's own
 * current generation, recorded in `ledger_changes` before the file is
 * written, then settled in place with its outcome.
 */

import type { Person } from "../../../shared/shareTasks";
import type { LedgerStore } from "../world/world-ledger";
import { recordShareChange } from "./history";
import type { ShareHosts } from "./hosts";
import type {
  ShareFileUpdate,
  ShareFileVersion,
  ShareHost,
} from "./state-file";
import type { ShareTarget } from "./target";

/** What the share's commands act through. */
export type ShareChangePorts = Pick<ShareHosts, "generation" | "host"> & {
  now(): number;
  /** This World's person (`person.ts`). */
  person(): Promise<Person>;
  ledger(): LedgerStore;
  /** Publish World under a new revision for this connection. */
  publish(target: ShareTarget): void;
  log(message: string): void;
};

/** How a change ended, in the words its command answers with. */
export type ShareChangeOutcome = {
  state: "stored" | "refused" | "failed";
  detail?: string;
};

export const plainError = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** The target's host, or why World refuses the command at once. */
export function admitShareTarget(
  ports: Pick<ShareChangePorts, "generation" | "host">,
  at: ShareTarget,
): ShareHost | string {
  if (ports.generation(at.connection_id) !== at.generation)
    return "This shared container reconnected since; look again.";
  return (
    ports.host(at.connection_id) ?? "World cannot reach the shared container."
  );
}

/** Record `what` by `person`, write it, settle the record and publish. */
export async function makeShareChange<F>(
  ports: Omit<ShareChangePorts, "person">,
  change: {
    at: ShareTarget;
    person: Person;
    /** The history entry's command, such as `share.task.offer`. */
    command: string;
    /** What the person does, after their name: `took over “…”`. */
    what: string;
    write(): Promise<ShareFileUpdate<F, unknown>>;
    /** The version just written is World's observation of the file. */
    remember(version: ShareFileVersion<F>): void;
  },
): Promise<ShareChangeOutcome> {
  const { at, person, what } = change;
  const entry = {
    at: ports.now(),
    person,
    connectionId: at.connection_id,
    command: change.command,
  };
  const id = await recordShareChange(ports.ledger(), {
    ...entry,
    summary: `${person.name} ${what} (sending)`,
  });
  let outcome: ShareChangeOutcome;
  try {
    // The container may have been made again while the change was recorded:
    // its write never reaches the new one (R2-C2).
    const now = admitShareTarget(ports, at);
    const update = typeof now === "string" ? now : await change.write();
    if (typeof update === "string")
      outcome = { state: "refused", detail: update };
    else if (update.status === "written") {
      change.remember(update.version);
      outcome = { state: "stored" };
    } else
      outcome = {
        state: "refused",
        detail:
          update.status === "refused"
            ? update.detail
            : "The share's list kept changing; look again and retry.",
      };
  } catch (error) {
    outcome = { state: "failed", detail: plainError(error) };
  }
  await recordShareChange(ports.ledger(), {
    ...entry,
    id,
    summary:
      outcome.state === "stored"
        ? `${person.name} ${what}`
        : `${person.name} did not get to: ${what}: ${outcome.detail}`,
  }).catch((error) =>
    ports.log(`Share history not settled: ${plainError(error)}`),
  );
  if (outcome.state === "stored") ports.publish(at);
  return outcome;
}
