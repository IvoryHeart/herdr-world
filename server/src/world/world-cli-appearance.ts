/**
 * The CLI's colour changes through World's commands (openspec
 * world-agent-identity task 8.2): `herdr-world colour` and `board card
 * colour` submit one World command each, and undoing one submits the value
 * it replaced. `town desk move` submits a desk order (world-one-object 9.2).
 */

import {
  WorldCommandRefused,
  type AppearanceField,
  type PublishedCommand,
} from "./commands";
import { CliError, refused } from "./world-cli-errors";
import type { WorldCliDeps } from "./world-cli";
import type { CliActor, LedgerChange } from "./world-ledger";

const APPEARANCE_FIELDS = new Set<string>(["colour", "status_text", "look"]);
export const isAppearanceCommand = (
  command: NonNullable<LedgerChange["world_command"]>,
): command is PublishedCommand =>
  command.entity.kind !== "setting" &&
  APPEARANCE_FIELDS.has((command as PublishedCommand).field);

/**
 * One World command for the caller (world-agent-identity task 8.2): World
 * compares, commits to its own store and records it under the caller; the
 * reply is its record. A refusal changes nothing.
 */
export async function throughWorld(
  deps: WorldCliDeps,
  request: Parameters<NonNullable<WorldCliDeps["appearance"]>>[0],
  actor: CliActor,
) {
  if (!deps.appearance)
    throw new CliError("unavailable", "World's commands are unavailable");
  let outcome: Awaited<ReturnType<NonNullable<WorldCliDeps["appearance"]>>>;
  try {
    outcome = await deps.appearance(request, actor);
  } catch (error) {
    if (error instanceof WorldCommandRefused) return refused(error.message);
    throw error;
  }
  deps.publishLedger(deps.ledger.get().revision);
  if (outcome.command.state !== "stored")
    refused(outcome.command.detail ?? "World did not make the change");
  return outcome.change;
}

/**
 * A desk order for the caller (world-one-object 9.2): World checks the order
 * the caller saw, records the change under the caller and moves the desk on
 * its host's own connection and generation; the reply is its record once
 * Herdr took the move. World settles it with the next read.
 */
export async function orderThroughWorld(
  deps: WorldCliDeps,
  request: Parameters<NonNullable<WorldCliDeps["appearance"]>>[0],
  actor: CliActor,
) {
  if (!deps.appearance)
    throw new CliError("unavailable", "World's commands are unavailable");
  let outcome: Awaited<ReturnType<NonNullable<WorldCliDeps["appearance"]>>>;
  try {
    outcome = await deps.appearance(request, actor);
  } catch (error) {
    if (error instanceof WorldCommandRefused) return refused(error.message);
    throw error;
  }
  deps.publishLedger(deps.ledger.get().revision);
  const { state, detail, result } = outcome.command;
  // Herdr could not be read: nothing moved, and not the caller's fault.
  if (state === "refused" && result?.reason === "unavailable")
    throw new CliError("unavailable", detail ?? "Herdr is unavailable");
  if (state === "refused" || state === "failed" || state === "uncertain")
    refused(detail ?? "World did not move the desk");
  return outcome.change;
}

/**
 * Undo a colour, status or look: one World command back to the value it
 * replaced, refused unless World still shows the value it set.
 */
export async function undoThroughWorld(
  deps: WorldCliDeps,
  id: string,
  command: PublishedCommand,
  actor: CliActor,
) {
  if (command.state !== "stored") refused(`${id} did not change anything`);
  const undone = await throughWorld(
    deps,
    {
      entity: command.entity,
      field: command.field as AppearanceField,
      value: command.expected,
      expected: command.value,
    },
    actor,
  );
  if (undone)
    deps.publishLedger(
      await deps.ledger.update((document) => {
        const entry = document.changes.find((change) => change.id === id);
        if (entry) entry.undone_by = undone.id;
      }),
    );
  return undone;
}
