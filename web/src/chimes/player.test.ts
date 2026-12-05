import { afterEach, beforeEach, expect, test } from "bun:test";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { injectClock } from "../clock";
import {
  CHIME_AUDIO_BLOCKED_EVENT,
  CHIME_AUDIO_STATE_EVENT,
  CHIME_RESUME_TIMEOUT_MS,
  chimeAudioReady,
  installChimeUnlock,
  playChime,
  previewChime,
  resetChimePlayer,
} from "./player";

class FakeParam {
  value = 0;
  setValueAtTime() {}
  linearRampToValueAtTime() {}
  exponentialRampToValueAtTime() {}
}
class FakeNode extends EventTarget {
  gain = new FakeParam();
  connect<T>(next: T) {
    return next;
  }
}
class FakeOscillator extends FakeNode {
  type = "sine";
  frequency = new FakeParam();
  start() {}
  stop() {}
  /** The oscillator reached its stop time. */
  end() {
    this.dispatchEvent(new Event("ended"));
  }
}

/** How the fake answers `resume()`: as allowed, refused, or never. */
type Grant = "allow" | "reject" | "hang";
const contexts: FakeAudioContext[] = [];
class FakeAudioContext extends EventTarget {
  state: AudioContextState = "suspended";
  currentTime = 0;
  destination = new FakeNode();
  grant: Grant = "allow";
  oscillators: FakeOscillator[] = [];
  resumes = 0;
  suspends = 0;
  lastResume: Promise<void> = Promise.resolve();
  /** Lets a hung resume go through later. */
  release: (() => void) | null = null;
  constructor(readonly options?: AudioContextOptions) {
    super();
    contexts.push(this);
  }
  createOscillator() {
    const oscillator = new FakeOscillator();
    this.oscillators.push(oscillator);
    return oscillator;
  }
  createGain() {
    return new FakeNode();
  }
  resume() {
    this.resumes++;
    const run = () => {
      this.state = "running";
    };
    this.lastResume =
      this.grant === "allow"
        ? Promise.resolve().then(run)
        : this.grant === "reject"
          ? Promise.reject(new Error("NotAllowedError"))
          : new Promise<void>((resolve) => {
              this.release = () => {
                run();
                resolve();
              };
            });
    return this.lastResume;
  }
  suspend() {
    this.suspends++;
    this.state = "suspended";
    return Promise.resolve();
  }
}

let page: EventTarget & { AudioContext: typeof FakeAudioContext };
let previous: PropertyDescriptor | undefined;
let timers: { at: number; run: () => void; id: number }[] = [];
let now = 0;
let restoreClock: () => void;
let blocked = 0;
let stateEvents = 0;

/** Advance the fake clock, running every timer that falls due. */
function tick(ms: number) {
  now += ms;
  for (const timer of timers.filter((timer) => timer.at <= now)) {
    timers = timers.filter((other) => other !== timer);
    timer.run();
  }
}
const nextState = () =>
  new Promise<void>((resolve) =>
    page.addEventListener(CHIME_AUDIO_STATE_EVENT, () => resolve(), {
      once: true,
    }),
  );
const settled = async (audio: FakeAudioContext) => {
  await audio.lastResume.catch(() => {});
};

beforeEach(() => {
  resetChimePlayer();
  contexts.length = 0;
  timers = [];
  now = 0;
  blocked = 0;
  stateEvents = 0;
  previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  page = Object.assign(new EventTarget(), { AudioContext: FakeAudioContext });
  page.addEventListener(CHIME_AUDIO_BLOCKED_EVENT, () => blocked++);
  page.addEventListener(CHIME_AUDIO_STATE_EVENT, () => stateEvents++);
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: page,
  });
  let ids = 0;
  restoreClock = injectClock({
    setTimeout: (run, delay = 0) => {
      const id = ++ids;
      timers.push({ at: now + delay, run, id });
      return id;
    },
    clearTimeout: (id) => {
      timers = timers.filter((timer) => timer.id !== id);
    },
  });
});

afterEach(() => {
  restoreClock();
  resetChimePlayer();
  if (previous) Object.defineProperty(globalThis, "window", previous);
  else Reflect.deleteProperty(globalThis, "window");
});

/** A tap unlocks audio: the context is created just after it. */
async function unlock() {
  installChimeUnlock();
  const unlocked = nextState();
  page.dispatchEvent(new Event("pointerdown"));
  expect(contexts).toHaveLength(0);
  tick(0);
  await unlocked;
  return contexts[0]!;
}

test("a tap unlocks audio without holding the output", async () => {
  const audio = await unlock();
  expect(audio.options).toEqual({ latencyHint: "playback" });
  expect(chimeAudioReady()).toBe(true);
  // Unlocked, then released at once: nothing sounds.
  expect(audio.state).toBe("suspended");
  expect(audio.suspends).toBe(1);
  // More taps and keys don't open the output again.
  page.dispatchEvent(new Event("keydown"));
  page.dispatchEvent(new Event("pointerdown"));
  expect(audio.resumes).toBe(1);
});

test("a chime holds audio only while it sounds, and plays after a long idle", async () => {
  const audio = await unlock();
  for (const round of [1, 2]) {
    // A long idle, with no new gesture.
    tick(60 * 60_000);
    expect(audio.state).toBe("suspended");
    expect(playChime("bell", "needs_you", 0.5)).toBe(true);
    await settled(audio);
    expect(audio.state).toBe("running");
    const voices = audio.oscillators.splice(0);
    expect(voices.length).toBeGreaterThan(1);
    for (const voice of voices.slice(1)) voice.end();
    // The tail still sounds.
    expect(audio.state).toBe("running");
    voices[0]!.end();
    expect(audio.state).toBe("suspended");
    expect(audio.suspends).toBe(1 + round);
  }
  expect(blocked).toBe(0);
});

test("overlapping chimes share one resume and release after the last tail", async () => {
  const audio = await unlock();
  playChime("bell", "needs_you", 0.5);
  playChime("marimba", "finished", 0.5);
  expect(audio.resumes).toBe(2);
  await settled(audio);
  const voices = audio.oscillators.splice(0);
  expect(voices.length).toBeGreaterThan(3);
  for (const voice of voices.slice(1)) voice.end();
  expect(audio.state).toBe("running");
  voices[0]!.end();
  expect(audio.state).toBe("suspended");
});

test.each(["hang", "reject"] as const)(
  "a refused resume (%s) says so once and leaves the sound to the OS",
  async (grant) => {
    const audio = await unlock();
    const events = stateEvents;
    audio.grant = grant;
    expect(playChime("bell", "needs_you", 0.5)).toBe(true);
    if (grant === "reject") await settled(audio);
    else {
      // Chrome keeps the resume pending; World gives up after a while.
      expect(chimeAudioReady()).toBe(true);
      tick(CHIME_RESUME_TIMEOUT_MS);
    }
    expect(blocked).toBe(1);
    expect(chimeAudioReady()).toBe(false);
    expect(stateEvents).toBe(events + 1);
    // No chime is queued to sound late, and no second notice.
    expect(audio.oscillators).toEqual([]);
    expect(playChime("bell", "needs_you", 0.5)).toBe(false);
    expect(blocked).toBe(1);
    // A hung resume that goes through later doesn't hold the output.
    if (grant === "hang") {
      audio.release?.();
      await settled(audio);
      expect(audio.state).toBe("suspended");
      expect(audio.oscillators).toEqual([]);
    }
    // The next tap unlocks again.
    audio.grant = "allow";
    const unlocked = nextState();
    page.dispatchEvent(new Event("pointerdown"));
    await unlocked;
    expect(chimeAudioReady()).toBe(true);
    expect(audio.state).toBe("suspended");
    expect(blocked).toBe(1);
  },
);

test("a preview button unlocks, plays, then releases the output", async () => {
  expect(await previewChime("glass", "for_you", 0.4)).toBe(true);
  const audio = contexts[0]!;
  expect(chimeAudioReady()).toBe(true);
  expect(audio.state).toBe("running");
  for (const voice of audio.oscillators) voice.end();
  expect(audio.state).toBe("suspended");
});

test("World never sets a media session, and chimes never ask for a microphone", async () => {
  const root = new URL("../../../", import.meta.url).pathname;
  const files: string[] = [];
  for (const dir of ["web/src", "web/public", "shared", "server/src"])
    for (const entry of await readdir(join(root, dir), {
      recursive: true,
      withFileTypes: true,
    }))
      if (
        entry.isFile() &&
        /\.(m?[jt]sx?|html)$/.test(entry.name) &&
        !/\.test\.|\.browser\./.test(entry.name)
      )
        files.push(join(entry.parentPath, entry.name));
  expect(files.length).toBeGreaterThan(100);
  const offenders: string[] = [];
  for (const file of files) {
    const text = await readFile(file, "utf8");
    if (/mediaSession|MediaMetadata/.test(text)) offenders.push(file);
    if (file.includes("/chimes/") && /getUserMedia/.test(text))
      offenders.push(file);
  }
  expect(offenders.map((file) => file.slice(root.length))).toEqual([]);
});
