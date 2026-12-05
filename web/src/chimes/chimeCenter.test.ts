import { describe, expect, test } from "bun:test";
import { STARTER_PROFILES } from "../../../shared/agentProfile";
import {
  DEFAULT_CHIMES,
  type Motif,
  type Timbre,
} from "../../../shared/chimes";
import { publishedProfiles } from "../../../shared/worldProfiles";
import type { ProfilesDocument } from "../world/agentProfiles";
import {
  BURST_MS,
  type Change,
  createChimeCenter,
  setChimeInterestSource,
  announceChange,
  chimeDevice,
  setChimeDevice,
  resetChimeBursts,
  playFocusEnd,
  osNotificationSilent,
} from "./chimeCenter";
import { worldLocalStorage } from "../browserStorage";

const document: ProfilesDocument = {
  version: 1,
  revision: 1,
  profiles: STARTER_PROFILES.map((profile) =>
    profile.id === "designer" ? { ...profile, chime: "glass" } : profile,
  ),
  assignments: [
    { connection_id: "local", terminal_id: "term_d", profile_id: "designer" },
    { connection_id: "local", terminal_id: "term_f", profile_id: "firstmate" },
  ],
  chimes: DEFAULT_CHIMES,
  town_master: { connection_id: "local", terminal_id: "term_f" },
};
// What World publishes for the two launched agents and the Town master.
const profiles = publishedProfiles(document, [
  {
    connection_id: "local",
    generation: 1,
    stale: false,
    actionable: true,
    snapshot: { panes: [{ terminal_id: "term_d" }, { terminal_id: "term_f" }] },
  },
]);

function harness(
  options: {
    ready?: boolean;
    on?: boolean;
    document?: ProfilesDocument;
    held?: () => boolean;
  } = {},
) {
  let clock = 1_000;
  const played: [Timbre, Motif][] = [];
  const timers: { at: number; run: () => void }[] = [];
  const { announce } = createChimeCenter({
    now: () => clock,
    document: () => options.document ?? document,
    profiles: () => profiles,
    device: () => ({ on: options.on ?? true, volume: 0.5 }),
    ready: () => options.ready ?? true,
    play: (timbre, motif) => {
      played.push([timbre, motif]);
      return true;
    },
    setTimer: (run, ms) => timers.push({ at: clock + ms, run }),
    held: options.held ?? (() => false),
  });
  return {
    announce,
    played,
    advance(ms: number) {
      clock += ms;
      for (const timer of timers.splice(0))
        if (timer.at <= clock) timer.run();
        else timers.push(timer);
    },
  };
}
const change = (patch: Partial<Change>): Change => ({
  kind: "completed",
  connectionId: "local",
  terminalId: "term_x",
  agent: "claude",
  detail: null,
  ...patch,
});

describe("Chime center", () => {
  test.each(["device", "motif", "muted", "focus", "audio"])(
    "queued escalation rechecks %s",
    (policy) => {
      const options = {
        ready: true,
        on: true,
        document: structuredClone(document),
      };
      const h = harness(options);
      let muted = false;
      let focused = false;
      setChimeInterestSource({
        interestOf: () => (muted ? "muted" : "watching"),
        anyFocused: () => focused,
      });
      try {
        h.announce(change({}));
        h.advance(500);
        h.announce(change({ kind: "blocked" }));
        if (policy === "device") options.on = false;
        if (policy === "motif")
          options.document.chimes!.motifs.needs_you = false;
        if (policy === "muted") muted = true;
        if (policy === "focus") focused = true;
        if (policy === "audio") options.ready = false;
        h.advance(BURST_MS);
        expect(h.played).toEqual([["marimba", "finished"]]);
      } finally {
        setChimeInterestSource(null);
      }
    },
  );

  test.each(["motif", "muted", "focus"])(
    "OS fallback stays silent for %s suppression",
    (policy) => {
      const current = structuredClone(document);
      if (policy === "motif") current.chimes!.motifs.finished = false;
      setChimeInterestSource({
        interestOf: () => (policy === "muted" ? "muted" : "watching"),
        anyFocused: () => policy === "focus",
      });
      try {
        expect(
          harness({ ready: false, document: current }).announce(change({})),
        ).toMatchObject({ chimed: false, silent: true });
      } finally {
        setChimeInterestSource(null);
      }
    },
  );

  test("an unknown sender cannot borrow a known terminal's profile or master timbre", () => {
    const h = harness();
    const result = h.announce(
      change({ kind: "message", terminalId: "term_f", agent: null }),
    );
    expect(result.message).toBe("For you · sender unknown");
    expect(h.played).toEqual([["marimba", "for_you"]]);
  });

  test("successful device writes follow another tab and failed writes share one fallback", () => {
    const previous = Object.getOwnPropertyDescriptor(
      globalThis,
      "localStorage",
    );
    const values = new Map<string, string>();
    let fail = false;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => {
          if (fail) throw new Error("storage unavailable");
          values.set(key, value);
        },
      },
    });
    try {
      setChimeDevice({ on: true, volume: 0.5 });
      worldLocalStorage.setItem(
        "chimeDevice",
        JSON.stringify({ on: false, volume: 0.3 }),
      );
      expect(chimeDevice().on).toBe(false);
      expect(announceChange(change({})).silent).toBe(true);
      fail = true;
      setChimeDevice({ on: true, volume: 0.7 });
      expect(chimeDevice()).toEqual({ on: true, volume: 0.7 });
    } finally {
      fail = false;
      setChimeDevice({ on: true, volume: 0.6 });
      resetChimeBursts();
      if (previous) Object.defineProperty(globalThis, "localStorage", previous);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });
  test("names the sender and plays its timbre", () => {
    const h = harness();
    expect(
      h.announce(change({ kind: "blocked", terminalId: "term_d" })),
    ).toEqual({
      message: "Designer · needs you",
      reasons: ["Designer · needs you"],
      chimed: true,
      silent: true,
      interested: true,
    });
    expect(h.played).toEqual([["glass", "needs_you"]]);
  });

  test("a change without a pane is crew and says the sender is unknown", () => {
    const h = harness();
    const result = h.announce(
      change({
        kind: "message",
        terminalId: null,
        agent: null,
        detail: "Review ready",
      }),
    );
    expect(result.message).toBe("For you · sender unknown: Review ready");
    expect(h.played).toEqual([["marimba", "for_you"]]);
  });

  test("a burst plays one chime and escalates once at the window's end", () => {
    const h = harness();
    h.announce(change({ kind: "completed" }));
    h.advance(500);
    h.announce(
      change({ kind: "message", terminalId: null, agent: null, detail: "hi" }),
    );
    h.advance(500);
    // The Town master needing you outranks everything.
    const last = h.announce(change({ kind: "blocked", terminalId: "term_f" }));
    expect(last.message).toBe("3 changes");
    expect(last.reasons).toEqual([
      "claude · finished",
      "For you · sender unknown: hi",
      "FirstMate · needs you",
    ]);
    expect(h.played).toEqual([["marimba", "finished"]]);
    h.advance(BURST_MS);
    expect(h.played).toEqual([
      ["marimba", "finished"],
      ["bell", "needs_you"],
    ]);
    // A new window starts fresh.
    expect(h.announce(change({})).message).toBe("claude · finished");
    expect(h.played).toHaveLength(3);
  });

  test("a lower-priority change in a burst plays nothing more", () => {
    const h = harness();
    h.announce(change({ kind: "blocked" }));
    h.announce(change({ kind: "completed" }));
    h.advance(BURST_MS);
    expect(h.played).toEqual([["marimba", "needs_you"]]);
  });

  test("the OS stays quiet only when World plays the sound or the device is off", () => {
    expect(harness({ ready: false }).announce(change({}))).toMatchObject({
      chimed: false,
      silent: false,
    });
    const off = harness({ on: false });
    expect(off.announce(change({}))).toMatchObject({
      chimed: false,
      silent: true,
    });
    expect(off.played).toEqual([]);
  });

  test("a muted agent stays quiet, and focus quiets the others", () => {
    const h = harness();
    setChimeInterestSource({
      interestOf: (_, terminalId) =>
        terminalId === "term_d" ? "muted" : "watching",
      anyFocused: () => true,
    });
    try {
      // Interest turns the change away entirely: no toast or notification
      // either (store/notifications.ts reads `interested`).
      expect(
        h.announce(change({ kind: "blocked", terminalId: "term_d" })),
      ).toMatchObject({ chimed: false, interested: false });
      h.advance(BURST_MS);
      expect(
        h.announce(change({ kind: "blocked", terminalId: "term_x" })),
      ).toMatchObject({ chimed: false, interested: false });
      h.advance(BURST_MS);
      expect(h.played).toEqual([]);
      // The Town master's needs-you breaks Focus.
      expect(
        h.announce(change({ kind: "blocked", terminalId: "term_f" })),
      ).toMatchObject({ chimed: true, interested: true });
      expect(h.played).toEqual([["bell", "needs_you"]]);
    } finally {
      setChimeInterestSource(null);
    }
  });
});

describe("Focus session (#1131)", () => {
  test("a focus session holds the chime and a queued escalation", () => {
    let held = true;
    const h = harness({ held: () => held });
    const first = h.announce(change({}));
    expect(first.chimed).toBe(false);
    expect(h.played).toEqual([]);
    held = false;
    h.advance(BURST_MS);
    h.announce(change({}));
    h.advance(200);
    h.announce(change({ kind: "blocked" }));
    held = true;
    h.advance(BURST_MS);
    // The first chime plays once focus ends; the escalation queued before
    // a new session started is held.
    expect(h.played).toEqual([["marimba", "finished"]]);
  });

  test("the end plays the for-you motif once in the Town master's timbre", () => {
    const played: [Timbre, Motif, number][] = [];
    const deps = (on: boolean, ready: boolean) => ({
      document: () => document,
      device: () => ({ on, volume: 0.4 }),
      ready: () => ready,
      play: (timbre: Timbre, motif: Motif, volume: number) => {
        played.push([timbre, motif, volume]);
        return true;
      },
    });
    expect(playFocusEnd(deps(true, true))).toBe(true);
    expect(playFocusEnd(deps(false, true))).toBe(false);
    expect(playFocusEnd(deps(true, false))).toBe(false);
    expect(played).toEqual([
      [DEFAULT_CHIMES.timbres.town_master, "for_you", 0.4],
    ]);
  });
});

test("Sounds off makes every OS notification on the page silent", () => {
  expect(osNotificationSilent(false, { on: false })).toBe(true);
  expect(osNotificationSilent(true, { on: false })).toBe(true);
  // Sounds on: silent only when World plays the chime itself.
  expect(osNotificationSilent(true, { on: true })).toBe(true);
  expect(osNotificationSilent(false, { on: true })).toBe(false);
});
