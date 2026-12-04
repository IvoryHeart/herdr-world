import {
  createTownRenderer,
  injectTownRenderer,
} from "./town/townRendererPort";
import { worldSourcesStore } from "./worldSources";
import { shipyardStore } from "./shipyard/shipyardStore";
import { WorldApartmentsStore } from "./places/apartments/apartmentsStore";
import { afterEach, expect, test } from "bun:test";
import { injectClock } from "../clock";
import {
  afterTownStartup,
  beginTownStartup,
  releaseTownStartup,
  townStartupDrawn,
} from "./townStartup";

let restore = () => {};
afterEach(() => {
  releaseTownStartup();
  restore();
});
test("reads remain immediate outside a cold Town load", () => {
  let calls = 0;
  afterTownStartup(() => calls++);
  expect(calls).toBe(1);
});
test("Town's native draw releases readers only after its paint frame and task", () => {
  let paint: FrameRequestCallback | undefined,
    task: (() => void) | undefined,
    calls = 0;
  restore = injectClock({
    requestAnimationFrame: (fn) => {
      paint = fn;
      return 1;
    },
    cancelAnimationFrame: () => {
      paint = undefined;
    },
    setTimeout: (fn) => {
      task = fn;
      return 2;
    },
    clearTimeout: () => {
      task = undefined;
    },
  });
  beginTownStartup();
  afterTownStartup(() => calls++);
  townStartupDrawn();
  townStartupDrawn();
  expect(calls).toBe(0);
  paint!(0);
  expect(calls).toBe(0);
  task!();
  expect(calls).toBe(1);
  afterTownStartup(() => calls++);
  expect(calls).toBe(2);
});
test("unmounted consumers cannot start after navigation or renderer failure releases the gate", () => {
  beginTownStartup();
  const reads: string[] = [];
  const cancel = afterTownStartup(() => reads.push("cancelled"));
  afterTownStartup(() => reads.push("live"));
  cancel();
  releaseTownStartup();
  expect(reads).toEqual(["live"]);
  releaseTownStartup();
  expect(reads).toEqual(["live"]);
});

test("cancelled Sources, Shipyard and Apartments subscriptions make no cold read", () => {
  beginTownStartup();
  let reads = 0;
  worldSourcesStore.useFetch(async () => {
    reads++;
    return Response.json({});
  });
  shipyardStore.useFetch(async () => {
    reads++;
    return Response.json({});
  });
  const apartments = new WorldApartmentsStore({
    call: async () => {
      reads++;
      return {};
    },
    onControl: () => () => {},
    onStatus: () => () => {},
  });
  const sources = worldSourcesStore.subscribe(() => {}),
    ships = shipyardStore.subscribe(() => {});
  apartments.start();
  expect(reads).toBe(0);
  sources();
  ships();
  apartments.stop();
  releaseTownStartup();
  expect(reads).toBe(0);
  shipyardStore.useFetch(null);
  worldSourcesStore.useFetch((input, init) => fetch(input, init));
});

test("renderer failure releases reads; an abandoned renderer cannot release its successor", async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {},
  });
  const undo = injectTownRenderer(async () => {
    throw new Error("synthetic renderer failure");
  });
  try {
    beginTownStartup();
    let reads = 0;
    afterTownStartup(() => reads++);
    const aborted = new AbortController();
    aborted.abort();
    await expect(
      createTownRenderer({} as HTMLElement, () => {}, aborted.signal),
    ).rejects.toThrow("synthetic renderer failure");
    expect(reads).toBe(0);
    await expect(
      createTownRenderer({} as HTMLElement, () => {}),
    ).rejects.toThrow("synthetic renderer failure");
    expect(reads).toBe(1);
  } finally {
    undo();
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
