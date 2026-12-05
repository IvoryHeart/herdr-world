import {
  type ChangeKind,
  type ChimeSender,
  DEFAULT_CHIMES,
  type Motif,
  type Timbre,
  chimePriority,
  chimeReason,
  motifFor,
  interestAllows,
  shouldChime,
  timbreFor,
} from "../../../shared/chimes";
import type { Interest } from "../../../shared/interest";
import { worldLocalStorage } from "../browserStorage";
import {
  type WorldProfiles,
  isTownMaster,
  profileOf,
} from "../../../shared/worldProfiles";
import {
  type ProfilesDocument,
  profilesSnapshot,
} from "../world/agentProfiles";
import { publishedProfiles } from "../world/useWorldProfiles";
import { focusHeld } from "../world/focus";
import { chimeAudioReady, playChime } from "./player";

/**
 * Turns a change that needs the owner into a chime and the reason line that
 * travels with it. Changes within a burst window play one chime: the first
 * at once, and a higher-priority one once more when the window ends. The
 * toast for a burst reads "N changes" with each reason.
 */

export const BURST_MS = 3_000;

/** This device's sound settings; not synced (each device decides). */
export type ChimeDevice = { on: boolean; volume: number };
const DEVICE_KEY = "chimeDevice";
const DEFAULT_DEVICE: ChimeDevice = { on: true, volume: 0.6 };
export const CHIME_DEVICE_CHANGED_EVENT = "herdr-world:chime-device-changed";
let deviceOverride: ChimeDevice | null = null;

export function chimeDevice(): ChimeDevice {
  if (deviceOverride) return { ...deviceOverride };
  try {
    const stored = JSON.parse(
      worldLocalStorage.getItem(DEVICE_KEY) ?? "null",
    ) as Partial<ChimeDevice> | null;
    return {
      on: stored?.on !== false,
      volume:
        typeof stored?.volume === "number" &&
        stored.volume >= 0 &&
        stored.volume <= 1
          ? stored.volume
          : DEFAULT_DEVICE.volume,
    };
  } catch {
    return { ...DEFAULT_DEVICE };
  }
}
export function setChimeDevice(device: ChimeDevice) {
  try {
    worldLocalStorage.setItem(DEVICE_KEY, JSON.stringify(device));
    deviceOverride = null;
  } catch {
    // Storage may be unavailable; the setting then lasts for this page.
    deviceOverride = { ...device };
  }
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(CHIME_DEVICE_CHANGED_EVENT));
}

/**
 * Whether an OS notification World shows on this page is silent: World plays
 * the chime itself, or this device has Sounds off. Off means no sound from
 * World by any route, so the OS must not play its own either (#1737); the
 * notification worker keeps the same rule for push.
 */
export function osNotificationSilent(
  chimeOwnsSound: boolean,
  device: Pick<ChimeDevice, "on"> = chimeDevice(),
) {
  return chimeOwnsSound || !device.on;
}

/** The viewer's interest, from layers' Interest once it lands. */
type InterestSource = {
  interestOf(connectionId: string, terminalId: string): Interest;
  anyFocused(): boolean;
};
let interest: InterestSource | null = null;
export function setChimeInterestSource(source: InterestSource | null) {
  interest = source;
}

export type Change = {
  kind: ChangeKind;
  connectionId: string;
  /** Null when Herdr gave no pane (custom notifications). */
  terminalId: string | null;
  /** The agent's own label (Herdr's agent name or kind), if known. */
  agent: string | null;
  /** What happened, from Herdr's title or body. */
  detail: string | null;
};

export type Announcement = {
  /** The toast or notification headline: the reason, or "N changes". */
  message: string;
  /** Every reason in the burst, newest last. */
  reasons: string[];
  /** World played (or will play) the sound, so the OS stays quiet. */
  chimed: boolean;
  /** Mark the OS notification silent: World owns the sound on this page. */
  silent: boolean;
  /**
   * The viewer's interest lets it through (shared/chimes.ts
   * `interestAllows`); otherwise no toast or system notification shows it.
   */
  interested: boolean;
};

type Deps = {
  now: () => number;
  /** The chime settings (World's profile catalogue). */
  document: () => ProfilesDocument | null;
  /** Each agent's profile and the Town master, as World published them. */
  profiles: () => WorldProfiles;
  device: () => ChimeDevice;
  ready: () => boolean;
  play: (timbre: Timbre, motif: Motif, volume: number) => boolean;
  setTimer: (run: () => void, ms: number) => unknown;
  /** A focus session holds every chime (#1131); none when left out. */
  held?: () => boolean;
};

const browserDeps: Deps = {
  now: () => Date.now(),
  document: profilesSnapshot,
  profiles: publishedProfiles,
  device: chimeDevice,
  ready: chimeAudioReady,
  play: playChime,
  setTimer: (run, ms) => setTimeout(run, ms),
  held: () => focusHeld(),
};

/**
 * Who sent a change, from the Town master and launch profile World
 * published (shared/worldProfiles.ts).
 */
export function senderOf(
  profiles: WorldProfiles | null,
  change: Pick<Change, "connectionId" | "terminalId" | "agent">,
): (ChimeSender & { name: string }) | null {
  if (!change.terminalId || !change.agent) return null;
  const profile = profileOf(profiles, change.connectionId, change.terminalId);
  return {
    townMaster: isTownMaster(profiles, change.connectionId, change.terminalId),
    profileChime: profile?.chime ?? null,
    name: profile?.name ?? change.agent ?? "Agent",
  };
}

export function createChimeCenter(deps: Deps = browserDeps) {
  let burst: {
    start: number;
    reasons: string[];
    played: number | null;
    pending: { change: Change; priority: number } | null;
  } | null = null;

  function soundFor(change: Change) {
    const document = deps.document();
    const settings = document?.chimes ?? DEFAULT_CHIMES;
    const device = deps.device();
    const sender = senderOf(deps.profiles(), change);
    const motif = motifFor(change.kind);
    const townMaster = sender?.townMaster ?? false;
    const viewer =
      sender && change.terminalId && interest
        ? {
            interest: interest.interestOf(
              change.connectionId,
              change.terminalId,
            ),
            anyFocused: interest.anyFocused(),
          }
        : { anyFocused: interest?.anyFocused() ?? false };
    const interested = interestAllows({ motif, townMaster, ...viewer });
    const wanted =
      device.on &&
      !deps.held?.() &&
      shouldChime({
        motif,
        townMaster,
        settings,
        // A change on screen never reaches here (the store drops it).
        seen: false,
        ...viewer,
      });
    const timbre = timbreFor(sender, settings);
    const priority = chimePriority(motif, townMaster);
    return { device, sender, motif, wanted, interested, timbre, priority };
  }

  function announce(change: Change): Announcement {
    const { device, sender, motif, wanted, interested, timbre, priority } =
      soundFor(change);
    const reason = chimeReason({
      who: sender?.name ?? change.agent,
      motif,
      detail: change.detail,
    });
    // Interest turned it away: no sound, toast or notification, and it does
    // not count in the burst.
    if (!interested)
      return {
        message: reason,
        reasons: [reason],
        chimed: false,
        silent: true,
        interested: false,
      };
    const now = deps.now();
    if (!burst || now - burst.start >= BURST_MS)
      burst = { start: now, reasons: [], played: null, pending: null };
    const current = burst;
    current.reasons.push(reason);
    let chimed = false;
    if (wanted && deps.ready()) {
      if (current.played === null) {
        chimed = deps.play(timbre, motif, device.volume);
        if (chimed) current.played = priority;
      } else if (
        priority > current.played &&
        priority > (current.pending?.priority ?? -1)
      ) {
        // Escalate once, when the window ends.
        if (!current.pending)
          deps.setTimer(
            () => {
              const pending = current.pending;
              current.pending = null;
              if (!pending) return;
              const latest = soundFor(pending.change);
              if (
                latest.wanted &&
                deps.ready() &&
                latest.priority > (current.played ?? -1)
              )
                deps.play(latest.timbre, latest.motif, latest.device.volume);
            },
            current.start + BURST_MS - now,
          );
        current.pending = { change: { ...change }, priority };
        chimed = true;
      } else chimed = true; // Covered by the burst's chime.
    }
    return {
      message:
        current.reasons.length > 1
          ? `${current.reasons.length} changes`
          : reason,
      reasons: [...current.reasons],
      chimed,
      silent: !wanted || chimed,
      interested: true,
    };
  }
  return {
    announce,
    reset() {
      burst = null;
    },
  };
}

/** The page's chime center. */
const pageCenter = createChimeCenter();
export const announceChange = pageCenter.announce;
/** Forget the current burst (tests). */
export const resetChimeBursts = pageCenter.reset;

/** A burst lists each change's reason; one change keeps its own detail. */
export function burstDetail(announcement: Announcement, detail: string) {
  return announcement.reasons.length > 1
    ? announcement.reasons.join(" · ")
    : detail;
}

/**
 * A focus session's end (#1131): the "for you" motif once, in the Town
 * master's timbre, when this device has sound on and audio unlocked.
 */
export function playFocusEnd(
  deps: Pick<Deps, "document" | "device" | "ready" | "play"> = browserDeps,
) {
  const device = deps.device();
  if (!device.on || !deps.ready()) return false;
  const settings = deps.document()?.chimes ?? DEFAULT_CHIMES;
  const timbre = timbreFor({ townMaster: true, profileChime: null }, settings);
  return deps.play(timbre, "for_you", device.volume);
}
