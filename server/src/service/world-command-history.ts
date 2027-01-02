/**
 * The history of World commands (openspec world-one-object task 4.3): one
 * record per command in the ledger's change history, created at acceptance
 * and replaced in place as its state changes, with the caller who asked for
 * it. A CLI caller's colour, status or look (world-agent-identity task
 * 8.2) and desk order (world-one-object 9.2) go through World's commands
 * here, recorded under that caller.
 */

import {
  WorldCommandRefused,
  type AppearanceField,
  type PublishedCommand,
  type WorldCommandEntity,
  type WorldCommandField,
  type WorldCommandInput,
  type WorldCommands,
} from "../world/commands";
import type {
  CliActor,
  LedgerChange,
  LedgerStore,
} from "../world/world-ledger";

const WORLD: CliActor = { label: "World", verified: false };
const OWN_FIELDS = new Set<string>([
  "colour",
  "status_text",
  "look",
  "interest",
]);

export const recordOf = (changes: readonly LedgerChange[], commandId: string) =>
  changes.findLast((change) => change.world_command?.id === commandId);

function pinSummary(command: PublishedCommand) {
  const noun = command.entity.kind;
  const verb = command.value === "true" ? "Pin" : "Unpin";
  const reason = command.detail ? `: ${command.detail}` : "";
  switch (command.state) {
    case "accepted":
    case "sent":
      return `${verb}ning ${noun}`;
    case "observed":
    case "stored":
      return command.observed === command.value
        ? `${verb}ned ${noun}`
        : `${verb} ${noun} did not hold${reason}`;
    case "refused":
      return `${verb} ${noun} refused${reason}`;
    case "failed":
      return `${verb} ${noun} failed${reason}`;
    case "uncertain":
      return `${verb} ${noun} uncertain${reason}`;
  }
}

const APPEARANCE_NOUN: Partial<Record<PublishedCommand["field"], string>> = {
  colour: "colour",
  status_text: "status",
  look: "look",
  interest: "interest",
};

function appearanceSummary(command: PublishedCommand, what: string) {
  const noun = command.entity.kind;
  const reason = command.detail ? `: ${command.detail}` : "";
  const change = command.value
    ? `${noun} ${what} to “${command.value}”`
    : `${noun} ${what} cleared`;
  switch (command.state) {
    case "accepted":
    case "sent":
      return `Setting ${change}`;
    case "observed":
    case "stored":
      return command.value ? `Set ${change}` : `Cleared ${noun} ${what}`;
    case "refused":
      return `Setting ${change} refused${reason}`;
    case "failed":
      return `Setting ${change} failed${reason}`;
    case "uncertain":
      return `Setting ${change} uncertain${reason}`;
  }
}

/** A desk's move to a room, or an agent pane's to a tab (task 9.1). */
function placementSummary(command: PublishedCommand) {
  const noun = command.entity.kind === "tab" ? "desk" : "agent";
  const where = command.entity.kind === "tab" ? "room" : "desk";
  const change = `${noun} to ${where} ${command.value}`;
  const reason = command.detail ? `: ${command.detail}` : "";
  switch (command.state) {
    case "accepted":
    case "sent":
      return `Moving ${change}`;
    case "observed":
    case "stored":
      return command.observed === command.value
        ? `Moved ${change}`
        : `Moving ${change} did not hold${reason}`;
    case "refused":
      return `Moving ${change} refused${reason}`;
    case "failed":
      return `Moving ${change} failed${reason}`;
    case "uncertain":
      return `Moving ${change} uncertain${reason}`;
  }
}

/** A host's room order or a room's desk order (task 9.2). */
function orderSummary(command: PublishedCommand) {
  const change =
    command.entity.kind === "host"
      ? "the host's rooms"
      : `room ${command.entity.kind === "room" ? command.entity.room_id : ""}'s desks`;
  const reason = command.detail ? `: ${command.detail}` : "";
  switch (command.state) {
    case "accepted":
    case "sent":
      return `Reordering ${change}`;
    case "observed":
    case "stored":
      return command.observed === command.value
        ? `Reordered ${change}`
        : `Reordering ${change} did not hold${reason}`;
    case "refused":
      return `Reordering ${change} refused${reason}`;
    case "failed":
      return `Reordering ${change} failed${reason}`;
    case "uncertain":
      return `Reordering ${change} uncertain${reason}`;
  }
}

/** "Same agent as …?" confirmed, or End (world-agent-identity 9.1). */
function agentSummary(command: PublishedCommand) {
  const agent =
    command.entity.kind === "agent" ? command.entity.agent_id : "agent";
  const change =
    command.field === "same_as"
      ? `agent ${agent} as agent ${command.value}`
      : `agent ${agent}`;
  const reason = command.detail ? `: ${command.detail}` : "";
  const verb = command.field === "same_as" ? "Confirming" : "Ending";
  switch (command.state) {
    case "accepted":
    case "sent":
      return `${verb} ${change}`;
    case "observed":
    case "stored":
      return command.field === "same_as"
        ? `Confirmed ${change}`
        : `Ended ${change}`;
    case "refused":
      return `${verb} ${change} refused${reason}`;
    case "failed":
      return `${verb} ${change} failed${reason}`;
    case "uncertain":
      return `${verb} ${change} uncertain${reason}`;
  }
}

function summary(command: PublishedCommand) {
  if (command.field === "binned")
    return `${command.value === "true" ? "Bin" : "Put back"} agent: ${command.state}${command.detail ? `: ${command.detail}` : ""}`;
  if (command.field === "same_as" || command.field === "ended")
    return agentSummary(command);
  if (command.field === "placement") return placementSummary(command);
  if (command.field === "order") return orderSummary(command);
  if (command.field === "pinned") return pinSummary(command);
  const what = APPEARANCE_NOUN[command.field];
  if (what) return appearanceSummary(command, what);
  const { expected, value, observed, detail } = command;
  const noun = command.entity.kind;
  const Noun = noun[0]!.toUpperCase() + noun.slice(1);
  const reason = detail ? `: ${detail}` : "";
  switch (command.state) {
    case "accepted":
    case "sent":
      return `Renaming ${noun} “${expected}” to “${value}”`;
    case "observed":
    case "stored":
      return observed === value
        ? `Renamed ${noun} “${expected}” to “${value}”`
        : `${Noun} rename to “${value}” did not hold${reason}`;
    case "refused":
      return `${Noun} rename to “${value}” refused${reason}`;
    case "failed":
      return `${Noun} rename to “${value}” failed${reason}`;
    case "uncertain":
      return `${Noun} rename to “${value}” uncertain${reason}`;
  }
}

/**
 * The command's record in the ledger's existing change history, created at
 * acceptance and replaced in place as its state changes. Its actor is the
 * caller recorded at acceptance, else World.
 */
async function recordCommand(
  ledger: LedgerStore,
  command: PublishedCommand,
  actor: CliActor | undefined,
) {
  const existing = recordOf(ledger.get().changes, command.id);
  const id = existing?.id ?? (await ledger.nextId("c"));
  await ledger.update((document) => {
    const record: LedgerChange = {
      id,
      at: existing?.at ?? command.at,
      actor: existing?.actor ?? actor ?? WORLD,
      command: `${command.entity.kind} ${command.field === "binned" ? (command.value === "true" ? "bin" : "unbin") : command.field === "same_as" ? "same" : command.field === "ended" ? "end" : command.field === "placement" ? "move" : command.field === "order" ? "order" : command.field === "pinned" ? (command.value === "true" ? "pin" : "unpin") : command.field === "name" ? "rename" : APPEARANCE_NOUN[command.field]}`,
      summary: summary(command),
      undo: null,
      world_command: command,
    };
    const index = document.changes.findIndex((change) => change.id === id);
    if (index >= 0) document.changes[index] = record;
    else document.changes.push(record);
  });
}

/**
 * A colour, status or look a caller asks World for (`herdr-world colour`),
 * an order (`town desk move`, world-one-object 9.2), or the inverse of a
 * change the caller undoes (`herdr-world undo`, 13.1).
 */
export type AppearanceRequest = {
  entity: WorldCommandEntity;
  field: WorldCommandField;
  value: string;
  /**
   * The value it replaces; absent: World's own value now (only a colour,
   * status or look may leave it out).
   */
  expected?: string;
  options?: WorldCommandInput["options"];
};

/**
 * World commands' history writer, and the CLI's way in: a caller's change
 * is one World command, recorded under that caller, answered with its
 * record once its outcome is written.
 */
export function createCommandHistory(deps: {
  ledger: () => LedgerStore;
  log(message: string): void;
  own(
    entity: WorldCommandEntity,
    field: AppearanceField,
  ): string | undefined | WorldCommandRefused;
  newId(): string;
}) {
  let records: Promise<void> = Promise.resolve();
  const actors = new Map<string, CliActor>();
  let commands: Pick<WorldCommands, "submit"> | undefined;
  function record(command: PublishedCommand) {
    // One record per command, written in order: acceptance, then outcome.
    const write = records.then(() =>
      recordCommand(deps.ledger(), command, actors.get(command.id)),
    );
    records = write.catch(() => undefined);
    return write.catch((error) => {
      deps.log(`World command history not recorded: ${error}`);
      throw error;
    });
  }
  async function change(request: AppearanceRequest, actor: CliActor) {
    if (!commands) throw new WorldCommandRefused("World is starting.");
    const noun = request.entity.kind;
    let expected = request.expected;
    if (expected === undefined) {
      if (!OWN_FIELDS.has(request.field))
        throw new WorldCommandRefused(`Name the ${request.field} you saw.`);
      const own = deps.own(request.entity, request.field as AppearanceField);
      if (own instanceof WorldCommandRefused) throw own;
      if (own === undefined)
        throw new WorldCommandRefused(`That ${noun} no longer exists.`);
      expected = own;
    }
    const id = deps.newId();
    actors.set(id, actor);
    try {
      const command = await commands.submit({
        id,
        entity: request.entity,
        field: request.field,
        expected,
        value: request.value,
        ...(request.options ? { options: request.options } : {}),
      });
      // The outcome's record is queued before submit answers.
      await records;
      return { command, change: recordOf(deps.ledger().get().changes, id) };
    } finally {
      actors.delete(id);
    }
  }
  return {
    record,
    change,
    /** The commands a caller's change is submitted to. */
    bind(next: Pick<WorldCommands, "submit">) {
      commands = next;
    },
  };
}
