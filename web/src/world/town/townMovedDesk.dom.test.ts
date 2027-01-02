import { expect, test } from "bun:test";

// A desk moved into a crowded room: Town draws it among the folded room's
// desks, brings it into view and marks it, once its room shows it.
if (process.env.TOWN_MOVED_DESK_DOM !== "1") {
  test("a desk just moved, in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, TOWN_MOVED_DESK_DOM: "1" },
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
  }, 15_000);
} else {
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { injectClock } = await import("../../clock");
  const { fixtureHost, fixtureWorld } = await import("../board/boardFixture");
  const { TownCamera } = await import("./townCamera");
  const { layoutTown, townShapeFor } = await import("./townLayout");
  const { townModelFromProjection } = await import("./townModel");
  const { townRectOnScreen, townSearchRect } = await import("./townSearch");
  const { townViewport } = await import("./scene/townSceneCamera");
  const { useTownCanvasSearch } = await import("./useTownCanvasSearch");
  const { useTownMovedDesk } = await import("./useTownMovedDesk");
  const { useTownOffice } = await import("./useTownOffice");
  type Renderer = import("./townRenderer").TownRendererHandle;
  type Search = ReturnType<typeof useTownCanvasSearch>;

  const SIZE = { width: 1200, height: 800 };
  const TABS = 47;
  /** A source room, and a crowded one whose last tab is the moved desk. */
  const world = (moved: boolean) =>
    fixtureWorld([
      fixtureHost("example-host", [
        {
          label: "Source",
          tabs: [{ label: "Stays", panes: [["idle"]] }],
        },
        {
          label: "Crowded",
          tabs: Array.from({ length: TABS + (moved ? 1 : 0) }, (_, index) => ({
            label: index === TABS ? "Arrived" : `Desk ${index + 1}`,
            panes: [["idle"]],
          })),
        },
      ]),
    ]);

  const mount = () => {
    const before = world(false);
    const after = world(true);
    const timers = new Map<number, () => void>();
    let timer = 0;
    const restore = injectClock({
      setTimeout: (run) => {
        timers.set(++timer, run);
        return timer;
      },
      clearTimeout: (id) => void timers.delete(id!),
    });
    const camera = new TownCamera();
    camera.viewport = townViewport(SIZE.width, SIZE.height, {
      left: 0,
      right: 0,
    });
    const renderer = {
      current: {
        camera,
        actorPosition: () => null,
        invalidate() {},
      } as unknown as Renderer,
    };
    let now!: {
      office: ReturnType<typeof useTownOffice>["office"];
      model: ReturnType<typeof townModelFromProjection>;
      layout: ReturnType<typeof layoutTown>["layout"];
      search: Search;
      showMoved: ReturnType<typeof useTownMovedDesk>["showMoved"];
    };
    let configured = false;
    const Town = ({ shown }: { shown: typeof before }) => {
      const { moved, showMoved } = useTownMovedDesk();
      const { office } = useTownOffice(shown, null, moved?.tabKey);
      const model = townModelFromProjection(office);
      const { layout } = layoutTown(
        model.input,
        townShapeFor(SIZE.width, SIZE.height),
        new Map(),
        new Map(),
      );
      if (!configured) {
        configured = true;
        camera.configure(layout, camera.viewport);
        // Look closely at the town's far corner, away from every room.
        camera.jumpTo(-5_000, -5_000, camera.limits!.max);
      }
      const search = useTownCanvasSearch({ search: null, moved }, renderer, {
        model,
        layout,
        view: { searchEnd() {} } as never,
        ready: true,
        failure: false,
        calm: true,
        lens: { view: null },
      });
      now = { office, model, layout, search, showMoved };
      return null;
    };
    const element = document.createElement("div");
    const root = createRoot(element);
    const render = (shown: typeof before) =>
      act(async () => root.render(createElement(Town, { shown })));
    const crowded = () =>
      now.office.rooms.find((room) => room.displayLabel === "Crowded")!;
    return {
      before,
      after,
      camera,
      render,
      crowded,
      now: () => now,
      expire: () =>
        act(async () => {
          for (const run of [...timers.values()]) run();
          timers.clear();
        }),
      async unmount() {
        await act(async () => root.unmount());
        restore();
      },
    };
  };
  const MOVED_TAB = `w2:t${TABS + 1}`;
  const drawn = (town: ReturnType<typeof mount>) =>
    town.crowded().desks.find((desk) => desk.tabRef.nativeId === MOVED_TAB);

  test("a folded room draws the desk moved into it, in view and marked for a moment", async () => {
    const town = mount();
    await town.render(town.before);
    await town.render(town.after);
    // As any tab past the first ones: folded away.
    expect(town.crowded().observedDeskCount).toBe(TABS + 1);
    expect(drawn(town)).toBeUndefined();
    expect(town.now().search.light).toBeNull();

    const count = town.crowded().desks.length;
    const room = town.crowded();
    await act(async () => town.now().showMoved(room, MOVED_TAB));
    const desk = drawn(town)!;
    expect(desk.displayLabel).toBe("Arrived");
    // It takes a drawn desk's place: the room stays as folded as it was.
    expect(town.crowded().desks.length).toBe(count);
    const { search, model, layout } = town.now();
    expect(search.light).toMatchObject({
      moved: true,
      pulse: { key: desk.key },
    });
    expect([...search.light!.keys]).toEqual([desk.key]);
    const rect = townSearchRect(desk.key, model, layout, () => null)!;
    town.camera.update(1);
    expect(townRectOnScreen(rect, town.camera)).toBe(true);

    await town.expire();
    expect(town.now().search.light).toBeNull();
    // The mark goes; the desk stays drawn, and nothing moves the camera again.
    expect(drawn(town)).toBeDefined();
    town.camera.jumpTo(-5_000, -5_000, town.camera.z);
    const { x, y } = town.camera;
    await town.render(world(true));
    town.camera.update(1);
    expect([town.camera.x, town.camera.y]).toEqual([x, y]);
    await town.unmount();
  });

  test("a desk told of before its room shows it waits for the room", async () => {
    const town = mount();
    await town.render(town.before);
    const room = town.crowded();
    await act(async () => town.now().showMoved(room, MOVED_TAB));
    expect(town.now().search.light).toBeNull();
    await town.render(town.after);
    expect(town.now().search.light?.moved).toBe(true);
    await town.unmount();
  });
}
