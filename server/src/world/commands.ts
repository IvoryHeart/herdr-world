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

import type { AdmittedRead } from "./snapshot";

/** A room, tab or agent on its own connection and runtime generation. */
export type WorldCommandEntity =
  | { kind: "room"; connection_id: string; generation: number; room_id: string }
  | { kind: "tab"; connection_id: string; generation: number; tab_id: string }
  | {
      kind: "agent";
      connection_id: string;
      generation: number;
      agent_id: string;
    };

/**
 * A rename (`name`) or a pin (`pinned`, tasks 6.1 and 6.2: a tab or room,
 * its values "true" or "false"; shared/worldPins.ts).
 */
type WorldCommandField = "name" | "pinned";

export type WorldCommandInput = {
  id: string;
  entity: WorldCommandEntity;
  field: WorldCommandField;
  /** The value the caller saw; World refuses if it changed since. */
  expected: string;
  value: string;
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
  at: number;
};

/** World refused before sending, or the runtime refused: nothing changed. */
export class WorldCommandRefused extends Error {}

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
    entity: Exclude<WorldCommandEntity, { kind: "room" }>,
  ): string | null | undefined | WorldCommandRefused;
  /**
   * Whether World publishes the tab or room pinned now ("true" or "false"),
   * undefined when it is gone, or a refusal when World cannot tell.
   */
  pinned?(
    entity: Exclude<WorldCommandEntity, { kind: "agent" }>,
  ): "true" | "false" | undefined | WorldCommandRefused;
  /** A runtime pin as an admitted read shows it (a herdr-core tab's label). */
  observedPin?(
    entity: Exclude<WorldCommandEntity, { kind: "agent" }>,
    read: AdmittedRead,
  ): "true" | "false" | null;
  /**
   * Send on the entity's own connection and generation; resolves at the
   * acknowledgement, or with "stored" when World's own store committed the
   * change (its own observation). Throws WorldCommandRefused when nothing
   * was sent.
   */
  send(command: WorldCommandInput): Promise<void | "stored">;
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
  /** A tab's or agent's name (shared/worldNames.ts bounds it the same). */
  name: 100,
  id: 64,
};

const NOUN = { room: "room", tab: "tab", agent: "agent" } as const;

type Entry = PublishedCommand & {
  runtime: "herdr" | "herdr-core";
  /** The host epoch after the acknowledgement; reads from before it never settle. */
  ackEpoch?: number;
  sendError?: string;
  cancel?: () => void;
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
          : null;
  const entityId = idField ? text(entity[idField], 256) : null;
  if (
    !id ||
    !idField ||
    !connectionId ||
    !entityId ||
    !Number.isSafeInteger(entity.generation) ||
    (entity.generation as number) < 0 ||
    (input.field !== "name" && input.field !== "pinned") ||
    typeof input.expected !== "string" ||
    typeof input.value !== "string"
  )
    throw new Error("invalid World command");
  const ownEntity = {
    kind,
    connection_id: connectionId,
    generation: entity.generation as number,
    [idField]: entityId,
  } as WorldCommandEntity;
  if (input.field === "pinned") {
    if (
      kind === "agent" ||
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

const roomLabel = (
  rooms: readonly Record<string, unknown>[],
  roomId: string,
): string | null | undefined => {
  const room = rooms.find((r) => r.workspace_id === roomId);
  if (!room) return undefined;
  return typeof room.label === "string" ? room.label : null;
};

/** The entity's own ID within its connection. */
const entityId = (entity: WorldCommandEntity) =>
  entity.kind === "room"
    ? entity.room_id
    : entity.kind === "tab"
      ? entity.tab_id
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
      input.field === "pinned"
        ? this.currentPin(input.entity)
        : this.currentName(input.entity);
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
        input.field === "pinned"
          ? `The ${noun}'s pin changed since you looked; look again and retry.`
          : `The ${noun}'s name changed since you looked; look again and retry.`,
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
    try {
      if ((await this.ports.send(input)) === "stored") {
        // World's own store committed it: the commit is its observation.
        this.settle(entry, "stored", { observed: input.value });
        this.ports.publish();
        return this.view(entry);
      }
    } catch (error) {
      if (error instanceof WorldCommandRefused) {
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
      const observed =
        (pin && entry.entity.kind !== "agent"
          ? this.ports.observedPin?.(entry.entity, read)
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

  /** Whether World publishes the tab or room pinned now. */
  private currentPin(entity: WorldCommandEntity): string | undefined {
    if (entity.kind === "agent") return undefined;
    const pinned = this.ports.pinned?.(entity);
    if (pinned instanceof WorldCommandRefused) throw pinned;
    return pinned;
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
