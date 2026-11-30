/**
 * The browser's replica of World's publication (openspec world-one-object,
 * task 4.4): commands in progress and the settings World publishes with
 * topology, and the pending values a browser holds so a change it made, or
 * one World reports in progress, never flashes back to the old value. Every
 * view reads the same replica (runtimeStore.ts).
 */

import type { WorldRuntimeConnection } from "./runtimeStore";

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

const ID_FIELD = { room: "room_id", tab: "tab_id", agent: "agent_id" } as const;

type WorldCommandState =
  | "accepted"
  | "sent"
  | "stored"
  | "observed"
  | "refused"
  | "failed"
  | "uncertain";

export type WorldCommand = {
  id: string;
  entity: WorldCommandEntity;
  field: "name";
  expected: string;
  value: string;
  state: WorldCommandState;
  observed?: string | null;
  detail?: string;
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
      command.field !== "name" ||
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
        field: "name",
        expected: command.expected,
        value: command.value,
        state: command.state as WorldCommandState,
        ...(typeof command.observed === "string" || command.observed === null
          ? { observed: command.observed as string | null }
          : {}),
        ...(typeof command.detail === "string"
          ? { detail: command.detail }
          : {}),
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
  entity.kind === "room"
    ? entity.room_id
    : entity.kind === "tab"
      ? entity.tab_id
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
    if (inProgress(command))
      names.set(entityKey(command.entity), command.value);
  for (const command of local)
    names.set(entityKey(command.entity), command.value);
  return names;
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
