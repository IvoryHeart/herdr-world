/**
 * World commands (openspec world-one-object, task 4.1): a change a view asks
 * World to make. Each names the entity, the field and the value the caller
 * saw; World checks that value, sends the change on the entity's own
 * connection and runtime generation, and settles it only with a read that
 * began after the acknowledgement (the host epoch fence in snapshot.ts).
 * The outcome is published with the revision that carries its value, so a
 * browser holding the pending value never shows the old one again.
 *
 * Commands in progress and recently settled ones are published from memory.
 * Each accepted command is recorded in the World ledger's existing change
 * history before it is sent, and the same record is updated with its final
 * outcome, whatever it is. After a restart, a recorded command that never
 * settled is settled as uncertain (recover()).
 */

import { APPEARANCE_LIMITS, AVATAR_CHOICES } from "../../../shared/appearance";
import { STORED_INTERESTS } from "../../../shared/interest";
import { TERMINAL_COLOR_NAMES } from "../../../shared/terminalColor";
import {
  decodeOrder,
  encodeOrder,
  roomOrder,
  sameMembers,
  tabOrder,
} from "../../../shared/worldOrder";
import type { AdmittedRead } from "./snapshot";

/** A host, room, tab or agent on its own connection and runtime generation. */
export type WorldCommandEntity =
  | { kind: "host"; connection_id: string; generation: number }
  | { kind: "room"; connection_id: string; generation: number; room_id: string }
  | { kind: "tab"; connection_id: string; generation: number; tab_id: string }
  | {
      kind: "agent";
      connection_id: string;
      generation: number;
      agent_id: string;
    }
  | {
      kind: "pane";
      connection_id: string;
      generation: number;
      pane_id: string;
    };

/** A host (its rooms) or a room (its tabs) World can order (task 9.2). */
export type OrderedEntity = Extract<
  WorldCommandEntity,
  { kind: "host" | "room" }
>;

/** A tab (a desk) or a pane (an agent) World can place (task 9.1). */
export type PlacedEntity = Extract<
  WorldCommandEntity,
  { kind: "tab" | "pane" }
>;

/**
 * A rename (`name`), a pin (`pinned`, tasks 6.1 and 6.2: a tab or room,
 * its values "true" or "false"; shared/worldPins.ts), or a colour, status
 * or look (world-agent-identity task 8.2: a host's, room's or tab's
 * `colour`, a tab's `status_text`, an agent's `look`; world-one-object
 * 8.1: an agent's `interest`, "watching", "muted" or "focused"; "" clears
 * it), a
 * desk's or agent pane's `placement` (task 9.1), or a host's room order or
 * a room's tab order (`order`, task 9.2: whole orders, shared/worldOrder.ts),
 * or an agent's identity choice (`AgentField`, world-agent-identity 9.1).
 */
export type WorldCommandField =
  | "name"
  | "pinned"
  | "binned"
  | AppearanceField
  | "placement"
  | "order"
  | AgentField;

/**
 * The user's identity choices for a live agent (world-agent-identity 9.1):
 * `same_as` confirms "Same agent as …?" (expected and value are the offered
 * agent's ID: the earlier agent takes the seat, this one ends); `ended`
 * ends it ("false" to "true"). Both are final.
 */
export type AgentField = "same_as" | "ended";
const AGENT_FIELDS = new Set<string>(["same_as", "ended"]);

/** The fields World's own store keeps (colour, status, look, interest). */
export type AppearanceField = "colour" | "status_text" | "look" | "interest";

/** Which entities each own-store field applies to. */
const APPEARANCE_FIELDS: Record<
  AppearanceField,
  readonly WorldCommandEntity["kind"][]
> = {
  colour: ["host", "room", "tab"],
  status_text: ["tab"],
  look: ["agent"],
  interest: ["agent"],
};

export type WorldCommandInput = {
  id: string;
  entity: WorldCommandEntity;
  field: WorldCommandField;
  /** The value the caller saw; World refuses if it changed since. */
  expected: string;
  value: string;
  /**
   * A placement's choices (task 9.1): a move may close the room it leaves,
   * and a desk showing its room's colour keeps following it.
   */
  options?: {
    bin?: import("../../../shared/bin").BinAdd;
    allow_close_room?: boolean;
    inherited_color?: boolean;
    /** A room order's Town spots follow it (task 9.2: Board's steps). */
    spots_follow?: boolean;
  };
};

type WorldCommandState =
  | "accepted"
  | "sent"
  | "stored"
  | "observed"
  | "refused"
  | "failed"
  | "uncertain";

export type PublishedCommand = WorldCommandInput & {
  state: WorldCommandState;
  /** The value World observed when the command settled; null if the entity is gone. */
  observed?: string | null;
  detail?: string;
  /**
   * A placement's outcome as the runtime reported it (desk-move.ts
   * `MoveOutcome`): where the desk's panes are now, or why it did not move.
   */
  result?: Record<string, unknown>;
  at: number;
};

/** World refused before sending, or the runtime refused: nothing changed. */
export class WorldCommandRefused extends Error {
  constructor(
    message: string,
    /** The runtime's refusal, when it gave one (a placement's reason). */
    readonly result?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/**
 * What a placement's send reports: the runtime's outcome, the entity whose
 * place the next read settles it with (a moved desk is a new tab), and the
 * runtime's failure, if the move failed.
 */
export type PlacementSent = {
  result: Record<string, unknown>;
  observe: string;
  failed?: string;
};

export type WorldCommandPorts = {
  now(): number;
  /** The entity's runtime, or null when World does not manage the host. */
  runtime(connectionId: string): "herdr" | "herdr-core" | null;
  /** Rooms from the newest admitted read of this generation. */
  rooms(
    connectionId: string,
    generation: number,
  ): readonly Record<string, unknown>[] | null;
  /**
   * The name World publishes now for a tab or agent: null when it has none
   * of its own, undefined when it is gone, or a refusal when World cannot
   * tell (the host reconnected or was not seen yet).
   */
  named?(
    entity: Extract<WorldCommandEntity, { kind: "tab" | "agent" }>,
  ): string | null | undefined | WorldCommandRefused;
  /**
   * Whether World publishes the tab or room pinned now ("true" or "false"),
   * undefined when it is gone, or a refusal when World cannot tell.
   */
  pinned?(
    entity: Extract<WorldCommandEntity, { kind: "room" | "tab" }>,
  ): "true" | "false" | undefined | WorldCommandRefused;
  /**
   * The colour, status text or look World keeps for the entity now ("" when
   * it has none of its own), undefined when it is gone, or a refusal.
   */
  own?(
    entity: WorldCommandEntity,
    field: AppearanceField,
  ): string | undefined | WorldCommandRefused;
  /**
   * Where World shows a desk (its room) or an agent pane (its tab) now,
   * undefined when it is gone, or a refusal when World cannot tell.
   */
  placed?(entity: PlacedEntity): string | undefined | WorldCommandRefused;
  /**
   * A host's room order or a room's tab order as World publishes it now
   * (encoded), undefined when it is gone, or a refusal.
   */
  ordered?(entity: OrderedEntity): string | undefined | WorldCommandRefused;
  /**
   * The agent's offer (`same_as`: the offered agent's ID, "" when none) or
   * whether it ended (`ended`), undefined when it is gone, or a refusal.
   */
  agent?(
    entity: Extract<WorldCommandEntity, { kind: "agent" }>,
    field: AgentField,
  ): string | undefined | WorldCommandRefused;
  binned?(entity: WorldCommandEntity): string | undefined | WorldCommandRefused;
  /** A runtime pin as an admitted read shows it (a herdr-core tab's label). */
  observedPin?(
    entity: Extract<WorldCommandEntity, { kind: "room" | "tab" }>,
    read: AdmittedRead,
  ): "true" | "false" | null;
  /**
   * Send on the entity's own connection and generation; resolves at the
   * acknowledgement, or with "stored" when World's own store committed the
   * change (its own observation). Throws WorldCommandRefused when nothing
   * was sent.
   */
  send(command: WorldCommandInput): Promise<void | "stored" | PlacementSent>;
  /** Advance the host epoch after the acknowledgement and read again. */
  acknowledged(connectionId: string, generation: number): number;
  /** Publish a command change under a new revision to every browser. */
  publish(): void;
  /**
   * Record the command, with its identity and current state, in World's
   * history: once when accepted (awaited before sending) and again, in
   * place, when it settles.
   */
  record(command: PublishedCommand): Promise<void>;
  after(ms: number, run: () => void): () => void;
};

/** @internal */
export const WORLD_COMMAND_LIMITS = {
  /** Commands published at once, in progress and settled. */
  published: 64,
  /** How long a settled outcome stays published. */
  settledMs: 60_000,
  /** A command World has not seen settle by then is uncertain. */
  settleMs: 30_000,
  value: 128,
  /** An encoded order (shared/worldOrder.ts bounds its IDs). */
  order: 16_384,
  /** A tab's status text (shared/appearance.ts bounds it the same). */
  status: APPEARANCE_LIMITS.status,
  /** A tab's or agent's name (shared/worldNames.ts bounds it the same). */
  name: 100,
  id: 64,
};

const NOUN = {
  host: "host",
  room: "room",
  tab: "tab",
  agent: "agent",
  pane: "pane",
} as const;

type Entry = PublishedCommand & {
  runtime: "herdr" | "herdr-core";
  /** The host epoch after the acknowledgement; reads from before it never settle. */
  ackEpoch?: number;
  sendError?: string;
  /** A placement's entity as the next read lists it (task 9.1). */
  observe?: string;
  cancel?: () => void;
};

const FIELD_NOUN: Record<WorldCommandField, string> = {
  name: "name",
  pinned: "pin",
  binned: "bin",
  colour: "colour",
  status_text: "status",
  look: "look",
  interest: "interest",
  placement: "place",
  order: "order",
  same_as: "offer",
  ended: "state",
};

const SETTLED = new Set<WorldCommandState>([
  "stored",
  "observed",
  "refused",
  "failed",
  "uncertain",
]);

/** True once a command has its final outcome. */
export const commandSettled = (command: Pick<PublishedCommand, "state">) =>
  SETTLED.has(command.state);

const text = (value: unknown, max: number) =>
  typeof value === "string" && value.length > 0 && value.length <= max
    ? value
    : null;

/** Parse a world.command request; throws on a malformed one. */
export function parseWorldCommand(params: unknown): WorldCommandInput {
  const input = (params ?? {}) as Record<string, unknown>;
  const entity = (input.entity ?? {}) as Record<string, unknown>;
  const id = text(input.id, WORLD_COMMAND_LIMITS.id);
  const connectionId = text(entity.connection_id, 256);
  const kind = entity.kind;
  const idField =
    kind === "room"
      ? "room_id"
      : kind === "tab"
        ? "tab_id"
        : kind === "agent"
          ? "agent_id"
          : kind === "pane"
            ? "pane_id"
            : kind === "host"
              ? "connection_id"
              : null;
  const entityId = idField ? text(entity[idField], 256) : null;
  if (
    !id ||
    !idField ||
    !connectionId ||
    !entityId ||
    !Number.isSafeInteger(entity.generation) ||
    (entity.generation as number) < 0 ||
    (input.field !== "name" &&
      input.field !== "pinned" &&
      input.field !== "binned" &&
      input.field !== "placement" &&
      input.field !== "order" &&
      !AGENT_FIELDS.has(String(input.field)) &&
      !Object.hasOwn(APPEARANCE_FIELDS, String(input.field))) ||
    typeof input.expected !== "string" ||
    input.expected.length >
      (input.field === "order"
        ? WORLD_COMMAND_LIMITS.order
        : WORLD_COMMAND_LIMITS.value * 2) ||
    typeof input.value !== "string"
  )
    throw new Error("invalid World command");
  const ownEntity = {
    kind,
    connection_id: connectionId,
    generation: entity.generation as number,
    [idField]: entityId,
  } as WorldCommandEntity;
  if (input.field === "binned") {
    const options = (input.options ?? {}) as Record<string, unknown>;
    if (
      kind !== "pane" ||
      !PIN_VALUES.has(input.expected) ||
      !PIN_VALUES.has(input.value)
    )
      throw new Error("invalid World bin command");
    return {
      id,
      entity: ownEntity,
      field: "binned",
      expected: input.expected,
      value: input.value,
      options: { bin: options.bin as import("../../../shared/bin").BinAdd },
    };
  }
  if (input.field === "placement") {
    const options = (input.options ?? {}) as Record<string, unknown>;
    if (
      (kind !== "tab" && kind !== "pane") ||
      !text(input.expected, 256) ||
      !text(input.value, 256)
    )
      throw new Error("invalid World placement command");
    return {
      id,
      entity: ownEntity,
      field: "placement",
      expected: input.expected,
      value: input.value,
      options: {
        allow_close_room: options.allow_close_room === true,
        ...(kind === "tab" && options.inherited_color === true
          ? { inherited_color: true }
          : {}),
      },
    };
  }
  if (input.field === "order") {
    const options = (input.options ?? {}) as Record<string, unknown>;
    const expected = decodeOrder(input.expected);
    const value =
      input.value.length <= WORLD_COMMAND_LIMITS.order
        ? decodeOrder(input.value)
        : undefined;
    if (
      (kind !== "host" && kind !== "room") ||
      !expected ||
      !value ||
      !sameMembers(expected, value)
    )
      throw new Error("invalid World order command");
    return {
      id,
      entity: ownEntity,
      field: "order",
      expected: encodeOrder(expected),
      value: encodeOrder(value),
      ...(kind === "host" && options.spots_follow === true
        ? { options: { spots_follow: true } }
        : {}),
    };
  }
  if (AGENT_FIELDS.has(String(input.field))) {
    const field = input.field as AgentField;
    if (
      kind !== "agent" ||
      (field === "same_as"
        ? !text(input.expected, 256) || input.value !== input.expected
        : input.expected !== "false" || input.value !== "true")
    )
      throw new Error("invalid World agent command");
    return {
      id,
      entity: ownEntity,
      field,
      expected: input.expected,
      value: input.value,
    };
  }
  if (kind === "pane") throw new Error("invalid World command");
  if (input.field !== "name" && input.field !== "pinned") {
    const field = input.field as AppearanceField;
    if (!APPEARANCE_FIELDS[field].includes(kind as WorldCommandEntity["kind"]))
      throw new Error("invalid World appearance command");
    return {
      id,
      entity: ownEntity,
      field,
      expected: input.expected,
      value: appearanceValue(field, input.value),
    };
  }
  if (input.field === "pinned") {
    if (
      kind === "agent" ||
      kind === "host" ||
      !PIN_VALUES.has(input.expected) ||
      !PIN_VALUES.has(input.value)
    )
      throw new Error("invalid World pin command");
    return {
      id,
      entity: ownEntity,
      field: "pinned",
      expected: input.expected,
      value: input.value,
    };
  }
  if (kind === "host") throw new Error("invalid World command");
  const noun = NOUN[kind as keyof typeof NOUN];
  const limit =
    kind === "room" ? WORLD_COMMAND_LIMITS.value : WORLD_COMMAND_LIMITS.name;
  const value = input.value.trim();
  if (!value) throw new WorldCommandRefused(`A ${noun} needs a name.`);
  if (value.length > limit)
    throw new WorldCommandRefused(
      `A ${noun} name has at most ${limit} characters.`,
    );
  return {
    id,
    entity: ownEntity,
    field: "name",
    expected: input.expected,
    value,
  };
}

const PIN_VALUES = new Set(["true", "false"]);

/** A colour name, a status text or an avatar ID; "" clears it. */
function appearanceValue(field: AppearanceField, value: string) {
  if (field === "status_text") {
    const status = value.trim();
    if (
      status.length > WORLD_COMMAND_LIMITS.status ||
      /[\u0000-\u001f\u007f-\u009f]/.test(status)
    )
      throw new WorldCommandRefused(
        `A status has at most ${WORLD_COMMAND_LIMITS.status} characters on one line.`,
      );
    return status;
  }
  const choices: readonly string[] =
    field === "colour"
      ? TERMINAL_COLOR_NAMES
      : field === "interest"
        ? STORED_INTERESTS
        : AVATAR_CHOICES.map((choice) => choice.id);
  if (value && !choices.includes(value))
    throw new Error(`invalid World ${field} command`);
  return value;
}

const roomLabel = (
  rooms: readonly Record<string, unknown>[],
  roomId: string,
): string | null | undefined => {
  const room = rooms.find((r) => r.workspace_id === roomId);
  if (!room) return undefined;
  return typeof room.label === "string" ? room.label : null;
};

/**
 * Where a read shows a placement's entity: a desk's room (a moved desk is
 * the tab its move reported), an agent pane's tab.
 */
const placedIn = (
  read: AdmittedRead,
  entry: Pick<PublishedCommand, "entity"> & { observe?: string },
): string | undefined => {
  const entity = entry.entity;
  const row =
    entity.kind === "tab"
      ? read.tabs.find((tab) => tab.tab_id === (entry.observe ?? entity.tab_id))
      : entity.kind === "pane"
        ? read.panes.find(
            (pane) => pane.pane_id === (entry.observe ?? entity.pane_id),
          )
        : undefined;
  const place = entity.kind === "tab" ? row?.workspace_id : row?.tab_id;
  return typeof place === "string" ? place : undefined;
};

/** A host's room order or a room's tab order as a read shows it. */
const orderIn = (
  read: AdmittedRead,
  entity: WorldCommandEntity,
): string | undefined =>
  entity.kind === "host"
    ? encodeOrder(roomOrder(read.rooms))
    : entity.kind === "room" &&
        read.rooms.some((room) => room.workspace_id === entity.room_id)
      ? encodeOrder(tabOrder(read.tabs, entity.room_id))
      : undefined;

/** The entity's own ID within its connection. */
const entityId = (entity: WorldCommandEntity) =>
  entity.kind === "host"
    ? entity.connection_id
    : entity.kind === "room"
      ? entity.room_id
      : entity.kind === "tab"
        ? entity.tab_id
        : entity.kind === "pane"
          ? entity.pane_id
          : entity.agent_id;

const sameEntity = (a: WorldCommandEntity, b: WorldCommandEntity) =>
  a.kind === b.kind &&
  a.connection_id === b.connection_id &&
  a.generation === b.generation &&
  entityId(a) === entityId(b);

/** The name a plain Herdr tab's admitted read shows (its runtime label). */
const tabLabel = (
  tabs: readonly Record<string, unknown>[],
  tabId: string,
): string | null | undefined => {
  const tab = tabs.find((t) => t.tab_id === tabId);
  if (!tab) return undefined;
  return typeof tab.label === "string" ? tab.label : null;
};

export class WorldCommands {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly ports: WorldCommandPorts) {}

  /** Commands in progress and recently settled, for the publication. */
  published(): PublishedCommand[] {
    this.prune();
    return [...this.entries.values()].map((entry) => this.view(entry));
  }

  /**
   * Admit, check and send one command. Answers with its state at the
   * acknowledgement (or its refusal); the final outcome is published.
   */
  async submit(input: WorldCommandInput): Promise<PublishedCommand> {
    const existing = this.entries.get(input.id);
    if (existing) return this.view(existing);
    const { connection_id: connectionId, generation } = input.entity;
    const runtime = this.ports.runtime(connectionId);
    if (!runtime)
      throw new WorldCommandRefused("World does not manage that host.");
    const noun = NOUN[input.entity.kind];
    const label =
      input.field === "binned"
        ? this.currentBin(input.entity)
        : input.field === "order"
          ? this.currentOrder(input.entity)
          : input.field === "placement"
            ? this.currentPlacement(input.entity)
            : input.field === "pinned"
              ? this.currentPin(input.entity)
              : input.field === "name"
                ? this.currentName(input.entity)
                : input.field === "same_as" || input.field === "ended"
                  ? this.currentAgent(input.entity, input.field)
                  : this.currentOwn(input.entity, input.field);
    if (label === undefined)
      throw new WorldCommandRefused(`That ${noun} no longer exists.`);
    // Compare-and-set against the newest value World knows: a command still
    // in progress on the same entity and field, else what World observed.
    const inFlight = [...this.entries.values()]
      .filter(
        (entry) =>
          !SETTLED.has(entry.state) &&
          entry.field === input.field &&
          sameEntity(entry.entity, input.entity),
      )
      .at(-1);
    const current = inFlight ? inFlight.value : (label ?? "");
    if (input.expected !== current)
      throw new WorldCommandRefused(
        `The ${noun}'s ${FIELD_NOUN[input.field]} changed since you looked; look again and retry.`,
      );
    const entry: Entry = {
      ...input,
      runtime,
      state: "accepted",
      at: this.ports.now(),
    };
    this.entries.set(entry.id, entry);
    this.bound();
    try {
      await this.ports.record(this.view(entry));
    } catch {
      this.entries.delete(entry.id);
      throw new WorldCommandRefused(
        "World could not record the change, so it did not send it; try again.",
      );
    }
    // A placement takes several steps: every view follows it from here.
    if (input.field === "placement") this.ports.publish();
    try {
      const sent = await this.ports.send(input);
      if (sent === "stored") {
        // World's own store committed it: the commit is its observation.
        this.settle(entry, "stored", { observed: input.value });
        this.ports.publish();
        return this.view(entry);
      }
      if (sent) {
        entry.result = sent.result;
        entry.observe = sent.observe;
        if (sent.failed) entry.sendError = sent.failed;
      }
    } catch (error) {
      if (error instanceof WorldCommandRefused) {
        if (error.result) entry.result = error.result;
        this.settle(entry, "refused", { detail: error.message });
        this.ports.publish();
        return this.view(entry);
      }
      // A reconcilable change: the read that follows decides what happened.
      entry.sendError = error instanceof Error ? error.message : String(error);
    }
    entry.state = "sent";
    entry.cancel = this.ports.after(WORLD_COMMAND_LIMITS.settleMs, () => {
      if (SETTLED.has(entry.state)) return;
      this.settle(entry, "uncertain", {
        detail: "World did not see the result in time.",
      });
      this.ports.publish();
    });
    // The epoch advance publishes the command with the next revision.
    entry.ackEpoch = this.ports.acknowledged(connectionId, generation);
    return this.view(entry);
  }

  /**
   * Settle commands with an admitted read of their host; true when a
   * published command changed (the read is then published).
   */
  admittedRead(read: AdmittedRead): boolean {
    let changed = false;
    for (const entry of this.entries.values()) {
      if (
        SETTLED.has(entry.state) ||
        entry.entity.connection_id !== read.connectionId
      )
        continue;
      if (entry.entity.generation !== read.generation) {
        this.settle(entry, "uncertain", {
          detail: "The host reconnected before World saw the result.",
        });
        changed = true;
        continue;
      }
      if (entry.ackEpoch === undefined || read.epoch < entry.ackEpoch) continue;
      const pin = entry.field === "pinned";
      const placement = entry.field === "placement";
      const order = entry.field === "order";
      const observed =
        (order
          ? orderIn(read, entry.entity)
          : placement
            ? placedIn(read, entry)
            : pin &&
                (entry.entity.kind === "room" || entry.entity.kind === "tab")
              ? this.ports.observedPin?.(entry.entity, read)
              : pin
                ? undefined
                : entry.entity.kind === "room"
                  ? roomLabel(read.rooms, entry.entity.room_id)
                  : entry.entity.kind === "tab"
                    ? tabLabel(read.tabs, entry.entity.tab_id)
                    : undefined) ?? null;
      const noun = NOUN[entry.entity.kind];
      const applied = observed === entry.value;
      this.settle(
        entry,
        applied
          ? entry.runtime === "herdr-core" && !pin
            ? "stored"
            : "observed"
          : entry.sendError
            ? "failed"
            : "observed",
        {
          observed,
          ...(applied
            ? {}
            : {
                detail:
                  entry.sendError ??
                  (observed === null
                    ? `The ${noun} no longer exists.`
                    : pin
                      ? `The ${noun}'s pin did not change.`
                      : placement
                        ? `The ${noun} is not where it was moved.`
                        : order
                          ? `The ${noun}'s order is not the one asked for.`
                          : `The ${noun} shows another name.`),
              }),
        },
      );
      changed = true;
    }
    return changed;
  }

  /** The name World shows now; undefined when the entity is gone. */
  private currentName(entity: WorldCommandEntity): string | null | undefined {
    if (entity.kind === "host" || entity.kind === "pane") return undefined;
    if (entity.kind === "room") {
      const rooms = this.ports.rooms(entity.connection_id, entity.generation);
      if (!rooms)
        throw new WorldCommandRefused(
          "The host reconnected or has not been seen yet; look again and retry.",
        );
      return roomLabel(rooms, entity.room_id);
    }
    const named = this.ports.named?.(entity);
    if (named instanceof WorldCommandRefused) throw named;
    return named;
  }

  /** Where World shows the desk or agent pane now. */
  private currentPlacement(entity: WorldCommandEntity): string | undefined {
    if (entity.kind !== "tab" && entity.kind !== "pane") return undefined;
    const placed = this.ports.placed?.(entity);
    if (placed instanceof WorldCommandRefused) throw placed;
    return placed;
  }

  /** The host's room order or the room's tab order World publishes now. */
  private currentOrder(entity: WorldCommandEntity): string | undefined {
    if (entity.kind !== "host" && entity.kind !== "room") return undefined;
    const ordered = this.ports.ordered?.(entity);
    if (ordered instanceof WorldCommandRefused) throw ordered;
    return ordered;
  }

  /** Whether World publishes the tab or room pinned now. */
  private currentPin(entity: WorldCommandEntity): string | undefined {
    if (
      entity.kind === "agent" ||
      entity.kind === "host" ||
      entity.kind === "pane"
    )
      return undefined;
    const pinned = this.ports.pinned?.(entity);
    if (pinned instanceof WorldCommandRefused) throw pinned;
    return pinned;
  }

  /** The agent's offer or whether it ended, as World publishes it now. */
  private currentAgent(
    entity: WorldCommandEntity,
    field: AgentField,
  ): string | undefined {
    if (entity.kind !== "agent") return undefined;
    const current = this.ports.agent?.(entity, field);
    if (current instanceof WorldCommandRefused) throw current;
    return current;
  }

  /** Whether the qualified pane is held or closing. */
  private currentBin(entity: WorldCommandEntity): string | undefined {
    const current = this.ports.binned?.(entity);
    if (current instanceof WorldCommandRefused) throw current;
    return current;
  }

  /** The colour, status text or look World keeps for it now. */
  private currentOwn(
    entity: WorldCommandEntity,
    field: AppearanceField,
  ): string | undefined {
    if (!APPEARANCE_FIELDS[field].includes(entity.kind)) return undefined;
    const own = this.ports.own?.(entity, field);
    if (own instanceof WorldCommandRefused) throw own;
    return own;
  }

  private settle(
    entry: Entry,
    state: WorldCommandState,
    outcome: { observed?: string | null; detail?: string },
  ) {
    entry.state = state;
    entry.at = this.ports.now();
    if (outcome.observed !== undefined) entry.observed = outcome.observed;
    if (outcome.detail) entry.detail = outcome.detail;
    entry.cancel?.();
    entry.cancel = undefined;
    // Every outcome of an accepted command is recorded, not only success.
    const settled = this.view(entry);
    try {
      void this.ports.record(settled).catch(() => undefined);
    } catch {
      // The port reports its own failures.
    }
  }

  /**
   * After a restart: commands recorded as accepted that never settled are
   * settled as uncertain (the change may or may not have landed), recorded
   * and published for a while like any other outcome.
   */
  recover(recorded: readonly PublishedCommand[]) {
    for (const command of recorded) {
      if (commandSettled(command) || this.entries.has(command.id)) continue;
      const entry: Entry = { ...command, runtime: "herdr" };
      this.entries.set(entry.id, entry);
      this.settle(entry, "uncertain", {
        detail: "World restarted before it saw the result.",
      });
    }
    this.prune();
  }

  private view(entry: Entry): PublishedCommand {
    const command: PublishedCommand & Partial<Entry> = { ...entry };
    delete command.runtime;
    delete command.ackEpoch;
    delete command.sendError;
    delete command.observe;
    delete command.cancel;
    return command;
  }

  /** Settled outcomes leave after a while; in-progress ones stay. */
  private prune() {
    const now = this.ports.now();
    for (const [id, entry] of this.entries)
      if (
        SETTLED.has(entry.state) &&
        now - entry.at >= WORLD_COMMAND_LIMITS.settledMs
      )
        this.entries.delete(id);
  }

  /** At most WORLD_COMMAND_LIMITS.published: the oldest settled leave first. */
  private bound() {
    this.prune();
    for (const [id, entry] of this.entries) {
      if (this.entries.size <= WORLD_COMMAND_LIMITS.published) return;
      if (SETTLED.has(entry.state)) this.entries.delete(id);
    }
    if (this.entries.size > WORLD_COMMAND_LIMITS.published) {
      const newest = [...this.entries.keys()].at(-1)!;
      this.entries.delete(newest);
      throw new WorldCommandRefused(
        "World has too many changes in progress; try again in a moment.",
      );
    }
  }
}
