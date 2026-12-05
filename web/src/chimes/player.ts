import type { Motif, Timbre } from "../../../shared/chimes";
import { clock } from "../clock";

/** Fired when whether World can play a chime changes. */
export const CHIME_AUDIO_STATE_EVENT = "herdr-world:chime-audio-state";
/** Fired once when the browser refuses to restart audio for a chime. */
export const CHIME_AUDIO_BLOCKED_EVENT = "herdr-world:chime-audio-blocked";

/**
 * World's chimes, synthesised with Web Audio: no sound files. A timbre is a
 * few sine-like partials with an envelope; a motif is how its notes are
 * played (two rising notes, one falling note, a soft double knock).
 *
 * Browsers start audio only after a user gesture. The first tap or key on
 * the page unlocks it; until then `ready()` is false and World leaves the
 * sound to the OS notification.
 *
 * World holds the audio output only while a chime sounds (#1737): it
 * resumes the context just before a chime and suspends it once the chime's
 * last note has ended. A context left running holds the device's output,
 * which on macOS can pause another tab's video and make Bluetooth
 * headphones switch to this computer. World never sets a media session and
 * never asks for a microphone.
 *
 * Once a gesture has unlocked the page, browsers let it resume without a
 * new one. If one refuses anyway, World says so once
 * (`CHIME_AUDIO_BLOCKED_EVENT`), leaves the sound to the OS notification
 * again and waits for the next tap or key.
 */

type Voice = {
  wave: OscillatorType;
  /** Frequency ratio and gain of each partial. */
  partials: [number, number][];
  attack: number;
  decay: number;
  /** The root note, in Hz. */
  base: number;
};

const VOICES: Record<Timbre, Voice> = {
  bell: {
    wave: "sine",
    partials: [
      [1, 1],
      [2.76, 0.4],
      [5.4, 0.18],
    ],
    attack: 0.003,
    decay: 1.6,
    base: 880,
  },
  marimba: {
    wave: "sine",
    partials: [
      [1, 1],
      [4, 0.25],
    ],
    attack: 0.002,
    decay: 0.5,
    base: 523.25,
  },
  glass: {
    wave: "sine",
    partials: [
      [1, 1],
      [2.32, 0.3],
      [4.25, 0.12],
    ],
    attack: 0.01,
    decay: 1.2,
    base: 1046.5,
  },
  kalimba: {
    wave: "triangle",
    partials: [
      [1, 1],
      [5.4, 0.1],
    ],
    attack: 0.002,
    decay: 0.7,
    base: 659.25,
  },
  pluck: {
    wave: "triangle",
    partials: [
      [1, 1],
      [2, 0.3],
      [3, 0.12],
    ],
    attack: 0.002,
    decay: 0.35,
    base: 392,
  },
  flute: {
    wave: "sine",
    partials: [
      [1, 1],
      [2, 0.08],
    ],
    attack: 0.06,
    decay: 0.6,
    base: 783.99,
  },
  woodblock: {
    wave: "sine",
    partials: [
      [1, 1],
      [2.5, 0.4],
    ],
    attack: 0.001,
    decay: 0.12,
    base: 1200,
  },
  celesta: {
    wave: "sine",
    partials: [
      [1, 1],
      [3, 0.2],
      [4.1, 0.1],
    ],
    attack: 0.002,
    decay: 0.9,
    base: 1318.5,
  },
};

/** One note: every partial of the voice, from `at`, optionally gliding. */
function note(
  context: AudioContext,
  output: AudioNode,
  voice: Voice,
  options: {
    at: number;
    frequency: number;
    gain: number;
    decay?: number;
    glideTo?: number;
  },
  voices: OscillatorNode[],
) {
  const decay = options.decay ?? voice.decay;
  for (const [ratio, level] of voice.partials) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = voice.wave;
    oscillator.frequency.setValueAtTime(options.frequency * ratio, options.at);
    if (options.glideTo)
      oscillator.frequency.exponentialRampToValueAtTime(
        options.glideTo * ratio,
        options.at + decay * 0.6,
      );
    envelope.gain.setValueAtTime(0.0001, options.at);
    envelope.gain.linearRampToValueAtTime(
      options.gain * level,
      options.at + voice.attack,
    );
    envelope.gain.exponentialRampToValueAtTime(0.0001, options.at + decay);
    oscillator.connect(envelope).connect(output);
    oscillator.start(options.at);
    oscillator.stop(options.at + decay + 0.05);
    voices.push(oscillator);
  }
}

/**
 * Schedule a motif in a timbre on `output`, starting now. Returns every
 * oscillator, so the caller knows when the chime's tail has ended.
 */
export function scheduleChime(
  context: AudioContext,
  output: AudioNode,
  timbre: Timbre,
  motif: Motif,
) {
  const voice = VOICES[timbre];
  const voices: OscillatorNode[] = [];
  const at = context.currentTime + 0.01;
  const root = voice.base;
  if (motif === "needs_you") {
    note(context, output, voice, { at, frequency: root, gain: 0.5 }, voices);
    note(
      context,
      output,
      voice,
      { at: at + 0.16, frequency: root * 1.5, gain: 0.5 },
      voices,
    );
  } else if (motif === "finished") {
    note(
      context,
      output,
      voice,
      { at, frequency: root * 1.335, glideTo: root, gain: 0.45 },
      voices,
    );
  } else {
    const knock = Math.min(voice.decay, 0.18);
    for (const offset of [0, 0.13])
      note(
        context,
        output,
        voice,
        { at: at + offset, frequency: root * 0.75, gain: 0.3, decay: knock },
        voices,
      );
  }
  return voices;
}

/** How long a resume may take before World calls audio blocked. @internal */
export const CHIME_RESUME_TIMEOUT_MS = 2_000;

let context: AudioContext | null = null;
/** A gesture (or a chime since) got the context running. */
let unlocked = false;
/** Oscillators of chimes still sounding; the output is held while > 0. */
let sounding = 0;
type Waiter = { chime: boolean; then?: () => void; refused?: () => void };
/** The resume in flight, with everyone waiting on it. */
type Waking = { waiters: Waiter[]; timer?: number };
let waking: Waking | null = null;
/** A suspend was asked for and hasn't finished. */
let suspending = false;

const publish = () => window.dispatchEvent(new Event(CHIME_AUDIO_STATE_EVENT));

function setUnlocked(next: boolean) {
  if (unlocked === next) return;
  unlocked = next;
  publish();
}

function audioContext() {
  if (context) return context;
  const Context =
    typeof window === "undefined"
      ? undefined
      : (window.AudioContext ??
        (window as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext);
  if (!Context) return null;
  let created: AudioContext;
  try {
    // "playback" favours a steady stream over low latency: a chime needs no
    // more. Older Safari takes no options.
    try {
      created = new Context({ latencyHint: "playback" });
    } catch {
      created = new Context();
    }
  } catch {
    return null;
  }
  created.addEventListener("statechange", () => {
    if (created.state !== "closed" || context !== created) return;
    context = null;
    sounding = 0;
    waking = null;
    setUnlocked(false);
  });
  context = created;
  return created;
}

/** Release the output once nothing sounds and no resume is in flight. */
function settle(audio: AudioContext) {
  if (sounding > 0 || waking || suspending || audio.state !== "running") return;
  suspending = true;
  const finished = () => {
    suspending = false;
  };
  void audio.suspend().then(finished, finished);
}

/**
 * Resume the context; each waiter's `then` runs once it is running. A
 * refused resume for a chime is news: audio was unlocked and now isn't, so
 * World says so once. A refused gesture only means the page isn't unlocked.
 */
function wake(audio: AudioContext, waiter: Waiter) {
  if (waking) {
    waking.waiters.push(waiter);
    if (waiter.chime) waitAtMost(audio, waking);
    return;
  }
  if (audio.state === "running" && !suspending) {
    setUnlocked(true);
    waiter.then?.();
    settle(audio);
    return;
  }
  const current: Waking = { waiters: [waiter] };
  waking = current;
  if (waiter.chime) waitAtMost(audio, current);
  // A resume is queued after a pending suspend, so it ends running.
  void audio.resume().then(
    () => finish(audio, current, audio.state === "running"),
    () => finish(audio, current, false),
  );
}

/**
 * Chrome keeps a refused resume pending until the next gesture: a chime
 * waiting that long would sound late, so World gives up after a while.
 */
function waitAtMost(audio: AudioContext, current: Waking) {
  current.timer ??= clock.setTimeout(
    () => finish(audio, current, audio.state === "running"),
    CHIME_RESUME_TIMEOUT_MS,
  );
}

function finish(audio: AudioContext, current: Waking, running: boolean) {
  // A resume that went through after World gave up has nothing to play.
  if (waking !== current) return settle(audio);
  waking = null;
  clock.clearTimeout(current.timer);
  if (running) {
    setUnlocked(true);
    for (const waiter of current.waiters) waiter.then?.();
    settle(audio);
    return;
  }
  for (const waiter of current.waiters) waiter.refused?.();
  if (!unlocked || !current.waiters.some((waiter) => waiter.chime)) return;
  setUnlocked(false);
  window.dispatchEvent(new Event(CHIME_AUDIO_BLOCKED_EVENT));
}

let unlockInstalled = false;
let creating = false;
/**
 * Unlock audio on the page's taps and keys (browsers require it). The first
 * one creates the AudioContext just after the event, not inside it: creating
 * one takes 35–100 ms, which delayed that first tap or key (#1248). The
 * page's activation outlasts the wait; where it does not, the next tap or key
 * resumes the context directly. Once unlocked, taps and keys do nothing, so
 * typing never opens the audio output.
 */
export function installChimeUnlock() {
  if (unlockInstalled || typeof window === "undefined") return;
  unlockInstalled = true;
  const unlock = () => {
    if (unlocked) return;
    if (context) return wake(context, { chime: false });
    if (creating) return;
    creating = true;
    const create = () => {
      creating = false;
      const audio = audioContext();
      if (audio) wake(audio, { chime: false });
    };
    if (typeof window.requestIdleCallback === "function")
      window.requestIdleCallback(create, { timeout: 200 });
    else clock.setTimeout(create, 0);
  };
  for (const type of ["pointerdown", "keydown", "touchend"])
    window.addEventListener(type, unlock, { capture: true, passive: true });
}

/** Whether World can play a chime now (audio was unlocked on this page). */
export function chimeAudioReady() {
  return unlocked && context !== null;
}

function sound(
  audio: AudioContext,
  timbre: Timbre,
  motif: Motif,
  volume: number,
) {
  const output = audio.createGain();
  output.gain.value = Math.max(0, Math.min(1, volume));
  output.connect(audio.destination);
  const voices = scheduleChime(audio, output, timbre, motif);
  sounding += voices.length;
  for (const voice of voices)
    voice.addEventListener(
      "ended",
      () => {
        sounding = Math.max(0, sounding - 1);
        settle(audio);
      },
      { once: true },
    );
}

/**
 * Play one chime at `volume` (0–1); false when audio isn't unlocked. The
 * context resumes for the chime and suspends after its tail; a refused
 * resume drops the chime and fires `CHIME_AUDIO_BLOCKED_EVENT` once.
 */
export function playChime(timbre: Timbre, motif: Motif, volume: number) {
  const audio = context;
  if (!audio || !unlocked) return false;
  wake(audio, { chime: true, then: () => sound(audio, timbre, motif, volume) });
  return true;
}

/** A preview or test from a button: the tap itself unlocks audio. */
export function previewChime(timbre: Timbre, motif: Motif, volume: number) {
  const audio = audioContext();
  if (!audio) return Promise.resolve(false);
  return new Promise<boolean>((resolve) =>
    wake(audio, {
      chime: false,
      then: () => {
        sound(audio, timbre, motif, volume);
        resolve(true);
      },
      refused: () => resolve(false),
    }),
  );
}

/** @internal Forget the page's audio (tests). */
export function resetChimePlayer() {
  context = null;
  unlocked = false;
  sounding = 0;
  waking = null;
  suspending = false;
  creating = false;
  unlockInstalled = false;
}
