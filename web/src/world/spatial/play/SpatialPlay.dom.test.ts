import { expect, test } from "bun:test";

/*
 * Find then act without the mouse (openspec world-view): N, A, a digit and
 * Enter through the real keys, card and asks store, in an isolated React
 * DOM over a view that only records what it was asked.
 */
if (process.env.SPATIAL_PLAY_DOM !== "1") {
  test("the card and its keys in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../../testing/reactDomPreload.ts", import.meta.url)
          .pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, SPATIAL_PLAY_DOM: "1" },
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const [out, err, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${out}\n${err}`);
    expect(code).toBe(0);
  }, 30_000);
} else {
  const browser = globalThis.window as unknown as typeof globalThis;
  for (const [key, value] of Object.entries({
    HTMLElement: browser.HTMLElement,
    HTMLButtonElement: browser.HTMLButtonElement,
    HTMLInputElement: browser.HTMLInputElement,
    KeyboardEvent: browser.KeyboardEvent,
    MouseEvent: browser.MouseEvent,
    DOMParser: browser.DOMParser,
    NodeFilter: browser.NodeFilter,
    location: browser.location,
    getComputedStyle: browser.getComputedStyle.bind(browser),
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { afterEach, beforeEach, describe } = await import("bun:test");
  const { act, createElement: h } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { bridge } = await import("../../../api");
  const { publishNeedsYouForFixture } = await import("../../useWorldNeedsYou");
  const { publishedNeedsYou } = await import("../../testing/needsYouFixture");
  const { playNumbers } = await import("./playNumbers");
  const { resetHintsForTest } = await import("./playHints");
  const { spatialSelection } = await import("./selection");
  const { closeTopLayer } = await import("../../../layerStack");
  const { initializeLayoutPreferences } = await import(
    "../../../layoutPreferences"
  );
  const { default: SpatialPlay } = await import("./SpatialPlay");
  const { TownChooser } = await import("../move/TownChooser");
  type PlayPorts = import("./playPorts").PlayPorts;
  type Ask = import("../../worldAsks").WorldAsk;
  type Leaf = import("../../worldObject").WorldLeafObject;

  const NAMES = ["atlas", "beacon", "comet"];
  const leaf = (id: string, generation = 1) =>
    ({
      id,
      kind: "agent",
      nativeId: `w1:${id}`,
      connectionId: "local",
      generation,
      label: id,
      agentName: id,
      status: "idle",
      stale: false,
      actionable: true,
      terminalId: `terminal-${id}`,
      pane: { pane_id: `w1:${id}` },
      stateLabels: {},
    }) as unknown as Leaf;
  const world = (leaves: Leaf[]) =>
    ({
      hosts: [],
      leaves,
      nodeById: new Map(leaves.map((one) => [one.id, one])),
    }) as unknown as PlayPorts["world"];
  const office = (leaves: Leaf[]) =>
    ({
      rooms: [],
      deskRoster: [],
      paneRoster: [],
      roster: leaves.map((one) => ({
        agent: {
          key: one.id,
          nodeId: one.id,
          currentPaneRef: {
            connectionId: one.connectionId,
            generation: one.generation,
          },
          deskKey: `desk-${one.id}`,
          roomKey: "room",
          displayLabel: one.id,
          semanticStatus: one.status,
          stateLabels: {},
          stale: false,
          canOpenInSpaces: true,
        },
      })),
    }) as unknown as PlayPorts["office"];

  let revision = 0;
  let asks: Ask[] = [];
  let sent: { id: string; answer: string }[] = [];
  let calls: string[] = [];
  let leaves: Leaf[] = [];
  let windowsOpen = false;
  let host: HTMLElement;
  let root: ReturnType<typeof createRoot>;
  const publish = () =>
    publishNeedsYouForFixture(
      publishedNeedsYou({
        asks: asks.map(({ id }) => [
          id,
          1,
          leaves.find((one) => id === `q-${one.id}`),
        ]),
      }),
    );
  const ports = (): PlayPorts => ({
    view: "town",
    map: ".map",
    world: world(leaves),
    office: office(leaves),
    windowsOpen,
    spots: () =>
      leaves.map((one, index) => ({
        ref: {
          kind: "agent",
          key: one.id,
          connectionId: one.connectionId,
          generation: one.generation,
        },
        label: one.id,
        x: index * 100,
        y: 0,
      })),
    goTo: ({ key }) => void calls.push(`goTo ${key}`),
    islands: () => ["Home"],
    goIsland: (index) => {
      calls.push(`island ${index}`);
      return index < 3;
    },
    goPlace: (id) => {
      calls.push(id);
      return null;
    },
    stage: (id) => {
      calls.push(id);
      return null;
    },
    openChat: (key) => void calls.push(`chat ${key}`),
    openTerminal: (id) => void calls.push(`terminal ${id}`),
    openRoom: () => {},
    openPlace: () => {},
    placeName: (key) => key,
    move: (key) => void calls.push(`move ${key}`),
    team: (key) => void calls.push(`team ${key}`),
    details: (key) => void calls.push(`details ${key}`),
    newAgent: (key) => void calls.push(`new ${key}`),
    newAgentWhy: () => null,
    toast: () => {},
  });
  const draw = () =>
    act(async () => {
      publish();
      root.render(
        h("div", { className: "map" }, [
          h(SpatialPlay, { key: "play", ports: ports() }),
          h("input", { key: "field", className: "elsewhere" }),
          h("button", { key: "other", className: "other" }, "Other"),
        ]),
      );
    });
  const press = (key: string, own: KeyboardEventInit = {}, on?: Element) =>
    act(async () => {
      (on ?? document.body).dispatchEvent(
        new KeyboardEvent("keydown", {
          key,
          code: /^\d$/.test(key)
            ? `Digit${key}`
            : /^[a-z]$/.test(key)
              ? `Key${key.toUpperCase()}`
              : key,
          bubbles: true,
          cancelable: true,
          ...own,
        }),
      );
    });
  const card = () => host.querySelector(".play-card");
  const button = (action: string) =>
    host.querySelector<HTMLButtonElement>(`[data-action="${action}"]`)!;

  beforeEach(async () => {
    leaves = NAMES.map((name) => leaf(name));
    asks = NAMES.map(
      (name) =>
        ({
          id: `q-${name}`,
          at: 1,
          actor: { label: name, verified: true },
          question: `Ship ${name}?`,
          options: ["Ship", "Wait"],
          owner_only: true,
        }) as unknown as Ask,
    );
    sent = [];
    calls = [];
    // The page's one asks store takes only newer revisions.
    revision += 1;
    bridge.call = (async (method: string, params: Record<string, string>) => {
      if (method === "world.ask.answer") {
        sent.push({ id: params.id!, answer: params.answer! });
        asks = asks.filter(({ id }) => id !== params.id);
        revision += 1;
        publish();
      }
      return method.startsWith("world.ask") ? { revision, asks } : null;
    }) as unknown as typeof bridge.call;
    playNumbers.resetForTest();
    resetHintsForTest();
    spatialSelection.set([]);
    host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    await draw();
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    publishNeedsYouForFixture(null);
  });

  describe("find and act without the mouse", () => {
    test("N, A, a digit and Enter clear three questions", async () => {
      for (const name of NAMES) {
        await press("n");
        expect(card()?.getAttribute("aria-label")).toStartWith(name);
        await press("a");
        await press("1");
        await press("Enter");
        await draw();
      }
      expect(sent).toEqual(
        NAMES.map((name) => ({ id: `q-${name}`, answer: "Ship" })),
      );
      await press("n");
      expect(host.querySelector(".play-said")?.textContent).toBe(
        "Nothing needs you",
      );
    });
    test("Enter with nothing chosen sends nothing, and digits recall no number", async () => {
      playNumbers.assign(2, {
        kind: "agent",
        key: "comet",
        connectionId: "local",
        generation: 1,
      });
      await press("n");
      await press("a");
      await press("Enter");
      expect(sent).toEqual([]);
      await press("2");
      expect(card()?.getAttribute("aria-label")).toStartWith("atlas");
      expect(
        host.querySelector('[role="radio"][aria-checked="true"]')?.textContent,
      ).toContain("Wait");
      // Moving on drops the mark: Enter then answers nobody.
      await press("n");
      await press("a");
      await press("Enter");
      expect(sent).toEqual([]);
    });
    test("Escape takes one step back at a time", async () => {
      await press("n");
      await press("a");
      expect(host.querySelector('[role="radiogroup"]')).not.toBeNull();
      await press("Escape");
      expect(host.querySelector('[role="radiogroup"]')).toBeNull();
      expect(card()?.getAttribute("aria-label")).toStartWith("atlas");
      await press("Escape");
      expect(card()?.getAttribute("aria-label")).toBe("Find");
    });
    test("Escape closes what opened over the selection first, and keeps it", async () => {
      await press("n");
      const over = document.body.appendChild(document.createElement("div"));
      const chooser = createRoot(over);
      let closed = 0;
      await act(async () =>
        chooser.render(
          h(TownChooser, {
            title: "Move atlas",
            detail: "",
            entries: [],
            onClose: () => (closed += 1),
          }),
        ),
      );
      await press("Escape");
      expect(closed).toBe(1);
      expect(card()?.getAttribute("aria-label")).toStartWith("atlas");
      await act(async () => chooser.unmount());
      over.remove();
      await press("Escape");
      expect(card()?.getAttribute("aria-label")).toBe("Find");
    });
    test("a button pressed last never takes the answer's Enter", async () => {
      const other = host.querySelector<HTMLButtonElement>(".other")!;
      let pressed = 0;
      other.addEventListener("click", () => (pressed += 1));
      other.focus();
      const enter = () => press("Enter", {}, document.activeElement!);
      await press("n", {}, other);
      expect(document.activeElement).toBe(card());
      await press("a", {}, document.activeElement!);
      await press("1", {}, document.activeElement!);
      await enter();
      expect(sent).toEqual([{ id: "q-atlas", answer: "Ship" }]);
      // Its own Enter is still a press on it, with nothing found by key.
      other.focus();
      await enter();
      expect([calls.includes("chat atlas"), pressed]).toEqual([false, 0]);
    });
    test("typing in a field is never a key of the map", async () => {
      const field = host.querySelector(".elsewhere")!;
      await press("n", {}, field);
      expect(card()?.getAttribute("aria-label")).toBe("Find");
    });
  });

  describe("your numbers", () => {
    test("3 is the third island, then what you gave it, then empty", async () => {
      await press("3");
      expect(calls).toEqual(["island 2"]);
      await press("n");
      await press("#", { code: "Digit3", shiftKey: true });
      await press("n");
      expect(card()?.getAttribute("aria-label")).toStartWith("beacon");
      calls = [];
      await press("3");
      expect(card()?.getAttribute("aria-label")).toStartWith("atlas");
      expect(calls).toEqual([]);
      await press("3");
      expect(calls).toEqual(["goTo atlas"]);
      // Another run took its address: the number is empty.
      leaves = [leaf("atlas", 2), leaf("beacon"), leaf("comet")];
      await draw();
      expect(card()?.getAttribute("aria-label")).toBe("Find");
      await press("3");
      expect(card()?.getAttribute("aria-label")).toBe("Find");
      expect(host.querySelector(".play-said")?.textContent).toStartWith(
        "3 is empty",
      );
    });
  });

  describe("the card", () => {
    test("names itself, its actions, their keys and why one can't run", async () => {
      await press("n");
      expect(
        host
          .querySelector('.play-card-grid[role="group"]')
          ?.getAttribute("aria-label"),
      ).toBe("What to do with atlas");
      const done = button("done");
      expect(done.getAttribute("aria-disabled")).toBe("true");
      expect(
        document.getElementById(done.getAttribute("aria-describedby")!)
          ?.textContent,
      ).toBe("Nothing to review yet");
      expect(button("terminal").getAttribute("aria-keyshortcuts")).toBe("T");
      await press("e");
      expect(host.querySelector(".play-said")?.textContent).toBe(
        "Mark done: Nothing to review yet",
      );
      await press("t");
      await press("Enter");
      expect(calls.slice(-2)).toEqual(["terminal atlas", "chat atlas"]);
    });
    test("a pressed button teaches its key three times, a key never", async () => {
      await press("n");
      const seen = [];
      for (let i = 0; i < 4; i += 1) {
        await act(async () => {
          button("terminal").dispatchEvent(
            new MouseEvent("click", { bubbles: true, detail: 1 }),
          );
        });
        seen.push(host.querySelector(".play-card-hint")?.textContent ?? null);
      }
      expect(seen).toEqual([
        "Next time: T Terminal",
        "Next time: T Terminal",
        "Next time: T Terminal",
        null,
      ]);
    });
    test("on a phone, an open window lets go of the selection and takes no Back step", async () => {
      const width = window.innerWidth;
      const resize = (to: number) =>
        act(async () => {
          Object.defineProperty(window, "innerWidth", {
            value: to,
            configurable: true,
            writable: true,
          });
          window.dispatchEvent(new browser.Event("resize"));
        });
      initializeLayoutPreferences();
      try {
        await resize(390);
        spatialSelection.set([ports().spots()[0]!.ref]);
        await draw();
        expect(card()?.classList.contains("is-phone")).toBe(true);
        // Back lets go of it, one step.
        await act(async () => void closeTopLayer());
        expect(spatialSelection.get()).toHaveLength(0);
        // Its chat opens over the map: only the window is left for Back.
        spatialSelection.set([ports().spots()[0]!.ref]);
        await draw();
        windowsOpen = true;
        await draw();
        expect(spatialSelection.get()).toHaveLength(0);
        expect(closeTopLayer()).toBe(false);
      } finally {
        windowsOpen = false;
        await resize(width);
      }
    });
    test("the bin waits for Enter, and Escape keeps the agent", async () => {
      await press("n");
      await press("Delete");
      expect(
        host.querySelector('[role="alertdialog"]')?.getAttribute("aria-label"),
      ).toBe("Put atlas in the bin?");
      await press("Escape");
      expect(host.querySelector('[role="alertdialog"]')).toBeNull();
      // Coming back to it later asks again.
      await press("Delete");
      await press("n");
      await press("N", { code: "KeyN", shiftKey: true });
      expect(host.querySelector('[role="alertdialog"]')).toBeNull();
    });
  });
}
