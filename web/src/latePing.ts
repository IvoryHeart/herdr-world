/**
 * Testing switch: open World with `?latePing=<seconds>` (default 8) and the
 * service answers this page's next heartbeat ping that much late, as while
 * it is busy reading a large transcript (#1669). From 6 s the top bar says
 * World is busy and the page keeps its socket; past 20 s it reconnects. The
 * page drops the parameter at once; the switch delays one ping.
 */
const PARAM = "latePing";
let delayMs: number | undefined;

/** The switch's delay, read once per page load; the parameter is removed. */
export function latePingMs(): number {
  if (delayMs !== undefined) return delayMs;
  delayMs = 0;
  const href = typeof location === "undefined" ? undefined : location.href;
  // Every heartbeat asks: an odd page address never breaks it.
  if (typeof href !== "string" || !href.includes(PARAM)) return delayMs;
  const url = new URL(href);
  if (!url.searchParams.has(PARAM)) return delayMs;
  const seconds = Number(url.searchParams.get(PARAM) || 8);
  delayMs = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 0;
  url.searchParams.delete(PARAM);
  history.replaceState(history.state, "", url);
  return delayMs;
}

/** The next heartbeat ping's parameters: the switch's delay, once. */
export function pingParams(): Record<string, unknown> {
  const late = latePingMs();
  if (!late) return {};
  delayMs = 0;
  return { test_delay_ms: late };
}
