import { useSyncExternalStore } from "react";
import { isSshDestination } from "../../../../shared/sshDestination";
import { subscribeLocalStorage, worldLocalStorage } from "../../browserStorage";

/**
 * Open in Code's desktop fallback (#2001): the same file and line in a
 * desktop editor on the device the person is using. The link is opened by
 * that device's browser, so the editor starts there; World never launches
 * an editor on its own computer for anyone. Each editor is one entry here;
 * VS Code is the first. Editors built on VS Code (Cursor, VSCodium and the
 * like) take the same two link forms with their own scheme.
 */
export const DESKTOP_EDITORS = {
  vscode: { label: "VS Code", scheme: "vscode" },
} as const;

export type DesktopEditorId = keyof typeof DESKTOP_EDITORS;

/** A file (or a project folder) on a project's host, with its line. */
export type DesktopTarget = { path: string; line?: number };

/**
 * How this device's editor reaches the file: as a local file when this page
 * is on World's own computer and so are the files, else over SSH with the
 * alias this device keeps for that computer, else it needs that alias.
 */
export type DesktopRoute =
  | { kind: "file"; hostKey: string }
  | { kind: "ssh"; alias: string; hostKey: string }
  | { kind: "alias-needed"; hostKey: string };

/**
 * The key a device's alias is kept under: one for World's own computer.
 * @internal
 */
export const WORLD_COMPUTER = "world";

/** Hosts a device keeps an alias for; more is refused, never trimmed. */
export const DESKTOP_ALIAS_LIMIT = 32;

function desktopHostKey(
  connectionId: string,
  localConnections: ReadonlySet<string>,
) {
  return localConnections.has(connectionId) ? WORLD_COMPUTER : connectionId;
}

export function desktopRoute(
  connectionId: string,
  where: {
    localConnections: ReadonlySet<string>;
    /** This page is open at localhost, on World's own computer. */
    pageOnWorldComputer: boolean;
    aliases: DesktopEditorPrefs["aliases"];
  },
): DesktopRoute {
  const hostKey = desktopHostKey(connectionId, where.localConnections);
  if (hostKey === WORLD_COMPUTER && where.pageOnWorldComputer)
    return { kind: "file", hostKey };
  const alias = where.aliases[hostKey]?.alias;
  return alias
    ? { kind: "ssh", alias, hostKey }
    : { kind: "alias-needed", hostKey };
}

/** Each path segment encoded, so a `:` or space can't be read as the line. */
function encodePath(path: string) {
  return path.split("/").map(encodeURIComponent).join("/");
}

/**
 * The link this device's browser opens: `vscode://file/<path>:<line>`, or
 * `vscode://vscode-remote/ssh-remote+<alias><path>:<line>` over SSH. Null
 * for a route without an alias or a path that isn't absolute.
 */
export function desktopEditorHref(
  editor: DesktopEditorId,
  target: DesktopTarget,
  route: DesktopRoute,
): string | null {
  if (!target.path.startsWith("/") || /[\u0000-\u001f\u007f]/.test(target.path))
    return null;
  const { scheme } = DESKTOP_EDITORS[editor];
  const line =
    target.line && Number.isSafeInteger(target.line) && target.line > 0
      ? `:${target.line}`
      : "";
  const path = encodePath(target.path);
  if (route.kind === "file") return `${scheme}://file${path}${line}`;
  if (route.kind === "ssh" && isSshDestination(route.alias))
    return `${scheme}://vscode-remote/ssh-remote+${route.alias}${path}${line}`;
  return null;
}

/** Whether this page is open at localhost, so on World's own computer. */
export function pageOnWorldComputer(hostname = window.location.hostname) {
  const host = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "::1" ||
    /^127(?:\.\d{1,3}){3}$/.test(host)
  );
}

/**
 * This device's choices, kept in this browser only (`code.desktop` in the
 * storage catalog): the editor, whether Open in Code goes to it first, and
 * per computer the OpenSSH alias (or user@host) this device reaches it by.
 * Never a key, password or SSH option.
 */
export type DesktopEditorPrefs = {
  editor: DesktopEditorId;
  preferDesktop: boolean;
  aliases: Readonly<Record<string, { alias: string; label: string }>>;
};

const STORAGE_KEY = "code.desktop";
const DEFAULTS: DesktopEditorPrefs = {
  editor: "vscode",
  preferDesktop: false,
  aliases: {},
};

/** @internal Exported for its unit tests. */
export function parseDesktopEditorPrefs(
  raw: string | null,
): DesktopEditorPrefs {
  if (!raw) return DEFAULTS;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return DEFAULTS;
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    return DEFAULTS;
  const record = value as Record<string, unknown>;
  const aliases: Record<string, { alias: string; label: string }> = {};
  const stored = record.aliases;
  if (stored && typeof stored === "object" && !Array.isArray(stored))
    for (const [key, entry] of Object.entries(stored)) {
      if (!entry || typeof entry !== "object") continue;
      const { alias, label } = entry as Record<string, unknown>;
      if (!isSshDestination(alias)) continue;
      aliases[key] = {
        alias,
        label: typeof label === "string" && label ? label.slice(0, 120) : key,
      };
    }
  return {
    editor:
      typeof record.editor === "string" && record.editor in DESKTOP_EDITORS
        ? (record.editor as DesktopEditorId)
        : "vscode",
    preferDesktop: record.preferDesktop === true,
    aliases,
  };
}

const listeners = new Set<() => void>();
let cached: { raw: string | null; prefs: DesktopEditorPrefs } | null = null;
// The choices when storage refuses them, for this page.
let pagePrefs: DesktopEditorPrefs | null = null;

export function desktopEditorPrefs(): DesktopEditorPrefs {
  if (pagePrefs) return pagePrefs;
  let raw: string | null = null;
  try {
    raw = worldLocalStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage off: the defaults.
  }
  if (cached?.raw !== raw)
    cached = { raw, prefs: parseDesktopEditorPrefs(raw) };
  return cached.prefs;
}

function write(prefs: DesktopEditorPrefs) {
  try {
    worldLocalStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    pagePrefs = null;
  } catch {
    pagePrefs = prefs;
  }
  for (const listener of listeners) listener();
}

export function setPreferDesktop(preferDesktop: boolean) {
  write({ ...desktopEditorPrefs(), preferDesktop });
}

/**
 * Keeps the alias this device reaches a computer by. Refused (false) when
 * it isn't an OpenSSH alias or user@host, or the device already keeps the
 * limit for other computers.
 */
export function setDesktopAlias(
  hostKey: string,
  alias: string,
  label: string,
): boolean {
  const prefs = desktopEditorPrefs();
  if (!isSshDestination(alias)) return false;
  if (
    !(hostKey in prefs.aliases) &&
    Object.keys(prefs.aliases).length >= DESKTOP_ALIAS_LIMIT
  )
    return false;
  write({
    ...prefs,
    aliases: { ...prefs.aliases, [hostKey]: { alias, label } },
  });
  return true;
}

export function forgetDesktopAlias(hostKey: string) {
  const prefs = desktopEditorPrefs();
  const aliases = { ...prefs.aliases };
  delete aliases[hostKey];
  write({ ...prefs, aliases });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab's choice applies here too.
  const unsubscribe = subscribeLocalStorage((key) => {
    if (key === null || key === STORAGE_KEY) listener();
  });
  return () => {
    listeners.delete(listener);
    unsubscribe();
  };
}

export function useDesktopEditorPrefs(): DesktopEditorPrefs {
  return useSyncExternalStore(subscribe, desktopEditorPrefs, () => DEFAULTS);
}
