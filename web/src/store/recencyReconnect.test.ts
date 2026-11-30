import { afterAll, beforeAll, expect, test } from "bun:test";
import { bridge } from "../api";
import { sortAgentPanes } from "../agentOrder";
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
const world = new SimulatedWorld([hostFixture("alpha", 7)]);
const time = () =>
  store.get().panes.find((pane) => pane.pane_id === "p-alpha-a")
    ?.last_activity_at;
const order = () =>
  sortAgentPanes(
    store.get().panes.filter((pane) => pane.agent_status === "idle"),
    [],
    "attention",
  ).map((pane) => pane.pane_id);
let restore = () => {};
const restoreWorld = servePublishedWorld();
beforeAll(async () => {
  clock.install();
  restore = installSimulatedBrowser(world, page);
  store.init();
  await storeReaches(() => store.get().panes.length > 0, "initial owner loads");
});
afterAll(() => {
  bridge.disconnect("recency reconnect test complete");
  clock.uninstall();
  restore();
  restoreWorld();
});

async function reconnect(generation: number) {
  const observed = relisted("alpha");
  world.host("alpha").generation = generation;
  world.restart({ world_shared_acquisition: true });
  const ready = storeReaches(
    () =>
      store.get().status === "connected" &&
      store.get().serverRuntimeGeneration === generation &&
      store.get().panes.length > 0,
    "the restarted service admits its owner",
  );
  await clock.advance(2000);
  await clock.flushTimeouts();
  await ready;
  await observed;
}

test("the exact session keeps its maximum and ordering across reconnect and service counter reset", async () => {
  world.host("alpha").activity.set("p-alpha-a", 9000);
  await store.refresh();
  expect(time()).toBe(9000);
  world.host("alpha").activity.set("p-alpha-a", 1000);
  await reconnect(7);
  expect(time()).toBe(9000);
  world.host("alpha").activity.set("p-alpha-a", 12000);
  await store.refresh();
  expect(time()).toBe(12000);
  for (const unavailable of [false, true]) {
    await reconnect(9);
    if (unavailable) world.host("alpha").activity.delete("p-alpha-a");
    else world.host("alpha").activity.set("p-alpha-a", 100);
    await reconnect(1);
    expect(time()).toBe(12000);
    expect(order()[0]).toBe("p-alpha-a");
  }
});
