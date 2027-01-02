/**
 * The browser's replica of World's publication (openspec world-one-object,
 * task 4.4): commands in progress and the settings World publishes with
 * topology, and the pending values a browser holds so a change it made, or
 * one World reports in progress, never flashes back to the old value. Every
 * view reads the same replica (runtimeStore.ts).
 */

import type { WorldRuntimeConnection } from "./runtimeStore";
import { cardKey, tabCardKey } from "../../../shared/terminalColor";
import type { WorldPins } from "../../../shared/worldPins";

/**
 * A host, room, tab, agent pane or agent on its own connection and runtime
 * generation.
 */
export type WorldCommandEntity =
  | { kind: "host"; connection_id: string; generation: number }
  | { kind: "room"; connection_id: string; generation: number; room_id: string }
  | { kind: "tab"; connection_id: string; generation: number; tab_id: string }
  | { kind: "pane"; connection_id: string; generation: number; pane_id: string }
  | {
      kind: "agent";
      connection_id: string;
      generation: number;
      agent_id: string;
    };

const ID_FIELD = {
  host: "connection_id",
  room: "room_id",
  tab: "tab_id",
  pane: "pane_id",
  agent: "agent_id",
} as const;

type WorldCommandState =
  | "accepted"
  | "sent"
  | "stored"
  | "observed"
  | "refused"
  | "failed"
  | "uncertain";

/**
 * What a command changes: a name, a tab's or room's pin, a host's, room's
 * or tab's colour, a tab's status text, an agent's look, or where a desk
 * (its room) or an agent pane (its tab) is, or a host's room order or a
 * room's desk order (an encoded whole order, shared/worldOrder.ts), or an
 * agent's identity choice: "Same agent as …?" (`same_as`) or End (`ended`),
 * or an agent's interest (`interest`: Watching, Muted or Focused).
 */
type WorldCommandField =
  | "name"
  | "binned"
  | "pinned"
  | "placement"
  | "order"
  | "same_as"
  | "ended"
  | AppearanceCommandField;
type AppearanceCommandField = "colour" | "status_text" | "look" | "interest";

/** Which entities each field applies to (server/src/world/commands.ts). */
const FIELD_KINDS: Record<WorldCommandField, readonly string[]> = {
  name: ["room", "tab", "agent"],
  pinned: ["room", "tab"],
  binned: ["pane"],
  colour: ["host", "room", "tab"],
  status_text: ["tab"],
  look: ["agent"],
  interest: ["agent"],
  placement: ["tab", "pane"],
  order: ["host", "room"],
  same_as: ["agent"],
  ended: ["agent"],
};

export type WorldCommand = {
  id: string;
  entity: WorldCommandEntity;
  field: WorldCommandField;
  expected: string;
  value: string;
  state: WorldCommandState;
  observed?: string | null;
  detail?: string;
  /** A move's outcome as its runtime reported it (world-one-object 9.1). */
  result?: Record<string, unknown>;
};

export type WorldUiSettings = {
  ui: Record<string, unknown>;
  /** The settings' own commit order (bridge.ui_settings.*). */
  revision: number;
};

const IN_PROGRESS = new Set<WorldCommandState>(["accepted", "sent"]);
const record = (value: unknown) =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

export function inProgress(command: WorldCommand) {
  return IN_PROGRESS.has(command.state);
}

/** Commands as World published them; malformed entries are skipped. */
export function parseWorldCommands(value: unknown): WorldCommand[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 64).flatMap((item): WorldCommand[] => {
    const command = record(item);
    const entity = record(command?.entity);
    const idField =
      typeof entity?.kind === "string"
        ? ID_FIELD[entity.kind as keyof typeof ID_FIELD]
        : undefined;
    if (
      !command ||
      !entity ||
      !idField ||
      typeof command.id !== "string" ||
      typeof entity.connection_id !== "string" ||
      !Number.isSafeInteger(entity.generation) ||
      typeof entity[idField] !== "string" ||
      typeof command.field !== "string" ||
      !Object.hasOwn(FIELD_KINDS, command.field) ||
      !FIELD_KINDS[command.field as WorldCommandField].includes(
        String(entity.kind),
      ) ||
      typeof command.expected !== "string" ||
      typeof command.value !== "string" ||
      typeof command.state !== "string"
    )
      return [];
    return [
      {
        id: command.id,
        entity: {
          kind: entity.kind,
          connection_id: entity.connection_id,
          generation: entity.generation as number,
          [idField]: entity[idField],
        } as WorldCommandEntity,
        field: command.field as WorldCommandField,
        expected: command.expected,
        value: command.value,
        state: command.state as WorldCommandState,
        ...(typeof command.observed === "string" || command.observed === null
          ? { observed: command.observed as string | null }
          : {}),
        ...(typeof command.detail === "string"
          ? { detail: command.detail }
          : {}),
        ...(record(command.result) ? { result: record(command.result)! } : {}),
      },
    ];
  });
}

export function parseWorldUiSettings(value: unknown): WorldUiSettings | null {
  const settings = record(value);
  const ui = record(settings?.ui);
  if (!settings || !ui || !Number.isSafeInteger(settings.revision)) return null;
  return { ui, revision: settings.revision as number };
}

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

/** The key a pending value applies to: kind, connection, generation, ID. */
const entityKey = (entity: WorldCommandEntity) =>
  pendingKey(
    entity.kind,
    entity.connection_id,
    entity.generation,
    entityId(entity),
  );
const pendingKey = (
  kind: WorldCommandEntity["kind"],
  connectionId: string,
  generation: number,
  id: string,
) => JSON.stringify([kind, connectionId, generation, id]);

/**
 * Pending names of rooms, tabs and agents: this browser's own commands
 * until World publishes their outcome, and every command World publishes as
 * in progress.
 */
export function pendingNames(
  local: Iterable<WorldCommand>,
  published: readonly WorldCommand[],
): Map<string, string> {
  const names = new Map<string, string>();
  for (const command of published)
    if (command.field === "name" && inProgress(command))
      names.set(entityKey(command.entity), command.value);
  for (const command of local)
    if (command.field === "name")
      names.set(entityKey(command.entity), command.value);
  return names;
}

/**
 * The value a command in progress is setting on an entity's field: this
 * browser's newest, else the newest World publishes in progress. A next
 * command expects it, as World compares against it.
 */
export function pendingValue(
  local: Iterable<WorldCommand>,
  published: readonly WorldCommand[],
  entity: WorldCommandEntity,
  field: WorldCommandField,
): string | undefined {
  const key = entityKey(entity);
  const matches = (command: WorldCommand) =>
    command.field === field && entityKey(command.entity) === key;
  return (
    [...local].filter(matches).at(-1)?.value ??
    published
      .filter((command) => matches(command) && inProgress(command))
      .at(-1)?.value
  );
}

/**
 * Pending pins of tabs and rooms, as `pendingNames` holds names: this
 * browser's own commands, then every pin World publishes in progress.
 */
export function pendingPins(
  local: Iterable<WorldCommand>,
  published: readonly WorldCommand[],
): Map<string, { entity: WorldCommandEntity; pinned: boolean }> {
  const pins = new Map<
    string,
    { entity: WorldCommandEntity; pinned: boolean }
  >();
  const hold = (command: WorldCommand) =>
    pins.set(entityKey(command.entity), {
      entity: command.entity,
      pinned: command.value === "true",
    });
  for (const command of published)
    if (command.field === "pinned" && inProgress(command)) hold(command);
  for (const command of local) if (command.field === "pinned") hold(command);
  return pins;
}

const presentedPins = new WeakMap<
  WorldPins,
  { key: string; pins: WorldPins }
>();

/**
 * World's pins with pending ones shown in place, under the card keys the
 * published connections give them. The same published pins and pending
 * values give the same object.
 */
export function presentPins(
  published: WorldPins,
  connections: readonly WorldRuntimeConnection[],
  pending: ReturnType<typeof pendingPins>,
): WorldPins {
  if (pending.size === 0) return published;
  const changes: (readonly ["tab" | "room", string, boolean])[] = [];
  for (const { entity, pinned } of pending.values()) {
    if (entity.kind !== "room" && entity.kind !== "tab") continue;
    const connection = connections.find(
      (each) =>
        each.connectionId === entity.connection_id &&
        each.generation === entity.generation,
    );
    const snapshot = connection?.snapshot;
    if (!snapshot) continue;
    const workspaceIds = new Set(
      snapshot.workspaces.map((workspace) => workspace.workspace_id),
    );
    if (entity.kind === "room") {
      const key = cardKey(entity.connection_id, entity.room_id);
      if (published.rooms.includes(key) !== pinned)
        changes.push(["room", key, pinned]);
    } else {
      const key = tabCardKey(entity.connection_id, entity.tab_id, workspaceIds);
      if (Boolean(published.tabs[key]) !== pinned)
        changes.push(["tab", key, pinned]);
    }
  }
  if (changes.length === 0) return published;
  const key = JSON.stringify(changes);
  const held = presentedPins.get(published);
  if (held?.key === key) return held.pins;
  const tabs = { ...published.tabs };
  const rooms = new Set(published.rooms);
  for (const [kind, card, pinned] of changes)
    if (kind === "room") {
      if (pinned) rooms.add(card);
      else rooms.delete(card);
    } else if (pinned) tabs[card] = { rank: null };
    else delete tabs[card];
  const pins = { tabs, rooms: [...rooms] };
  presentedPins.set(published, { key, pins });
  return pins;
}

const presented = new WeakMap<
  WorldRuntimeConnection,
  { key: string; connection: WorldRuntimeConnection }
>();

/**
 * Connections with pending names shown in place of published ones. The same
 * published connection and pending names give the same object, so prepared
 * World objects are reused.
 */
export function presentPending(
  connections: WorldRuntimeConnection[],
  names: ReadonlyMap<string, string>,
): WorldRuntimeConnection[] {
  if (names.size === 0) return connections;
  return connections.map((connection) => {
    const snapshot = connection.snapshot;
    if (!snapshot) return connection;
    const pending = (kind: WorldCommandEntity["kind"], id: unknown) =>
      typeof id === "string"
        ? names.get(
            pendingKey(
              kind,
              connection.connectionId,
              connection.generation,
              id,
            ),
          )
        : undefined;
    const renames: (readonly [string, string, string])[] = [];
    for (const workspace of snapshot.workspaces) {
      const name = pending("room", workspace.workspace_id);
      if (name !== undefined && name !== workspace.label)
        renames.push(["room", workspace.workspace_id, name]);
    }
    for (const tab of snapshot.tabs) {
      const name = pending("tab", tab.tab_id);
      if (name !== undefined && name !== tab.name)
        renames.push(["tab", tab.tab_id, name]);
    }
    for (const pane of snapshot.panes) {
      const name = pending("agent", pane.agent_id);
      if (name !== undefined && name !== pane.name)
        renames.push(["pane", pane.pane_id, name]);
    }
    if (renames.length === 0) return connection;
    const key = JSON.stringify(renames);
    const held = presented.get(connection);
    if (held?.key === key) return held.connection;
    const byId = new Map(
      renames.map(([kind, id, name]) => [`${kind}:${id}`, name] as const),
    );
    const named = (kind: string, id: string) => byId.get(`${kind}:${id}`);
    const next: WorldRuntimeConnection = {
      ...connection,
      snapshot: {
        ...snapshot,
        workspaces: snapshot.workspaces.map((workspace) => {
          const label = named("room", workspace.workspace_id);
          return label === undefined ? workspace : { ...workspace, label };
        }),
        tabs: snapshot.tabs.map((tab) => {
          const name = named("tab", tab.tab_id);
          return name === undefined ? tab : { ...tab, name };
        }),
        panes: snapshot.panes.map((pane) => {
          const name = named("pane", pane.pane_id);
          return name === undefined ? pane : { ...pane, name };
        }),
      },
    };
    presented.set(connection, { key, connection: next });
    return next;
  });
}
