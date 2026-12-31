/**
 * Links to a setting (#1035): `?setting=<id>` opens Settings at that entry,
 * page or category. The parameter is removed from the address at once, so a
 * reload does not open it again. `?settings=next`, the preview's old switch,
 * is removed too, so an old link still opens World cleanly.
 *
 * The Menu that opens Settings is remounted while World starts (its key
 * follows the connection), so the link stays pending until Settings has
 * moved on from it (#1918); reading it is not consuming it.
 */

const LINK_PARAM = "setting";
const OLD_SWITCH_PARAM = "settings";

let read = false;
let pendingLink: string | null = null;
/** What the change that kept Settings open said; see noteKeptSettings. */
let keptNote = "";

function take(href: string) {
  const url = new URL(href);
  const link = url.searchParams.get(LINK_PARAM);
  const old = url.searchParams.has(OLD_SWITCH_PARAM);
  if (link === null && !old) return null;
  if (link) pendingLink = link;
  url.searchParams.delete(LINK_PARAM);
  url.searchParams.delete(OLD_SWITCH_PARAM);
  return url;
}

/** The setting a link asked for, until Settings has moved on from it. */
export function pendingSettingsLink() {
  if (!read && typeof location !== "undefined") {
    read = true;
    const cleaned = take(location.href);
    if (cleaned && typeof history !== "undefined")
      history.replaceState(history.state, "", cleaned);
  }
  return pendingLink;
}

/** Settings closed or opened elsewhere: a remounted Menu opens nothing. */
export function settleSettingsLink() {
  pendingLink = null;
  keptNote = "";
}

/**
 * Settings opens at `id` again if the Menu mounts afresh before it moves on:
 * a password change renews this browser's session, so World reconnects and
 * the Menu, keyed by the connection, mounts again.
 */
export function keepSettingsAt(id: string) {
  pendingLink = id;
  keptNote = "";
}

/**
 * What the change that kept Settings open said, for the page that mounts
 * afresh after World reconnects: the answer may arrive before or after that
 * remount. Kept only while Settings stays at the kept entry.
 */
export function noteKeptSettings(note: string) {
  if (pendingLink !== null) keptNote = note;
}

/** The kept note, once: a page mounting afresh shows it. */
export function takeKeptSettingsNote() {
  const note = keptNote;
  keptNote = "";
  return note;
}

/** The address that opens Settings at an entry or category. */
export function settingsLink(id: string, page = location.href) {
  const url = new URL(page);
  url.search = "";
  url.hash = "";
  url.searchParams.set(LINK_PARAM, id);
  return url.toString();
}

/** Tests: read links as a page loaded at `href` would. */
export function __loadSettingsLinkForTests(href: string) {
  read = true;
  pendingLink = null;
  keptNote = "";
  take(href);
}
