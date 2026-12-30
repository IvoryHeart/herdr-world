import { expect, test } from "bun:test";

/*
 * The World view's places in a real React DOM (task 6.2): Apartments, the
 * Warehouse and the Shipyard open in place through the view's own hooks
 * (useIslesPlaces, useIslesDelivery), controller and overlay, on the shared
 * place models Town runs its scenarios on. A fake stage stands in for
 * three.js: it records what the controller asks of it and projects the
 * settled frame onto a 1440 × 900 screen, square to the camera, so every
 * control is placed where a reader could press it. The motion and the
 * drawing are covered by islesPlaceController.test.ts and the placement
 * tests (islesApartments, islesWarehouse, islesShipyard).
 */

if (process.env.ISLES_PLACES_DOM !== "1") {
  test("the World view's places in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, ISLES_PLACES_DOM: "1" },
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
    matchMedia: browser.matchMedia.bind(browser),
    HTMLButtonElement: browser.HTMLButtonElement,
    MutationObserver: browser.MutationObserver,
    KeyboardEvent: browser.KeyboardEvent,
    CustomEvent: browser.CustomEvent,
    MouseEvent: browser.MouseEvent,
    PointerEvent: browser.PointerEvent ?? browser.MouseEvent,
    FocusEvent: browser.FocusEvent,
    ResizeObserver: browser.ResizeObserver,
    localStorage: browser.localStorage,
    sessionStorage: browser.sessionStorage,
    getComputedStyle: browser.getComputedStyle.bind(browser),
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { injectClock } = await import("../../clock");
  const { openPlace } = await import("../spatial/openPlace");
  const { IN_PLACE_PHONE } = await import("../spatial/InPlaceChrome");
  const { forgetInputForTest } = await import("../../layerStack");
  const { layoutIslands } = await import("../spatial/islands");
  const { worldSourcesStore } = await import("../worldSources");
  const { withPullRequestBays } = await import(
    "../../../../shared/worldSources"
  );
  const { fixturePullRequest } = await import("../testing/pullRequestFixture");
  const { fixtureApartmentsClient, fixtureBlockResidents } = await import(
    "../testing/apartmentsFixture"
  );
  const { setApartmentsClient } = await import(
    "../places/apartments/useApartments"
  );
  const { SHIPYARD_REPO_KEY, shipyardStore } = await import(
    "../shipyard/shipyardStore"
  );
  const { shipyardFixtureCatalog, shipyardFixtureSnapshot } = await import(
    "../shipyard/shipyardFixture"
  );
  const { worldLocalStorage } = await import("../../browserStorage");
  const { publishMemoryHosts, requestMemoryCatalog, setMemoryClientForTests } =
    await import("../memory/memoryClient");
  const { setArtefactShelfClientForTests } = await import(
    "../memory/artefactShelfClient"
  );
  const { MEMORY_LIMITS } = await import("../../../../shared/memory");
  const { useIslesDelivery } = await import("./useIslesDelivery");
  const { useIslesPlaces } = await import("./useIslesPlaces");
  const {
    IslesInPlaceChrome,
    IslesInPlaceStage,
    phoneBand,
    phoneRail,
    phoneRailTop,
  } = await import("./IslesInPlace");
  type IslesRect = import("./islesPlaceController").IslesRect;
  type IslesStageHandle = import("./islesStage").IslesStageHandle;
  type WorldObject = import("../worldObject").WorldObject;
  type Places = ReturnType<typeof useIslesPlaces>;

  // Frames never run: the motion is the controller test's.
  injectClock({
    monotonic: () => 0,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  });

  const W = 1440;
  const H = 900;
  /**
   * A camera settled square in front of the frame the controller asks for,
   * pitched down by the frame's `pitch` when it has one (the harbour).
   */
  function fakeStage() {
    let frame: IslesRect | null = null;
    const listeners = new Set<() => void>();
    const asked: string[] = [];
    /** The campuses last drawn open. */
    let open = "";
    /** The free area's shifts of the view's centre (islesStage `shiftView`). */
    const shifts: [number, number][] = [];
    /** A view change, as a pan, turn or zoom by the user fires it. */
    const moved = () => {
      for (const listener of listeners) listener();
    };
    const handle = {
      distance: 10,
      flying: false,
      size: { width: W, height: H },
      get view() {
        return frame && { elevation: frame.pitch ?? 0 };
      },
      onView(listener: () => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      setDelivery() {},
      setPlace(drawing: { key: string } | null) {
        asked.push(`draw ${drawing?.key ?? "none"}`);
      },
      movePlace() {},
      // The town stands still here: the motion is the controller test's.
      setCampuses(drawings: readonly { opening: { key: string } }[]) {
        const keys = drawings.map((one) => one.opening.key).join();
        if (keys || open) asked.push(`campus ${keys || "none"}`);
        open = keys;
      },
      makeRoom() {},
      settleGround(ground: { x: number; z: number; w: number; d: number }) {
        const { x, z, w, d } = ground;
        handle.settlePlace({ x, y: 0, z, w, h: d, pitch: 0.98 });
      },
      shiftView(x: number, y: number) {
        shifts.push([x, y]);
      },
      settlePlace(rect: IslesRect | null) {
        frame = rect;
        asked.push(rect ? "settle" : "back");
        for (const listener of listeners) listener();
      },
      project(x: number, y: number, z: number) {
        if (!frame) return { x: 0, y: 0, front: false, metre: 1 };
        const turn = frame.turn ?? 0;
        const pitch = frame.pitch ?? 0;
        const across =
          (x - frame.x) * Math.cos(turn) - (z - frame.z) * Math.sin(turn);
        const toward =
          (x - frame.x) * Math.sin(turn) + (z - frame.z) * Math.cos(turn);
        const up = (y - frame.y) * Math.cos(pitch) - toward * Math.sin(pitch);
        const scale = Math.min(W / (frame.w * 1.2), H / (frame.h * 1.2));
        return {
          x: W / 2 + across * scale,
          y: H / 2 - up * scale,
          front: true,
          metre: scale,
        };
      },
    };
    return {
      handle: handle as unknown as IslesStageHandle,
      asked,
      shifts,
      moved,
      /** What the camera frames now. */
      frame: () => frame,
      /** The screen changes shape (a phone turned). */
      resize(width: number, height: number) {
        handle.size = { width, height };
        moved();
      },
    };
  }

  const layout = layoutIslands([
    {
      key: "local",
      label: "Local",
      local: true,
      rooms: [{ key: "a", desks: 2 }],
    },
  ]);
  const world = {
    spaces: [],
    hosts: [],
    leaves: [],
    nodeById: new Map(),
    coverage: { atWork: {} },
  } as unknown as WorldObject;

  // The Library: one synthetic host, two agents reading one shelf.
  const memoryHost = {
    connection_id: "c1",
    connection_generation: 1,
    label: "Laptop",
    names: { a1: "builder", a2: "reviewer" },
    rooms: { w1: "Project Alpha", w2: "Project Beta" },
  };
  const reading = (agent_id: string) => ({
    agent_id,
    harness: "claude" as const,
    counts: { instructions: 0, rules: 0, memory: 1 },
    files: [
      {
        entry_id: "e1",
        kind: "memory" as const,
        mode: "startup-candidate" as const,
      },
    ],
    missing_source_ids: [],
  });
  setMemoryClientForTests({
    list: async (target: typeof memoryHost) => ({
      ...target,
      observed_at: 0,
      projects: [
        { id: "w1", label: "Project Alpha", path: "/srv/example/alpha" },
        { id: "w2", label: "Project Beta", path: "/srv/example/beta" },
      ],
      agents: [
        {
          id: "a1",
          project_id: "w1",
          harness: "claude",
          path: "/srv/example/alpha",
        },
        {
          id: "a2",
          project_id: "w2",
          harness: "claude",
          path: "/srv/example/beta",
        },
      ],
      sources: [
        {
          id: "s1",
          harnesses: ["claude"],
          kind: "memory",
          scope: "user",
          path: "/srv/example/.claude/CLAUDE.md",
          shape: "file",
          load: "startup-candidate",
          description: "Your memory",
          details: {},
          project_ids: [],
          agent_ids: ["a1", "a2"],
          state: "available",
        },
      ],
      entries: [
        {
          id: "e1",
          source_id: "s1",
          path: "/srv/example/.claude/CLAUDE.md",
          size: 10,
          modified_at: 0,
          age_ms: 0,
          stale: false,
          state: "available",
          load: "startup-candidate",
          harness_loads: { claude: { mode: "startup-candidate" } },
        },
      ],
      unsupported: [],
      readers: [reading("a1"), reading("a2")],
      past_readers: [],
      fixes: [],
      warnings: [],
      truncated: false,
      limits: MEMORY_LIMITS,
    }),
    search: () => Promise.reject(new Error("unused")),
    read: () => Promise.reject(new Error("unused")),
    create: () => Promise.reject(new Error("unused")),
    update: () => Promise.reject(new Error("unused")),
  } as unknown as Parameters<typeof setMemoryClientForTests>[0]);
  setArtefactShelfClientForTests({
    list: async (target) => ({
      connection_id: target.connection_id,
      connection_generation: target.connection_generation,
      observed_at: 0,
      artefacts: [],
      truncated: false,
    }),
    read: () => Promise.reject(new Error("unused")),
  });
  publishMemoryHosts([memoryHost]);
  await requestMemoryCatalog(memoryHost);

  // Apartments: synthetic residents in block mode.
  const NOW = Date.now();
  setApartmentsClient(
    fixtureApartmentsClient(NOW, [], [], {
      residents: fixtureBlockResidents(NOW),
    }),
  );
  // The Warehouse: World publishes what the store read; no service here.
  worldSourcesStore.useFetch(() => new Promise<Response>(() => {}));
  const publish = (items: ReturnType<typeof fixturePullRequest>[]) =>
    act(async () => {
      const now = Date.now();
      worldSourcesStore.publishSettled({
        observedAt: now,
        refreshing: false,
        sources: [
          {
            id: "github" as const,
            label: "GitHub",
            enabled: true,
            state: "connected",
            detail: "Up to date",
            checkedAt: now,
            lastSuccessAt: now,
            itemCount: items.length,
            config: { kind: "github" as const, mergedDays: 7, repos: [] },
          },
        ],
        items: withPullRequestBays(items, now, false),
        links: [],
        actions: [],
      });
    });
  // The Shipyard: its service answers from the testing fixture.
  worldLocalStorage.removeItem(SHIPYARD_REPO_KEY);
  shipyardStore.reset();
  shipyardStore.useFetch(async (input) => {
    const url = new URL(String(input), "http://fixture.invalid");
    const repo = url.searchParams.get("repo");
    const now = Date.now();
    return Response.json(
      repo
        ? shipyardFixtureSnapshot("ready", now, repo)
        : shipyardFixtureCatalog("ready", now),
    );
  });

  /** The World view's places over a fake stage. */
  async function mount() {
    openPlace.set(null);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const stage = fakeStage();
    const got: { places: Places | null; connects: number } = {
      places: null,
      connects: 0,
    };
    function View() {
      const delivery = useIslesDelivery(stage.handle, layout);
      const places = useIslesPlaces(
        stage.handle,
        layout,
        world,
        delivery,
        () => got.connects++,
        Date.now(),
      );
      got.places = places;
      return [
        createElement(IslesInPlaceStage, {
          key: "stage",
          controller: places.controller,
          stage: stage.handle,
        }),
        createElement(IslesInPlaceChrome, {
          key: "chrome",
          controller: places.controller,
        }),
      ];
    }
    await act(async () => root.render(createElement(View)));
    await settle();
    const all = (selector: string) => [
      ...host.querySelectorAll<HTMLElement>(selector),
    ];
    return {
      host,
      stage,
      got,
      places: () => got.places!,
      level: () =>
        host.querySelector<HTMLElement>(".isles-in-place")?.dataset.level ??
        "0",
      place: () =>
        host.querySelector<HTMLElement>(".isles-in-place")?.dataset.place ??
        null,
      control: (id: string) =>
        (all(".isles-in-place-control").find(
          (control) => control.dataset.control === id,
        ) as HTMLButtonElement | undefined) ?? null,
      controls: () =>
        all(".isles-in-place-control").map((c) => c.dataset.control!),
      boxes: () =>
        all(".isles-in-place-control").map((c) => ({
          id: c.dataset.control!,
          left: Number.parseFloat(c.style.left),
          top: Number.parseFloat(c.style.top),
          width: Number.parseFloat(c.style.width),
          height: Number.parseFloat(c.style.height),
        })),
      card: () =>
        host.querySelector<HTMLElement>('.isles-in-place-card[role="dialog"]'),
      path: () => all(".town-in-place-path li").map((step) => step.textContent),
      /** The open place's search field, once it has loaded. */
      search: () =>
        host.querySelector<HTMLInputElement>(
          '.town-in-place-search input[role="combobox"]',
        ),
      /** What the search field lists, by title. */
      found: () =>
        all(".town-in-place-search-found li b").map((b) => b.textContent),
      /** Types `text` into `field` as a person would, replacing its words. */
      async type(field: HTMLInputElement, text: string) {
        const set = Object.getOwnPropertyDescriptor(
          browser.HTMLInputElement.prototype,
          "value",
        )!.set!;
        await act(async () => {
          set.call(field, text);
          field.dispatchEvent(new browser.Event("input", { bubbles: true }));
        });
        await settle();
      },
      /** A step of the location path: "World" closes the place. */
      async step(label: string) {
        const button = all(".town-in-place-path li button").find(
          (step) => step.textContent === label,
        );
        if (!button) throw new Error(`no step ${label}`);
        await act(async () => button.click());
        await settle();
      },
      async press(element: HTMLElement | null) {
        if (!element) throw new Error("nothing to press");
        await act(async () => element.click());
        await settle();
      },
      async unmount() {
        await act(async () => root.unmount());
        host.remove();
      },
    };
  }
  async function settle() {
    for (let turn = 0; turn < 20; turn += 1)
      await act(async () => {
        await Promise.resolve();
      });
  }
  type View = Awaited<ReturnType<typeof mount>>;
  /** Every control stands on the stage where a finger can press it. */
  /** The camera goes back first, then the building stands closed again. */
  function closedAgain(view: View) {
    const { asked } = view.stage;
    const back = asked.lastIndexOf("back");
    expect(back).toBeGreaterThanOrEqual(0);
    const after = asked.slice(back + 1);
    const closed = after.indexOf("campus none");
    expect(closed).toBeGreaterThanOrEqual(0);
    // Nothing is drawn open, nor framed, after it.
    expect(new Set(after.slice(closed + 1))).toEqual(new Set(["draw none"]));
  }

  function onStage(view: View) {
    const boxes = view.boxes();
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
      // At least Town's compact target.
      expect(box.width).toBeGreaterThanOrEqual(24);
      expect(box.height).toBeGreaterThanOrEqual(24);
      expect(box.left).toBeGreaterThanOrEqual(-1e-6);
      expect(box.top).toBeGreaterThanOrEqual(-1e-6);
      expect(box.left + box.width).toBeLessThanOrEqual(W + 1e-6);
      expect(box.top + box.height).toBeLessThanOrEqual(H + 1e-6);
    }
  }

  test("Apartments opens on one floor, a harness's older days open behind its lane, a day's card opens beside it, and World closes it", async () => {
    const view = await mount();
    let opened = false;
    await act(async () => {
      opened = view.places().open("apartments");
    });
    await settle();
    expect(opened).toBe(true);
    expect(view.place()).toBe("apartments");
    expect(view.level()).toBe("1");
    expect(view.path()).toEqual(["World", "Apartments"]);
    expect(view.stage.asked).toContain("campus apartments");
    expect(view.stage.asked).not.toContain("draw apartments");
    onStage(view);
    const plate = view.controls().find((id) => id.startsWith("plate:"));
    expect(plate).toBeDefined();
    await view.press(view.control(plate!));
    expect(view.level()).toBe("2");
    expect(view.path().length).toBe(3);
    onStage(view);
    const day = view.controls().find((id) => id.startsWith("day:"));
    expect(day).toBeDefined();
    await view.press(view.control(day!));
    expect(view.card()).not.toBeNull();
    expect(view.control(day!)!.getAttribute("aria-expanded")).toBe("true");
    await view.step("World");
    expect(view.place()).toBeNull();
    closedAgain(view);
    await view.unmount();
  });

  test("the Library opens in place: its readers in the garden, a reader's card, and its shelves nearer", async () => {
    const view = await mount();
    let opened = false;
    await act(async () => {
      opened = view.places().open("library");
    });
    await settle();
    expect(opened).toBe(true);
    expect(view.place()).toBe("library");
    expect(view.level()).toBe("1");
    expect(view.path()).toEqual(["World", "Library", "Reading garden"]);
    expect(view.stage.asked).toContain("campus library");
    expect(view.stage.asked).not.toContain("draw library");
    onStage(view);
    // The path names the host read in its chooser, as the prototype's,
    // even when it is the only one.
    const chooser = view.host.querySelector<HTMLSelectElement>(
      '.town-in-place-path select[aria-label="Host"]',
    );
    expect([...(chooser?.options ?? [])].map((one) => one.text)).toEqual([
      "Laptop",
    ]);
    // Its search field stands under the path, as every campus's does.
    for (let turn = 0; turn < 50 && !view.search(); turn += 1) await settle();
    expect(view.search()).not.toBeNull();
    expect(
      view.host.querySelectorAll(".town-in-place-chrome .town-in-place-search"),
    ).toHaveLength(1);
    // Every reader the catalog seats, each named and with its card.
    const readers = view.controls().filter((id) => id.startsWith("reader:"));
    expect(readers.length).toBeGreaterThan(0);
    for (const id of readers)
      expect(view.control(id)?.textContent?.length).toBeGreaterThan(0);
    await view.press(view.control(readers[0]!));
    expect(view.card()).not.toBeNull();
    // A wing per case, its name over its back wall.
    expect(
      view.host.querySelectorAll('[data-label^="case:"]').length,
    ).toBeGreaterThan(0);
    await view.press(view.control("shelves"));
    expect(view.level()).toBe("2");
    expect(view.path()).toEqual([
      "World",
      "Library",
      "Reading garden",
      "All shelves",
    ]);
    expect(
      view.host.querySelectorAll('[data-label^="shelf:"]').length,
    ).toBeGreaterThan(0);
    await view.step("World");
    expect(view.place()).toBeNull();
    await view.unmount();
  });

  test("the Library opens in place on a World with two hosts, as a real one has: it chooses between them and settles", async () => {
    // A second host offering the Library: the host chooser shows, and the
    // place it rides in is built once per change, not on every render.
    const desktop = { ...memoryHost, connection_id: "c2", label: "Desktop" };
    publishMemoryHosts([memoryHost, desktop]);
    const view = await mount();
    try {
      let opened = false;
      await act(async () => {
        opened = view.places().open("library");
      });
      await settle();
      expect(opened).toBe(true);
      expect(view.place()).toBe("library");
      expect(view.stage.asked).toContain("campus library");
      const chooser = view.host.querySelector<HTMLSelectElement>(
        'select[aria-label="Host"]',
      );
      expect([...(chooser?.options ?? [])].map((one) => one.text)).toEqual([
        "Laptop",
        "Desktop",
      ]);
      // Drawn once on opening, and not again while nothing changes.
      const draws = view.stage.asked.filter((one) => one === "campus library");
      await settle();
      expect(
        view.stage.asked.filter((one) => one === "campus library").length,
      ).toBe(draws.length);
      await view.step("World");
      expect(view.place()).toBeNull();
    } finally {
      await view.unmount();
      publishMemoryHosts([memoryHost]);
    }
  });

  test("the Post office opens in place at its counter; with nothing waiting, its Agents window says so", async () => {
    const view = await mount();
    let opened = false;
    await act(async () => {
      opened = view.places().open("post-office");
    });
    await settle();
    expect(opened).toBe(true);
    expect(view.place()).toBe("post-office");
    expect(view.path()).toEqual(["World", "Post office", "Counter"]);
    expect(view.stage.asked).toContain("campus post-office");
    const label = (id: string) =>
      view.host.querySelector<HTMLElement>(`[data-label="${id}"]`)
        ?.textContent ?? null;
    expect(label("window:agents")).toContain("no letters");
    expect(label("none:agents")).toBe("No letters");
    // World reads no mail or chat: those windows say so, never a count.
    expect(label("window:mail")).toContain("not connected");
    expect(view.controls().some((id) => id.startsWith("letter:"))).toBe(false);
    await view.step("World");
    expect(view.place()).toBeNull();
    await view.unmount();
  });

  test("the Observatory opens in place at its gauges, its sky chart behind them", async () => {
    const view = await mount();
    let opened = false;
    await act(async () => {
      opened = view.places().open("observatory");
    });
    await settle();
    expect(opened).toBe(true);
    expect(view.place()).toBe("observatory");
    expect(view.path()).toEqual(["World", "Observatory", "Gauges"]);
    expect(view.stage.asked).toContain("campus observatory");
    onStage(view);
    await view.press(view.control("sky"));
    expect(view.level()).toBe("2");
    expect(view.path()).toEqual([
      "World",
      "Observatory",
      "Gauges",
      "The sky chart",
    ]);
    await view.press(view.control("runs"));
    expect(view.card()).not.toBeNull();
    await view.step("World");
    expect(view.place()).toBeNull();
    await view.unmount();
  });

  test("a phone centres an open place in the band under its path and search, over the tray and a card's sheet, and its rail stands below the search", () => {
    const view = document.createElement("div");
    const box = (element: HTMLElement, top: number, bottom: number) => {
      element.getBoundingClientRect = () =>
        ({
          top,
          bottom,
          left: 0,
          right: 390,
          width: 390,
          height: bottom - top,
        }) as DOMRect;
      return element;
    };
    const part = (className: string, top: number, bottom: number) =>
      view.append(
        box(
          Object.assign(document.createElement("div"), { className }),
          top,
          bottom,
        ),
      );
    box(view, 50, 850);
    part("town-in-place-path", 60, 110);
    part("town-in-place-search", 118, 160);
    // The camera rail stands at the right edge, beside the band.
    part("isles-controls", 200, 560);
    part("isles-phone-tray", 668, 850);
    // Free from 160 to 668: its middle 414 stands 36 above the view's 450.
    expect(phoneBand(view)).toBe(36);
    // The rail's top: the search's bottom, 110 below the view's top.
    expect(phoneRailTop(view)).toBe(110);
    // A card's sheet rising over the tray takes its place as the floor.
    part("town-in-place-sheet", 500, 850);
    expect(phoneBand(view)).toBe(120);
    // No rail, no move sideways.
    expect(phoneRail(view)).toEqual({ shift: 0, scale: 1 });
    // The rail, 56 wide at the right edge with its 8 px margin: the place
    // is drawn in the 318 px left of it and its gap, its middle moved there,
    // as a desktop's clears its panel.
    const rail = Object.assign(document.createElement("div"), {
      className: "isles-controls",
    });
    rail.dataset.phone = "true";
    rail.getBoundingClientRect = () =>
      ({ left: 326, right: 382, top: 200, bottom: 560 }) as DOMRect;
    view.append(rail);
    const fitted = phoneRail(view);
    expect(fitted.shift).toBe(36);
    // Nine tenths of the free width, so its edges stand clear too.
    expect(fitted.scale).toBeCloseTo((318 / 390) * 0.9, 9);
  });

  test("the University opens as one floor, offers a new agent, says when no host is connected and searches its own things", async () => {
    const view = await mount();
    let opened = false;
    await act(async () => {
      opened = view.places().open("university");
    });
    await settle();
    expect(opened).toBe(true);
    expect(view.place()).toBe("university");
    // One floor: no level over another, so nothing more in the path.
    expect(view.path()).toEqual(["World", "University"]);
    expect(view.stage.asked).toContain("campus university");
    expect(view.stage.asked).not.toContain("draw university");
    expect(view.controls()).toContain("new");
    onStage(view);
    const control = () =>
      (document.activeElement as HTMLElement | null)?.closest(
        ".town-in-place-control",
      ) ?? null;
    // IslesLayer names the stage the level's controls stand on.
    view.places().controller.stage = view.host;
    // A link opened it before any input: focus stays, so no control wears
    // the keyboard's ring with its card closed.
    forgetInputForTest();
    await act(async () => view.places().controller.stepTo(2));
    await settle();
    expect(control()).toBeNull();
    // Reached after an input, its first control takes focus.
    await act(async () => {
      window.dispatchEvent(
        new browser.KeyboardEvent("keydown", { key: "Tab", bubbles: true }),
      );
      view.places().controller.stepTo(1);
    });
    await settle();
    expect(control()).not.toBeNull();
    // No host: the schools' readiness is unknown, never a state.
    expect(
      view.host.querySelector('[data-label="note"]')?.textContent,
    ).toContain("No host is connected");
    // The search field under the path finds the place's own things as they
    // are typed; Enter goes to the first, as pressing it would.
    for (let turn = 0; turn < 50 && !view.search(); turn += 1) await settle();
    const field = view.search()!;
    expect(field.getAttribute("aria-label")).toBe("Search University");
    // Under the path it takes its height from the path's rows.
    expect(
      field.closest<HTMLElement>(".town-in-place-search")!.style.top,
    ).toMatch(/^-?\d+(\.\d+)?px$/);
    expect(field.placeholder).toBe("Search agents: name, harness, skill");
    await act(async () => field.focus());
    await view.type(field, "c");
    expect(view.found()).toEqual([]);
    await view.type(field, "new ag");
    expect(view.found()).toEqual(["New agent"]);
    expect(
      view.host.querySelector(".town-in-place-search-count")?.textContent,
    ).toBe("1 found");
    // Nothing here: it says so and hands the words to One search.
    const { COMMAND_BOX_OPEN_EVENT } = await import("../../commandBoxKey");
    const asked: unknown[] = [];
    const onOpen = (event: Event) => asked.push((event as CustomEvent).detail);
    window.addEventListener(COMMAND_BOX_OPEN_EVENT, onOpen);
    await act(async () => field.focus());
    await view.type(field, "zzq");
    expect(
      view.host.querySelector(".town-in-place-search-none p")?.textContent,
    ).toBe("Nothing in the University matches “zzq”.");
    // Escape clears the words first; the University stays open.
    await act(async () => {
      field.dispatchEvent(
        new browser.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      );
    });
    await settle();
    expect(field.value).toBe("");
    expect(view.place()).toBe("university");
    await view.type(field, "zzq");
    const everywhere = [
      ...view.host.querySelectorAll<HTMLButtonElement>(
        ".town-in-place-search-none button",
      ),
    ].find((button) => button.textContent === "Search all of World")!;
    await view.press(everywhere);
    window.removeEventListener(COMMAND_BOX_OPEN_EVENT, onOpen);
    expect(asked).toEqual([{ resume: false, query: "zzq" }]);
    expect(field.value).toBe("");
    await view.step("World");
    expect(view.place()).toBeNull();
    await view.unmount();
  });

  test("the University's schools are World's published harnesses, one each: a school's plaque and its Skills, MCP servers and Saved agents rooms open its panel", async () => {
    const { spyOn } = await import("bun:test");
    const { worldRuntimeStore } = await import("../runtimeStore");
    const { harnessSupports } = await import(
      "../../../../shared/hostHarnesses"
    );
    type Row = import("../../../../shared/hostHarnesses").HostHarness;
    const row = (
      harness: string,
      state: Row["state"],
      more: Partial<Row> = {},
    ): Row => ({
      harness,
      readiness: null,
      state,
      supports: harnessSupports(harness),
      skills: [],
      servers: [],
      ...more,
    });
    const real = worldRuntimeStore.get();
    const published = {
      ...real,
      harnesses: [
        {
          connection_id: "c1",
          generation: 1,
          read_at: 1,
          harnesses: [
            row("claude", "ready", {
              skills: [{ name: "code-review", source: "user" }],
              servers: [
                {
                  name: "github",
                  transport: "stdio",
                  scope: "user",
                  state: "enabled",
                },
              ],
            }),
            row("codex", "logged-out"),
            row("kimi", "not-installed"),
          ],
        },
      ],
    };
    const get = spyOn(worldRuntimeStore, "get").mockImplementation(
      () => published,
    );
    try {
      const view = await mount();
      await act(async () => {
        view.places().open("university");
      });
      await settle();
      const label = (id: string) =>
        view.control(id)?.getAttribute("aria-label") ?? null;
      // A school per harness, named and counted from World's row; the one
      // not installed is a fenced plot of its own, no longer in a band.
      expect(label("college:claude")).toBe(
        "College of Claude Code: 1 skill · 1 MCP server · 0 saved agents",
      );
      expect(label("college:codex")).toBe(
        "College of Codex: signed out · Log in",
      );
      expect(label("college:kimi")).toBe(
        "College of Kimi Code: not installed here · how to install",
      );
      expect(view.controls()).toEqual(
        expect.arrayContaining([
          "skills:claude",
          "mcp:claude",
          "agents:claude",
          "enrol:claude",
        ]),
      );
      // The lecture hall's "+ Enrol", as the prototype's, enrols one.
      expect(view.control("enrol:claude")?.textContent).toBe("+ Enrol");
      // Zoomed far out it says so, and its small plates step aside
      // (isles.css); as it opened, all of them stand.
      const far = () =>
        view.host.querySelector<HTMLElement>(".isles-in-place")!.dataset.far;
      expect(far()).toBeUndefined();
      const at = view.stage.frame()!;
      await act(async () =>
        view.stage.handle.settlePlace({ ...at, w: at.w * 6, h: at.h * 6 }),
      );
      expect(far()).toBe("true");
      expect(view.place()).toBe("university");
      await act(async () => view.stage.handle.settlePlace(at));
      // A signed-out school has no rooms to open: its plaque says Log in.
      expect(view.control("skills:codex")).toBeNull();
      expect(view.host.querySelector('[data-label="note"]')).toBeNull();
      // The Library room opens the harness's one panel (Town's).
      await view.press(view.control("skills:claude"));
      for (
        let turn = 0;
        turn < 50 && !view.card()?.textContent?.includes("github");
        turn += 1
      )
        await settle();
      const card = view.card()?.textContent ?? "";
      expect(view.card()?.getAttribute("aria-label")).toBe(
        "College of Claude Code",
      );
      expect(card).toContain("code-review");
      expect(card).toContain("github");
      expect(card).toContain("Models: opus, sonnet, haiku");
      // Docked at the stage's right, its school framed in the room left.
      expect(view.card()?.dataset.dock).toBe("right");
      // Its plaque frames its school, named in the path, with the panel.
      await view.press(view.control("college:claude"));
      expect(view.path()).toEqual(["World", "University", "Claude Code"]);
      expect(
        view.control("college:claude")?.getAttribute("aria-expanded"),
      ).toBe("true");
      // Another school's plaque, straight from the campus, frames it instead.
      await view.press(view.control("college:codex"));
      expect(view.path()).toEqual(["World", "University", "Codex"]);
      expect(
        view.control("college:claude")?.getAttribute("aria-expanded"),
      ).toBe("false");
      // Back to the whole campus, every school still named.
      await view.step("University");
      expect(view.path()).toEqual(["World", "University"]);
      expect(view.controls()).toEqual(
        expect.arrayContaining([
          "college:claude",
          "college:codex",
          "college:kimi",
        ]),
      );
      // Its search finds a school; Enter goes to it, as pressing it would.
      for (let turn = 0; turn < 50 && !view.search(); turn += 1) await settle();
      const field = view.search()!;
      await act(async () => field.focus());
      await view.type(field, "codex");
      expect(view.found()[0]).toContain("Codex");
      await act(async () => {
        field.dispatchEvent(
          new browser.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
        );
      });
      await settle();
      expect(view.path().at(-1)).toBe("Codex");
      expect(field.value).toBe("");
      await view.step("World");
      await view.unmount();
    } finally {
      get.mockRestore();
    }
  });

  test("the Warehouse opens in place: a crate's card, Merged this week in its yard, and a pull request's card there", async () => {
    const merged = [0, 1].map((index) =>
      fixturePullRequest(100 + index, {
        lane: "merged",
        status: "merged",
        finishedAt: Date.now() - index * 24 * 60 * 60 * 1000,
      }),
    );
    await publish([
      fixturePullRequest(1, { title: "Synthetic ready change" }),
      fixturePullRequest(2, { checks: "fail", lane: "fixing" }),
      fixturePullRequest(3, { checks: "pending" }),
      ...merged,
    ]);
    const view = await mount();
    await act(async () => {
      view.places().open("warehouse");
    });
    await settle();
    expect(view.place()).toBe("warehouse");
    expect(view.level()).toBe("1");
    // The filter board is docked under the path, not placed on the stage.
    const board = view.host.querySelector<HTMLElement>('[data-label="board"]');
    expect(board?.dataset.dock).toBe("top-left");
    expect(board?.getAttribute("style")).toBeNull();
    expect(board?.querySelector("form")?.getAttribute("aria-label")).toBe(
      "Filter pull requests",
    );
    onStage(view);
    const crates = view.controls().filter((id) => id.startsWith("row:"));
    expect(crates.length).toBe(3);
    await view.press(view.control(crates[0]!));
    // The prototype's panel: docked at the right, a truck tile and the bay
    // under its title, World's words for the bay across it, and its
    // actions, Open on GitHub and Copy merge command at its foot.
    const card = view.card()!;
    expect(card.textContent).toContain("Synthetic");
    expect(card.dataset.dock).toBe("right");
    expect(card.querySelector(".town-in-place-card-icon svg")).not.toBeNull();
    // The prototype's free area: the view centres left of the 400 px panel
    // and its 32 px gap, and above the dock's 76 px.
    Object.defineProperty(card, "offsetWidth", { value: 400 });
    await act(async () => view.stage.moved());
    expect(view.stage.shifts.at(-1)).toEqual([216, 38]);
    const bay = card.querySelector(".town-in-place-card-titles small")!;
    expect(bay.textContent).toMatch(/^Warehouse · /);
    expect(card.querySelector(".pr-card-banner")?.textContent).toMatch(
      /^[A-Z]/,
    );
    const foot = card.querySelector(".pr-card-foot")!;
    expect(
      [...foot.querySelectorAll(".pr-card-links :is(a, button)")].map(
        (link) => link.textContent,
      ),
    ).toEqual(["Open on GitHub ↗", "Copy merge command"]);
    await view.press(view.control("up"));
    expect(view.level()).toBe("2");
    const days = view.controls().filter((id) => id.startsWith("day:"));
    expect(days.length).toBeGreaterThan(0);
    onStage(view);
    // The newest day is open: its merged pull request opens its card.
    const shown = view.controls().find((id) => id.startsWith("merged:"));
    expect(shown).toBeDefined();
    await view.press(view.control(shown!));
    expect(view.card()).not.toBeNull();
    await view.step("World");
    expect(view.place()).toBeNull();
    // Closed, the view's centre is the stage's again.
    expect(view.stage.shifts.at(-1)).toEqual([0, 0]);
    await view.unmount();
  });

  test("on a phone the Warehouse's merged days open with no card over them", async () => {
    const media = window.matchMedia;
    window.matchMedia = ((query: string) => {
      const list = media.call(window, query);
      return query === IN_PLACE_PHONE
        ? Object.defineProperty(list, "matches", { value: true })
        : list;
    }) as typeof matchMedia;
    try {
      await publish([
        fixturePullRequest(1, { title: "Synthetic ready change" }),
        fixturePullRequest(100, {
          lane: "merged",
          status: "merged",
          finishedAt: Date.now(),
        }),
      ]);
      const view = await mount();
      const sheet = () => document.querySelector(".town-in-place-sheet");
      await act(async () => {
        view.places().open("warehouse");
      });
      await settle();
      // It opens with its top pull request, as on a desktop.
      expect(sheet()?.textContent).toContain("Synthetic ready change");
      await view.press(view.control("up"));
      expect(view.level()).toBe("2");
      expect(view.controls().some((id) => id.startsWith("day:"))).toBe(true);
      expect(sheet()).toBeNull();
      // A merged one pressed there shows its own.
      const merged = view.controls().find((id) => id.startsWith("merged:"))!;
      await view.press(view.control(merged));
      expect(sheet()).not.toBeNull();
      await view.unmount();
    } finally {
      window.matchMedia = media;
    }
  });

  test("the Shipyard opens at its notice wall; a board walks its pier, whose crates open the Warehouse; a pier pressed in the harbour is walked at once", async () => {
    await publish([fixturePullRequest(1)]);
    const view = await mount();
    await act(async () => shipyardStore.read());
    await settle();
    await act(async () => {
      view.places().open("shipyard");
    });
    await settle();
    expect(view.place()).toBe("shipyard");
    expect(view.level()).toBe("1");
    expect(view.path()).toEqual(["World", "Shipyard"]);
    onStage(view);
    const boards = view.controls().filter((id) => id.startsWith("board:"));
    expect(boards.length).toBeGreaterThan(0);
    expect(view.controls()).toContain("hut");
    expect(view.controls()).toContain("another");
    // The boards stand apart from one another as the camera sees them.
    const walls = view.boxes();
    for (const a of walls)
      for (const b of walls)
        if (a.id !== b.id)
          expect(
            a.left < b.left + b.width - 1e-6 &&
              b.left < a.left + a.width - 1e-6 &&
              a.top < b.top + b.height - 1e-6 &&
              b.top < a.top + a.height - 1e-6,
          ).toBe(false);
    const repo = boards[0]!.slice("board:".length);
    await view.press(view.control(boards[0]!));
    expect(view.level()).toBe("2");
    expect(view.path()).toEqual(["World", "Shipyard", repo]);
    for (const station of ["board", "checks", "lighthouse", "mast", "crates"])
      expect(view.controls()).toContain(station);
    expect(view.controls().some((id) => id.startsWith("ship:"))).toBe(true);
    onStage(view);
    await view.press(view.control("lighthouse"));
    expect(view.card()).not.toBeNull();
    // A card beside its object: however tall, its foot stops above the
    // controls' band.
    const { ISLES_CONTROLS_BAND } = await import("./IslesInPlace");
    const style = view.card()!.style;
    expect(
      Number.parseFloat(style.top) + Number.parseFloat(style.maxHeight),
    ).toBeCloseTo(H - ISLES_CONTROLS_BAND, 3);
    await view.press(view.control("crates"));
    expect(view.place()).toBe("warehouse");
    await view.step("World");
    expect(view.place()).toBeNull();
    // Pressing a pier in the harbour walks it directly.
    let walked = false;
    await act(async () => {
      walked = view.places().walk(repo);
    });
    await settle();
    expect(walked).toBe(true);
    expect(view.place()).toBe("shipyard");
    expect(view.level()).toBe("2");
    expect(view.path().at(-1)).toBe(repo);
    await view.unmount();
  });

  test("an open place's Close leaves it at once, from either level", async () => {
    const view = await mount();
    await act(async () => {
      view.places().open("apartments");
    });
    await settle();
    const plate = view.controls().find((id) => id.startsWith("plate:"));
    await view.press(view.control(plate!));
    expect(view.level()).toBe("2");
    const close = view.host.querySelector<HTMLButtonElement>(".place-close");
    expect(close?.getAttribute("aria-label")).toBe("Close Apartments");
    await view.press(close);
    expect(view.place()).toBeNull();
    closedAgain(view);
    await view.unmount();
  });

  test("an open place stays open: a press on the stage closes only the card, Escape steps out one level at a time, and a pan or turn leaves level and target alone", async () => {
    const view = await mount();
    await act(async () => {
      view.places().open("apartments");
    });
    await settle();
    const plate = view.controls().find((id) => id.startsWith("plate:"))!;
    await view.press(view.control(plate));
    const day = view.controls().find((id) => id.startsWith("day:"))!;
    await view.press(view.control(day));
    expect(view.card()).not.toBeNull();
    const path = view.path();
    // A press on the stage, outside the place's controls: the card closes.
    const dim = view.host.querySelector(".isles-in-place-dim")!;
    await act(async () => {
      dim.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    });
    await settle();
    expect(view.card()).toBeNull();
    expect(view.level()).toBe("2");
    expect(view.path()).toEqual(path);
    // The user pans, turns and zooms: the level, its target and the camera
    // stay as they are.
    const asked = view.stage.asked.length;
    await act(async () => {
      for (let n = 0; n < 5; n += 1) view.stage.moved();
    });
    await settle();
    expect(view.level()).toBe("2");
    expect(view.path()).toEqual(path);
    expect(view.stage.asked.length).toBe(asked);
    // The screen turned: the same level is framed again, still open.
    await act(async () => view.stage.resize(H, W));
    await settle();
    expect(view.stage.asked.slice(asked)).toEqual(["settle"]);
    expect(view.level()).toBe("2");
    // Escape steps out: level 2, then the place.
    const escape = async () => {
      await act(async () => {
        window.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
      });
      await settle();
    };
    await escape();
    expect(view.place()).toBe("apartments");
    expect(view.level()).toBe("1");
    await escape();
    expect(view.place()).toBeNull();
    closedAgain(view);
    await view.unmount();
  });
}
