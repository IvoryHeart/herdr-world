/**
 * Agent recency in Spaces comes with World's published host (OWO 10.1): the
 * service reads each host's agents with their activity once for every view.
 */
import { afterAll, beforeAll, expect, test } from "bun:test";
import { bridge } from "../api";
import { store } from "../store";
import {
  installSimulatedBrowser,
  ManualClock,
  SimulatedDocument,
  SimulatedWorld,
} from "./testing/simulatedWorld";
import { hostFixture } from "./testing/syntheticHosts";
import { relisted, storeReaches } from "./testing/storeSignals";
import { servePublishedWorld } from "./testing/worldService";

const clock = new ManualClock(),
  page = new SimulatedDocument();
const world = new SimulatedWorld([
  hostFixture("alpha", 7),
  hostFixture("beta", 3),
]);
let restore = () => {};
const restoreWorld = servePublishedWorld();
const time = (owner: string, pane = "a") =>
  store
    .getConnection(owner)
    .panes.find((p) => p.pane_id === `p-${owner}-${pane}`)?.last_activity_at;

beforeAll(async () => {
  clock.install();
  restore = installSimulatedBrowser(world, page);
  store.init();
  await storeReaches(
    () =>
      store.getConnection("alpha").panes.length > 0 &&
      store.get().bridgeStatus !== null,
    "active owner loads",
  );
  await store.loadConnectionSession("beta");
});
afterAll(() => {
  bridge.disconnect("recency test complete");
  clock.uninstall();
  restore();
  restoreWorld();
});

test("published recency reaches both ready owners without changing focus", async () => {
  const selected = store.get().selectedPaneId;
  world.host("alpha").activity.set("p-alpha-a", 3000);
  world.host("beta").activity.set("p-beta-a", 4000);
  const alpha = relisted("alpha");
  const beta = relisted("beta");
  world.event("alpha", "pane.updated", { pane_id: "p-alpha-a" });
  world.event("beta", "pane.updated", { pane_id: "p-beta-a" });
  await clock.flushTimeouts();
  await alpha;
  await beta;
  expect(time("alpha")).toBe(3000);
  expect(time("beta")).toBe(4000);
  expect(store.get().activeConnectionId).toBe("alpha");
  expect(store.get().selectedPaneId).toBe(selected);
});

test("Spaces shows the activity World publishes and keeps no history of its own", async () => {
  world.host("alpha").activity.set("p-alpha-a", 3500);
  await store.refresh();
  expect(time("alpha")).toBe(3500);
  // World owns each session's maximum (server/src/world/agent-activity-cache.ts);
  // whatever it publishes, an existing browser shows what a fresh one would.
  world.host("alpha").activity.set("p-alpha-a", 100);
  const refreshed = relisted("alpha");
  world.event("alpha", "pane.updated", { pane_id: "p-alpha-a" });
  await clock.flushTimeouts();
  await refreshed;
  expect(time("alpha")).toBe(100);
  // Another agent's recency is its own.
  expect(time("alpha", "b")).toBe(2000);
});
