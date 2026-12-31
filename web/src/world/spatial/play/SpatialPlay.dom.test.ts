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
  const { usePlayAnswer } = await import("./usePlayAnswer");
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
      rooms,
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
  let windowsOpen = 0;
  let choosing = false;
  /** The rooms the view shows. */
  let rooms: object[] = [];
  /** The open building, and what its Escape closes. */
  let inside: PlayPorts["inside"] = null;
  let toasts: string[] = [];
  /** How far the camera moved over the things, in pixels. */
  let scrolled = 0;
  /** Who hears the camera move. */
  const cameraMoved = new Set<() => void>();
  /** How a question's answer ends: at once, or as the test says. */
  let answering: (id: string) => Promise<void> | void = () => {};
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
    choosing,
    inside,
    spots: () =>
      leaves.map((one, index) => ({
        ref: {
          kind: "agent",
          key: one.id,
          connectionId: one.connectionId,
          generation: one.generation,
        },
        label: one.id,
        x: index * 100 - scrolled,
        y: 0,
      })),
    onCamera: (moved) => {
      cameraMoved.add(moved);
      return () => void cameraMoved.delete(moved);
    },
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
    toast: (_kind, text) => void toasts.push(text),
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
    toasts = [];
    scrolled = 0;
    choosing = false;
    answering = () => {};
    // The page's one asks store takes only newer revisions.
    revision += 1;
    bridge.call = (async (method: string, params: Record<string, string>) => {
      if (method === "world.ask.answer") {
        sent.push({ id: params.id!, answer: params.answer! });
        await answering(params.id!);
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
    test("B and full stop never stop at an agent in the bin, and their counts leave it out", async () => {
      const { EMPTY_BIN } = await import("../../../../../shared/bin");
      const { worldBinStore } = await import("../../bin/useWorldBin");
      let held: string[] = [];
      let binRevision = 0;
      const call = bridge.call;
      bridge.call = (async (method: string, params: Record<string, string>) =>
        method === "world.bin.list"
          ? {
              ...EMPTY_BIN,
              epoch: "play",
              revision: (binRevision += 1),
              entries: held.map((id) => ({
                id: `bin-${id}`,
                connection_id: "local",
                connection_generation: 1,
                workspace_id: "w1",
                tab_id: "w1:t1",
                pane_id: `w1:${id}`,
                terminal_id: `terminal-${id}`,
              })),
            }
          : call.call(bridge, method, params)) as unknown as typeof bridge.call;
      const bin = (ids: string[]) => {
        held = ids;
        return act(() => worldBinStore().refresh());
      };
      const count = (queue: string) =>
        host.querySelector(`[data-queue="${queue}"] b`)?.textContent;
      asks = [];
      try {
        for (const [key, queue, status] of [
          ["b", "busy", "working"],
          [".", "quiet", "idle"],
        ] as const) {
          leaves = NAMES.map((name) => ({ ...leaf(name), status }) as Leaf);
          await bin(["beacon"]);
          await draw();
          expect(count(queue)).toBe("2");
          calls = [];
          for (let presses = 0; presses < 3; presses += 1) await press(key);
          expect(calls).toEqual(["goTo atlas", "goTo comet", "goTo atlas"]);
          // Put back, it is a stop again.
          await bin([]);
          await press(key);
          expect(calls.at(-1)).toBe("goTo beacon");
          await act(async () => spatialSelection.set([]));
          // All in the bin: the key says so and moves nothing.
          await bin(NAMES);
          calls = [];
          await press(key);
          expect(calls).toEqual([]);
          expect(card()?.className).toContain("play-finder");
        }
      } finally {
        await bin([]);
        bridge.call = call;
      }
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
    test("an open building selected itself takes no step of its own; an agent selected in it does", async () => {
      const building = { kind: "place" as const, key: "university" };
      spatialSelection.set([building]);
      inside = building;
      await draw();
      expect(card()?.getAttribute("aria-label")).toStartWith("university");
      // The building's own layer takes this Escape, not the selection.
      expect(closeTopLayer()).toBe(false);
      expect(spatialSelection.get()).toEqual([building]);
      // Closed, it is let go of with the same step.
      inside = null;
      await draw();
      expect(spatialSelection.get()).toEqual([]);
      expect(card()?.getAttribute("aria-label")).toBe("Find");
      inside = building;
      await draw();
      await press("n");
      expect(card()?.getAttribute("aria-label")).toStartWith("atlas");
      await press("Escape");
      expect(spatialSelection.get()).toEqual([]);
      // An agent selected in it stays selected when the building closes.
      await press("n");
      inside = null;
      await draw();
      expect(spatialSelection.get()).toHaveLength(1);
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
    test("a key that finds nothing never takes the focus later", async () => {
      const field = host.querySelector<HTMLElement>(".elsewhere")!;
      await press("n");
      for (const [key, own] of [
        ["ArrowLeft", { shiftKey: true }],
        ["0", { code: "Digit0" }],
        ["t", {}],
        ["Enter", {}],
      ] as const) {
        (document.activeElement as HTMLElement).blur();
        await press(key, own);
        field.focus();
        // World updates while the player types.
        leaves = leaves.map((one) => ({ ...one }));
        await draw();
        expect([key, document.activeElement === field]).toEqual([key, true]);
      }
    });
    test("Enter sends after a press on Answer, and on a choice", async () => {
      const click = (element: HTMLElement) =>
        act(async () => {
          element.focus();
          element.dispatchEvent(
            new MouseEvent("click", { bubbles: true, detail: 1 }),
          );
        });
      await press("n");
      await click(button("answer"));
      await press("2", {}, document.activeElement!);
      await press("Enter", {}, document.activeElement!);
      expect(sent).toEqual([{ id: "q-atlas", answer: "Wait" }]);
      await press("n");
      await click(button("answer"));
      await click(host.querySelector<HTMLElement>('[role="radio"]')!);
      await press("Enter", {}, document.activeElement!);
      expect(sent.at(-1)).toEqual({ id: "q-beacon", answer: "Ship" });
    });
    test("a slow answer leaves the next agent's question open, and free to answer", async () => {
      let arrive = () => {};
      answering = (id) =>
        id === "q-atlas"
          ? new Promise<void>((done) => (arrive = done))
          : undefined;
      await press("n");
      await press("a");
      await press("1");
      await press("Enter");
      await press("n");
      await press("a");
      await act(async () => arrive());
      expect(card()?.getAttribute("aria-label")).toStartWith("beacon");
      expect(host.querySelector('[role="radiogroup"]')).not.toBeNull();
      calls = [];
      await press("2");
      await press("Enter");
      expect(calls).toEqual([]);
      expect(sent).toEqual([
        { id: "q-atlas", answer: "Ship" },
        { id: "q-beacon", answer: "Wait" },
      ]);
    });
    test("the next question is answered while the last answer is still on its way", async () => {
      answering = (id) =>
        id === "q-atlas" ? new Promise<void>(() => {}) : undefined;
      for (const name of NAMES.slice(0, 2)) {
        await press("n");
        expect(card()?.getAttribute("aria-label")).toStartWith(name);
        await press("a");
        await press("1");
        await press("Enter");
      }
      expect(sent.map(({ id }) => id)).toEqual(["q-atlas", "q-beacon"]);
    });
    test("a refused answer is shown on its own question only", async () => {
      let refuse = () => {};
      answering = (id) =>
        id === "q-atlas"
          ? new Promise<void>(
              (_, reject) => (refuse = () => reject(new Error("Too late"))),
            )
          : undefined;
      const refused = () =>
        host.querySelector(".play-answer .is-error")?.textContent ?? null;
      await press("n");
      await press("a");
      await press("1");
      await press("Enter");
      await press("n");
      await act(async () => refuse());
      expect(card()?.getAttribute("aria-label")).toStartWith("beacon");
      expect(refused()).toBeNull();
      expect(toasts).toEqual(["Your answer to atlas wasn't taken"]);
      await press("N", { code: "KeyN", shiftKey: true });
      expect(card()?.getAttribute("aria-label")).toStartWith("atlas");
      expect(refused()).toBe("Too late");
    });
    test("two agents that ask the same are answered each on its own", async () => {
      const prompt = {
        question: ["Run it?"],
        request: [],
        options: [{ number: "1", label: "Yes", key: "1" }],
        fingerprint: "same",
      } as unknown as Parameters<typeof usePlayAnswer>[0]["prompt"];
      const answered: string[] = [];
      let arrive = () => {};
      const connection = bridge.connection;
      bridge.connection = ((connectionId: string, generation: number) => ({
        connectionId,
        generation,
        isCurrent: () => true,
        call: async (_method: string, params: { pane_id: string }) => {
          answered.push(params.pane_id);
          if (answered.length === 1)
            await new Promise<void>((done) => (arrive = done));
          return answered.length === 2 && params.pane_id === "w1:beacon"
            ? { status: "refused", message: "It moved on" }
            : { status: "sent", number: "1", label: "Yes" };
        },
      })) as unknown as typeof bridge.connection;
      let answer!: ReturnType<typeof usePlayAnswer>;
      const Probe = ({ of }: { of: Leaf }) => {
        answer = usePlayAnswer({ leaf: of, ask: null, prompt, reread() {} });
        return null;
      };
      const at = document.body.appendChild(document.createElement("div"));
      const probe = createRoot(at);
      const show = (of: Leaf) =>
        act(async () => probe.render(h(Probe, { of })));
      const send = async () => {
        await act(async () => answer.mark(1));
        await act(async () => void answer.send());
      };
      try {
        await show(leaves[0]!);
        await send();
        expect(answer.sending).toBe(true);
        await show(leaves[1]!);
        expect([answer.sending, answer.question?.text]).toEqual([
          false,
          "Run it?",
        ]);
        await send();
        expect(answered).toEqual(["w1:atlas", "w1:beacon"]);
        expect(answer.notice).toBe("It moved on");
        await act(async () => arrive());
        // atlas was answered; beacon still asks, with its own refusal.
        expect([answer.question?.text, answer.notice]).toEqual([
          "Run it?",
          "It moved on",
        ]);
        await show(leaves[0]!);
        expect([answer.question, answer.notice]).toEqual([null, ""]);
      } finally {
        bridge.connection = connection;
        await act(async () => probe.unmount());
        at.remove();
      }
    });
    test("a word cut short by its field going away never becomes the map's keys", async () => {
      const typeInto = async (word: string) => {
        const gone = host.appendChild(document.createElement("input"));
        gone.focus();
        for (const letter of word) await press(letter, {}, gone);
        // Its window closed: a host reconnected.
        gone.remove();
      };
      await press("n");
      calls = [];
      await typeInto("co");
      for (const letter of "met") await press(letter);
      expect(calls).toEqual([]);
      // Left on purpose, by Escape or a press, the next letter is the map's.
      await press("Escape");
      document.body.dispatchEvent(
        new KeyboardEvent("keyup", { key: "Escape", bubbles: true }),
      );
      expect(card()?.getAttribute("aria-label")).toBe("Find");
      await press("n");
      await press("t");
      expect(calls).toContain("terminal beacon");
      calls = [];
      await typeInto("co");
      document.body.dispatchEvent(
        new browser.PointerEvent("pointerdown", { bubbles: true }),
      );
      await press("t");
      expect(calls).toEqual(["terminal beacon"]);
    });
    test("F's letters go away with a second F or a camera that moves, and choose nothing", async () => {
      const labels = () =>
        [...host.querySelectorAll(".play-letter")].map(
          (one) => one.textContent,
        );
      await draw();
      await press("f");
      expect(labels()).toHaveLength(leaves.length);
      expect(labels()).not.toContain("F");
      await press("f");
      expect(labels()).toEqual([]);
      expect(spatialSelection.get()).toEqual([]);
      expect(cameraMoved.size).toBe(0);
      await press("f");
      expect(labels()).toHaveLength(leaves.length);
      await act(async () => {
        for (const moved of cameraMoved) moved();
      });
      expect(labels()).toEqual([]);
      expect(spatialSelection.get()).toEqual([]);
      // They still choose: the letter on a thing selects it.
      await press("f");
      await press(labels()[0]!.toLowerCase());
      expect(labels()).toEqual([]);
      expect(spatialSelection.get()).toHaveLength(1);
    });
    describe("more things than letters", () => {
      const MANY = Array.from({ length: 47 }, (_, index) => `agent-${index}`);
      const shown = () =>
        [...host.querySelectorAll<HTMLElement>(".play-letter")].map((one) => ({
          code: one.textContent!,
          name: one.getAttribute("aria-label")!.split(": ")[1]!,
          left: one.style.left,
        }));
      const twos = () => shown().filter(({ code }) => code.length === 2);
      const picked = () => spatialSelection.get().map(({ key }) => key);
      const said = () => host.querySelector(".play-said")?.textContent;
      const moveCamera = () =>
        act(async () => {
          for (const moved of cameraMoved) moved();
        });
      beforeEach(async () => {
        leaves = MANY.map((name) => leaf(name));
        await draw();
      });

      test("every two-letter code picks its own thing", async () => {
        await press("f");
        const codes = twos();
        expect(shown()).toHaveLength(MANY.length);
        expect(codes.length).toBeGreaterThan(20);
        await press("f");
        for (const { code, name } of codes) {
          await press("f");
          for (const letter of code) await press(letter.toLowerCase());
          expect([code, picked()]).toEqual([code, [name]]);
          expect(shown()).toEqual([]);
        }
      });
      test("the first letter leaves only what it can still mean, itself dimmed", async () => {
        await press("f");
        const { code } = twos()[0]!;
        const meant = twos().filter((one) => one.code[0] === code[0]);
        await press(code[0]!.toLowerCase());
        expect(shown()).toEqual(meant);
        expect(host.querySelectorAll(".play-letter s")).toHaveLength(
          meant.length,
        );
        expect(host.querySelector(".play-letter s")?.textContent).toBe(
          code[0]!,
        );
        expect(picked()).toEqual([]);
      });
      test("a camera that moves between the two letters loses neither, and the letters follow", async () => {
        // The test page has no size of its own to place letters in.
        host.querySelector(".spatial-play")!.getBoundingClientRect = () =>
          ({ left: 0, top: 0, width: 5_000, height: 400 }) as DOMRect;
        await press("f");
        const { code, name, left } = twos().at(-1)!;
        await press(code[0]!.toLowerCase());
        scrolled = 30;
        await moveCamera();
        const now = shown().find((one) => one.code === code)!;
        expect(now.name).toBe(name);
        expect(now.left).not.toBe(left);
        await moveCamera();
        calls = [];
        await press(code[1]!.toLowerCase());
        expect(picked()).toEqual([name]);
        expect(shown()).toEqual([]);
        // The second letter was never a key of the map.
        expect(calls).toEqual([]);
        expect(cameraMoved.size).toBe(0);
      });
      test("typed as the capitals they are drawn as, Shift and all", async () => {
        await press("f");
        const { code, name } = twos().find(({ code }) => code[0] === "N")!;
        for (const letter of code)
          await press(letter, { code: `Key${letter}`, shiftKey: true });
        expect(picked()).toEqual([name]);
        expect(calls).toEqual([]);
      });
      test("one that ended meanwhile says so", async () => {
        await press("f");
        const { code, name } = twos()[0]!;
        await press(code[0]!.toLowerCase());
        leaves = leaves.filter(({ id }) => id !== name);
        await draw();
        await press(code[1]!.toLowerCase());
        expect(picked()).toEqual([]);
        expect(said()).toBe(`Nothing at ${code}: it has ended`);
      });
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
    test("is one row for the building that is open: only what can be done now, every key still answering", async () => {
      const building = { kind: "place" as const, key: "university" };
      spatialSelection.set([building]);
      await draw();
      expect(host.querySelectorAll(".play-card-grid .play-button").length).toBe(
        9,
      );
      inside = building;
      await draw();
      expect(card()?.classList.contains("is-small")).toBe(true);
      expect(card()?.getAttribute("aria-label")).toStartWith("university");
      expect(host.querySelector(".play-card-grid")).toBeNull();
      expect(host.querySelectorAll(".play-card-row .play-button").length).toBe(
        0,
      );
      await press("t");
      expect(host.querySelector(".play-said")?.textContent).toBe(
        "Terminal: For an agent, not a building",
      );
      // An agent selected in it has the whole card.
      await press("n");
      expect(card()?.classList.contains("is-small")).toBe(false);
      expect(host.querySelectorAll(".play-card-grid .play-button").length).toBe(
        9,
      );
      // An open office still offers a new agent and a shell.
      const { connectionId, generation } = leaves[0]!;
      rooms = [
        {
          key: "room",
          displayLabel: "Payments",
          stale: false,
          connectionId,
          generation,
          workspaceRef: { connectionId, generation },
        },
      ];
      const room = {
        kind: "room" as const,
        key: "room",
        connectionId,
        generation,
      };
      spatialSelection.set([room]);
      inside = room;
      await draw();
      expect(card()?.classList.contains("is-small")).toBe(true);
      expect(
        [...host.querySelectorAll(".play-card-row .play-button")].map((one) =>
          one.getAttribute("data-action"),
        ),
      ).toContain("newAgent");
      await act(async () =>
        host
          .querySelector<HTMLButtonElement>(
            '.play-card-row [data-action="newAgent"]',
          )!
          .click(),
      );
      rooms = [];
      expect(calls.at(-1)).toBe("new room");
    });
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
        windowsOpen = 1;
        await draw();
        expect(spatialSelection.get()).toHaveLength(0);
        expect(closeTopLayer()).toBe(false);
        // Chosen in the search under that window, it stays, and Back is still
        // the window's until the map shows again.
        spatialSelection.set([ports().spots()[1]!.ref]);
        await draw();
        expect(card()?.getAttribute("aria-label")).toStartWith("beacon");
        expect(closeTopLayer()).toBe(false);
        windowsOpen = 0;
        await draw();
        await act(async () => void closeTopLayer());
        expect(spatialSelection.get()).toHaveLength(0);
      } finally {
        windowsOpen = 0;
        await resize(width);
      }
    });
    test("it makes way for the Move window, and comes back", async () => {
      await press("n");
      choosing = true;
      await draw();
      expect(card()?.hasAttribute("data-under")).toBe(true);
      choosing = false;
      await draw();
      expect(card()?.hasAttribute("data-under")).toBe(false);
      expect(card()?.getAttribute("aria-label")).toStartWith("atlas");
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
