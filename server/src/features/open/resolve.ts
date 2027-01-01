import {
  WORLD_OPEN_KIND_NAMES,
  WORLD_OPEN_KINDS,
  WORLD_OPEN_SHOWS,
  WORLD_OPEN_PATH_LIMIT,
  WORLD_OPEN_VIEWS,
  isWorldOpenPath,
  type WorldOpenKind,
  type WorldOpenShow,
  type WorldOpenTarget,
  type WorldOpenView,
} from "../../../../shared/worldOpen";
import { SETTINGS_PLACES } from "../../../../shared/placeSettings";
import {
  DOCUMENT_PATH_LIMIT,
  DOCUMENT_REFUSED,
  documentPath,
  documentPlace,
} from "../../../../shared/worldDocument";
import type { CliActor, LedgerAsk } from "../../world/world-ledger";
import type { WorldSnapshotResult } from "../../world/snapshot";
import { CliError } from "../../world/world-cli-errors";

/** What resolution reads, all through World; none of it changes anything. */
export type OpenSources = {
  snapshot(): Promise<WorldSnapshotResult>;
  ask(id: string): LedgerAsk | undefined;
  /** A host's Library: its memory entries and what agents made there. */
  library(
    connectionId: string,
    generation: number,
  ): Promise<{
    memory: readonly { id: string; path: string }[];
    artefacts: readonly { id: string; title: string }[];
  }>;
};

export type OpenRequest = {
  kind: WorldOpenKind;
  id: string;
  show?: WorldOpenShow;
  connection_id?: string;
  /** `file`: the absolute path and line its id names. */
  file?: { path: string; line?: number };
};

type Row = Record<string, unknown>;
type Connection = WorldSnapshotResult["connections"][number];
type Found = { connection: Connection; target: WorldOpenTarget; where: string };

const str = (value: unknown) => (typeof value === "string" ? value : "");
const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();
const MAX_LISTED = 10;

/** Parse the CLI's words; anything malformed is a usage error. */
export function openRequest(params: Record<string, unknown>): OpenRequest {
  const kind = str(params.kind);
  if (!(WORLD_OPEN_KIND_NAMES as string[]).includes(kind))
    throw new CliError(
      "usage",
      `open needs a kind: ${WORLD_OPEN_KIND_NAMES.join(", ")}`,
    );
  const id = str(params.id).trim();
  const limit =
    kind === "file"
      ? WORLD_OPEN_PATH_LIMIT + 12
      : kind === "doc"
        ? DOCUMENT_PATH_LIMIT
        : 512;
  if (!id || id.length > limit)
    throw new CliError(
      "usage",
      `open ${kind} needs an id: ${WORLD_OPEN_KINDS[kind as WorldOpenKind].ids}`,
    );
  const show = params.show;
  if (show !== undefined && kind !== "agent")
    throw new CliError(
      "usage",
      "--chat, --terminal and --files open an agent's window",
    );
  if (
    show !== undefined &&
    !(WORLD_OPEN_SHOWS as readonly string[]).includes(str(show))
  )
    throw new CliError("usage", "show must be chat, terminal or files");
  const connection = params.connection_id;
  if (connection !== undefined && !str(connection))
    throw new CliError("usage", "--connection needs a connection ID");
  if (params.code !== undefined && kind !== "file")
    throw new CliError("usage", "--code opens a file: herdr-world open file");
  const file = kind === "file" ? fileOf(id, params.code) : undefined;
  return {
    kind: kind as WorldOpenKind,
    id,
    ...(show !== undefined ? { show: show as WorldOpenShow } : {}),
    ...(file ? { file } : {}),
    ...(connection !== undefined ? { connection_id: str(connection) } : {}),
  };
}

/** `PATH[:LINE]`: an absolute path, then an optional line from 1. */
function fileOf(id: string, code: unknown) {
  if (code !== true)
    throw new CliError(
      "usage",
      "open file needs --code: World opens files in the Code view",
    );
  const match = /^(.*):([1-9][0-9]{0,8})$/.exec(id);
  const path = match ? match[1]! : id;
  if (!isWorldOpenPath(path))
    throw new CliError(
      "usage",
      "open file needs an absolute path, as PATH or PATH:LINE",
    );
  return { path, ...(match ? { line: Number(match[2]) } : {}) };
}

/**
 * The one element `open` names, resolved through World's published object
 * (rooms, tabs, panes and their names), its questions and each host's
 * Library. Nothing found is `not_found`; more than one is `refused` with
 * the matches listed; an offline host's element is `refused`.
 */
export async function resolveOpen(
  request: OpenRequest,
  actor: CliActor,
  sources: OpenSources,
): Promise<WorldOpenTarget> {
  const { kind, id } = request;
  if (kind === "view") {
    const view = WORLD_OPEN_VIEWS.find((name) => same(name, id));
    if (!view)
      throw new CliError(
        "not_found",
        `No view "${id}". Views: ${WORLD_OPEN_VIEWS.join(", ")}`,
      );
    return { kind, view: view as WorldOpenView, label: viewLabel(view) };
  }
  if (kind === "settings") {
    const place = SETTINGS_PLACES.find((name) => same(name, id));
    if (!place)
      throw new CliError(
        "not_found",
        `No place "${id}". Places: ${SETTINGS_PLACES.join(", ")}`,
      );
    return { kind, place, label: `for the ${place}` };
  }
  if (kind === "question") {
    const ask = sources.ask(id);
    if (!ask) throw new CliError("not_found", `No question ${id}`);
    if (ask.answer || ask.withdrawn || ask.dismissed)
      throw new CliError(
        "refused",
        `Question ${id} is ${ask.answer ? "already answered" : ask.withdrawn ? "withdrawn" : "dismissed"}, so Needs you no longer lists it`,
      );
    return { kind, ask_id: ask.id, label: clip(ask.question) };
  }
  const snapshot = await sources.snapshot();
  const connections = snapshot.connections.filter(
    (connection) =>
      request.connection_id === undefined ||
      connection.connection_id === request.connection_id,
  );
  if (request.connection_id !== undefined && !connections.length)
    throw new CliError(
      "not_found",
      `No connection ${request.connection_id}; herdr-world connections lists them`,
    );
  if (kind === "library") return library(request, actor, connections, sources);
  if (kind === "doc") return doc(request, actor, connections);
  const found =
    kind === "agent"
      ? agents(request, connections)
      : kind === "file"
        ? files(request, connections)
        : rooms(request.id, connections);
  return one(kind, id, actor, found);
}

function one(
  kind: WorldOpenKind,
  id: string,
  actor: CliActor,
  found: Found[],
): WorldOpenTarget {
  if (!found.length)
    throw new CliError(
      "not_found",
      `No ${kind} "${id}" in World; herdr-world ls lists them`,
    );
  // A pane, tab or room ID is the caller's own host's when it names one
  // there; so is a path, which every host may have.
  const local =
    found.length > 1 && (kind === "file" || /^(pane|tab|workspace):/.test(id))
      ? found.filter(
          (entry) => entry.connection.connection_id === actor.connection_id,
        )
      : [];
  const chosen = local.length === 1 ? local : found;
  if (chosen.length > 1)
    throw new CliError(
      "refused",
      [
        kind === "file"
          ? `${chosen.length} hosts have a folder holding "${id}"; add --connection:`
          : `"${id}" names ${chosen.length} ${kind}s; ${kind === "doc" ? "add --connection" : `name one by its ID${kind === "agent" ? " (pane:<ID>)" : " (workspace:<ID>)"} or add --connection`}:`,
        ...chosen.slice(0, MAX_LISTED).map((entry) => `  ${entry.where}`),
        ...(chosen.length > MAX_LISTED
          ? [`  … and ${chosen.length - MAX_LISTED} more`]
          : []),
      ].join("\n"),
    );
  const [{ connection, target }] = chosen as [Found];
  if (connection.stale || !connection.actionable)
    throw new CliError(
      "refused",
      `${connection.label} is offline; World only shows what it last saw there`,
    );
  return target;
}

const roomName = (room: Row | undefined) =>
  str(room?.name) || str(room?.label) || str(room?.workspace_id);

function rooms(id: string, connections: readonly Connection[]): Found[] {
  const exact = id.startsWith("workspace:") ? id.slice(10) : null;
  return connections.flatMap((connection) =>
    (connection.snapshot?.workspaces ?? []).flatMap((room): Found[] => {
      const workspaceId = str(room.workspace_id);
      const name = roomName(room);
      const match =
        exact !== null
          ? workspaceId === exact
          : workspaceId === id || same(name, id) || same(str(room.label), id);
      return match && workspaceId
        ? [
            {
              connection,
              where: `${connection.label} › ${name} (workspace:${workspaceId}, --connection ${connection.connection_id})`,
              target: {
                kind: "room",
                connection_id: connection.connection_id,
                generation: connection.generation,
                workspace_id: workspaceId,
                label: name,
              },
            },
          ]
        : [];
    }),
  );
}

/** An absolute folder without a trailing slash (web/src/world/code/codeProjects.ts). */
function folderOf(value: unknown) {
  if (!isWorldOpenPath(value)) return null;
  return value.replace(/\/+$/, "") || "/";
}
const within = (path: string, folder: string) =>
  folder === "/" || path === folder || path.startsWith(`${folder}/`);

/**
 * A file opens in the Code project whose folder holds it, on each host: a
 * room's checkout (or working directory, else its first terminal's), or an
 * agent's own folder, as the Code view lists projects. The deepest folder
 * wins on a host; a host with none has no such file in World.
 */
function files(request: OpenRequest, connections: readonly Connection[]) {
  const { path, line } = request.file!;
  return connections.flatMap((connection): Found[] => {
    const panes = connection.snapshot?.panes ?? [];
    const paneFolder = (pane: Row) =>
      folderOf(str(pane.foreground_cwd) || str(pane.cwd));
    let best: { folder: string; workspace?: string; name: string } | null =
      null;
    const consider = (folder: string | null, name: string, room?: string) => {
      if (!folder || !within(path, folder)) return;
      if (
        !best ||
        folder.length > best.folder.length ||
        (folder.length === best.folder.length && room && !best.workspace)
      )
        best = { folder, name, ...(room ? { workspace: room } : {}) };
    };
    for (const room of connection.snapshot?.workspaces ?? []) {
      const workspaceId = str(room.workspace_id);
      const worktree = room.worktree as Row | undefined;
      const folder =
        folderOf(str(worktree?.checkout_path) || str(room.cwd)) ??
        panes
          .filter((pane) => str(pane.workspace_id) === workspaceId)
          .map(paneFolder)
          .find((value) => value !== null) ??
        null;
      consider(folder, roomName(room), workspaceId || undefined);
    }
    for (const pane of panes)
      if (str(pane.agent)) consider(paneFolder(pane), str(pane.name));
    const chosen = best as {
      folder: string;
      workspace?: string;
      name: string;
    } | null;
    if (!chosen) return [];
    const label = `${basename(path)}${line ? `:${line}` : ""}`;
    return [
      {
        connection,
        where: `${connection.label} › ${chosen.name || chosen.folder} (${chosen.folder}, --connection ${connection.connection_id})`,
        target: {
          kind: "file",
          connection_id: connection.connection_id,
          generation: connection.generation,
          ...(chosen.workspace ? { workspace_id: chosen.workspace } : {}),
          path,
          ...(line ? { line } : {}),
          label,
        },
      },
    ];
  });
}

function agents(request: OpenRequest, connections: readonly Connection[]) {
  const { id } = request;
  if (id.startsWith("workspace:"))
    throw new CliError(
      "usage",
      "workspace: names a room; use herdr-world open room",
    );
  const prefix = /^(pane|tab):/.exec(id)?.[1];
  const value = prefix ? id.slice(prefix.length + 1) : id;
  const all = connections.flatMap((connection) =>
    (connection.snapshot?.panes ?? []).map((pane) => ({ connection, pane })),
  );
  const hit = (
    test: (pane: Row) => boolean,
  ): { connection: Connection; pane: Row }[] =>
    all.filter(({ pane }) => test(pane));
  let panes: { connection: Connection; pane: Row }[];
  if (prefix === "pane") panes = hit((pane) => str(pane.pane_id) === value);
  else if (prefix === "tab") {
    const inTab = hit((pane) => str(pane.tab_id) === value);
    // A tab names its agent; a tab of shells names its only terminal.
    const withAgent = inTab.filter(({ pane }) => str(pane.agent));
    panes = withAgent.length ? withAgent : inTab;
  } else {
    // An ID first (pane, terminal or World agent ID), else the one name.
    panes = hit(
      (pane) =>
        str(pane.pane_id) === value ||
        str(pane.terminal_id) === value ||
        str(pane.agent_id) === value,
    );
    if (!panes.length) panes = hit((pane) => same(str(pane.name), value));
  }
  return panes.map(({ connection, pane }): Found => {
    const room = connection.snapshot?.workspaces.find(
      (row) => str(row.workspace_id) === str(pane.workspace_id),
    );
    const name = str(pane.name) || str(pane.pane_id);
    const terminal = str(pane.terminal_id);
    return {
      connection,
      where: `${connection.label} › ${roomName(room) || "?"} › ${name} (pane:${str(pane.pane_id)}, --connection ${connection.connection_id})`,
      target: {
        kind: "agent",
        connection_id: connection.connection_id,
        generation: connection.generation,
        workspace_id: str(pane.workspace_id),
        pane_id: str(pane.pane_id),
        ...(terminal ? { terminal_id: terminal } : {}),
        label: name,
        ...(request.show ? { show: request.show } : {}),
      },
    };
  });
}

/**
 * Library entries are each host's own: the named connection, else the
 * caller's, else every current one. A memory entry matches by its ID or
 * absolute path, something made by its artefact ID.
 */
async function library(
  request: OpenRequest,
  actor: CliActor,
  connections: readonly Connection[],
  sources: OpenSources,
): Promise<WorldOpenTarget> {
  const current = connections.filter(
    (connection) => connection.actionable && !connection.stale,
  );
  const own = current.filter(
    (connection) => connection.connection_id === actor.connection_id,
  );
  const hosts =
    request.connection_id !== undefined
      ? connections
      : own.length
        ? own
        : current;
  const found: Found[] = [];
  for (const connection of hosts) {
    let shelves: Awaited<ReturnType<OpenSources["library"]>>;
    try {
      shelves = await sources.library(
        connection.connection_id,
        connection.generation,
      );
    } catch {
      continue;
    }
    const where = (label: string, entryId: string) =>
      `${connection.label} › ${label} (${entryId}, --connection ${connection.connection_id})`;
    for (const entry of shelves.memory)
      if (entry.id === request.id || entry.path === request.id)
        found.push({
          connection,
          where: where(entry.path, entry.id),
          target: {
            kind: "library",
            connection_id: connection.connection_id,
            wing: "memory",
            entry_id: entry.id,
            label: basename(entry.path),
          },
        });
    for (const made of shelves.artefacts)
      if (made.id === request.id)
        found.push({
          connection,
          where: where(made.title, made.id),
          target: {
            kind: "library",
            connection_id: connection.connection_id,
            wing: "artefacts",
            entry_id: made.id,
            label: clip(made.title || made.id),
          },
        });
  }
  return one("library", request.id, actor, found);
}

/**
 * A document (#1975) on the named host, else the caller's, else any current
 * one, read through a room there: only from a folder World shows on that
 * host (shared/worldDocument.ts). The file itself is not read here.
 */
function doc(
  request: OpenRequest,
  actor: CliActor,
  connections: readonly Connection[],
): WorldOpenTarget {
  const path = documentPath(request.id);
  if (!path)
    throw new CliError(
      "usage",
      `open doc needs the document's path; "${request.id}" is not one`,
    );
  const own = connections.filter(
    (connection) => connection.connection_id === actor.connection_id,
  );
  const hosts =
    request.connection_id !== undefined || !own.length ? connections : own;
  const found = hosts.flatMap((connection): Found[] => {
    const place = documentPlace(
      path.path,
      connection.snapshot?.workspaces ?? [],
      connection.snapshot?.panes ?? [],
      connection.connection_id === actor.connection_id
        ? actor.workspace_id
        : undefined,
    );
    if (!place) return [];
    const label = basename(place.path);
    return [
      {
        connection,
        where: `${connection.label} › ${place.path} (--connection ${connection.connection_id})`,
        target: {
          kind: "doc",
          connection_id: connection.connection_id,
          generation: connection.generation,
          workspace_id: place.workspace_id,
          path: place.path,
          label: clip(label),
        },
      },
    ];
  });
  if (!found.length)
    throw new CliError(
      "refused",
      `${DOCUMENT_REFUSED}; ${path.path} is in none of them${hosts.length === 1 ? ` on ${hosts[0]!.label}` : ""}. herdr-world ls shows the rooms and agents.`,
    );
  return one("doc", request.id, actor, found);
}

const basename = (path: string) => path.split(/[\\/]/).pop() || path;
const clip = (value: string) =>
  value.length > 120 ? `${value.slice(0, 119)}…` : value || "?";
const viewLabel = (view: string) => view[0]!.toUpperCase() + view.slice(1);
