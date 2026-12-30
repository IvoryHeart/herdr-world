import { expect, test } from "bun:test";

/*
 * Robots through the World view's own layer: a press on a checker opens its
 * pull request, none of it is left to press while the open Warehouse stands
 * where the yard was, and an equal update sends the stage nothing.
 */

if (process.env.ISLES_ROBOTS_DOM !== "1") {
  test("robots in the World view's layer in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, ISLES_ROBOTS_DOM: "1" },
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
    KeyboardEvent: browser.KeyboardEvent,
    MouseEvent: browser.MouseEvent,
    MutationObserver: browser.MutationObserver,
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
  const { spyOn } = await import("bun:test");
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { Ray, Vector3 } = await import("three");
  const { injectClock } = await import("../../clock");
  const { bridge } = await import("../../api");
  const { worldRuntimeStore } = await import("../runtimeStore");
  const { worldSourcesStore } = await import("../worldSources");
  const { withPullRequestBays } = await import(
    "../../../../shared/worldSources"
  );
  const { fixturePullRequest } = await import("../testing/pullRequestFixture");
  const { sceneOf } = await import("../testing/isles-scale/islesSceneFixture");
  const { openPlace } = await import("../spatial/openPlace");
  const { createTownLookResolver } = await import("../spatial/look");
  const { IslesLayer } = await import("./IslesLayer");
  const { CHECKER_BESIDE } = await import("./islesRobots");
  type IslesDeliveryDrawing = import("./islesDelivery").IslesDeliveryDrawing;
  type IslesStageHandle = import("./islesStage").IslesStageHandle;
  type WorldRuntimeState = import("../runtimeStore").WorldRuntimeState;
  type Props = Parameters<typeof IslesLayer>[0];

  // Frames never run: the drawing is the stage's.
  injectClock({
    monotonic: () => 0,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  });
  const fixture = sceneOf([{ name: "local", rooms: [["working"]] }]);
  spyOn(worldRuntimeStore, "get").mockReturnValue({
    status: "ready",
    connections: fixture.connections,
  } as unknown as WorldRuntimeState);
  spyOn(bridge, "call").mockImplementation((async () => null) as never);
  worldSourcesStore.useFetch(() => new Promise<Response>(() => {}));

  async function settle() {
    for (let turn = 0; turn < 20; turn += 1)
      await act(async () => {
        await Promise.resolve();
      });
  }

  /** A stage that answers what the layer reads and records what it is sent. */
  function fakeStage() {
    const drawings: IslesDeliveryDrawing[] = [];
    /** The buildings open on their floors, as last drawn. */
    const campuses: string[][] = [];
    const flights: string[] = [];
    let tap: (x: number, y: number) => void = () => {};
    // As the stage's: the view's aim and the hands both listen.
    const hovers = new Set<(at: { x: number; y: number } | null) => void>();
    const known: Record<string, unknown> = {
      distance: 20,
      flying: false,
      open: false,
      view: null,
      ghosts: [],
      size: { width: 1440, height: 900 },
      ray: new Ray(new Vector3(), new Vector3(0, 1, 0)),
      mark: null,
      rayAt: () => known.ray,
      onView: () => () => {},
      onTap: (listener: typeof tap) => ((tap = listener), () => {}),
      onHover: (listener: (at: { x: number; y: number } | null) => void) => {
        hovers.add(listener);
        return () => hovers.delete(listener);
      },
      onHands: () => () => {},
      setHoverMark: (shape: unknown) => (known.mark = shape),
      level: () => ({
        pose: { x: 0, z: 0, distance: 10, azimuth: 0, elevation: 1 },
        lift: 25,
      }),
      focus: (x: number, z: number) =>
        flights.push(`focus ${x.toFixed(1)},${z.toFixed(1)}`),
      setDelivery: (drawing: IslesDeliveryDrawing) => drawings.push(drawing),
      setCampuses: (drawn: readonly { opening: { key: string } }[]) =>
        campuses.push(drawn.map((one) => one.opening.key)),
      project: () => ({ x: 720, y: 450, front: true, metre: 40 }),
      truckAt: () => null,
    };
    const handle = new Proxy(known, {
      get: (target, key) =>
        key in target ? target[key as string] : () => undefined,
    }) as unknown as IslesStageHandle;
    return {
      handle,
      known,
      drawings,
      campuses,
      flights,
      tap: () => act(async () => tap(9, 9)).then(settle),
      hover: () =>
        act(async () =>
          hovers.forEach((listener) => listener({ x: 9, y: 9 })),
        ).then(settle),
    };
  }

  async function mount() {
    const now = Date.now();
    openPlace.set(null);
    const items = [fixturePullRequest(9, { checks: "fail", lane: "fixing" })];
    await act(async () =>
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
      }),
    );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const stage = fakeStage();
    const { office, layout, scene, world } = fixture;
    const look = createTownLookResolver(() => ({}));
    const props = {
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
      },
      deskReads: {
        quests: new Map(),
        stops: new Map(),
        artefacts: new Map(),
      },
      asks: [],
      quiet: new Map(),
      now,
      look: (agent: { key: string }) => look(agent as never, agent.key),
      deskPins: {},
    } as unknown as Props;
    const draw = async (next: Partial<Props> = {}) => {
      Object.assign(props, next);
      await act(async () =>
        root.render(createElement(IslesLayer, { ...props })),
      );
      await settle();
    };
    await draw();
    const truck = stage.drawings.at(-1)!.yard.trucks[0]!;
    // Straight down on the checker beside the truck.
    stage.known.ray = new Ray(
      new Vector3(truck.x + CHECKER_BESIDE.x, 40, truck.z + CHECKER_BESIDE.z),
      new Vector3(0, -1, 0),
    );
    return {
      stage,
      draw,
      card: () => document.querySelector<HTMLElement>(".isles-card"),
      /** The trucks and robots that can be named or pressed. */
      yard: () =>
        document.querySelectorAll(".isles-label-truck, .isles-label-robot")
          .length,
      async open(key: string) {
        const entry = host.querySelector<HTMLButtonElement>(
          `button[data-target="place:${key}"]`,
        )!;
        await act(async () => entry.click());
        await settle();
      },
      async unmount() {
        await act(async () => root.unmount());
        host.remove();
      },
    };
  }

  test("a press on a checker opens its pull request's card", async () => {
    const view = await mount();
    expect(view.yard()).toBe(2);
    await view.stage.hover();
    expect(view.stage.known.mark).not.toBeNull();
    await view.stage.tap();
    expect(view.stage.flights).toHaveLength(1);
    expect(view.card()?.textContent).toContain("Checks failed");
    expect(view.card()?.textContent).toContain("Synthetic card change 9");
    await view.unmount();
  });

  test("while the Warehouse is open its floor is its own: a press where a truck or its checker stood opens nothing", async () => {
    const view = await mount();
    await view.open("warehouse");
    expect(view.stage.campuses.at(-1)).toEqual(["warehouse"]);
    expect(view.yard()).toBe(0);
    // Its walls let the press through, as from an angle that sees the floor.
    view.stage.known.ghosts = ["warehouse"];
    view.stage.flights.length = 0;
    await view.stage.hover();
    expect(view.stage.known.mark ?? null).toBeNull();
    await view.stage.tap();
    expect(view.card()).toBeNull();
    expect(view.stage.flights).toEqual([]);
    expect(view.stage.campuses.at(-1)).toEqual(["warehouse"]);
    await view.unmount();
  });

  test("an update with nothing new in the yard sends the stage nothing", async () => {
    const view = await mount();
    const sent = view.stage.drawings.length;
    for (let n = 0; n < 10; n += 1)
      await view.draw({
        scene: { ...fixture.scene, agents: [...fixture.scene.agents] },
      });
    expect(view.stage.drawings).toHaveLength(sent);
    await view.unmount();
  });
}
