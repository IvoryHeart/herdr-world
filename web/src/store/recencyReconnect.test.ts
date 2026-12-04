import { afterAll, beforeAll, expect, test } from "bun:test";
import { bridge } from "../api";
import { RECONNECT_DELAY_MAX_MS } from "../bridgeHeartbeat";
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
  await clock.advance(RECONNECT_DELAY_MAX_MS);
  await clock.flushTimeouts();
  await ready;
  await observed;
}

test("after reconnect and a service restart Spaces shows World's published activity and order", async () => {
  world.host("alpha").activity.set("p-alpha-a", 9000);
  await store.refresh();
  expect(time()).toBe(9000);
  expect(order()[0]).toBe("p-alpha-a");
  // The service owns each session's maximum; a browser that saw 9000 keeps
  // no copy, so it shows exactly what a fresh browser is given.
  for (const [generation, published] of [
    [7, 1000],
    [9, 12000],
    [1, undefined],
  ] as const) {
    if (published === undefined)
      world.host("alpha").activity.delete("p-alpha-a");
    else world.host("alpha").activity.set("p-alpha-a", published);
    await reconnect(generation);
    expect(time()).toBe(published);
  }
});
