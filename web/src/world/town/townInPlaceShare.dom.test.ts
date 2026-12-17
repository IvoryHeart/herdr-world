import { expect, test } from "bun:test";

if (process.env.TOWN_IN_PLACE_SHARE_DOM !== "1") {
  test("Town shares its open place across view switches in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, TOWN_IN_PLACE_SHARE_DOM: "1" },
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
  const { openPlace } = await import("../spatial/openPlace");
  const { TOWN_IN_PLACE_DENSITY: D } = await import("./townInPlaceBox");
  const { TOWN_TILE: T } = await import("./townLayout");
  const InPlace = await import("./TownInPlaceLayer");
  const { requestTownPlace } = await import("../spatial/placeRequest");
  type Controller = InstanceType<typeof InPlace.TownInPlaceController>;

  // Frames never run: each step settles through its own call.
  injectClock({
    monotonic: () => 0,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  });
  const box = { x0: 160, y0: 96, x1: 256, y1: 160 };
  const place: import("./TownInPlaceLayer").TownInPlacePlace = {
    key: "observatory",
    name: "Test place",
    shape: {
      box,
      wall: { ...box, y0: box.y0 + T },
      keep: null,
      rise: 6 * T,
      artPixel: 1 / D,
      door: { x: 208, y: 160 },
    },
    layers: [],
    controls: () => [],
    steps: () => [],
  };

  function Place() {
    InPlace.useTownInPlace(place);
    return null;
  }
  /** Town as the shell mounts it on a view switch: the controller, then its places. */
  function mountTown(withPlace = true) {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const shown: { controller: Controller | null } = { controller: null };
    function Town({ placed }: { placed: boolean }) {
      const controller = InPlace.useTownInPlaceController({ current: null });
      shown.controller = controller;
      return createElement(
        InPlace.TownInPlaceContext.Provider,
        { value: controller },
        placed ? createElement(Place) : null,
      );
    }
    act(() => root.render(createElement(Town, { placed: withPlace })));
    return {
      get controller() {
        return shown.controller!;
      },
      render: (placed: boolean) =>
        act(() => root.render(createElement(Town, { placed }))),
      close: () => act(() => root.unmount()),
    };
  }

  test("switching away and back opens the same place, level, target and card", () => {
    const first = mountTown();
    act(() => {
      first.controller.enter("observatory", {
        from: "sign",
        level: 2,
        target: "b",
      });
      first.controller.showCard("dial");
    });
    const left = {
      key: "observatory",
      level: 2,
      target: "b",
      first: null,
      card: "dial",
    } as const;
    expect(openPlace.get()).toEqual(left);
    // The view switch unmounts Town; its places fold as they go.
    first.close();
    expect(openPlace.get()).toEqual(left);

    const again = mountTown();
    expect(again.controller.state.open).toMatchObject({
      place: { key: "observatory" },
      level: 2,
      target: "b",
      card: "dial",
      from: "view",
    });
    // A place that leaves Town while Town shows closes for every view.
    again.render(false);
    expect(again.controller.state.open).toBeNull();
    expect(openPlace.get()).toBeNull();
    again.close();

    // Nothing left open: a later Town opens nothing.
    const later = mountTown();
    expect(later.controller.state.open).toBeNull();
    later.close();
  });

  test("a place that left Town while another view showed never opens on its own later", () => {
    const first = mountTown();
    act(() => first.controller.enter("observatory", { from: "sign" }));
    first.close();
    expect(openPlace.get()?.key).toBe("observatory");

    // Back in Town without the place: Town shows and forgets it.
    const back = mountTown(false);
    expect(back.controller.state.open).toBeNull();
    expect(openPlace.get()).toBeNull();
    // The place comes back later: nothing opens.
    back.render(true);
    expect(back.controller.place("observatory")).not.toBeNull();
    expect(back.controller.state.open).toBeNull();
    back.close();
  });

  test("a request from another view opens its place, not the kept one", () => {
    const first = mountTown();
    act(() => first.controller.enter("observatory", { from: "sign" }));
    first.close();
    // Another view asks Town for a place Town does not have yet.
    requestTownPlace("post", { from: "view" });
    const town = mountTown();
    expect(town.controller.state.open).toBeNull();
    town.close();
  });

  test("a request whose place never came is dropped when Town is left", () => {
    // Asked for before Town shows, its place arriving after the first frame:
    // still taken while that Town shows.
    requestTownPlace("observatory", { from: "view" });
    const late = mountTown(false);
    expect(late.controller.state.open).toBeNull();
    late.render(true);
    expect(late.controller.state.open?.place.key).toBe("observatory");
    act(() => late.controller.stepTo(0));
    late.close();

    // Asked for a place this Town never shows: leaving Town drops it.
    requestTownPlace("observatory", { from: "view" });
    const without = mountTown(false);
    without.close();
    const later = mountTown(false);
    later.render(true);
    expect(later.controller.state.open).toBeNull();
    later.close();
  });
}
