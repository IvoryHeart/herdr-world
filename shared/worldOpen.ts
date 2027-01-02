/**
 * `herdr-world open <kind> <id>` (#1383): point the owner at one part of
 * World. The service resolves the id through World and sends the resolved
 * target to the owner's browser; every view shows it in its own form, as
 * choosing the same element in World's search does. The same target travels
 * in a link, in the format notifications already use (`#herdr-world-task=`).
 *
 * New kinds register here, in WORLD_OPEN_KINDS, beside the search kinds
 * (web/src/world/worldSearch.ts maps each search kind to one of these).
 */

import {
  PLACE_SETTINGS,
  SETTINGS_PLACES,
  type SettingsPlace,
} from "./placeSettings";
import { DOCUMENT_PATH_LIMIT, documentPath } from "./worldDocument";

/** The views a `view` target can name: web/src/world/worldViewRouting.ts. */
export const WORLD_OPEN_VIEWS = [
  "town",
  "board",
  "desk",
  "code",
  "spaces",
] as const;
export type WorldOpenView = (typeof WORLD_OPEN_VIEWS)[number];

/** What an agent's window opens on. */
export const WORLD_OPEN_SHOWS = ["chat", "terminal", "files"] as const;
export type WorldOpenShow = (typeof WORLD_OPEN_SHOWS)[number];

/** Every kind `open` resolves, with what its id may be. */
export const WORLD_OPEN_KINDS = {
  agent: {
    summary: "an agent or terminal: its window on Chat, Terminal or Files",
    ids: "its World name, pane:<pane ID>, tab:<tab ID> or its agent ID",
  },
  room: {
    summary: "a room (Herdr workspace): its Inspector",
    ids: "its name or workspace:<workspace ID>",
  },
  question: {
    summary: "a question an agent asked: Needs you at that question",
    ids: "its ask ID",
  },
  library: {
    summary: "a Library entry: a memory file or something an agent made",
    ids: "its memory entry ID, artefact ID or memory file path",
  },
  doc: {
    summary: "a document an agent wrote, rendered in a window",
    ids: "its path, in a room's folder or an agent's working folder",
  },
  view: {
    summary: "one of World's views",
    ids: WORLD_OPEN_VIEWS.join(", "),
  },
  settings: {
    summary: "the page of World's Settings for a place of the town",
    ids: SETTINGS_PLACES.join(", "),
  },
  file: {
    summary: "a file, with --code: the Code view, at that line",
    ids: "PATH[:LINE], absolute or from this folder",
  },
} as const;
export type WorldOpenKind = keyof typeof WORLD_OPEN_KINDS;
export const WORLD_OPEN_KIND_NAMES = Object.keys(
  WORLD_OPEN_KINDS,
) as WorldOpenKind[];

/** A resolved element, qualified by its connection and runtime generation. */
export type WorldOpenTarget =
  | {
      kind: "agent";
      connection_id: string;
      generation: number;
      workspace_id: string;
      pane_id: string;
      terminal_id?: string;
      label: string;
      /** Absent: what choosing it in search opens (its Terminal). */
      show?: WorldOpenShow;
    }
  | {
      kind: "room";
      connection_id: string;
      generation: number;
      workspace_id: string;
      label: string;
    }
  | { kind: "question"; ask_id: string; label: string }
  | {
      kind: "library";
      connection_id: string;
      wing: "memory" | "artefacts";
      entry_id: string;
      label: string;
    }
  | {
      kind: "doc";
      connection_id: string;
      generation: number;
      /** The room it is read through; the page chooses again if it is gone. */
      workspace_id: string;
      /** Absolute, "." and ".." resolved (shared/worldDocument.ts). */
      path: string;
      label: string;
    }
  | { kind: "view"; view: WorldOpenView; label: string }
  | { kind: "settings"; place: SettingsPlace; label: string }
  | {
      /** A file the Code view opens in its project's workbench. */
      kind: "file";
      connection_id: string;
      generation: number;
      /** The room whose folder holds it, when one does. */
      workspace_id?: string;
      /** Absolute, on that connection's host. */
      path: string;
      line?: number;
      label: string;
    };

/** The notification target that carries an open target in a link. */
export type WorldOpenNotification = {
  type: "world_open";
  open: WorldOpenTarget;
};

const LIMIT = 512;
const text = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= LIMIT;
const generation = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
/** The longest path a file target carries (the IDE service's own limit). */
export const WORLD_OPEN_PATH_LIMIT = 4096;
/** An absolute path without control characters. */
export const isWorldOpenPath = (value: unknown): value is string =>
  typeof value === "string" &&
  value.startsWith("/") &&
  value.length <= WORLD_OPEN_PATH_LIMIT &&
  !/[\u0000-\u001f\u007f]/.test(value);
const lineNumber = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value > 0;
const oneOf = <T extends string>(list: readonly T[], value: unknown) =>
  typeof value === "string" && (list as readonly string[]).includes(value);

/** A target from the service or a link; anything else is refused. */
export function isWorldOpenTarget(value: unknown): value is WorldOpenTarget {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const t = value as Record<string, unknown>;
  if (!text(t.label)) return false;
  switch (t.kind) {
    case "agent":
      return (
        text(t.connection_id) &&
        generation(t.generation) &&
        text(t.workspace_id) &&
        text(t.pane_id) &&
        (t.terminal_id === undefined || text(t.terminal_id)) &&
        (t.show === undefined || oneOf(WORLD_OPEN_SHOWS, t.show))
      );
    case "room":
      return (
        text(t.connection_id) &&
        generation(t.generation) &&
        text(t.workspace_id)
      );
    case "question":
      return text(t.ask_id);
    case "library":
      return (
        text(t.connection_id) &&
        (t.wing === "memory" || t.wing === "artefacts") &&
        text(t.entry_id)
      );
    case "doc":
      return (
        text(t.connection_id) &&
        generation(t.generation) &&
        text(t.workspace_id) &&
        typeof t.path === "string" &&
        t.path.length <= DOCUMENT_PATH_LIMIT &&
        documentPath(t.path)?.path === t.path
      );
    case "view":
      return oneOf(WORLD_OPEN_VIEWS, t.view);
    case "settings":
      return oneOf(SETTINGS_PLACES, t.place);
    case "file":
      return (
        text(t.connection_id) &&
        generation(t.generation) &&
        (t.workspace_id === undefined || text(t.workspace_id)) &&
        isWorldOpenPath(t.path) &&
        (t.line === undefined || lineNumber(t.line))
      );
    default:
      return false;
  }
}

export function isWorldOpenNotification(
  value: unknown,
): value is WorldOpenNotification {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const v = value as Record<string, unknown>;
  return v.type === "world_open" && isWorldOpenTarget(v.open);
}

/** The deep-link hash notifications use (web/src/taskNotifications.ts). */
export const WORLD_LINK_HASH = "#herdr-world-task=";

/**
 * The link that opens a target in World: World's origin, its root (which
 * shows the browser's view) and the target in the notification hash. It
 * never carries a login token. A page of Settings has its own link already
 * (web/src/settings/links.ts).
 */
export function worldOpenLink(origin: string, target: WorldOpenTarget) {
  const root = `${origin.replace(/\/+$/, "")}/`;
  if (target.kind === "settings")
    return `${root}?setting=${PLACE_SETTINGS[target.place]}`;
  const notification: WorldOpenNotification = {
    type: "world_open",
    open: target,
  };
  return `${root}${WORLD_LINK_HASH}${encodeURIComponent(JSON.stringify(notification))}`;
}
