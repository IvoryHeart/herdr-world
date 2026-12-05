import { expect, mock, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { startChimeHeartbeat } from "./chimeHost";
import { CHIME_DEVICE_CHANGED_EVENT } from "./chimeCenter";
import {
  CHIME_AUDIO_STATE_EVENT,
  installChimeUnlock,
  playChime,
  resetChimePlayer,
} from "./player";

test.each(["playing", "muted"])(
  "first worker installation receives %s policy without reloading",
  async (mode) => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
    const page = new EventTarget();
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: page,
    });
    const container = Object.assign(new EventTarget(), {
      controller: null as ServiceWorker | null,
    });
    const listeners: Record<string, (event: any) => void> = {};
    const shown = mock(async () => {});
    const sent: { mode: string }[] = [];
    const worker = {
      postMessage: (data: { mode: string }) => {
        sent.push(data);
        listeners.message({ data, source: { id: "first-page" } });
      },
    } as unknown as ServiceWorker;
    const claim = mock(async () => {
      container.controller = worker;
      container.dispatchEvent(new Event("controllerchange"));
    });
    runInNewContext(
      await readFile(
        new URL("../../public/task-notifications-sw.js", import.meta.url),
        "utf8",
      ),
      {
        self: {
          addEventListener: (type: string, callback: (event: any) => void) => {
            listeners[type] = callback;
          },
          clients: { claim },
          registration: { showNotification: shown },
        },
      },
    );
    let on = mode === "playing";
    let ready = mode === "playing";
    const stop = startChimeHeartbeat(
      container,
      () => ({ on, volume: 0.5 }),
      () => ready,
    );
    const push = async () => {
      let pending: Promise<void> | undefined;
      listeners.push({
        data: { json: () => ({ title: "Review ready" }) },
        waitUntil: (value: Promise<void>) => {
          pending = value;
        },
      });
      await pending;
      return (shown.mock.calls.slice(-1)[0] as unknown[])[1];
    };
    try {
      expect(container.controller).toBeNull();
      expect(sent).toEqual([]);
      let activated: Promise<void> | undefined;
      listeners.activate({
        waitUntil: (value: Promise<void>) => {
          activated = value;
        },
      });
      await activated;
      expect(claim).toHaveBeenCalledTimes(1);
      expect(sent[sent.length - 1]?.mode).toBe(mode);
      expect(await push()).toMatchObject({ silent: true });
      on = true;
      ready = false;
      page.dispatchEvent(new Event("storage"));
      expect(sent[sent.length - 1]?.mode).toBe("fallback");
      expect(await push()).toMatchObject({ silent: false });
      ready = true;
      page.dispatchEvent(new Event(CHIME_AUDIO_STATE_EVENT));
      expect(await push()).toMatchObject({ silent: true });
      on = false;
      page.dispatchEvent(new Event(CHIME_DEVICE_CHANGED_EVENT));
      expect(sent[sent.length - 1]?.mode).toBe("muted");
      expect(await push()).toMatchObject({ silent: true });
    } finally {
      stop();
      const count = sent.length;
      page.dispatchEvent(new Event("storage"));
      container.dispatchEvent(new Event("controllerchange"));
      expect(sent).toHaveLength(count);
      if (previous) Object.defineProperty(globalThis, "window", previous);
      else Reflect.deleteProperty(globalThis, "window");
    }
  },
);

test("audio unlock and a refused chime immediately refresh the worker policy", async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  class FakeAudioContext extends EventTarget {
    state = "suspended";
    allow = true;
    async resume() {
      if (!this.allow) throw new Error("NotAllowedError");
      this.state = "running";
    }
    async suspend() {
      this.state = "suspended";
    }
  }
  const audio = new FakeAudioContext();
  const page = Object.assign(new EventTarget(), {
    AudioContext: class {
      constructor() {
        return audio;
      }
    },
    // Create the audio at once instead of when the page is idle.
    requestIdleCallback: (run: () => void) => run(),
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: page,
  });
  const policies: string[] = [];
  const container = Object.assign(new EventTarget(), {
    controller: {
      postMessage: (data: { mode: string }) => policies.push(data.mode),
    } as unknown as ServiceWorker,
  });
  const stop = startChimeHeartbeat(container, () => ({
    on: true,
    volume: 0.5,
  }));
  const changed = () =>
    new Promise<void>((resolve) =>
      page.addEventListener(CHIME_AUDIO_STATE_EVENT, () => resolve(), {
        once: true,
      }),
    );
  resetChimePlayer();
  try {
    expect(policies[policies.length - 1]).toBe("fallback");
    installChimeUnlock();
    let next = changed();
    page.dispatchEvent(new Event("pointerdown"));
    await next;
    expect(policies[policies.length - 1]).toBe("playing");
    // Released between chimes, World can still play: push stays silent.
    expect(audio.state).toBe("suspended");
    expect(policies[policies.length - 1]).toBe("playing");
    audio.allow = false;
    next = changed();
    expect(playChime("bell", "needs_you", 0.5)).toBe(true);
    await next;
    expect(policies[policies.length - 1]).toBe("fallback");
  } finally {
    resetChimePlayer();
    stop();
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("a paused or disconnected page leaves the push its sound", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: new EventTarget(),
  });
  const policies: string[] = [];
  const container = Object.assign(new EventTarget(), {
    controller: {
      postMessage: (data: { mode: string }) => policies.push(data.mode),
    } as unknown as ServiceWorker,
  });
  let listening = true;
  const changed = new Set<() => void>();
  const notify = () => {
    for (const listener of changed) listener();
  };
  const stop = startChimeHeartbeat(
    container,
    () => ({ on: true, volume: 0.5 }),
    () => true,
    {
      now: () => listening,
      subscribe: (listener) => {
        changed.add(listener);
        return () => changed.delete(listener);
      },
    },
  );
  try {
    expect(policies).toEqual(["playing"]);
    // Unrelated store changes don't beat.
    notify();
    expect(policies).toEqual(["playing"]);
    listening = false;
    notify();
    expect(policies).toEqual(["playing", "fallback"]);
    listening = true;
    notify();
    expect(policies).toEqual(["playing", "fallback", "playing"]);
  } finally {
    stop();
    expect(changed.size).toBe(0);
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("Sounds off keeps push silent with no fresh page, across worker restarts", async () => {
  const source = await readFile(
    new URL("../../public/task-notifications-sw.js", import.meta.url),
    "utf8",
  );
  // The browser's Cache Storage, shared by every start of the worker.
  const stored = new Map<string, Map<string, unknown>>();
  const caches = {
    open: async (name: string) => {
      const cache = stored.get(name) ?? new Map<string, unknown>();
      stored.set(name, cache);
      return {
        put: async (url: string, value: unknown) => void cache.set(url, value),
        delete: async (url: string) => cache.delete(url),
        match: async (url: string) => cache.get(url),
      };
    },
  };
  const start = () => {
    const listeners: Record<string, (event: any) => void> = {};
    const shown = mock(async () => {});
    runInNewContext(source, {
      self: {
        Response,
        addEventListener: (type: string, callback: (event: any) => void) => {
          listeners[type] = callback;
        },
        caches,
        registration: { showNotification: shown },
      },
    });
    const post = async (mode: string, until: number) => {
      let remembered: Promise<void> | undefined;
      listeners.message({
        source: { id: "page" },
        data: { type: "herdr-world:chime-policy", mode, until },
        waitUntil: (value: Promise<void>) => {
          remembered = value;
        },
      });
      await remembered;
    };
    const push = async () => {
      let pending: Promise<void> | undefined;
      listeners.push({
        data: { json: () => ({ title: "Review ready" }) },
        waitUntil: (value: Promise<void>) => {
          pending = value;
        },
      });
      await pending;
      return (shown.mock.calls.slice(-1)[0] as unknown[])[1];
    };
    return { post, push };
  };
  let worker = start();
  // No page has said anything yet: the OS sound stands in for chimes.
  expect(await worker.push()).toMatchObject({ silent: false });
  // A muted page whose heartbeat has lapsed (closed or throttled tab).
  await worker.post("muted", Date.now() - 1);
  expect(await worker.push()).toMatchObject({ silent: true });
  // The browser stops and restarts the worker.
  worker = start();
  expect(await worker.push()).toMatchObject({ silent: true });
  // Sounds back on: a lapsed fallback page leaves push its sound again.
  await worker.post("fallback", Date.now() - 1);
  expect(await worker.push()).toMatchObject({ silent: false });
  worker = start();
  expect(await worker.push()).toMatchObject({ silent: false });
});

test("a Sounds-off message during the worker's first storage read wins over the stale read", async () => {
  const source = await readFile(
    new URL("../../public/task-notifications-sw.js", import.meta.url),
    "utf8",
  );
  const stored = new Map<string, unknown>();
  // Hold the first read, as a slow Cache Storage does on worker startup.
  let releaseRead: (() => void) | undefined;
  let readStarted: () => void = () => {};
  const firstReadHeld = new Promise<void>((resolve) => {
    readStarted = resolve;
  });
  let reads = 0;
  const caches = {
    open: async () => ({
      put: async (url: string, value: unknown) => void stored.set(url, value),
      delete: async (url: string) => stored.delete(url),
      match: async (url: string) => {
        const value = stored.get(url);
        if (reads++ === 0)
          await new Promise<void>((resolve) => {
            releaseRead = resolve;
            readStarted();
          });
        return value;
      },
    }),
  };
  const listeners: Record<string, (event: any) => void> = {};
  const shown = mock(async () => {});
  runInNewContext(source, {
    self: {
      Response,
      addEventListener: (type: string, callback: (event: any) => void) => {
        listeners[type] = callback;
      },
      caches,
      registration: { showNotification: shown },
    },
  });
  const push = () => {
    let pending: Promise<void> | undefined;
    listeners.push({
      data: { json: () => ({ title: "Review ready" }) },
      waitUntil: (value: Promise<void>) => {
        pending = value;
      },
    });
    return pending as Promise<void>;
  };
  // A push starts reading the empty store and is held there.
  const first = push();
  await firstReadHeld;
  // A page turns Sounds off; its heartbeat has already lapsed.
  let remembered: Promise<void> | undefined;
  listeners.message({
    source: { id: "page" },
    data: {
      type: "herdr-world:chime-policy",
      mode: "muted",
      until: Date.now() - 1,
    },
    waitUntil: (value: Promise<void>) => {
      remembered = value;
    },
  });
  await remembered;
  expect(stored.size).toBe(1);
  // The stale read finishes empty after the newer Sounds off.
  releaseRead?.();
  await first;
  await push();
  const silent = shown.mock.calls.map(
    (call) => ((call as unknown[])[1] as { silent: boolean }).silent,
  );
  expect(silent).toEqual([true, true]);
});
