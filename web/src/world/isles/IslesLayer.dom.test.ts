import { afterEach, expect, test } from "bun:test";

/*
 * The World view's interaction layer (IslesLayer) in a real React DOM, on a
 * scene from synthetic runtimes and a fake stage that records the camera's
 * flights: Move from the peek and M in the list open Town's own chooser and
 * send the move through World (world-view design D13); a search result or
 * Next with a place open steps out of the place before the camera flies.
 */
if (process.env.ISLES_LAYER_DOM !== "1") {
  test("the World view's interaction layer in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, ISLES_LAYER_DOM: "1" },
        stdout: "pipe",
        stderr: "pipe",
        // Stopped before this test's own limit, a stall says below how far
        // it came.
        timeout: 20_000,
        killSignal: "SIGKILL",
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
  // The peek draws the agent's portrait on a 2D canvas, which happy-dom
  // lacks: a context that draws nothing stands in.
  const canvasProto = (
    browser as unknown as { HTMLCanvasElement: typeof HTMLCanvasElement }
  ).HTMLCanvasElement.prototype;
  const pixels = () => ({
    data: new Uint8ClampedArray(4),
    width: 1,
    height: 1,
  });
  const context = new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => (key in target ? target[key] : pixels),
    set: (target, key, value) => {
      target[key] = value;
      return true;
    },
  });
  canvasProto.getContext = (() => context) as never;
  canvasProto.toDataURL = () => "data:,";
  const { spyOn } = await import("bun:test");
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { injectClock } = await import("../../clock");
  const { bridge } = await import("../../api");
  const { worldRuntimeStore } = await import("../runtimeStore");
  const { worldSourcesStore } = await import("../worldSources");
  const { worldFinder } = await import("../worldFinder");
  const { openPlace } = await import("../spatial/openPlace");
  const { spatialRef, spatialSelection } = await import(
    "../spatial/play/selection"
  );
  const { needsYouState } = await import("../needsYou");
  const { publishNeedsYouForFixture } = await import("../useWorldNeedsYou");
  const { publishedNeedsYou } = await import("../testing/needsYouFixture");
  const { townLeaf } = await import("../spatial/peek/townChat");
  const { ISLES_TOWN_HALL } = await import("../spatial/islands");
  const { WORLD_BIN_OPEN_EVENT } = await import("../bin/worldBinEvents");
  const { worldBinStore } = await import("../bin/useWorldBin");
  const { publishProfilesForFixture } = await import("../useWorldProfiles");
  const { fixtureApartmentsClient, fixtureBlockResidents } = await import(
    "../testing/apartmentsFixture"
  );
  const { setApartmentsClient } = await import(
    "../places/apartments/useApartments"
  );
  const { sceneOf } = await import("../testing/isles-scale/islesSceneFixture");
  const { officeRoomKeyForSelection } = await import("../officeRoomActions");
  const { createTownLookResolver } = await import("../spatial/look");
  const { IslesLayer } = await import("./IslesLayer");
  const { islesPlanView } = await import("./islesPlanView");
  const { setMakeRoom } = await import("../spatial/play/shownAt");
  // Loaded with the view; here it is ready before the first test.
  await import("../spatial/play/SpatialPlay");
  const { Ray, Vector3 } = await import("three");
  type IslesStageHandle = import("./islesStage").IslesStageHandle;
  type IslesHandMove = import("./islesGesture").IslesHandMove;
  type IslesSigns = import("./islesStageSigns").IslesSigns;
  type IslesRect = import("./islesPlaceController").IslesRect;
  type WorldRuntimeState = import("../runtimeStore").WorldRuntimeState;
  type Props = Parameters<typeof IslesLayer>[0];

  // Frames never run: the camera's motion is the stage's.
  injectClock({
    monotonic: () => 0,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  });

  const W = 1440;
  const H = 900;
  /** A stage that records the camera's flights and the place it holds. */
  function fakeStage() {
    const flights: string[] = [];
    /** The turn each focus asked for, undefined to keep the camera's. */
    const turns: (number | undefined)[] = [];
    const views = new Set<() => void>();
    const taps = new Set<(x: number, y: number) => void>();
    const hovers = new Set<(at: { x: number; y: number } | null) => void>();
    let frame: IslesRect | null = null;
    const handle = {
      distance: 80,
      flying: false,
      size: { width: W, height: H },
      onView(listener: () => void) {
        views.add(listener);
        return () => views.delete(listener);
      },
      onTap(listener: (x: number, y: number) => void) {
        taps.add(listener);
        return () => taps.delete(listener);
      },
      onHover(listener: (at: { x: number; y: number } | null) => void) {
        hovers.add(listener);
        return () => hovers.delete(listener);
      },
      /** What the hands are told, as the canvas would. */
      hands: new Set<(move: IslesHandMove) => void>(),
      grab: null as null | ((at: { x: number; y: number }) => unknown),
      onHands(
        listener: (move: IslesHandMove) => void,
        grab: (at: { x: number; y: number }) => unknown,
      ) {
        this.hands.add(listener);
        this.grab = grab;
        return () => this.hands.delete(listener);
      },
      selecting: false,
      setSelecting(on: boolean) {
        this.selecting = on;
      },
      cancelHands() {},
      takePointer() {},
      /** The names, lights, rings and answers last given. */
      signs: {} as Partial<IslesSigns>,
      setSigns(signs: Partial<IslesSigns>) {
        Object.assign(this.signs, signs);
      },
      // Straight down from far above the stage's corner: it lands on nothing.
      ray: new Ray(new Vector3(-9999, 500, -9999), new Vector3(0, -1, 0)),
      rayAt() {
        return this.ray;
      },
      open: false,
      /** The town as a plan: every roof off, the camera straight above. */
      roofless: false,
      down: false,
      setRoofless(off: boolean) {
        this.roofless = off;
      },
      lookDown(on: boolean) {
        this.down = on;
      },
      /** The camera's pose, for what stands in front (null: none yet). */
      view: null as null | Record<string, number>,
      ghosts: [] as readonly string[],
      /** Of those, the ones not drawn at all. */
      gone: [] as readonly string[],
      setGhosts(keys: readonly string[], gone?: ReadonlySet<string>) {
        this.ghosts = keys;
        this.gone = keys.filter((key) => gone?.has(key));
      },
      /** The outlined figure or desk's box, null for none. */
      mark: null as unknown,
      setHoverMark(shape: unknown) {
        this.mark = shape;
      },
      /** The selected figure's ring, null for none. */
      ring: null as unknown,
      setSelectMark(shape: unknown) {
        this.ring = shape;
      },
      focusHouse(x: number, z: number) {
        flights.push(`house ${Math.round(x)},${Math.round(z)}`);
      },
      /** Where the camera stands: after its first `x` flights, as a level. */
      level() {
        const pose = { x: flights.length, z: 0, distance: 10 };
        return { pose: { ...pose, azimuth: 0, elevation: 1 }, lift: 25 };
      },
      back(level: { pose: { x: number } }) {
        const flight = flights[level.pose.x - 1];
        flights.push(`back to ${flight ?? "start"}`);
      },
      focus(x: number, z: number, _radius?: number, azimuth?: number) {
        flights.push(`focus ${Math.round(x)},${Math.round(z)}`);
        turns.push(azimuth);
      },
      frameIsland(key: string) {
        flights.push(`island ${key}`);
      },
      frameAll() {
        flights.push("all");
      },
      setFrameBand() {},
      shiftView() {},
      zoomStep() {},
      turnStep() {},
      setLens() {},
      setDelivery() {},
      truckAt: () => null,
      setBus() {},
      /** The place opened upward, null with none. */
      upward: null as string | null,
      setPlace(drawing: { key: string } | null) {
        const key = drawing?.key ?? null;
        if (key !== this.upward) flights.push(`place ${key ?? "none"}`);
        this.upward = key;
      },
      movePlace() {},
      /** The room or campus opening, and the ground last framed of it. */
      campus: "",
      ground: "",
      setCampuses(drawings: readonly { opening: { key: string } }[]) {
        this.campus = drawings.at(-1)?.opening.key ?? "";
      },
      /** The buildings the town is making room for, by where they aim. */
      making: [] as string[],
      /** Those that closed, and how many flights went before. */
      closed: [] as { key: string; before: number }[],
      makeRoom(_now: unknown, aims: readonly { key: string; open: number }[]) {
        const making = (aims ?? [])
          .filter((one) => one.open > 0)
          .map((one) => one.key);
        for (const key of this.making)
          if (!making.includes(key))
            this.closed.push({ key, before: flights.length });
        this.making = making;
      },
      settleGround(ground: { x: number; z: number; w: number; d: number }) {
        const { x, z, w, d } = ground;
        const framed = JSON.stringify([this.campus, ground]);
        if (framed !== this.ground) flights.push(`campus ${this.campus}`);
        this.ground = framed;
        this.settlePlace({ x, y: 0, z, w, h: d });
      },
      /** Spots of the open room the camera was asked to show. */
      seen: [] as string[],
      seeOnGround({ x, z }: { x: number; z: number }) {
        this.seen.push(`${x.toFixed(2)},${z.toFixed(2)}`);
      },
      settlePlace(rect: IslesRect | null) {
        if (!rect) this.ground = "";
        frame = rect;
        for (const listener of views) listener();
      },
      project: () => ({ x: W / 2, y: H / 2, front: true, metre: 40 }),
    };
    return {
      handle: handle as unknown as IslesStageHandle,
      raw: handle,
      tap: (x: number, y: number) => {
        for (const listener of taps) listener(x, y);
      },
      hover: (at: { x: number; y: number } | null) => {
        for (const listener of hovers) listener(at);
      },
      /** A frame drawn from a new pose: the labels project again. */
      drawn: () => {
        for (const listener of views) listener();
      },
      flights,
      turns,
      placed: () => frame,
    };
  }

  // Two rooms of two desks on one machine, every agent working.
  const fixture = sceneOf([
    {
      name: "local",
      rooms: [
        ["working", "working"],
        ["working", "blocked"],
      ],
    },
  ]);
  const { office, connections } = fixture;
  const published = spyOn(worldRuntimeStore, "get").mockReturnValue({
    status: "ready",
    connections,
  } as unknown as WorldRuntimeState);
  const commands: Record<string, unknown>[] = [];
  /** The bin the service holds (none: unanswered), and the bin calls sent. */
  const bin: { state: unknown; calls: string[] } = { state: null, calls: [] };
  spyOn(bridge, "call").mockImplementation((async (
    method: string,
    params: Record<string, unknown>,
  ) => {
    if (method.startsWith("world.bin.")) {
      bin.calls.push(method);
      return method === "world.bin.list" ? bin.state : null;
    }
    if (method !== "world.command") return null;
    commands.push(params);
    return { ...params, state: "observed", observed: params.value };
  }) as typeof bridge.call);
  // No service: sources, the Shipyard and the rest never answer.
  worldSourcesStore.useFetch(() => new Promise<Response>(() => {}));
  setApartmentsClient(
    fixtureApartmentsClient(Date.now(), [], [], {
      residents: fixtureBlockResidents(Date.now()),
    }),
  );
  const look = createTownLookResolver(() => ({}));

  async function settle() {
    for (let turn = 0; turn < 20; turn += 1)
      await act(async () => {
        await Promise.resolve();
      });
  }

  // A view left mounted keeps its timers and its place on the Escape stack:
  // its hover card would open over a later test and take its Escape.
  const mounted = new Set<() => Promise<void>>();
  afterEach(async () => {
    for (const unmount of [...mounted]) await unmount();
  });

  async function mount(
    shown: typeof fixture = fixture,
    extra: Partial<Props> = {},
  ) {
    const { office, layout, scene, world } = shown;
    openPlace.set(null);
    spatialSelection.set([]);
    commands.length = 0;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const unmount = async () => {
      if (!mounted.delete(unmount)) return;
      await act(async () => root.unmount());
      host.remove();
    };
    mounted.add(unmount);
    const stage = fakeStage();
    const props: Props = {
      stage: stage.handle,
      world,
      source: world,
      office,
      layout,
      visible: new Set(layout.islands.map((island) => island.key)),
      scene,
      colors: {},
      work: {
        reviewed: new Set(),
        stopOf: () => null,
        toReview: () => [],
        stoppedAt: () => null,
        mark: async () => {},
        verified: new Set(),
      } as unknown as Props["work"],
      deskReads: {
        quests: new Map(),
        stops: new Map(),
        artefacts: new Map(),
      },
      asks: [],
      quiet: new Map(),
      now: Date.now(),
      look: (agent) => look(agent, agent.key),
      deskPins: {},
      ...extra,
    };
    await act(async () => root.render(createElement(IslesLayer, props)));
    await settle();
    /** The town as it is now: the same view given a changed scene. */
    const show = async (next: typeof fixture) => {
      Object.assign(props, {
        world: next.world,
        source: next.world,
        office: next.office,
        layout: next.layout,
        scene: next.scene,
        visible: new Set(next.layout.islands.map((island) => island.key)),
      });
      await act(async () =>
        root.render(createElement(IslesLayer, { ...props })),
      );
      await settle();
    };
    /** The same view given other shell props (an Inspector window opened). */
    const update = async (next: Partial<Props>) => {
      Object.assign(props, next);
      await act(async () =>
        root.render(createElement(IslesLayer, { ...props })),
      );
      await settle();
    };
    const all = <T extends HTMLElement = HTMLElement>(selector: string) => [
      ...document.querySelectorAll<T>(selector),
    ];
    const entry = (key: string) =>
      [...host.querySelectorAll<HTMLButtonElement>("button[data-target]")].find(
        (button) => button.dataset.target === key,
      ) ?? null;
    return {
      host,
      stage,
      layout,
      show,
      update,
      entry,
      all,
      chooser: () => document.querySelector<HTMLElement>(".town-chooser"),
      chooserEntries: () =>
        all(".town-chooser-list button").map((button) =>
          button.textContent?.trim(),
        ),
      async press(element: HTMLElement | null | undefined) {
        if (!element) throw new Error("nothing to press");
        await act(async () => element.click());
        await settle();
      },
      /** Runs `run`, then the timers it set at once (a hover's moment). */
      async held(run: () => unknown) {
        const timers = new Map<number, () => void>();
        let id = 1e9;
        const restore = injectClock({
          setTimeout: (callback) => (timers.set(++id, callback), id),
          clearTimeout: (timer) => {
            if (timer !== undefined && timer > 1e9) timers.delete(timer);
            else globalThis.clearTimeout(timer);
          },
        });
        try {
          await act(async () => void (await run()));
        } finally {
          restore();
        }
        await act(async () => {
          for (const callback of timers.values()) callback();
        });
        await settle();
      },
      /**
       * The pointer comes onto a target's plate, as a mouse does: its peek
       * stands once the hover's moment has passed.
       */
      async hoverPeek(key: string) {
        const label = [
          ...document.querySelectorAll<HTMLElement>(".isles-label"),
        ].find((one) => one.dataset.label === key);
        if (!label) throw new Error(`no plate for ${key}`);
        const stage = document.querySelector(".isles-stage");
        const pointer = (type: string) =>
          label.dispatchEvent(
            new window.PointerEvent(type, {
              bubbles: true,
              relatedTarget: stage,
            }) as unknown as Event,
          );
        // Off it first, as a pointer coming back to it is.
        await act(async () => void pointer("pointerout"));
        await this.held(() => pointer("pointerover"));
      },
      /**
       * The pointer comes over a building, as a mouse does (the stage's
       * hover or its plate's, one hover): on the island view its name
       * shows only then (owner try 5, item 12).
       */
      async hoverOver(element: HTMLElement) {
        const stage = document.querySelector(".isles-stage");
        await act(async () => {
          element.dispatchEvent(
            new window.PointerEvent("pointerover", {
              bubbles: true,
              relatedTarget: stage,
            }) as unknown as Event,
          );
        });
        await settle();
      },
      async key(element: HTMLElement | null, key: string, init = {}) {
        if (!element) throw new Error("nothing to press");
        await act(async () => {
          element.dispatchEvent(
            new KeyboardEvent("keydown", { key, bubbles: true, ...init }),
          );
        });
        await settle();
      },
      unmount,
    };
  }

  const desks = office.deskRoster.map(({ desk }) => desk);
  const agents = office.roster.map(({ agent }) => agent);
  const first = agents.find((agent) => agent.deskKey === desks[0]!.key)!;

  test("a hover card leaves the agent nameplate pressable and cannot turn its press into Shell", async () => {
    const opened: string[] = [];
    const shell = spyOn(
      await import("../floatShell"),
      "openRoomShell",
    ).mockResolvedValue(undefined);
    const view = await mount(fixture, {
      onOpenInspectorView: (id, tab) => void opened.push(`${id} ${tab}`),
    } as Partial<Props>);
    const width = Object.getOwnPropertyDescriptor(window, "innerWidth");
    const height = Object.getOwnPropertyDescriptor(window, "innerHeight");
    Object.defineProperties(window, {
      innerWidth: { configurable: true, value: 1280 },
      innerHeight: { configurable: true, value: 380 },
    });
    const label = view
      .all<HTMLElement>(".isles-label")
      .find((element) => element.dataset.label === `agent:${first.key}`)!;
    // The fake stage projects every label to the same point. Keep this
    // fixture's measured nameplate visible, as it was in the real preview.
    Object.defineProperty(label, "hidden", {
      configurable: true,
      get: () => false,
      set: () => {},
    });
    // The measured synthetic reproduction: the projected nameplate extended
    // 45 px into the old card, and its lower right corner hit Shell.
    let source = new browser.DOMRect(572, 146, 126, 20);
    view.stage.raw.open = true;
    view.stage.raw.distance = 10;
    view.stage.raw.project = () => ({ x: 613, y: 134, front: true, metre: 40 });
    await act(async () => view.stage.drawn());
    const originalRect = HTMLElement.prototype.getBoundingClientRect;
    const measured = spyOn(
      HTMLElement.prototype,
      "getBoundingClientRect",
    ).mockImplementation(function (this: HTMLElement) {
      if (this === label) return source;
      if (this.classList.contains("isles-overlay"))
        return new browser.DOMRect(22, 22, 1236, 336);
      if (this.classList.contains("town-peek"))
        return new browser.DOMRect(
          parseFloat(this.style.left) || 0,
          parseFloat(this.style.top) || 0,
          340,
          337,
        );
      return originalRect.call(this);
    });
    try {
      await view.hoverPeek(`agent:${first.key}`);
      expect(label.hidden).toBe(false);
      const peek = view.host.querySelector<HTMLElement>(".town-peek")!;
      expect(peek.style.visibility).toBe("");
      const left =
        parseFloat(peek.style.left) +
        (peek.offsetParent?.getBoundingClientRect().left ?? 0);
      expect(left).toBeGreaterThanOrEqual(source.right + 18);

      const initial = source;
      source = new browser.DOMRect(0, 0, 1280, 380);
      await act(async () => view.stage.drawn());
      expect(peek.style.visibility).toBe("hidden");
      source = initial;
      await act(async () => view.stage.drawn());
      expect(peek.style.visibility).toBe("");

      const pointerPress = async (
        control: HTMLButtonElement,
        clientX: number,
        clientY: number,
      ) => {
        await act(async () =>
          control.dispatchEvent(
            new browser.MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              detail: 1,
              clientX,
              clientY,
            }),
          ),
        );
        await settle();
      };
      // During the hover delay a camera/figure move can leave the original
      // pointer outside the source's new bounds. Its press still opens
      // the agent that caused the hover.
      source = new browser.DOMRect(220, 145, 110, 35);
      await pointerPress(
        peek.querySelector<HTMLButtonElement>(".town-peek-more-toggle")!,
        initial.right - 3,
        initial.bottom - 3,
      );
      expect(opened).toEqual([`${first.nodeId} history`]);
      expect(shell).not.toHaveBeenCalled();
      expect(view.host.querySelector(".town-peek")).toBeNull();

      source = initial;
      await view.hoverPeek(`agent:${first.key}`);
      const next = view.host.querySelector<HTMLElement>(".town-peek")!;
      await view.press(next.querySelector(".town-peek-more-toggle"));
      expect(next.querySelector<HTMLElement>(".town-peek-more")?.hidden).toBe(
        false,
      );
      // A later move before the next placement may put a real control over
      // the live source again. A pointer click there also opens the agent.
      source = new browser.DOMRect(left + 8, 145, 110, 35);
      await pointerPress(
        next.querySelector<HTMLButtonElement>(".town-peek-shell")!,
        source.left + 10,
        source.top + 10,
      );
      expect(opened).toEqual([
        `${first.nodeId} history`,
        `${first.nodeId} history`,
      ]);
      expect(shell).not.toHaveBeenCalled();
      expect(view.host.querySelector(".town-peek")).toBeNull();

      // Keyboard/explicit card activation is still available.
      source = initial;
      await view.hoverPeek(`agent:${first.key}`);
      await view.press(view.host.querySelector(".town-peek-more-toggle"));
      await view.press(
        view.host.querySelector<HTMLButtonElement>(".town-peek-shell"),
      );
      expect(shell).toHaveBeenCalledTimes(1);
    } finally {
      measured.mockRestore();
      shell.mockRestore();
      if (width) Object.defineProperty(window, "innerWidth", width);
      if (height) Object.defineProperty(window, "innerHeight", height);
      await view.unmount();
    }
  });

  test("a hover on an agent's figure shows its peek and a press opens its chat, as Town's do, once the houses stand open; before that its house's walls take it (owner try 5, item 9)", async () => {
    // The owner's try 2: the inspector opened only from labels. Every label
    // anchor projects to the stage's middle, so a press in its corner
    // reaches none of them: only what the press lands on counts.
    const opened: string[] = [];
    const view = await mount(fixture, {
      onOpenInspectorView: (nodeId, tab) =>
        void opened.push(`${nodeId} ${tab}`),
    } as Partial<Props>);
    const { deskSpot } = await import("./islesPlaces");
    const island = view.layout.islands.find((one) =>
      one.plots.some((plot) => plot.key === first.roomKey),
    )!;
    const plot = island.plots.find((one) => one.key === first.roomKey)!;
    const room = office.rooms.find((one) => one.key === first.roomKey)!;
    const index = room.desks.findIndex((desk) => desk.key === first.deskKey);
    const seat = deskSpot(plot, index, room.desks.length).seat;
    // Straight down onto the agent's chair.
    view.stage.raw.ray = new Ray(
      new Vector3(island.x + seat.x, 40, island.z + seat.z),
      new Vector3(0, -1, 0),
    );
    const peek = () => document.querySelector<HTMLElement>(".town-peek");
    await act(async () => view.stage.tap(4, 4));
    await settle();
    // Roofs on: the house is what shows, and it is what opens.
    expect(peek()).toBeNull();
    expect(view.stage.flights.at(-1)).toBe(`campus ${first.roomKey}`);
    view.stage.raw.open = true;
    await view.held(() => view.stage.hover({ x: 4, y: 4 }));
    // Its peek, after the hover's moment, as Town's.
    expect(peek()?.dataset.agentKey).toBe(first.key);
    // The hand, the figure outlined on the stage, and the agent's label
    // ringed as a hovered label is.
    expect(
      document.querySelector<HTMLElement>(".isles-overlay")?.dataset.pointing,
    ).toBe("true");
    const mark = view.stage.raw.mark as {
      x0: number;
      x1: number;
      z0: number;
      z1: number;
    } | null;
    expect(mark).not.toBeNull();
    const chair = { x: island.x + seat.x, z: island.z + seat.z };
    expect(mark!.x0).toBeLessThanOrEqual(chair.x);
    expect(mark!.x1).toBeGreaterThanOrEqual(chair.x);
    expect(mark!.z0).toBeLessThanOrEqual(chair.z);
    expect(mark!.z1).toBeGreaterThanOrEqual(chair.z);
    expect(
      document.querySelector<HTMLElement>('.isles-label[data-hover="true"]'),
    ).not.toBeNull();
    // A press selects it, a ring round its figure; the next opens its chat.
    await act(async () => view.stage.tap(4, 4));
    await settle();
    expect(opened).toEqual([]);
    expect(spatialSelection.get().map(({ key }) => key)).toEqual([first.key]);
    expect(view.stage.raw.ring).toEqual(mark);
    expect(peek()).toBeNull();
    await act(async () => view.stage.tap(4, 4));
    await settle();
    expect(opened).toEqual([`${first.nodeId} history`]);
    expect(peek()).toBeNull();
    await act(async () => view.stage.hover(null));
    await settle();
    expect(
      document.querySelector<HTMLElement>(".isles-overlay")?.dataset.pointing,
    ).toBeUndefined();
    expect(view.stage.raw.mark).toBeNull();
    await view.unmount();
  });

  test("while a place is open everything else visible stays live: a desk peeks on hover and opens on a press over it, and another building replaces it on the Escape stack (owner try 6, item 10)", async () => {
    const opened: string[] = [];
    const view = await mount(fixture, {
      onOpenInspectorView: (nodeId, tab) =>
        void opened.push(`${nodeId} ${tab}`),
    } as Partial<Props>);
    const { deskSpot } = await import("./islesPlaces");
    const island = view.layout.islands.find((one) =>
      one.plots.some((plot) => plot.key === first.roomKey),
    )!;
    const plot = island.plots.find((one) => one.key === first.roomKey)!;
    const room = office.rooms.find((one) => one.key === first.roomKey)!;
    const index = room.desks.findIndex((desk) => desk.key === first.deskKey);
    const seat = deskSpot(plot, index, room.desks.length).seat;
    const onChair = new Ray(
      new Vector3(island.x + seat.x, 40, island.z + seat.z),
      new Vector3(0, -1, 0),
    );
    const peek = () => document.querySelector<HTMLElement>(".town-peek");
    const apartments = () =>
      view.press(
        view.host.querySelector<HTMLButtonElement>(
          'button[data-target="place:apartments"]',
        ),
      );
    await apartments();
    expect(view.stage.flights).toContain("campus apartments");
    view.stage.flights.length = 0;
    // A desk in a house standing open beside it: its peek on hover, its
    // chat on a second press, and the place stays open behind them.
    view.stage.raw.open = true;
    view.stage.raw.ray = onChair;
    await view.held(() => view.stage.hover({ x: 4, y: 4 }));
    expect(peek()?.dataset.agentKey).toBe(first.key);
    await act(async () => view.stage.tap(4, 4));
    await act(async () => view.stage.tap(4, 4));
    await settle();
    expect(opened).toEqual([`${first.nodeId} history`]);
    expect(view.stage.raw.closed).toEqual([]);
    await act(async () => view.stage.hover(null));
    await settle();
    // Another building pressed: the place closes and the camera goes to
    // the building, which takes the place's level.
    view.stage.raw.open = false;
    await act(async () => view.stage.tap(4, 4));
    await settle();
    const [closed] = view.stage.raw.closed;
    const house = view.stage.flights.indexOf(`campus ${first.roomKey}`);
    expect(closed?.key).toBe("apartments");
    expect(house).toBeGreaterThanOrEqual(closed!.before);
    // One Escape goes back out of the building, not into the place.
    view.stage.flights.length = 0;
    await view.key(document.body, "Escape");
    expect(openPlace.get()).toBeNull();
    expect(view.stage.placed()).toBeNull();
    expect(spatialSelection.get()).toEqual([]);
    expect(view.stage.flights).not.toContain("campus apartments");
    // Control: a press on nothing while the place is open leaves it open.
    await apartments();
    view.stage.flights.length = 0;
    view.stage.raw.closed.length = 0;
    view.stage.raw.ray = new Ray(
      new Vector3(0, 40, -9999),
      new Vector3(0, 1, 0),
    );
    await act(async () => view.stage.tap(4, 4));
    await settle();
    expect(view.stage.raw.closed).toEqual([]);
    await view.unmount();
  });

  test("hovering a building's label draws the building in front of it see-through; reaching it by keyboard while the mouse rests elsewhere drops that building out, its label hidden (port-58)", async () => {
    // Port review 45: the fade followed a hover on the building but not on
    // its label (the canvas's leave came after the label's enter), nor a
    // keyboard focus while the mouse rested on something else.
    const view = await mount();
    const [one, two] = office.rooms;
    const island = view.layout.islands.find((isle) =>
      isle.plots.some((plot) => plot.key === two!.key),
    )!;
    const plot = (key: string) => island.plots.find((one) => one.key === key)!;
    const back = plot(two!.key);
    const front = plot(one!.key);
    // Looking along the row from between it and the plaza (Herdr's order
    // runs west from the plaza): the first room's house stands in front of
    // the second's, and nothing else.
    expect(front.x).toBeGreaterThan(back.x);
    view.stage.raw.view = {
      x: island.x + back.x,
      z: island.z + back.z,
      distance: 6,
      azimuth: Math.PI / 2,
      elevation: 0.2,
    };
    // So near, the houses stand open.
    view.stage.raw.open = true;
    const ghosts = () => view.stage.raw.ghosts;
    await act(async () => view.stage.hover({ x: 4, y: 4 }));
    await settle();
    expect(ghosts()).toEqual([]);
    const label = view
      .all(".isles-label-house")
      .find((element) => element.textContent?.includes(two!.displayLabel))!;
    const canvas = document.querySelector(".isles-stage")!;
    // Onto the label: React enters it, then the canvas says it was left.
    await act(async () => {
      label.dispatchEvent(
        new window.PointerEvent("pointerover", {
          bubbles: true,
          relatedTarget: canvas,
        }) as unknown as Event,
      );
    });
    await act(async () => view.stage.hover(null));
    await settle();
    expect(ghosts()).toEqual([one!.key]);
    // Only hovered: see-through, still drawn, its label kept.
    expect(view.stage.raw.gone).toEqual([]);
    await act(async () => {
      label.dispatchEvent(
        new window.PointerEvent("pointerout", {
          bubbles: true,
          relatedTarget: canvas,
        }) as unknown as Event,
      );
    });
    await settle();
    expect(ghosts()).toEqual([]);
    // The mouse rests on the Library, and the keyboard reaches the second
    // room: the first room's house still clears for it.
    const library = plot("library");
    view.stage.raw.ray = new Ray(
      new Vector3(island.x + library.x, 40, island.z + library.z),
      new Vector3(0, -1, 0),
    );
    await act(async () => view.stage.hover({ x: 4, y: 4 }));
    await act(async () =>
      view.entry(`house:${two!.key}`)!.focus({ preventScroll: true }),
    );
    await settle();
    expect(ghosts()).toContain(one!.key);
    // The room in focus: the house before it is not drawn, nor its label.
    expect(view.stage.raw.gone).toEqual([one!.key]);
    await act(async () => view.stage.drawn());
    await settle();
    const before = view
      .all(".isles-label-house")
      .find((element) => element.textContent?.includes(one!.displayLabel));
    expect(before?.hidden).toBe(true);
    // Back out over the whole town every house is drawn again: the one
    // before the keyboard's room see-through, as before a hovered one.
    view.stage.raw.open = false;
    await act(async () => view.stage.hover(null));
    await act(async () => view.stage.drawn());
    await settle();
    expect(view.stage.raw.gone).toEqual([]);
    expect(ghosts()).toEqual([one!.key]);
    await view.unmount();
  });

  test("a room closed again but still World's selected one leaves the building in front of it drawn, from afar", async () => {
    const [one, two] = office.rooms;
    const node = [...fixture.world.nodeById.values()].find(
      (node) => officeRoomKeyForSelection(fixture.world, node.id) === two!.key,
    )!;
    const view = await mount(fixture, { selectedId: node.id });
    const island = view.layout.islands.find((isle) =>
      isle.plots.some((plot) => plot.key === two!.key),
    )!;
    const back = island.plots.find((plot) => plot.key === two!.key)!;
    // The first room's house before the second, as in the test above.
    const pose = {
      x: island.x + back.x,
      z: island.z + back.z,
      distance: 6,
      azimuth: Math.PI / 2,
      elevation: 0.2,
    };
    const look = async (distance: number) => {
      view.stage.raw.view = { ...pose, distance };
      view.stage.raw.open = distance < 25;
      await act(async () => view.stage.drawn());
      await settle();
    };
    // Close up, the room is clear.
    await look(6);
    expect(view.stage.raw.gone).toEqual([one!.key]);
    // From afar nothing before it goes, nor turns see-through.
    await look(40);
    expect(view.stage.raw.gone).toEqual([]);
    expect(view.stage.raw.ghosts).toEqual([]);
    await view.unmount();
  });

  test("a room opened from the list and closed with Escape leaves the building before it drawn, though the keyboard is back on its entry; reached anew, that building shows see-through", async () => {
    const [one, two] = office.rooms;
    const view = await mount();
    try {
      const island = view.layout.islands.find((isle) =>
        isle.plots.some((plot) => plot.key === two!.key),
      )!;
      const back = island.plots.find((plot) => plot.key === two!.key)!;
      // From afar along the row: the first room's house before the second.
      view.stage.raw.view = {
        x: island.x + back.x,
        z: island.z + back.z,
        distance: 40,
        azimuth: Math.PI / 2,
        elevation: 0.05,
      };
      const drawn = async () => {
        await act(async () => view.stage.drawn());
        await settle();
        const { ghosts, gone } = view.stage.raw;
        return gone.includes(one!.key)
          ? "gone"
          : ghosts.includes(one!.key)
            ? "see-through"
            : "drawn";
      };
      const entry = view.entry(`house:${two!.key}`)!;
      await act(async () => entry.focus());
      expect(await drawn()).toBe("see-through");
      await view.press(entry);
      expect(view.stage.flights.at(-1)).toBe(`campus ${two!.key}`);
      expect(await drawn()).toBe("drawn");
      await view.key(document.body, "Escape");
      // The keyboard is back on the entry, and the town as it was.
      expect(document.activeElement).toBe(view.entry(`house:${two!.key}`));
      expect(await drawn()).toBe("drawn");
      // Control: gone elsewhere and back, the keyboard means it again.
      await act(async () => view.entry(`house:${one!.key}`)!.focus());
      await act(async () => view.entry(`house:${two!.key}`)!.focus());
      expect(await drawn()).toBe("see-through");
      await act(async () => (document.activeElement as HTMLElement).blur());
      // Pressed by its label and closed, no keyboard on it: reached next, it
      // is meant.
      const label = view
        .all<HTMLElement>(".isles-label-house")
        .find((element) => element.textContent?.includes(two!.displayLabel))!;
      await view.press(label);
      expect(view.stage.flights.at(-1)).toBe(`campus ${two!.key}`);
      await view.key(document.body, "Escape");
      expect(document.activeElement?.closest(".isles-tree")).toBeFalsy();
      expect(await drawn()).toBe("drawn");
      await act(async () => view.entry(`house:${two!.key}`)!.focus());
      expect(await drawn()).toBe("see-through");
    } finally {
      await view.unmount();
    }
  });

  test("a room closed close up leaves the building before it drawn all through the camera's flight back, by keyboard and by mouse; its flight over, still close up, the room is clear", async () => {
    const [one, two] = office.rooms;
    const node = [...fixture.world.nodeById.values()].find(
      (node) => officeRoomKeyForSelection(fixture.world, node.id) === two!.key,
    )!;
    const view = await mount(fixture, { selectedId: node.id });
    const { raw } = view.stage;
    try {
      const island = view.layout.islands.find((isle) =>
        isle.plots.some((plot) => plot.key === two!.key),
      )!;
      const back = island.plots.find((plot) => plot.key === two!.key)!;
      raw.view = {
        x: island.x + back.x,
        z: island.z + back.z,
        distance: 6,
        azimuth: Math.PI / 2,
        elevation: 0.2,
      };
      raw.open = true;
      const entry = view.entry(`house:${two!.key}`)!;
      for (const keyboard of [true, false]) {
        if (keyboard) await act(async () => entry.focus());
        await view.press(entry);
        await act(async () => view.stage.drawn());
        expect(raw.gone).toEqual([]);
        if (!keyboard)
          await act(async () =>
            (document.activeElement as HTMLElement | null)?.blur(),
          );
        // Everything drawn from here to the flight's end.
        const seen: string[][] = [];
        const set = raw.setGhosts;
        raw.setGhosts = function (this: typeof raw, ...args) {
          set.apply(this, args);
          seen.push([...this.gone, ...this.ghosts]);
        };
        raw.flying = true;
        await view.key(document.body, "Escape");
        // A pointer resting where the room was means nothing yet either.
        if (!keyboard) {
          raw.ray = new Ray(
            new Vector3(island.x + back.x, 40, island.z + back.z),
            new Vector3(0, -1, 0),
          );
          await view.held(() => view.stage.hover({ x: 4, y: 4 }));
        }
        await act(async () => view.stage.drawn());
        raw.setGhosts = set;
        expect(seen.length).toBeGreaterThan(1);
        expect(seen.flat()).not.toContain(one!.key);
        raw.flying = false;
        await act(async () => view.stage.drawn());
        expect(raw.gone).toEqual([one!.key]);
      }
    } finally {
      await view.unmount();
    }
  });

  test("a building the keyboard or a search reached hides the labels of the rooms behind it, the houses open or not", async () => {
    // Port review 48: a search framed a tower from further than the houses
    // open, and the plates of the rooms behind it stood on its facade.
    const { islesBuildings, islesBehind } = await import("./islesSight");
    const { ISLES_FLOOR, HOUSE_HEIGHT } = await import("./islesPlaces");
    const towered = sceneOf([
      {
        name: "local",
        rooms: [
          new Array<string>(16).fill("idle"),
          ["working", "working"],
          ["idle"],
          ["idle"],
        ],
      },
    ]);
    const view = await mount(towered);
    const island = view.layout.islands[0]!;
    // Rooms stand one storey high, below each other's plates: a civic
    // building is what is tall enough to hide one.
    const civic = island.plots.filter(
      (plot) => plot.kind === "civic" && plot.key !== "town-centre",
    );
    const buildings = islesBuildings(view.layout);
    // A low look at it with a room's house straight behind it.
    let behindKey = "";
    let front = "";
    let pose = null as null | Record<string, number>;
    for (const [tall, plot] of civic.flatMap((one) =>
      island.plots.map((plot) => [one, plot] as const),
    ))
      for (let turn = 0; turn < 126 && !pose; turn++) {
        if (plot.kind !== "house") break;
        const at = {
          x: island.x + tall.x,
          z: island.z + tall.z,
          distance: 40,
          azimuth: turn / 20,
          elevation: 0.25,
        };
        const plate = {
          x: island.x + plot.x,
          y: ISLES_FLOOR + HOUSE_HEIGHT + 1.3,
          z: island.z + plot.z,
        };
        if (islesBehind(buildings, at, tall.key, plate)) {
          pose = at;
          behindKey = plot.key;
          front = tall.key;
        }
      }
    expect(pose).not.toBeNull();
    const back = towered.office.rooms.find((room) => room.key === behindKey)!;
    // Close enough that the rooms' plates read, the houses still shut;
    // each label projected apart, so none hides under another.
    view.stage.raw.open = false;
    view.stage.raw.distance = 60;
    view.stage.raw.project = ((x: number, _y: number, z: number) => ({
      x: W / 2 + (x - island.x) * 30,
      y: H / 2 + (z - island.z) * 30,
      front: true,
    })) as never;
    view.stage.raw.view = pose;
    const plate = () =>
      view
        .all(".isles-label-house")
        .find((element) =>
          element
            .querySelector(".isles-label-text")
            ?.textContent?.startsWith(back.displayLabel),
        )!;
    await act(async () => view.stage.drawn());
    await settle();
    // On the island view a room is named only while it is hovered (item 12).
    expect(plate().hidden).toBe(true);
    await view.hoverOver(plate());
    expect(plate().hidden).toBe(false);
    await act(async () =>
      view.entry(`place:${front}`)!.focus({ preventScroll: true }),
    );
    await act(async () => view.stage.drawn());
    await settle();
    expect(plate().hidden).toBe(true);
    await view.unmount();
  });

  test("a touch screen, which cannot hover, names no room on the island view at load, and names the room tapped (port-67, X20)", async () => {
    const real = globalThis.matchMedia;
    globalThis.matchMedia = ((query: string) => ({
      ...real.call(globalThis, query),
      matches: query.includes("hover: none") || query.includes("coarse"),
      addEventListener() {},
      removeEventListener() {},
    })) as typeof globalThis.matchMedia;
    const view = await mount();
    try {
      const island = view.layout.islands[0]!;
      const room = fixture.office.rooms[0]!;
      // Close enough that the rooms' plates read, the houses still shut,
      // each label projected apart.
      view.stage.raw.open = false;
      view.stage.raw.distance = 60;
      view.stage.raw.project = ((x: number, _y: number, z: number) => ({
        x: W / 2 + (x - island.x) * 30,
        y: H / 2 + (z - island.z) * 30,
        front: true,
      })) as never;
      const plate = () =>
        view
          .all(".isles-label-house")
          .find((element) =>
            element
              .querySelector(".isles-label-text")
              ?.textContent?.startsWith(room.displayLabel),
          )!;
      await act(async () => view.stage.drawn());
      await settle();
      expect(plate().hidden).toBe(true);
      // Tapped (the press focuses its entry): named.
      await act(async () =>
        view.entry(`house:${room.key}`)!.focus({ preventScroll: true }),
      );
      await act(async () => view.stage.drawn());
      await settle();
      expect(plate().hidden).toBe(false);
    } finally {
      await view.unmount();
      globalThis.matchMedia = real;
    }
  });

  test("a room pressed, on a phone or a desktop, opens on its floor and opens no Inspector, pressed again neither (owner try 6, item 2)", async () => {
    const { updateLayoutPreferences } = await import("../../layoutPreferences");
    const room = office.rooms[0]!;
    for (const mode of ["mobile", "desktop"] as const) {
      updateLayoutPreferences({ mode });
      const selected: string[] = [];
      const view = await mount(fixture, {
        onSelect: (id: string) => void selected.push(id),
      } as Partial<Props>);
      try {
        await view.press(view.entry(`house:${room.key}`));
        expect(view.stage.flights.at(-1)).toBe(`campus ${room.key}`);
        await view.press(view.entry(`house:${room.key}`));
        expect({ mode, selected }).toEqual({ mode, selected: [] });
      } finally {
        await view.unmount();
      }
    }
    updateLayoutPreferences({ mode: "auto" });
  });

  test("an agent's plate pressed closes its hover peek, and none shows on hover while it is held or carried, so the drop is in reach (owner try 6, item 4)", async () => {
    const view = await mount();
    const peek = () => document.querySelector<HTMLElement>(".town-peek");
    const plate = () =>
      [...document.querySelectorAll<HTMLElement>(".isles-label")].find(
        (one) => one.dataset.label === `agent:${first.key}`,
      )!;
    const pointer = (type: string, x: number, y: number) =>
      act(
        async () =>
          void (type === "pointerdown" ? plate() : window).dispatchEvent(
            new window.PointerEvent(type, {
              bubbles: true,
              button: 0,
              clientX: x,
              clientY: y,
            }) as unknown as Event,
          ),
      );
    // Nothing under the carried plate (the drop rules ask the page).
    const under = document.elementsFromPoint;
    document.elementsFromPoint = () => [];
    try {
      await view.hoverPeek(`agent:${first.key}`);
      expect(peek()?.dataset.agentKey).toBe(first.key);
      // Pressed: the card goes at once.
      await pointer("pointerdown", 10, 10);
      await settle();
      expect(peek()).toBeNull();
      // Hovered while held, and while carried: still none.
      await view.hoverPeek(`agent:${first.key}`);
      expect(peek()).toBeNull();
      await pointer("pointermove", 60, 60);
      await view.hoverPeek(`agent:${first.key}`);
      expect(peek()).toBeNull();
      // Let go: hovering shows it again.
      await pointer("pointerup", 60, 60);
      await view.hoverPeek(`agent:${first.key}`);
      expect(peek()?.dataset.agentKey).toBe(first.key);
    } finally {
      document.elementsFromPoint = under;
      await view.unmount();
    }
  });

  test("Escape goes back one level each time: the peek, the selection, then the building, then where the camera stood; Escape typed in a field stays there (owner try 5)", async () => {
    const view = await mount();
    const peek = () => document.querySelector<HTMLElement>(".town-peek");
    view.stage.flights.length = 0;
    // In: the agent's building, then the agent's peek on it.
    await view.press(view.entry(`house:${first.roomKey}`));
    const house = view.stage.flights.at(-1)!;
    expect(house).toBe(`campus ${first.roomKey}`);
    await view.hoverPeek(`agent:${first.key}`);
    expect(peek()?.dataset.agentKey).toBe(first.key);
    // Open chat first on the bottom row, the card's main way on (owner try
    // 5, item 9); its terminal first under ⋯ (#1847).
    expect(
      peek()!
        .querySelector<HTMLElement>(".town-peek-actions > button")
        ?.textContent?.trim(),
    ).toBe("Open chat");
    expect(
      peek()!
        .querySelector<HTMLElement>(".town-peek-more > button")
        ?.textContent?.trim(),
    ).toBe("Open terminal");
    // One Escape a level: the panel first, the camera stays.
    await view.key(document.body, "Escape");
    expect(peek()).toBeNull();
    expect(view.stage.flights.at(-1)).toBe(house);
    // Escape typed in a text field (or a terminal) is the field's: the
    // camera's level stays.
    const field = document.createElement("input");
    document.body.append(field);
    await view.key(field, "Escape");
    field.remove();
    expect(view.stage.flights.at(-1)).toBe(house);
    // An agent in it selected: Escape lets go of it, and the camera stays.
    await view.press(view.entry(`agent:${first.key}`));
    await view.key(document.body, "Escape");
    expect(spatialSelection.get()).toEqual([]);
    expect(view.stage.flights.at(-1)).toBe(house);
    // Then out of the building, back where the camera stood before it.
    await view.key(document.body, "Escape");
    expect(openPlace.get()).toBeNull();
    expect(view.stage.placed()).toBeNull();
    // Nothing left to go back to: Escape moves nothing.
    const flown = view.stage.flights.length;
    await view.key(document.body, "Escape");
    expect(view.stage.flights.length).toBe(flown);
    await view.unmount();
  });

  test("a building press opens no window, so one Escape goes back out of the building it opened and selected, closing nothing (owner try 6, item 2; owner try 5, X14)", async () => {
    const room = first.roomKey;
    const closed: string[] = [];
    const view = await mount(fixture, {
      onSelect: () => undefined,
      floatingTerminals: [],
      onCloseInspector: (id: string) => void closed.push(id),
    } as Partial<Props>);
    try {
      view.stage.flights.length = 0;
      await view.press(view.entry(`house:${room}`));
      const house = view.stage.flights.at(-1)!;
      expect(house).toBe(`campus ${first.roomKey}`);
      // Escape in a field stays there.
      const field = document.createElement("input");
      document.body.append(field);
      await view.key(field, "Escape");
      field.remove();
      expect(view.stage.flights.at(-1)).toBe(house);
      expect(openPlace.get()?.key).toBe(room);
      expect(spatialSelection.get().map(({ key }) => key)).toEqual([room]);
      // The building itself is selected: out of it and let go of in one.
      await view.key(document.body, "Escape");
      expect(openPlace.get()).toBeNull();
      expect(view.stage.placed()).toBeNull();
      expect(spatialSelection.get()).toEqual([]);
      // Its name on the map goes with it, as before it was pressed.
      expect(view.host.querySelector(".isles-label[data-focused]")).toBeNull();
      // With an agent in it selected, Escape lets go of that first.
      await view.press(view.entry(`house:${room}`));
      await view.press(view.entry(`agent:${first.key}`));
      await view.key(document.body, "Escape");
      expect(spatialSelection.get()).toEqual([]);
      expect(openPlace.get()?.key).toBe(room);
      // So does a press on the building's own floor.
      const plot = view.layout.islands
        .flatMap((one) =>
          one.plots.map((at) => ({ ...at, x: one.x + at.x, z: one.z + at.z })),
        )
        .find((at) => at.key === room)!;
      await view.press(view.entry(`agent:${first.key}`));
      expect(spatialSelection.get()).toHaveLength(1);
      view.stage.raw.ray = new Ray(
        new Vector3(plot.x, 40, plot.z),
        new Vector3(0, -1, 0),
      );
      await act(async () => view.stage.tap(4, 4));
      expect(spatialSelection.get()).toEqual([]);
      expect(openPlace.get()?.key).toBe(room);
      await view.key(document.body, "Escape");
      expect(openPlace.get()).toBeNull();
      expect(closed).toEqual([]);
    } finally {
      await view.unmount();
    }
  });

  test("a building pressed while another stands open replaces it: one Escape goes back to where the camera stood before the first (owner try 6, X30)", async () => {
    const [a, b] = office.rooms.map((room) => room.key);
    expect(b).toBeDefined();
    const view = await mount();
    try {
      view.stage.flights.length = 0;
      await view.press(view.entry(`house:${a}`));
      await view.press(view.entry(`house:${b}`));
      expect(view.stage.flights).toEqual([`campus ${a}`, `campus ${b}`]);
      await view.key(document.body, "Escape");
      expect(openPlace.get()).toBeNull();
      expect(view.stage.placed()).toBeNull();
      expect(spatialSelection.get()).toEqual([]);
      // Nothing left to go back to: the next Escape moves nothing.
      const flown = view.stage.flights.length;
      await view.key(document.body, "Escape");
      expect(view.stage.flights.length).toBe(flown);
    } finally {
      await view.unmount();
    }
  });

  test("a chat window a desk's agent pressed opened is a level too: Escape with the page focused closes it, and the next goes back as before (port-66, X14)", async () => {
    const closed: string[] = [];
    const opened: string[] = [];
    const view = await mount(fixture, {
      onOpenInspectorView: (nodeId, tab) =>
        void opened.push(`${nodeId} ${tab}`),
      floatingTerminals: [],
      onCloseInspector: (id: string) => {
        closed.push(id);
        void view.update({ floatingTerminals: [] });
      },
    } as Partial<Props>);
    await view.press(view.entry(`agent:${first.key}`));
    expect(opened).toEqual([]);
    await view.press(view.entry(`agent:${first.key}`));
    expect(opened).toEqual([`${first.nodeId} history`]);
    await view.update({ floatingTerminals: [{ nodeId: first.nodeId }] });
    await view.key(document.body, "Escape");
    await settle();
    expect(closed).toEqual([first.nodeId]);
    // Closed, it is no level: the next Escape closes nothing.
    await view.key(document.body, "Escape");
    expect(closed).toEqual([first.nodeId]);
    await view.unmount();
  });

  test("a building pressed by its label on the map (a mouse press focuses the label before its click) opens, one level: Escape goes back out of it (port-64, X14; owner try 6, item 2)", async () => {
    const room = office.rooms.find((one) => one.key === first.roomKey)!;
    const view = await mount(fixture, {
      onSelect: () => undefined,
      floatingTerminals: [],
    } as Partial<Props>);
    try {
      view.stage.flights.length = 0;
      const label = view
        .all<HTMLElement>(".isles-label-house")
        .find((element) => element.textContent?.includes(room.displayLabel))!;
      await view.hoverOver(label);
      await act(async () => label.focus());
      await view.press(label);
      expect(view.stage.flights.at(-1)).toBe(`campus ${room.key}`);
      await view.key(document.body, "Escape");
      expect(openPlace.get()).toBeNull();
      expect(view.stage.placed()).toBeNull();
      expect(spatialSelection.get()).toEqual([]);
    } finally {
      await view.unmount();
    }
  });

  test("after a close the camera keeps to its building: an open office that shrank is framed again, one whose room closed gives way to the town (owner try 5)", async () => {
    const rooms = (tower: number, last: boolean) =>
      sceneOf([
        {
          name: "local",
          rooms: [
            new Array<string>(tower).fill("idle"),
            ["working", "working"],
            ...(last ? [["idle"]] : []),
          ],
        },
      ]);
    const view = await mount(rooms(16, true));
    const island = view.layout.islands[0]!;
    const plot = (key: string) => key.replace(/^house:/, "");
    const houses = view
      .all<HTMLButtonElement>("button[data-target^='house:']")
      .map((button) => button.dataset.target!);
    const tower = houses.find((key) =>
      island.plots.some((one) => one.key === plot(key) && one.kind === "tower"),
    )!;
    view.stage.flights.length = 0;
    // The office open on its floor.
    await view.press(view.entry(tower));
    expect(view.stage.flights).toHaveLength(1);
    // Half its tabs close: it is framed again where it stands now.
    await view.show(rooms(8, true));
    expect(view.stage.flights).toHaveLength(2);
    expect(view.stage.flights[1]).toBe(`campus ${plot(tower)}`);
    // Nothing changed: the camera stays.
    await view.show(rooms(8, true));
    expect(view.stage.flights).toHaveLength(2);
    // Into the last room, then the room closes: back to the town.
    const last = houses.find((key) => key.includes("local-room-3"))!;
    await view.press(view.entry(last));
    expect(openPlace.get()?.key).toBe(plot(last));
    await view.show(rooms(8, false));
    expect(view.entry(last)).toBeNull();
    expect(openPlace.get()).toBeNull();
    expect(view.stage.placed()).toBeNull();
    await view.unmount();
  });

  test("the peek's Move opens Town's chooser for the agent's desk, and a room moves it through World", async () => {
    const view = await mount();
    await view.hoverPeek(`agent:${first.key}`);
    const move = view
      .all<HTMLButtonElement>(".town-peek button")
      .find((button) =>
        /^Move\b/.test(
          button.getAttribute("aria-label") ?? button.textContent ?? "",
        ),
      );
    expect(move).toBeDefined();
    await view.press(move);
    const chooser = view.chooser();
    expect(chooser).not.toBeNull();
    expect(chooser!.textContent).toContain(`Move ${desks[0]!.displayLabel}`);
    // The other room is a choice, as in Town.
    const other = office.rooms.find((room) => room.key !== desks[0]!.roomKey)!;
    const choice = view
      .all<HTMLButtonElement>(".town-chooser-list button")
      .find((button) => button.textContent?.includes(other.displayLabel));
    expect(choice).toBeDefined();
    await view.press(choice);
    expect(view.chooser()).toBeNull();
    // The move went to World as a placement of the desk's tab.
    expect(commands).toHaveLength(1);
    expect(JSON.stringify(commands[0])).toContain(desks[0]!.tabRef.nativeId);
    expect(JSON.stringify(commands[0])).toContain(other.workspaceRef.nativeId);
    await view.unmount();
  });

  test("moving a room's last desk asks to close the room first, and sends nothing until confirmed", async () => {
    // A room of one desk beside a room of two.
    const lone = sceneOf([
      { name: "local", rooms: [["working"], ["working", "working"]] },
    ]);
    published.mockReturnValue({
      status: "ready",
      connections: lone.connections,
    } as unknown as WorldRuntimeState);
    try {
      const view = await mount(lone);
      const desk = lone.office.deskRoster
        .map((entry) => entry.desk)
        .find(
          (one) =>
            lone.office.rooms.find((room) => room.key === one.roomKey)?.desks
              .length === 1,
        )!;
      const agent = lone.office.roster
        .map((entry) => entry.agent)
        .find((one) => one.deskKey === desk.key)!;
      await view.hoverPeek(`agent:${agent.key}`);
      await view.press(
        view
          .all<HTMLButtonElement>(".town-peek button")
          .find((button) =>
            /^Move\b/.test(
              button.getAttribute("aria-label") ?? button.textContent ?? "",
            ),
          ),
      );
      const other = lone.office.rooms.find(
        (room) => room.key !== desk.roomKey,
      )!;
      await view.press(
        view
          .all<HTMLButtonElement>(".town-chooser-list button")
          .find((button) => button.textContent?.includes(other.displayLabel)),
      );
      const confirm = () =>
        view
          .all('[role="dialog"]')
          .find((dialog) => dialog.textContent?.includes("Close the room?"));
      expect(confirm()).toBeDefined();
      expect(confirm()!.textContent).toContain("is the last desk in");
      expect(commands).toHaveLength(0);
      const button = (label: string) =>
        [...confirm()!.querySelectorAll<HTMLButtonElement>("button")].find(
          (one) => one.textContent?.trim() === label,
        );
      // Cancel sends nothing.
      await view.press(button("Cancel"));
      expect(confirm()).toBeUndefined();
      expect(commands).toHaveLength(0);
      // Asked again and confirmed, the move goes to World once.
      await view.hoverPeek(`agent:${agent.key}`);
      await view.press(
        view
          .all<HTMLButtonElement>(".town-peek button")
          .find((one) =>
            /^Move\b/.test(
              one.getAttribute("aria-label") ?? one.textContent ?? "",
            ),
          ),
      );
      await view.press(
        view
          .all<HTMLButtonElement>(".town-chooser-list button")
          .find((one) => one.textContent?.includes(other.displayLabel)),
      );
      await view.press(button("Move and close room"));
      expect(commands).toHaveLength(1);
      expect(JSON.stringify(commands[0])).toContain(desk.tabRef.nativeId);
      expect(JSON.stringify(commands[0])).toContain(
        other.workspaceRef.nativeId,
      );
      await view.unmount();
    } finally {
      published.mockReturnValue({
        status: "ready",
        connections,
      } as unknown as WorldRuntimeState);
    }
  });

  test("M on an agent in the list opens the chooser for the agent; M elsewhere or with a modifier does nothing", async () => {
    const view = await mount();
    const house = view.host.querySelector<HTMLButtonElement>(
      'button[data-target^="house:"]',
    );
    await view.key(house, "m");
    expect(view.chooser()).toBeNull();
    const agent = view.entry(`agent:${first.key}`);
    await view.key(agent, "m", { ctrlKey: true });
    expect(view.chooser()).toBeNull();
    await view.key(agent, "m");
    expect(view.chooser()?.textContent).toContain(`Move ${first.displayLabel}`);
    // The agent's other desks on its host are the choices.
    const others = desks.filter((desk) => desk.key !== first.deskKey);
    expect(view.chooserEntries().length).toBe(others.length);
    // Escape closes it without a move.
    await view.key(view.chooser(), "Escape");
    expect(view.chooser()).toBeNull();
    expect(commands).toHaveLength(0);
    await view.unmount();
  });

  test("with a place open, a search result steps out of the place before the camera flies", async () => {
    const view = await mount();
    const island = view.layout.islands[0]!;
    const result = {
      kind: "island",
      id: island.key,
      nodeId: island.key,
      label: island.label,
    } as never;
    // Control: with no place open the result flies, and nothing closes.
    view.stage.flights.length = 0;
    await act(async () => worldFinder.choose("world", "a", result));
    await settle();
    expect(view.stage.flights.some((f) => f.startsWith("island"))).toBe(true);
    expect(view.stage.raw.closed).toEqual([]);
    worldFinder.end("world");
    await view.press(
      view.host.querySelector<HTMLButtonElement>(
        'button[data-target="place:apartments"]',
      ),
    );
    expect(view.stage.flights).toContain("campus apartments");
    view.stage.flights.length = 0;
    await act(async () => worldFinder.choose("world", "b", result));
    await settle();
    const [closed] = view.stage.raw.closed;
    const flown = view.stage.flights.findIndex((f) => f.startsWith("island"));
    expect(closed?.key).toBe("apartments");
    expect(flown).toBeGreaterThanOrEqual(closed!.before);
    worldFinder.end("world");
    await view.unmount();
  });

  test("search and the list bring an agent in its room into view: a closed room opens for it, the room it sits in stays open and framed", async () => {
    const view = await mount();
    const flights = view.stage.flights;
    const [, second] = agents.filter(
      (agent) => agent.roomKey === first.roomKey,
    );
    const other = agents.find((agent) => agent.roomKey !== first.roomKey)!;
    const find = async (query: string, agent: typeof first) => {
      flights.length = 0;
      view.stage.raw.seen.length = 0;
      await act(async () =>
        worldFinder.choose("world", query, {
          kind: "agent",
          id: agent.key,
          nodeId: agent.nodeId,
          label: agent.displayLabel,
        } as never),
      );
      await settle();
      worldFinder.end("world");
    };
    const list = async (agent: typeof first) => {
      flights.length = 0;
      view.stage.raw.seen.length = 0;
      await act(async () =>
        view.entry(`agent:${agent.key}`)!.focus({ preventScroll: true }),
      );
      await settle();
    };
    const current = (agent: typeof first) =>
      view.entry(`agent:${agent.key}`)?.getAttribute("aria-current");
    // From the town, its room opens instead of a flight over its roof.
    await find("a", first);
    expect(openPlace.get()?.key).toBe(first.roomKey);
    expect(flights).toEqual([`campus ${first.roomKey}`]);
    expect(current(first)).toBe("true");
    // The camera is asked to show it: an office can be wider than a phone.
    expect(view.stage.raw.seen).toHaveLength(1);
    const [seat] = view.stage.raw.seen;
    // Another agent there, searched or stepped to: the room stays, and the
    // camera is asked for that desk (islesStageCamera.test.ts: it stays when
    // the desk is in sight).
    await find("b", second!);
    expect(openPlace.get()?.key).toBe(first.roomKey);
    expect(flights).toEqual([]);
    expect(current(second!)).toBe("true");
    expect(view.stage.raw.seen).toHaveLength(1);
    expect(view.stage.raw.seen[0]).not.toBe(seat);
    await list(first);
    expect(openPlace.get()?.key).toBe(first.roomKey);
    expect(flights).toEqual([]);
    expect(current(first)).toBe("true");
    expect(view.stage.raw.seen).toEqual([seat!]);
    // One in the next room, from the list: that room opens instead.
    await list(other);
    expect(openPlace.get()?.key).toBe(other.roomKey);
    expect(flights).toEqual([`campus ${other.roomKey}`]);
    // Its neighbour waits outside, not at its desk: the room closes and the
    // camera goes to where it stands.
    const waiting = agents.find((agent) => agent.semanticStatus === "blocked")!;
    expect(waiting.roomKey).toBe(other.roomKey);
    await list(waiting);
    expect(openPlace.get()).toBeNull();
    expect(flights.some((one) => one.startsWith("focus"))).toBe(true);
    await list(other);
    expect(openPlace.get()?.key).toBe(other.roomKey);
    // Stepped to a house, the room closes and the keyboard keeps its place;
    // so it does when Escape closes a room from another entry than opened it.
    const resting = view.entry(`house:${first.roomKey}`)!;
    await act(async () => resting.focus({ preventScroll: true }));
    await settle();
    expect(openPlace.get()).toBeNull();
    expect(document.activeElement).toBe(resting);
    await list(first);
    await list(second!);
    await view.key(view.entry(`agent:${second!.key}`)!, "Escape");
    expect(openPlace.get()).toBeNull();
    expect(document.activeElement).toBe(view.entry(`agent:${second!.key}`));
    // Opened from the list, a building gives the keyboard back to its entry
    // as it closes, and the camera goes back, not to the entry.
    const university = view.entry("place:university")!;
    await act(async () => university.focus({ preventScroll: true }));
    await view.press(university);
    expect(openPlace.get()?.key).toBe("university");
    await act(async () => university.blur());
    flights.length = 0;
    await view.key(document.body, "Escape");
    expect(openPlace.get()).toBeNull();
    expect(document.activeElement).toBe(university);
    expect(flights.filter((one) => one.startsWith("focus"))).toEqual([]);
    // With a building open, that closes and the room opens.
    await view.press(view.entry("place:university"));
    expect(openPlace.get()?.key).toBe("university");
    await find("c", first);
    expect(openPlace.get()?.key).toBe(first.roomKey);
    await view.key(document.body, "Escape");
    await view.unmount();
  });

  test("R takes the roofs off and never moves the camera, V looks straight down; a stage that comes later is told", async () => {
    islesPlanView.reset();
    const view = await mount();
    const { raw } = view.stage;
    const seen = () => ({ roofless: raw.roofless, down: raw.down });
    expect(seen()).toEqual({ roofless: false, down: false });
    (document.activeElement as HTMLElement | null)?.blur();
    const flights = [...view.stage.flights];
    await view.key(document.body, "r", { code: "KeyR" });
    expect(seen()).toEqual({ roofless: true, down: false });
    await view.key(document.body, "v", { code: "KeyV" });
    expect(seen()).toEqual({ roofless: true, down: true });
    await view.key(document.body, "r", { code: "KeyR" });
    expect(seen()).toEqual({ roofless: false, down: true });
    await view.key(document.body, "r", { code: "KeyR" });
    await view.key(document.body, "v", { code: "KeyV" });
    expect(view.stage.flights).toEqual(flights);
    await view.unmount();
    const again = await mount();
    expect(again.stage.raw.roofless).toBe(true);
    expect(again.stage.raw.down).toBe(false);
    await again.key(document.body, "r", { code: "KeyR" });
    expect(again.stage.raw.roofless).toBe(false);
    await again.unmount();
    islesPlanView.reset();
  });

  test("the map is drawn again as soon as the town has made room: a building opened, opened right after a room closed, and closed", async () => {
    let now = 0;
    let frames: FrameRequestCallback[] = [];
    const restore = injectClock({
      monotonic: () => now,
      requestAnimationFrame: (callback) => frames.push(callback),
      cancelAnimationFrame: () => {},
    });
    try {
      const view = await mount();
      // The town spreads by a metre in ten for each building that is open.
      view.stage.raw.makeRoom = (all: unknown) => {
        let by = 1;
        for (const { open } of all as { open: number }[]) by += open / 10;
        setMakeRoom(({ x, z }) => ({ x: x * by, z: z * by + (by - 1) * 40 }));
      };
      const rest = async () => {
        for (let n = 0; n < 100 && frames.length; n++) {
          now += 50;
          const next = frames;
          frames = [];
          await act(async () => next.forEach((frame) => frame(now)));
        }
        expect(frames).toEqual([]);
      };
      const box = () =>
        view.host.querySelector(".isles-minimap svg")!.getAttribute("viewBox");
      const shut = box();
      await view.press(view.entry("place:university"));
      await rest();
      const open = box();
      expect(open).not.toBe(shut);
      await view.key(document.body, "Escape");
      await rest();
      expect(box()).toBe(shut);
      await view.press(view.entry(`house:${first.roomKey}`));
      await rest();
      await view.key(document.body, "Escape");
      await view.press(view.entry("place:university"));
      await rest();
      expect(box()).toBe(open);
      await view.unmount();
    } finally {
      setMakeRoom(null);
      restore();
    }
  });

  test("N on the page as it loads goes to the agent that needs you; with the University open it leaves it first, then goes", async () => {
    const waiting = agents.find((agent) => agent.semanticStatus === "blocked")!;
    const leaf = townLeaf(fixture.world, waiting.nodeId)!;
    publishNeedsYouForFixture(publishedNeedsYou({ blocked: [leaf] }));
    const view = await mount();
    const spot = view.stage.flights;
    spot.length = 0;
    (document.activeElement as HTMLElement | null)?.blur();
    await view.key(document.body, "n", { code: "KeyN" });
    expect(spatialSelection.get().map(({ key }) => key)).toEqual([waiting.key]);
    expect(needsYouState().open).toBe(false);
    const flight = spot.find((one) => one.startsWith("focus"))!;
    expect(flight).toBeDefined();
    expect(
      view.entry(`agent:${waiting.key}`)?.getAttribute("aria-current"),
    ).toBe("true");
    await view.press(view.entry("place:university"));
    expect(openPlace.get()).not.toBeNull();
    spot.length = 0;
    await view.key(document.body, "n", { code: "KeyN" });
    expect(openPlace.get()).toBeNull();
    expect(view.stage.placed()).toBeNull();
    // The camera goes to the agent last, after the place let it go.
    expect(spot.filter((one) => /^(focus|back)/.test(one))).toEqual([flight]);
    expect(spot.at(-1)).toBe(flight);
    expect(spatialSelection.get().map(({ key }) => key)).toEqual([waiting.key]);
    publishNeedsYouForFixture(null);
    await view.unmount();
  });

  test("a press selects what it lands on, held with its connection and generation; a press on nothing selects nothing", async () => {
    const view = await mount();
    await view.press(view.entry(`house:${first.roomKey}`));
    expect(spatialSelection.get()).toEqual([
      spatialRef(office, "room", first.roomKey)!,
    ]);
    await view.press(view.entry(`agent:${first.key}`));
    expect(spatialSelection.get()).toEqual([
      {
        kind: "agent",
        key: first.key,
        connectionId: first.currentPaneRef.connectionId,
        generation: first.currentPaneRef.generation,
      },
    ]);
    // Open ground lets go of it, and the room stays open.
    await act(async () => view.stage.tap(1, 1));
    expect(spatialSelection.get()).toEqual([]);
    expect(openPlace.get()?.key).toBe(first.roomKey);
    await view.key(document.body, "Escape");
    expect(openPlace.get()).toBeNull();
    await view.press(view.entry(`agent:${first.key}`));
    expect(spatialSelection.get()).toHaveLength(1);
    await act(async () => view.stage.tap(1, 1));
    expect(spatialSelection.get()).toEqual([]);
    await view.unmount();
  });

  test("the town centre opens the center ring, whose Buildings open a place in place; the University opens in place", async () => {
    const view = await mount();
    view.stage.flights.length = 0;
    await view.press(view.entry("place:town-centre"));
    const ring = document.querySelector<HTMLElement>(".town-center-ring");
    expect(ring).not.toBeNull();
    // As the prototype's open Town hall: the camera flies to the hall's
    // steps, just in front of the hall on the plaza.
    const home = view.layout.islands.find((island) => island.home)!;
    const hall = {
      x: Math.round(home.x + ISLES_TOWN_HALL.x),
      z: Math.round(home.z + ISLES_TOWN_HALL.z + ISLES_TOWN_HALL.d / 2 - 0.6),
    };
    expect(view.stage.flights).toEqual([`focus ${hall.x},${hall.z}`]);
    const action = (id: string) =>
      document.querySelector<HTMLButtonElement>(
        `.town-center-action[data-action="${id}"]`,
      );
    expect(action("launch")).not.toBeNull();
    expect(action("master")).not.toBeNull();
    await view.press(action("buildings"));
    expect(action("apartments")).not.toBeNull();
    await view.press(action("apartments"));
    expect(document.querySelector(".town-center-ring")).toBeNull();
    expect(view.stage.flights).toContain("campus apartments");
    await view.unmount();
    const again = await mount();
    await again.press(again.entry("place:university"));
    expect(again.stage.flights).toContain("campus university");
    expect(document.querySelector(".isles-card-note")).toBeNull();
    await again.unmount();
  });

  test("with a Town master held, the town centre still opens at the hall; only its desk row, chosen, takes the camera to its desk and opens its peek there (port-54's ruling, port-57 T2)", async () => {
    const { agent } = fixture.office.roster[0]!;
    const leaf = fixture.world.leaves.find((one) => one.id === agent.key)!;
    publishProfilesForFixture({
      town_master: {
        connection_id: leaf.connectionId,
        terminal_id: leaf.terminalId!,
      },
      agents: [],
    });
    const opened: string[] = [];
    const view = await mount(fixture, {
      onOpenInspectorView: (nodeId, tab) =>
        void opened.push(`${nodeId} ${tab}`),
    });
    view.stage.flights.length = 0;
    await view.press(view.entry("place:town-centre"));
    // The Town centre opens as before: the hall in view, its ring open,
    // no flight away and no peek.
    const home = view.layout.islands.find((island) => island.home)!;
    const hall = {
      x: Math.round(home.x + ISLES_TOWN_HALL.x),
      z: Math.round(home.z + ISLES_TOWN_HALL.z + ISLES_TOWN_HALL.d / 2 - 0.6),
    };
    expect(document.querySelector(".town-center-ring")).not.toBeNull();
    expect(view.stage.flights).toEqual([`focus ${hall.x},${hall.z}`]);
    expect(document.querySelector(".town-peek")).toBeNull();
    // Chosen, its desk row takes the camera there.
    view.stage.flights.length = 0;
    await view.press(
      document.querySelector<HTMLButtonElement>(
        '.town-center-action[data-action="master-desk"]',
      ),
    );
    await settle();
    expect(document.querySelector(".town-center-ring")).toBeNull();
    // One flight, to its room's close-up, where it sits.
    const room = view.layout.islands
      .flatMap((island) =>
        island.plots.map((plot) => ({
          x: Math.round(island.x + plot.x),
          z: Math.round(island.z + plot.z),
          key: plot.key,
        })),
      )
      .find((plot) => plot.key === agent.roomKey)!;
    expect(view.stage.flights).toEqual([`house ${room.x},${room.z}`]);
    // Its peek, not a window over the hall: its chat opens from there.
    const peek = document.querySelector<HTMLElement>(".town-peek");
    expect(peek?.dataset.agentKey).toBe(agent.key);
    expect(opened).toEqual([]);
    const chat = view
      .all<HTMLButtonElement>(".town-peek button")
      .find((button) =>
        /^(Open chat|Follow up)$/.test(button.textContent ?? ""),
      );
    await view.press(chat);
    expect(opened).toEqual([`${agent.nodeId} history`]);
    publishProfilesForFixture(null);
    await view.unmount();
  });

  test("a desk no agent sits at opens its terminal, as Town's does; a room's + opens its launcher there, or says why it can't", async () => {
    const shells = sceneOf([
      { name: "local", rooms: [["working", "shell"], ["idle"]] },
    ]);
    const [room, other] = shells.office.rooms;
    const shell = room!.desks[1]!;
    const opened: string[] = [];
    const launched: string[] = [];
    const view = await mount(shells, {
      onOpenTerminal: async (nodeId) => void opened.push(nodeId),
      roomActions: {
        showCreateSeat: () => true,
        canCreateSeat: (key) => key === room!.key,
        createSeatReason: (key) =>
          key === room!.key ? null : "The host is reconnecting.",
        onNewAgent: (key) => void launched.push(key),
      },
    });
    // The agent's desk is its agent's: only the shell's desk is a target.
    expect(view.entry(`desk:${room!.desks[0]!.key}`)).toBeNull();
    await view.press(view.entry(`desk:${shell.key}`));
    expect(opened).toEqual([shell.terminalSelectionKeys[0]!]);
    expect(document.querySelector(".town-peek")).toBeNull();
    await view.press(view.entry(`seat:${room!.key}`));
    expect(launched).toEqual([room!.key]);
    await view.press(view.entry(`seat:${other!.key}`));
    expect(launched).toEqual([room!.key]);
    expect(
      document.querySelector('.isles-overlay [role="status"]')?.textContent,
    ).toBe("The host is reconnecting.");
    await view.unmount();
  });

  test("an agent's peek lists the other panes at its desk, each with its state and its own Open terminal, as Town's does", async () => {
    // The owner's try 2: a tab with several panes is one desk.
    const shared = sceneOf([
      { name: "local", rooms: [["working+working+shell", "idle"]] },
    ]);
    const desk = shared.office.rooms[0]!.desks[0]!;
    const [one, two] = shared.office.roster
      .map(({ agent }) => agent)
      .filter((agent) => agent.deskKey === desk.key);
    const shell = shared.office.paneRoster
      .map(({ device }) => device)
      .find((device) => device.deskKey === desk.key && !device.agentKey)!;
    const opened: string[] = [];
    const view = await mount(shared, {
      onOpenTerminal: async (nodeId) => void opened.push(nodeId),
    });
    // Each agent at the desk is its own target.
    expect(view.entry(`agent:${one!.key}`)).not.toBeNull();
    expect(view.entry(`agent:${two!.key}`)).not.toBeNull();
    await view.hoverPeek(`agent:${one!.key}`);
    const rows = view.all(".town-peek-mates li");
    expect(rows.map((row) => row.querySelector("b")?.textContent)).toEqual([
      two!.displayLabel,
      shell.displayLabel,
    ]);
    expect(
      rows.map((row) => row.querySelector(".town-pill")?.textContent),
    ).toEqual(["Working", "Shell"]);
    // Each pill in its state's colours; a shell's its own, light on dark.
    expect(
      rows.map((row) => row.querySelector(".town-pill")?.className),
    ).toEqual(["town-pill town-pill-working", "town-pill town-pill-shell"]);
    const open = view.all<HTMLButtonElement>(".town-peek-mates button");
    expect(open.map((button) => button.getAttribute("aria-label"))).toEqual([
      `Open ${two!.displayLabel}'s terminal`,
      `Open ${shell.displayLabel}'s terminal`,
    ]);
    await view.press(open[1]!);
    expect(opened).toEqual([shell.nodeId]);
    expect(document.querySelector(".town-peek")).toBeNull();
    await view.hoverPeek(`agent:${one!.key}`);
    await view.press(
      view.all<HTMLButtonElement>(".town-peek-mates button")[0]!,
    );
    expect(opened).toEqual([shell.nodeId, two!.nodeId]);
    await view.unmount();
  });

  test("the Bus depot is named at home, and pressing it opens the bin, as the bus does", async () => {
    const view = await mount();
    const depot = view.entry("place:bus-depot");
    expect(depot?.textContent).toContain("Bus depot");
    let opened = 0;
    const count = () => {
      opened += 1;
    };
    window.addEventListener(WORLD_BIN_OPEN_EVENT, count);
    try {
      await view.press(depot);
    } finally {
      window.removeEventListener(WORLD_BIN_OPEN_EVENT, count);
    }
    expect(opened).toBe(1);
  });

  test("each island's bin bus stop is named and opens the bin; the bus pressed on a trip stops, as Town's (owner try 4, step 8)", async () => {
    const view = await mount();
    const stops = fixture.layout.islands.map((island) =>
      view.entry(`stop:${island.key}`),
    );
    for (const stop of stops) expect(stop?.textContent).toBe("Bin bus stop");
    let opened = 0;
    const count = () => {
      opened += 1;
    };
    window.addEventListener(WORLD_BIN_OPEN_EVENT, count);
    try {
      view.stage.flights.length = 0;
      await view.press(stops[0]!);
      expect(opened).toBe(1);
      expect(view.stage.flights).toHaveLength(1);
      // The bus is out on a trip: a press on it stops it and opens the bin.
      bin.calls.length = 0;
      // One of the fixture's agents rides this trip, its stop not reached.
      const { agent: rider } = fixture.office.roster[0]!;
      const pane = rider.currentPaneRef;
      bin.state = {
        epoch: "e",
        revision: 2,
        entries: [
          {
            id: "ride-1",
            connection_id: pane.connectionId,
            connection_generation: pane.generation,
            workspace_id: "w",
            tab_id: "t",
            pane_id: pane.nativeId,
            terminal_id: "term",
            label: "rider",
            view: "world",
            riding: true,
            preserve_tab: false,
          },
        ],
        closing: [],
        outcomes: [],
        bus: {
          speed_kmh: 36,
          route_m: 500,
          trip_ms: 60_000,
          elapsed_ms: 1_000,
          stopped: false,
          trip: 1,
          next_ms: null,
          next_route_m: 0,
          next_trip_ms: 0,
          next_measured: false,
        },
      };
      await act(async () => {
        await worldBinStore().refresh();
      });
      // Every point projects to the stage's middle: the bus is there.
      await act(async () => view.stage.tap(W / 2, H / 2));
      expect(bin.calls).toContain("world.bin.pause");
      expect(opened).toBe(2);
      // Far from it, a press is not the bus's.
      bin.calls.length = 0;
      await act(async () => view.stage.tap(4, 4));
      expect(bin.calls).not.toContain("world.bin.pause");
      // No label or speed stands over it (owner try 6, item 14): its card
      // shows only with the pointer on it, and pressed it stops the bus as
      // the bus does (port-62).
      const shown = () =>
        [
          ...document.querySelectorAll<HTMLButtonElement>(".isles-bus-tag"),
        ].filter((card) => !card.hidden);
      expect(shown()).toHaveLength(0);
      await act(async () => view.stage.hover({ x: 4, y: 4 }));
      expect(shown()).toHaveLength(0);
      await act(async () => view.stage.hover({ x: W / 2, y: H / 2 }));
      expect(shown()).toHaveLength(1);
      const tag = shown()[0];
      expect(tag?.textContent).toBe("Bus · 0 aboard · Stop");
      expect(tag?.textContent).not.toContain("km/h");
      expect(tag?.getAttribute("aria-label")).toBe(
        "The bus, 0 aboard: stop it",
      );
      await act(async () => tag!.click());
      expect(bin.calls).toContain("world.bin.pause");
      // The bin's tray hears it still waits at its stop (port-63).
      expect(worldBinStore().get().yet).toEqual(["ride-1"]);
    } finally {
      window.removeEventListener(WORLD_BIN_OPEN_EVENT, count);
      bin.state = null;
      await view.unmount();
    }
  });

  test("an agent's plate rested on a bin bus stop goes in the bin, from the World view; a plate let go elsewhere, too soon, or only pressed, does not (owner try 4, step 8)", async () => {
    const view = await mount();
    const plate = document.querySelector<HTMLElement>(
      '.isles-label[data-label^="agent:"]',
    )!;
    const stop = document.querySelector<HTMLElement>(
      '.isles-label[data-bin-drop][class~="isles-label-stop"]',
    )!;
    expect(plate).not.toBeNull();
    expect(stop).not.toBeNull();
    const under = document.elementsFromPoint;
    const pointer = (type: string, at: number, on: EventTarget = window) =>
      act(() => {
        on.dispatchEvent(
          new MouseEvent(type, {
            bubbles: true,
            clientX: at,
            clientY: at,
            button: 0,
          }),
        );
      });
    /** Carried over `over`; rested there till it arms (binDrop.ts) unless `rest` is false. */
    const drag = async (over: Element | null, rest = true) => {
      document.elementsFromPoint = () => (over ? [over] : []);
      const timers = new Map<number, () => void>();
      let id = 1e9;
      const restore = injectClock({
        setTimeout: (callback) => (timers.set(++id, callback), id),
        clearTimeout: (timer) => {
          if (timer !== undefined && timer > 1e9) timers.delete(timer);
          else globalThis.clearTimeout(timer);
        },
      });
      try {
        pointer("pointerdown", 100, plate);
        pointer("pointermove", 140);
      } finally {
        restore();
      }
      if (rest)
        act(() => {
          for (const callback of timers.values()) callback();
        });
      pointer("pointerup", 140);
      plate.click();
      await settle();
    };
    try {
      bin.calls.length = 0;
      await drag(null);
      expect(bin.calls).not.toContain("world.bin.add");
      // Let go on the stop before it armed: nothing goes in (owner try 6, item 15).
      await drag(stop, false);
      expect(bin.calls).not.toContain("world.bin.add");
      await drag(stop);
      expect(bin.calls.filter((call) => call === "world.bin.add")).toHaveLength(
        1,
      );
      // The press that ends the drag opened nothing; a press alone is the plate's.
      expect(document.querySelector(".town-peek")).toBeNull();
      bin.calls.length = 0;
      pointer("pointerdown", 100, plate);
      pointer("pointerup", 100);
      await settle();
      expect(bin.calls).not.toContain("world.bin.add");
      expect(document.querySelector(".isles-bin-carry")).toBeNull();
    } finally {
      document.elementsFromPoint = under;
      await view.unmount();
    }
  });

  test("an agent's peek puts it in the bin, as its window's More does (port-58)", async () => {
    const view = await mount();
    const plate = document.querySelector<HTMLElement>(
      '.isles-label[data-label^="agent:"]',
    )!;
    try {
      bin.calls.length = 0;
      await view.hoverPeek(plate.dataset.label!);
      const put = document.querySelector<HTMLButtonElement>(
        ".town-peek .town-peek-bin",
      );
      expect(put?.getAttribute("aria-label")).toMatch(/^Put .+ in the bin$/);
      await view.press(put!);
      await settle();
      expect(bin.calls.filter((call) => call === "world.bin.add")).toHaveLength(
        1,
      );
      expect(document.querySelector(".town-peek")).toBeNull();
    } finally {
      await view.unmount();
    }
  });

  test("with GitHub off the quay stands empty, says to connect GitHub, and pressing it opens Integrations", async () => {
    const now = Date.now();
    await act(async () => {
      worldSourcesStore.publishSettled({
        observedAt: now,
        refreshing: false,
        sources: [
          {
            id: "github" as const,
            label: "GitHub",
            enabled: false,
            state: "disabled",
            detail: "Off",
            checkedAt: now,
            lastSuccessAt: null,
            itemCount: 0,
            config: { kind: "github" as const, mergedDays: 7, repos: [] },
          },
        ],
        items: [],
        links: [],
        actions: [],
      });
    });
    const view = await mount();
    const quay = view.entry("place:shipyard");
    expect(quay?.textContent).toContain("Shipyard");
    await view.press(quay);
    const window = document.querySelector<HTMLElement>(
      '[data-place-window="integrations"]',
    );
    expect(window?.getAttribute("aria-label")).toBe("Integrations");
    await view.unmount();
  });

  /* ---------- Hands and signs ---------- */
  const refs = (list: readonly { key: string }[]) =>
    list.map(({ key }) => spatialRef(fixture.office, "agent", key)!);
  const chosen = () => spatialSelection.get().map(({ key }) => key);

  test("selected agents wear a ring; Escape lets go of them; rooms carry their names and the lights of those that need you", async () => {
    const view = await mount();
    const { signs } = view.stage.raw;
    expect(signs.names!.length).toBe(fixture.office.rooms.length);
    expect(signs.lights!.flatMap((light) => light.agents).sort()).toEqual(
      fixture.scene.agents
        .filter(
          ({ mark, grey }) => !grey && (mark === "blocked" || mark === "ask"),
        )
        .map(({ key }) => key)
        .sort(),
    );
    await act(async () => spatialSelection.set(refs(agents.slice(0, 2))));
    // The last one's ring is the one its card tells of; the others' are signs.
    expect(signs.selected).toHaveLength(1);
    expect(view.stage.raw.ring).not.toBeNull();
    expect(view.stage.raw.ring).not.toEqual(signs.selected![0]);
    expect(view.host.querySelector(".play-card b")?.textContent).toBe(
      agents[1]!.displayLabel,
    );
    expect(view.host.querySelector(".isles-select-bar")?.textContent).toContain(
      "2 agents selected",
    );
    await view.key(document.body, "Escape");
    expect(chosen()).toEqual([]);
    expect(signs.selected).toEqual([]);
    expect(view.stage.raw.ring).toBeNull();
    expect(view.host.querySelector(".isles-select-bar")).toBeNull();
    await view.unmount();
  });

  test("a press on one of several selected agents selects it alone; the next opens its chat", async () => {
    const opened: string[] = [];
    const view = await mount(fixture, {
      onOpenInspectorView: (id: string, tab: string) =>
        void opened.push(`${id} ${tab}`),
    } as Partial<Props>);
    const [one, two] = agents;
    await act(async () => spatialSelection.set(refs([one!, two!])));
    await view.press(view.entry(`agent:${two!.key}`));
    expect({ opened, chosen: chosen() }).toEqual({
      opened: [],
      chosen: [two!.key],
    });
    await view.press(view.entry(`agent:${two!.key}`));
    expect(opened).toEqual([`${two!.nodeId} history`]);
    await act(async () => spatialSelection.set([]));
    await view.unmount();
  });

  test("Escape typed in a terminal is the terminal's, with agents selected, while Select is on and while an order waits", async () => {
    const { updateLayoutPreferences } = await import("../../layoutPreferences");
    updateLayoutPreferences({ mode: "mobile" });
    const terminal = document.createElement("div");
    terminal.className = "xterm";
    const input = document.createElement("textarea");
    terminal.append(input);
    document.body.append(terminal);
    let reached = 0;
    input.addEventListener("keydown", () => void (reached += 1));
    try {
      const view = await mount();
      const button = (name: string) =>
        [
          ...view.host.querySelectorAll<HTMLButtonElement>(
            ".isles-select-bar button, .isles-select-button",
          ),
        ].find((one) => (one.ariaLabel ?? one.textContent)?.includes(name))!;
      await act(async () => spatialSelection.set(refs([first])));
      await view.key(input, "Escape");
      expect({ reached, chosen: chosen() }).toEqual({
        reached: 1,
        chosen: [first.key],
      });
      await view.press(button("Move or message"));
      await view.key(input, "Escape");
      expect(reached).toBe(2);
      expect(button("Cancel")).toBeDefined();
      await view.press(button("Cancel"));
      await act(async () => spatialSelection.set([]));
      await view.press(button("Select"));
      await view.key(input, "Escape");
      expect(reached).toBe(3);
      expect(view.stage.raw.selecting).toBe(true);
      await view.unmount();
    } finally {
      terminal.remove();
      updateLayoutPreferences({ mode: "auto" });
    }
  });

  test("with Select on, a tap on an agent's name selects it once: the click that follows is that tap's, a key's is its own", async () => {
    const { updateLayoutPreferences } = await import("../../layoutPreferences");
    const { deskSpot } = await import("./islesPlaces");
    updateLayoutPreferences({ mode: "mobile" });
    try {
      const view = await mount();
      const { layout, stage } = view;
      const island = layout.islands.find((one) =>
        one.plots.some((plot) => plot.key === first.roomKey),
      )!;
      const plot = island.plots.find((one) => one.key === first.roomKey)!;
      const room = office.rooms.find((one) => one.key === first.roomKey)!;
      const index = room.desks.findIndex((desk) => desk.key === first.deskKey);
      const seat = deskSpot(plot, index, room.desks.length).seat;
      stage.raw.open = true;
      stage.raw.ray = new Ray(
        new Vector3(island.x + seat.x, 40, island.z + seat.z),
        new Vector3(0, -1, 0),
      );
      await view.press(
        view.host.querySelector<HTMLElement>(".isles-select-button"),
      );
      // This view's own: the page may still hold another's.
      const name = [
        ...view.host.querySelectorAll<HTMLElement>(".isles-label"),
      ].find((one) => one.dataset.label === `agent:${first.key}`)!;
      const click = (detail: number) =>
        act(async () => {
          name.dispatchEvent(
            new window.MouseEvent("click", {
              bubbles: true,
              detail,
            }) as unknown as Event,
          );
        });
      // As a finger does it: down on the name, the map's tap, then the click.
      const tap = async () => {
        await act(async () => {
          name.dispatchEvent(
            new window.PointerEvent("pointerdown", {
              bubbles: true,
              pointerType: "touch",
              button: 0,
            }) as unknown as Event,
          );
        });
        await act(async () => stage.tap(4, 4));
        await click(1);
      };
      await tap();
      expect(chosen()).toEqual([first.key]);
      await tap();
      expect(chosen()).toEqual([]);
      await click(0);
      expect(chosen()).toEqual([first.key]);
      await act(async () => spatialSelection.set([]));
      await view.unmount();
    } finally {
      updateLayoutPreferences({ mode: "auto" });
    }
  });

  test("on a phone Select makes a press add or remove an agent; Move then waits for the place, and Cancel lets it be", async () => {
    const { updateLayoutPreferences } = await import("../../layoutPreferences");
    updateLayoutPreferences({ mode: "mobile" });
    try {
      const view = await mount();
      const button = (name: string) =>
        [
          ...view.host.querySelectorAll<HTMLButtonElement>(
            ".isles-select-bar button, .isles-select-button",
          ),
        ].find((one) => (one.ariaLabel ?? one.textContent)?.includes(name))!;
      const [one, two] = agents;
      await view.press(button("Select"));
      expect(view.stage.raw.selecting).toBe(true);
      await view.press(view.entry(`agent:${one!.key}`));
      // The sheet makes way: the map under it is drawn and tapped on.
      const sheet = () => view.host.querySelector(".play-card");
      expect(sheet()?.hasAttribute("data-under")).toBe(true);
      await view.press(view.entry(`agent:${two!.key}`));
      expect(chosen()).toEqual([one!.key, two!.key]);
      expect(document.querySelector(".town-peek")).toBeNull();
      await view.press(view.entry(`agent:${two!.key}`));
      expect(chosen()).toEqual([one!.key]);
      await view.press(button("Move or message"));
      // One finger moves the map again while the place is found.
      expect(view.stage.raw.selecting).toBe(false);
      const flown = view.stage.flights.length;
      // Its own room can't take it: said, and still waiting.
      await view.press(view.entry(`house:${one!.roomKey}`));
      expect(view.stage.flights.length).toBe(flown);
      expect(view.host.textContent).toContain("already");
      expect(button("Cancel")).toBeDefined();
      expect(sheet()?.hasAttribute("data-under")).toBe(true);
      await view.press(button("Cancel"));
      expect(sheet()?.hasAttribute("data-under")).toBe(false);
      expect(button("Move or message")).toBeDefined();
      expect(chosen()).toEqual([one!.key]);
      await act(async () => spatialSelection.set([]));
      await view.unmount();
    } finally {
      updateLayoutPreferences({ mode: "auto" });
    }
  });

  test("with a building open, a press on open ground lets go of the selection and leaves it open", async () => {
    const view = await mount();
    await view.press(view.entry("place:university"));
    const open = openPlace.get();
    expect(open).not.toBeNull();
    await act(async () => spatialSelection.set(refs([first])));
    await act(async () => view.stage.tap(4, 4));
    expect(chosen()).toEqual([]);
    expect(openPlace.get()).toEqual(open);
    await view.unmount();
  });

  test("with a room open on its floor the hands and the orders stay, and its own floor lets go of the selection", async () => {
    const view = await mount();
    await view.press(view.entry(`house:${first.roomKey}`));
    expect(openPlace.get()?.key).toBe(first.roomKey);
    await act(async () => spatialSelection.set(refs(agents.slice(0, 2))));
    expect(view.host.querySelector(".isles-select-bar")).not.toBeNull();
    await act(async () => view.stage.tap(4, 4));
    expect(chosen()).toEqual([]);
    expect(openPlace.get()?.key).toBe(first.roomKey);
    await view.unmount();
  });

  test("a figure dragged by the stage's hands lights the rooms that take it, and Escape ends only the drag", async () => {
    const view = await mount();
    const { raw } = view.stage;
    document.elementsFromPoint = (() => []) as never;
    const hand = (move: IslesHandMove) =>
      act(async () => raw.hands.forEach((listener) => listener(move)));
    await act(async () => spatialSelection.set(refs([first])));
    const at = { x: 10, y: 10 };
    await hand({ type: "lift", key: `agent:${first.key}`, at, held: false });
    expect(document.querySelector(".isles-bin-carry")).not.toBeNull();
    expect(raw.signs.answers?.get(first.roomKey)).toBeString();
    const flights = raw.hands.size && view.stage.flights.length;
    await view.key(document.body, "Escape");
    expect(document.querySelector(".isles-bin-carry")).toBeNull();
    expect(raw.signs.answers).toBeNull();
    expect(chosen()).toEqual([first.key]);
    expect(view.stage.flights.length).toBe(flights);
    await act(async () => spatialSelection.set([]));
    await view.unmount();
  });

  test("a selection made anew during a drag stays under it: Escape ends the drag, the next lets the selection go", async () => {
    const view = await mount();
    const { raw } = view.stage;
    document.elementsFromPoint = (() => []) as never;
    const other = agents.find((agent) => agent.key !== first.key)!;
    const at = { x: 10, y: 10 };
    await act(async () => spatialSelection.set(refs([first])));
    await act(async () =>
      raw.hands.forEach((listener) =>
        listener({ type: "lift", key: `agent:${first.key}`, at, held: false }),
      ),
    );
    await act(async () => spatialSelection.set(refs([other])));
    await view.key(document.body, "Escape");
    expect(document.querySelector(".isles-bin-carry")).toBeNull();
    expect(chosen()).toEqual([other.key]);
    await view.key(document.body, "Escape");
    expect(chosen()).toEqual([]);
    await view.unmount();
  });
}
