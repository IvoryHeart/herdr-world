/**
 * An invitation link that opened World (openspec share-world, D14): the
 * installed app registers `web+herdrworld:` (web/public/manifest.json), and
 * the browser opens `/?join=<the link>`. The parameter is read once and
 * removed from the address at once, so a reload does not open it again;
 * Integrations → Containers then opens Join with it filled in. Nothing is
 * sent until the person chooses Join. Without the app, the link is pasted.
 */

const PARAM = "join";

let read = false;
let pending: string | null = null;

function take(href: string): URL | null {
  const url = new URL(href);
  if (!url.searchParams.has(PARAM)) return null;
  const link = url.searchParams.get(PARAM)?.trim();
  if (link) pending = link.slice(0, 300);
  url.searchParams.delete(PARAM);
  return url;
}

function readOnce() {
  if (read || typeof location === "undefined") return;
  read = true;
  const cleaned = take(location.href);
  if (cleaned && typeof history !== "undefined")
    history.replaceState(history.state, "", cleaned);
}

/** Whether a link that opened World waits to be joined. */
export function hasJoinLink(): boolean {
  readOnce();
  return pending !== null;
}

/** The link that opened World, once; null after the first take. */
export function takeJoinLink(): string | null {
  readOnce();
  const link = pending;
  pending = null;
  return link;
}

/** @internal Tests: read the address as a page loaded at `href` would. */
export function __loadJoinLinkForTests(href: string) {
  read = true;
  pending = null;
  take(href);
}
