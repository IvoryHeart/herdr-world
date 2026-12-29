import type { WorldHostAuthority } from "../../../shared/worldFacts";
import type { WorldHostState } from "./worldObject";

/**
 * One connection-state treatment for every view (#1869): Town, Board, Desk,
 * Spaces, the agent window, Find and Settings › Connections read a host's
 * state from World's published authority (shared/worldFacts.ts
 * `hostAuthority`), never from their own copy.
 *
 * - connected: World can act there.
 * - reconnecting: World tries again by itself, at `retry_at`.
 * - down: World cannot reach it and says why (`reason`).
 * Terminals on a host that is not connected show their last known state,
 * marked stale.
 */
export type HostConnectionView = {
  state: "reconnecting" | "down";
  /** A short title: "Reconnecting…" or "Can't reach buildbox". */
  title: string;
  /** When World tries again, or why it is down; one plain sentence. */
  detail: string;
  /**
   * What a one-line (compact) notice shows after the title: the next try
   * while reconnecting ("Next try at 14:05:30."), else nothing, since the
   * title already names the host that is down.
   */
  short: string;
  /** World published that Reconnect can try this host now. */
  reconnect: boolean;
  /** World is trying it right now (no later retry is scheduled yet). */
  tryingNow: boolean;
};

/** The state word every view shows for a host. */
export function hostStateLabel(state: WorldHostState): string {
  switch (state) {
    case "active":
      return "Active";
    case "ready-inactive":
      return "Ready · inactive";
    case "reconnecting":
      return "Reconnecting";
    case "offline-stale":
      return "Offline · stale";
  }
}

/** A published reason as a sentence, so text after it reads on. */
function sentence(text: string): string {
  return /[.!?…]$/.test(text) ? text : `${text}.`;
}

/** A wall-clock time of day for a retry instant (epoch ms). */
function retryClockTime(at: number): string {
  return new Date(at).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/**
 * How a host that is not connected shows, or null when World can act there.
 * `now` comes from the browser clock (web/src/clock.ts).
 */
export function hostConnectionView(
  hostLabel: string,
  authority: WorldHostAuthority | undefined,
  now: number,
): HostConnectionView | null {
  if (!authority || authority.state === "ready") return null;
  const reconnect = authority.reconnect === true;
  if (authority.state === "reconnecting") {
    const tryingNow =
      authority.retry_at === undefined || authority.retry_at <= now;
    const when = tryingNow
      ? "Trying now."
      : `Next try at ${retryClockTime(authority.retry_at!)}.`;
    return {
      state: "reconnecting",
      title: "Reconnecting…",
      detail: authority.reason
        ? `${when} Last error: ${sentence(authority.reason)}`
        : when,
      short: when,
      reconnect,
      tryingNow,
    };
  }
  return {
    state: "down",
    title: `Can't reach ${hostLabel}`,
    detail: authority.reason
      ? sentence(authority.reason)
      : "World shows what it last saw there.",
    short: "",
    reconnect,
    tryingNow: false,
  };
}

/**
 * One sentence for surfaces without room for a button (Find, tooltips): the
 * same state, title and detail, plus where Reconnect is.
 */
export function hostConnectionSentence(
  hostLabel: string,
  authority: WorldHostAuthority | undefined,
  now: number,
): string | null {
  const view = hostConnectionView(hostLabel, authority, now);
  if (!view) return null;
  const head =
    view.state === "reconnecting"
      ? `${hostLabel} is reconnecting. ${view.detail}`
      : `${view.title}. ${view.detail}`;
  return view.reconnect && !view.tryingNow
    ? `${head} Select the host and choose Reconnect to try now.`
    : head;
}
