/**
 * The CLI's colour changes through World's commands (openspec
 * world-agent-identity task 8.2): `herdr-world colour` and `board card
 * colour` submit one World command each. `town desk move` submits a desk
 * order (world-one-object 9.2). `herdr-world undo` submits the inverse of
 * any World command or setting change (world-one-object 13.1).
 */

import {
  WorldCommandRefused,
  type PublishedCommand,
  type WorldCommandEntity,
} from "./commands";
import type { SettingCommandRecord } from "./setting-commands";
import { CliError, refused } from "./world-cli-errors";
import type { WorldCliDeps } from "./world-cli";
import type { CliActor, LedgerChange } from "./world-ledger";

type WorldRequest = Parameters<NonNullable<WorldCliDeps["appearance"]>>[0];

const APPEARANCE_FIELDS = new Set<string>([
  "colour",
  "status_text",
  "look",
  "interest",
]);
const isAppearanceCommand = (command: PublishedCommand) =>
  APPEARANCE_FIELDS.has(command.field);

/**
 * One World command for the caller (world-agent-identity task 8.2): World
 * compares, commits to its own store and records it under the caller; the
 * reply is its record. A refusal changes nothing.
 */
export async function throughWorld(
  deps: WorldCliDeps,
  request: WorldRequest,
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
  request: WorldRequest,
  actor: CliActor,
  failure = "World did not move the desk",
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
    refused(detail ?? failure);
  return outcome.change;
}

/** The command that puts back what `done` changed. */
function inverse(done: PublishedCommand): WorldRequest {
  const options = done.options ?? {};
  if (done.field === "placement")
    return {
      entity: movedEntity(done),
      field: "placement",
      value: done.expected,
      expected: done.value,
      // Undoing a move never closes the room it leaves.
      options: {
        allow_close_room: false,
        ...(options.inherited_color ? { inherited_color: true } : {}),
      },
    };
  return {
    entity: done.entity,
    field: done.field,
    value: done.expected,
    expected: done.value,
    ...(options.spots_follow ? { options: { spots_follow: true } } : {}),
  };
}

/** A moved desk is the tab its move reported; a moved pane, its new pane. */
function movedEntity(done: PublishedCommand): WorldCommandEntity {
  const entity = done.entity;
  const result = done.result ?? {};
  if (entity.kind === "tab" && typeof result.tab_id === "string")
    return { ...entity, tab_id: result.tab_id };
  if (entity.kind === "pane" && Array.isArray(result.panes)) {
    const moved = (
      result.panes as { previous?: unknown; current?: unknown }[]
    ).find((pane) => pane?.previous === entity.pane_id)?.current;
    if (typeof moved === "string") return { ...entity, pane_id: moved };
  }
  return entity;
}

/**
 * Undo one World command (world-one-object 13.1): World submits the value
 * it replaced, compared against the value it set, on the entity's own
 * connection and generation. So it is refused when the fact changed since,
 * the host reconnected or the entity is gone. A World-owned fact is put
 * back at once; a runtime fact (a name, order, placement or core pin) is
 * sent and settled by the next read, like any command. A setting goes back
 * through World's setting commands.
 */
export async function undoThroughWorld(
  deps: WorldCliDeps,
  id: string,
  done: NonNullable<LedgerChange["world_command"]>,
  actor: CliActor,
) {
  if (done.entity.kind === "setting")
    return undoSetting(deps, id, done as SettingCommandRecord, actor);
  const command = done as PublishedCommand;
  if (command.state === "accepted" || command.state === "sent")
    refused(`World has not seen ${id} take effect yet; look again`);
  if (command.state !== "stored" && command.state !== "observed")
    refused(`${id} did not change anything`);
  if (command.observed !== undefined && command.observed !== command.value)
    refused(`${id} did not hold, so there is nothing to take back`);
  // An ended agent never returns (world-agent-identity 9.1).
  if (command.field === "same_as" || command.field === "ended")
    refused(`${id} ended an agent, which is final; World cannot take it back`);
  const request = inverse(command);
  const undone = isAppearanceCommand(command)
    ? await throughWorld(deps, request, actor)
    : await orderThroughWorld(deps, request, actor, `World did not undo ${id}`);
  if (undone) await markUndone(deps, id, undone.id);
  return undone;
}

async function undoSetting(
  deps: WorldCliDeps,
  id: string,
  done: SettingCommandRecord,
  actor: CliActor,
) {
  if (!deps.undoSetting)
    throw new CliError("unavailable", "World's commands are unavailable");
  if (done.state !== "stored") refused(`${id} did not change anything`);
  let outcome: Awaited<ReturnType<NonNullable<WorldCliDeps["undoSetting"]>>>;
  try {
    outcome = await deps.undoSetting(done, actor);
  } catch (error) {
    if (error instanceof WorldCommandRefused) return refused(error.message);
    throw error;
  }
  deps.publishLedger(deps.ledger.get().revision);
  if (outcome.record.state !== "stored")
    refused(outcome.record.detail ?? `World did not undo ${id}`);
  if (outcome.change) await markUndone(deps, id, outcome.change.id);
  return outcome.change;
}

/** One write marks what the undo undid. */
async function markUndone(deps: WorldCliDeps, id: string, by: string) {
  deps.publishLedger(
    await deps.ledger.update((document) => {
      const entry = document.changes.find((change) => change.id === id);
      if (entry) entry.undone_by = by;
    }),
  );
}
