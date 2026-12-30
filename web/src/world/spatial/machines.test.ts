import { expect, test } from "bun:test";
import { townWarehouseFixtureSnapshot } from "../places/warehouse/fixture";
import {
  type Machine,
  machineAlert,
  type MachineOutcome,
  MACHINE_PAUSE_MS,
  MachineTrips,
  machineWords,
  pullRequestChecker,
} from "./machines";

/*
 * A robot's trip is news: one for each finished run, one shared by runs that
 * finish while it is out, and none for a run World already had (first load,
 * reconnect, a stale host), without a handler, or under reduced motion.
 */

const WAY = { ms: 5000, stop: 0.25 };
const TRIP = WAY.ms * 2 + MACHINE_PAUSE_MS;

const tick = (more: Partial<Machine> = {}): Machine => ({
  id: "tick",
  generation: 1,
  live: true,
  name: "atlas tick",
  room: "a",
  state: "waiting",
  handler: "agent",
  everyMs: 300_000,
  nextAt: 300_000,
  runs: 0,
  lastRun: null,
  ...more,
});
const ran = (runs: number, outcome: MachineOutcome = "ok", more = {}) =>
  tick({ runs, lastRun: { at: 0, outcome, text: "" }, ...more });

function setup(first: Machine = tick(), still = false) {
  const trips = new MachineTrips();
  const see = (machine: Machine, now: number, calm = still) =>
    trips.update([machine], () => WAY, now, calm);
  see(first, 0);
  return { trips, see, at: (now: number) => trips.poses()("tick", now) };
}

test("one finished run is one trip: out with the cup, back without it", () => {
  const { trips, see, at } = setup();
  expect(at(0)).toMatchObject({ share: 0, heading: "still", cup: null });
  expect(see(ran(1), 1000)).toBe(true);
  expect(at(1000 + WAY.ms / 2)).toMatchObject({
    share: 0.5,
    heading: "out",
    carrying: { outcome: "ok", count: 1 },
    cup: null,
  });
  expect(at(1000 + WAY.ms)).toMatchObject({
    share: 1,
    carrying: null,
    cup: { outcome: "ok", count: 1 },
  });
  expect(at(1000 + WAY.ms + MACHINE_PAUSE_MS + WAY.ms / 2)).toMatchObject({
    share: 0.5,
    heading: "back",
  });
  expect(trips.nextChange(1000)).toBe(1000 + TRIP);
  // The same facts again, during the trip and after it: no second trip.
  expect(see(ran(1), 3000)).toBe(false);
  see(ran(1), 1000 + TRIP);
  expect(see(ran(1), 90_000)).toBe(false);
  expect(at(90_000)).toMatchObject({
    share: 0,
    heading: "still",
    cup: { outcome: "ok", count: 1 },
  });
  expect(trips.nextChange(90_000)).toBeNull();
});

test("runs that finish while it is out share its next trip, a finding kept", () => {
  const { see, at } = setup();
  see(ran(1), 0);
  see(ran(2, "found"), 1000);
  see(ran(4), 2000);
  // Still on its first trip.
  expect(at(2500).carrying).toEqual({ outcome: "ok", count: 1 });
  see(ran(4), TRIP);
  expect(at(TRIP + 100)).toMatchObject({
    heading: "out",
    carrying: { outcome: "found", count: 3 },
  });
  see(ran(4), TRIP * 2);
  expect(see(ran(4), TRIP * 3)).toBe(false);
});

test("no run is replayed: first load, reconnect, stale host, a fresh count", () => {
  for (const [before, after] of [
    [ran(7), ran(7)],
    [ran(7), ran(8, "ok", { generation: 2 })],
    [ran(7), ran(8, "ok", { live: false })],
    [ran(7, "ok", { live: false }), ran(9)],
    [ran(7), ran(1)],
  ] as const) {
    const { trips, see, at } = setup(before);
    see(after, 1000);
    expect(trips.nextChange(1000)).toBeNull();
    expect(at(2000)).toMatchObject({ share: 0, carrying: null, cup: null });
  }
});

test("a host that goes stale mid-trip ends it, and its return is no news", () => {
  const { trips, see, at } = setup();
  see(ran(1), 0);
  see(ran(1, "ok", { live: false }), 1000);
  see(ran(2), 2000);
  expect(trips.nextChange(2000)).toBeNull();
  expect(at(2500).share).toBe(0);
  // From here on runs are news again.
  see(ran(3), 3000);
  expect(at(3500).heading).toBe("out");
});

test("a robot with no handler, or no way to it, stays home", () => {
  const { trips, see, at } = setup(tick({ handler: null }));
  see(ran(1, "ok", { handler: null }), 0);
  expect(trips.nextChange(0)).toBeNull();
  expect(at(1000)).toMatchObject({ share: 0, cup: null });
  const lost = new MachineTrips();
  lost.update([tick()], () => null, 0, false);
  lost.update([ran(1)], () => null, 10, false);
  expect(lost.nextChange(10)).toBeNull();
  // A handler found later gets the next run, not the ones it missed.
  see(ran(1), 2000);
  expect(trips.nextChange(2000)).toBeNull();
  see(ran(2), 3000);
  expect(at(3500).carrying).toEqual({ outcome: "ok", count: 1 });
});

test("a failed run stops on the way and stays until the next one", () => {
  const { see, at } = setup();
  const failed = ran(1, "failed", { state: "failed" });
  see(failed, 0);
  const arrive = WAY.ms * WAY.stop;
  expect(at(arrive / 2)).toMatchObject({ heading: "out", stopped: false });
  expect(at(arrive)).toMatchObject({
    share: WAY.stop,
    heading: "still",
    stopped: true,
    carrying: null,
    cup: null,
  });
  see(failed, arrive);
  expect(at(60_000)).toMatchObject({ share: WAY.stop, stopped: true });
  // Late now, with no new run: it has not moved.
  see(ran(1, "failed", { state: "late" }), 60_000);
  expect(at(61_000)).toMatchObject({ share: WAY.stop, stopped: true });
  // The next good run goes on from there, and it comes home.
  see(ran(2), 70_000);
  expect(at(70_000)).toMatchObject({ share: WAY.stop, stopped: false });
  see(ran(2), 90_000);
  expect(at(90_000)).toMatchObject({ share: 0, stopped: false });
});

test("a tick first seen failed stands where it stopped, without a drive", () => {
  const { trips, at } = setup(ran(3, "failed", { state: "failed" }));
  expect(trips.nextChange(0)).toBeNull();
  expect(at(0)).toMatchObject({ share: WAY.stop, stopped: true });
});

test("reduced motion moves nothing: the cup is simply there", () => {
  const { trips, see, at } = setup(tick(), true);
  see(ran(3, "found"), 1000);
  expect(trips.nextChange(1000)).toBeNull();
  expect(at(1000)).toMatchObject({
    share: 0,
    heading: "still",
    carrying: null,
    cup: { outcome: "found", count: 3 },
  });
  see(ran(4, "failed", { state: "failed" }), 2000);
  expect(at(2000)).toMatchObject({ share: WAY.stop, stopped: true, cup: null });
});

test("turning reduced motion on mid-trip delivers at once", () => {
  const { see, at } = setup();
  see(ran(1), 0);
  see(ran(1), 1000, true);
  expect(at(1000)).toMatchObject({
    share: 0,
    heading: "still",
    cup: { outcome: "ok", count: 1 },
  });
});

test("its words: late is World's state, and only trouble is an alert", () => {
  const now = 10 * 60_000;
  const late = tick({ state: "late", nextAt: 6 * 60_000 });
  expect(machineAlert(late, now)).toBe("Late 4 min");
  expect(machineAlert(tick({ state: "late", nextAt: null }), now)).toBe("Late");
  // Overdue by the clock, but World has not said so: no view decides it.
  expect(machineAlert(tick({ nextAt: 0 }), now)).toBeNull();
  expect(machineWords(tick({ state: "failed" }), now)).toBe("Failed");
  expect(machineWords(tick(), now)).toBe("Every 5 min");
  expect(machineWords(tick({ everyMs: 7_200_000 }), now)).toBe("Every 2 h");
});

test("a checker says World's check result, and unknown when World does", () => {
  const of = (checks: "pass" | "fail" | "pending" | "none", unknown = false) =>
    pullRequestChecker({ key: "pr", checks, unknown });
  expect(of("fail")).toEqual({
    item: "pr",
    result: "fail",
    words: "Checks failed",
  });
  expect(of("pass")?.words).toBe("Checks passed");
  expect(of("pending")?.words).toBe("Checks pending");
  expect(of("fail", true)?.result).toBe("unknown");
  expect(of("none")).toBeNull();
});

test("every sample pull request's robot says what its card's list of checks says", () => {
  const { items } = townWarehouseFixtureSnapshot("pile", 1_800_000_000_000);
  let compared = 0;
  for (const item of items) {
    const list = item.pr?.checks;
    if (!list?.length || !item.checks) continue;
    const worst = (["fail", "pending", "pass"] as const).find((state) =>
      list.some((check) => check.state === state),
    );
    expect([item.key, item.checks]).toEqual([item.key, worst!]);
    compared++;
  }
  expect(compared).toBeGreaterThan(5);
});
