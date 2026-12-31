import { afterAll, expect, test } from "bun:test";
import { Window } from "happy-dom";
import type { ReactNode } from "react";

// History and popstate are global, and the hook installs a module-level
// popstate listener; keep this DOM out of the shared test runner.
if (process.env.ROAMGATE_SYSTEM_BACK_DOM_TEST !== "1") {
  test("system Back regressions in an isolated runtime", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, ROAMGATE_SYSTEM_BACK_DOM_TEST: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${stdout}\n${stderr}`);
    expect(code).toBe(0);
  }, 15_000);
} else {
  await registerDomTests();
}

async function registerDomTests() {
  const browser = new Window({ url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    Element: browser.Element,
    Node: browser.Node,
    Event: browser.Event,
    CustomEvent: browser.CustomEvent,
    localStorage: browser.localStorage,
    sessionStorage: browser.sessionStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  }))
    Object.defineProperty(globalThis, key, {
      value,
      writable: true,
      configurable: true,
    });
  afterAll(() => browser.happyDOM.abort());

  const { act, createElement, Fragment, StrictMode } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { initializeLayoutPreferences, updateLayoutPreferences } = await import(
    "./layoutPreferences"
  );
  // Model only standard history operations. Traversals complete on an event,
  // never a wall-clock sleep (happy-dom does not implement session history).
  let entries: { state: object | null; url: string }[] = [
    { state: null, url: "/" },
  ];
  let index = 0;
  const traversals: (() => void)[] = [];
  const history = {
    get state() {
      return entries[index]!.state;
    },
    get length() {
      return entries.length;
    },
    pushState(state: object | null, _unused: string, url?: string) {
      entries = entries.slice(0, index + 1);
      entries.push({ state, url: url ?? entries[index]!.url });
      index++;
    },
    replaceState(state: object | null, _unused: string, url?: string) {
      entries[index] = { state, url: url ?? entries[index]!.url };
    },
    back() {
      move(-1);
    },
    forward() {
      move(1);
    },
    go(delta: number) {
      move(delta);
    },
  };
  function move(delta: number) {
    traversals.push(() => {
      const next = index + delta;
      if (next < 0 || next >= entries.length) return;
      index = next;
      browser.dispatchEvent(
        new browser.PopStateEvent("popstate", { state: history.state }),
      );
    });
  }
  Object.defineProperty(browser, "history", { value: history });
  // The Navigation API lists only the origin's own entries; about:blank
  // stands for another origin's page.
  Object.defineProperty(browser, "navigation", {
    value: {
      get currentEntry() {
        let first = index;
        while (
          first > 0 &&
          !String(entries[first - 1]!.url).startsWith("about:")
        )
          first--;
        return { index: index - first };
      },
    },
  });
  // Simulate a refresh starting on a guard, before the module is imported.
  history.pushState(null, "", "/a");
  history.pushState(null, "", "/b");
  history.pushState({ herdrBack: true }, "");
  const { isBackPending, pushRoute, useSystemBack } = await import(
    "./systemBack"
  );

  type Name =
    "sheet" | "more" | "composer" | "files" | "window" | "inner" | "drag";
  const levels = {
    sheet: "popup",
    more: "popup",
    composer: "panel",
    files: "panel",
    // An agent window and its inner view: layers on a desktop too (#1636).
    window: "screen",
    inner: "panel",
    drag: "held",
  } as const;
  // Popups stack above a desktop layer by default; Composer asks to.
  const desktopLayers: Partial<Record<Name, true | "stacked">> = {
    window: true,
    inner: true,
    composer: "stacked",
  };
  let open = new Set<Name>();
  let closed: Name[] = [];
  const container = document.createElement("div");
  document.body.append(container);
  let root = createRoot(container);

  // Composer is a child of the sheet so React runs its effects first when
  // both activate in one commit; stacking must not depend on that order.
  function Layer({ name, children }: { name: Name; children?: ReactNode }) {
    useSystemBack(
      open.has(name),
      () => {
        closed.push(name);
        show([...open].filter((candidate) => candidate !== name));
      },
      levels[name],
      desktopLayers[name] ? { desktop: desktopLayers[name] } : {},
    );
    return createElement(Fragment, null, children);
  }
  function render() {
    root.render(
      createElement(
        StrictMode,
        null,
        createElement(
          Layer,
          { name: "sheet" },
          createElement(Layer, { name: "composer" }),
        ),
        createElement(Layer, { name: "files" }),
        createElement(Layer, { name: "more" }),
        createElement(Layer, { name: "window" }),
        createElement(Layer, { name: "inner" }),
        createElement(Layer, { name: "drag" }),
      ),
    );
  }
  function show(names: Name[]) {
    open = new Set(names);
    render();
  }
  const flushTasks = async () => {
    // Each traversal can schedule a React commit and one guard reconcile.
    for (let turn = 0; turn < 8; turn++) {
      await act(async () => {
        await Promise.resolve();
        for (const complete of traversals.splice(0)) complete();
      });
      if (!traversals.length) {
        await Promise.resolve();
        if (!traversals.length) return;
      }
    }
    throw new Error("history traversal loop");
  };
  async function set(names: Name[]) {
    await act(async () => show(names));
    await flushTasks();
  }
  async function userBack() {
    browser.history.back();
    await flushTasks();
  }
  const guarded = () =>
    typeof browser.history.state === "object" &&
    browser.history.state !== null &&
    "herdrBack" in browser.history.state;
  const at = () => entries[index]!.url;
  // Every case starts on /b, reached from /a, with nothing open.
  async function start() {
    await set([]);
    browser.history.pushState(null, "", "/a");
    browser.history.pushState(null, "", "/b");
    closed = [];
  }

  initializeLayoutPreferences();
  updateLayoutPreferences({ mode: "mobile" });

  test("refresh on an empty guard returns to its base without a duplicate Back stop", async () => {
    await flushTasks();
    expect([at(), guarded()]).toEqual(["/b", false]);
    await userBack();
    expect(at()).toBe("/a");
  });

  test("a route chosen from a closing layer survives its guard's removal", async () => {
    await start();
    await set(["more"]);
    expect(guarded()).toBe(true);
    // Closing the menu starts the guard's Back; the chosen route is pushed
    // before that traversal lands, as an asynchronous command does.
    await act(async () => show([]));
    await act(async () => {
      await Promise.resolve();
      pushRoute({}, new URL("http://localhost/c"));
    });
    await flushTasks();
    expect([String(at()), guarded()]).toEqual(["http://localhost/c", false]);
    await userBack();
    expect(at()).toBe("/b");
  });

  test("a guard removal that never lands stops holding routes back", async () => {
    await start();
    await set(["more"]);
    // Capture the give-up timer instead of waiting out its second.
    const realSetTimeout = globalThis.setTimeout;
    const giveUp: (() => void)[] = [];
    globalThis.setTimeout = ((handler: () => void, ms?: number) => {
      if (ms !== 1_000) return realSetTimeout(handler, ms);
      giveUp.push(handler);
      return 0;
    }) as unknown as typeof setTimeout;
    try {
      await act(async () => show([]));
      await act(async () => Promise.resolve());
    } finally {
      globalThis.setTimeout = realSetTimeout;
    }
    expect(isBackPending()).toBe(true);
    // The traversal is lost: no popstate ever arrives.
    traversals.splice(0);
    pushRoute({}, new URL("http://localhost/d"));
    expect(giveUp).toHaveLength(1);
    await act(async () => giveUp[0]());
    expect(isBackPending()).toBe(false);
    expect(String(at())).toBe("http://localhost/d");
  });

  test("a guard removal that lands late is not the user's Back", async () => {
    await start();
    // A place open in Town at its second level: two layers, two guards.
    await set(["files", "more"]);
    const realSetTimeout = globalThis.setTimeout;
    const giveUp: (() => void)[] = [];
    globalThis.setTimeout = ((handler: () => void, ms?: number) => {
      if (ms !== 1_000) return realSetTimeout(handler, ms);
      giveUp.push(handler);
      return 0;
    }) as unknown as typeof setTimeout;
    try {
      // The second level folds on screen; its guard's Back is slow to land.
      await act(async () => show(["files"]));
      await act(async () => Promise.resolve());
    } finally {
      globalThis.setTimeout = realSetTimeout;
    }
    expect([isBackPending(), traversals.length]).toEqual([true, 1]);
    const late = traversals.splice(0);
    await act(async () => giveUp[0]!());
    expect(isBackPending()).toBe(false);
    // The second level opens again before that traversal lands.
    await set(["files", "more"]);
    for (const land of late) await act(async () => land());
    await flushTasks();
    expect([closed, [...open].sort(), guarded()]).toEqual([
      [],
      ["files", "more"],
      true,
    ]);
    await userBack();
    expect(closed).toEqual(["more"]);
    await userBack();
    expect(closed).toEqual(["more", "files"]);
    await userBack();
    expect(at()).toBe("/a");
  });

  test("one Back leaves the page after layers close together", async () => {
    await start();
    await set(["files", "composer"]);
    expect(guarded()).toBe(true);
    await set([]);
    expect([at(), guarded()]).toEqual(["/b", false]);
    await userBack();
    expect(at()).toBe("/a");
  });

  test("Back closes one layer at a time, mixed with on-screen closes", async () => {
    await start();
    await set(["composer"]);
    await set(["composer", "sheet"]);
    await userBack();
    expect(closed).toEqual(["sheet"]);
    expect([open.has("composer"), guarded()]).toEqual([true, true]);
    await set([]);
    expect([at(), guarded()]).toEqual(["/b", false]);
    await userBack();
    expect(at()).toBe("/a");
  });

  test("Back pushes no entry, so a browser cannot skip the page on the next Back", async () => {
    // Browsers skip entries a page pushes without a user gesture; each layer's
    // guard is pushed when it opens, never while handling Back.
    await start();
    await set(["composer"]);
    await set(["composer", "sheet"]);
    const pushState = history.pushState;
    let pushes = 0;
    history.pushState = (...args: Parameters<typeof pushState>) => {
      pushes++;
      pushState(...args);
    };
    await userBack();
    expect(closed).toEqual(["sheet"]);
    await userBack();
    expect(closed).toEqual(["sheet", "composer"]);
    expect([at(), guarded()]).toEqual(["/b", false]);
    history.pushState = pushState;
    expect(pushes).toBe(0);
    await userBack();
    expect(at()).toBe("/a");
  });

  test("Tabs and More replacement shares one Back guard above the current view", async () => {
    await start();
    await set(["files", "sheet"]);
    const guardState = browser.history.state;
    const guardLength = browser.history.length;
    await set(["files", "more"]);
    expect(browser.history.state).toBe(guardState);
    expect(browser.history.length).toBe(guardLength);
    await set(["files", "sheet"]);
    expect(browser.history.state).toBe(guardState);
    await userBack();
    expect(closed).toEqual(["sheet"]);
    expect([...open]).toEqual(["files"]);
    await userBack();
    expect(closed).toEqual(["sheet", "files"]);
    expect([at(), guarded()]).toEqual(["/b", false]);
    await userBack();
    expect(at()).toBe("/a");
  });

  test("the higher level closes first when layers register together", async () => {
    await start();
    await set(["sheet", "composer"]);
    await act(async () => updateLayoutPreferences({ mode: "desktop" }));
    await flushTasks();
    expect(guarded()).toBe(false);
    await act(async () => updateLayoutPreferences({ mode: "mobile" }));
    await flushTasks();
    await userBack();
    expect(closed).toEqual(["sheet"]);
    expect(open.has("composer")).toBe(true);
    await set([]);
  });

  test("Back ends what is held before a popup that opened after it", async () => {
    await start();
    await set(["drag"]);
    await set(["drag", "sheet"]);
    await userBack();
    expect(closed).toEqual(["drag"]);
    await userBack();
    expect(closed).toEqual(["drag", "sheet"]);
    await userBack();
    expect(at()).toBe("/a");
  });

  test("a layer opened while a Back is pending keeps its entry", async () => {
    await start();
    await set(["sheet"]);
    await act(async () => show([]));
    expect(traversals).toHaveLength(1);
    await act(async () => show(["files"]));
    await flushTasks();
    expect([open.has("files"), guarded(), at()]).toEqual([true, true, "/b"]);
    await userBack();
    expect(closed).toEqual(["files"]);
    await userBack();
    expect(at()).toBe("/a");
  });

  test("Forward at the end still lets one Back leave the empty guard", async () => {
    await start();
    await set(["composer"]);
    await set([]);
    const length = history.length;
    history.forward();
    await flushTasks();
    expect([at(), guarded(), history.length]).toEqual(["/b", true, length]);
    await userBack();
    expect(at()).toBe("/a");
  });

  test("Forward crosses every empty layer guard at the end, and one Back leaves", async () => {
    await start();
    await set(["composer", "sheet"]);
    await set([]);
    const length = history.length;
    history.forward();
    await flushTasks();
    expect([at(), history.length]).toEqual(["/b", length]);
    expect(history.state).toMatchObject({ herdrBack: 2 });
    await userBack();
    expect(at()).toBe("/a");
  });

  test("Forward crosses every empty layer guard to a later entry", async () => {
    await start();
    await set(["composer", "sheet"]);
    history.pushState({ later: true }, "", "/c");
    await set([]);
    await userBack();
    expect([at(), guarded()]).toEqual(["/b", false]);
    history.forward();
    await flushTasks();
    expect(at()).toBe("/c");
    await userBack();
    expect([at(), guarded()]).toEqual(["/b", false]);
    await userBack();
    expect(at()).toBe("/a");
  });

  test("Forward and Back cross an empty guard without trapping later entries", async () => {
    await start();
    await set(["composer"]);
    // A later same-document entry can remain beyond the obsolete guard.
    history.pushState({ later: true }, "", "/c");
    await set([]);
    await userBack();
    expect([at(), guarded()]).toEqual(["/b", false]);
    expect(entries[entries.length - 1]).toEqual({
      state: { later: true },
      url: "/c",
    });
    history.forward();
    await flushTasks();
    expect(at()).toBe("/c");
    await userBack();
    expect([at(), guarded()]).toEqual(["/b", false]);
    await userBack();
    expect(at()).toBe("/a");
  });

  test("pagehide does not traverse during document departure", async () => {
    await start();
    await set(["composer"]);
    browser.dispatchEvent(new browser.Event("pagehide"));
    await act(async () => root.unmount());
    await flushTasks();
    expect(guarded()).toBe(true);
    browser.dispatchEvent(new browser.Event("pageshow"));
    await flushTasks();
    expect(guarded()).toBe(false);
    root = createRoot(container);
  });

  test("World unmount preserves history; desktop remount removes its unused guard", async () => {
    await start();
    await set(["composer"]);
    await act(async () => root.unmount());
    await flushTasks();
    expect([guarded(), at()]).toEqual([true, "/b"]);
    root = createRoot(container);
    await act(async () => updateLayoutPreferences({ mode: "desktop" }));
    await set(["composer"]);
    expect(guarded()).toBe(false);
    await userBack();
    expect(at()).toBe("/a");
    await act(async () => updateLayoutPreferences({ mode: "mobile" }));
    await set([]);
  });

  test("desktop Back steps an agent window's inner view to Chat, then closes it", async () => {
    await start();
    await act(async () => updateLayoutPreferences({ mode: "desktop" }));
    // A phone-only layer stays out of the browser's Back on a desktop.
    await set(["window", "files"]);
    await set(["window", "files", "inner"]);
    expect(history.state).toMatchObject({ herdrBack: 2 });
    await userBack();
    expect(closed).toEqual(["inner"]);
    expect([open.has("window"), guarded()]).toEqual([true, true]);
    await userBack();
    expect(closed).toEqual(["inner", "window"]);
    expect([at(), guarded()]).toEqual(["/b", false]);
    await userBack();
    expect(at()).toBe("/a");
    expect(closed).toEqual(["inner", "window"]);
    await act(async () => updateLayoutPreferences({ mode: "mobile" }));
    await set([]);
  });

  test("desktop Back closes a menu or Composer above an agent window first", async () => {
    await start();
    await act(async () => updateLayoutPreferences({ mode: "desktop" }));
    // Without an agent window, a desktop menu and Composer leave Back alone.
    await set(["more", "composer"]);
    expect(guarded()).toBe(false);
    await set(["window", "inner", "composer", "more"]);
    expect(history.state).toMatchObject({ herdrBack: 4 });
    await userBack();
    expect(closed).toEqual(["more"]);
    expect(open.has("window")).toBe(true);
    await userBack();
    expect(closed).toEqual(["more", "composer"]);
    await userBack();
    expect(closed).toEqual(["more", "composer", "inner"]);
    await userBack();
    expect(closed).toEqual(["more", "composer", "inner", "window"]);
    expect([at(), guarded()]).toEqual(["/b", false]);
    // A menu opened on Chat closes before the window, and once the window
    // has closed it leaves Back to the page again.
    await set(["window", "more"]);
    await userBack();
    expect(closed.slice(4)).toEqual(["more"]);
    expect(open.has("window")).toBe(true);
    await set(["more"]);
    expect([at(), guarded()]).toEqual(["/b", false]);
    await act(async () => updateLayoutPreferences({ mode: "mobile" }));
    await set([]);
  });

  // Chrome, at its 50-entry cap, prunes entries pushed without a gesture
  // first, so a guard's depth can count entries that are gone.
  test("removing guards whose entries the browser pruned stays on World", async () => {
    await start();
    const base = { herdrBackBase: "pruned" };
    entries = [
      { state: null, url: "about:blank" },
      { state: base, url: "/w" },
      { state: { ...base, herdrBack: 2 }, url: "/w" },
    ];
    index = 2;
    browser.dispatchEvent(new browser.Event("pageshow"));
    await flushTasks();
    expect([at(), guarded()]).toEqual(["/w", false]);
    expect(index).toBe(1);
    // Nothing of World's left below: the guard becomes the page's entry.
    entries = [
      { state: null, url: "about:blank" },
      { state: { ...base, herdrBack: 2 }, url: "/w" },
    ];
    index = 1;
    browser.dispatchEvent(new browser.Event("pageshow"));
    await flushTasks();
    expect([at(), guarded(), index]).toEqual(["/w", false, 1]);
    // Layers opened there still guard it, and Back closes them on World.
    await set(["more"]);
    expect(guarded()).toBe(true);
    await userBack();
    expect([closed, at(), guarded()]).toEqual([["more"], "/w", false]);
  });
}
