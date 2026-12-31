import { expect, test } from "bun:test";

/*
 * The desktop's minimap (IslesMinimap) in an isolated React DOM: it shows
 * the drawing, a press flies the camera to the point under it and a drag
 * takes it along, out of an open building first, and its outline follows
 * what the camera shows. Where it stands, over the controls, whatever is
 * open and not on a phone, is IslesOverlay.dom.test.ts's.
 */
if (process.env.ISLES_MINIMAP_DOM !== "1") {
  test("the desktop's minimap in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, ISLES_MINIMAP_DOM: "1" },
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
  const browser = globalThis.window as unknown as typeof globalThis;
  for (const [key, value] of Object.entries({
    HTMLElement: browser.HTMLElement,
    SVGElement: browser.SVGElement,
    MouseEvent: browser.MouseEvent,
    ResizeObserver: browser.ResizeObserver,
    localStorage: browser.localStorage,
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { IslesMinimap } = await import("./IslesMinimap");
  const { injectClock } = await import("../../clock");
  type Stage = import("./islesStage").IslesStageHandle;
  type Pose = import("./islesCamera").IslesCameraPose;
  type Drawing = import("./islesMinimapDrawing").IslesMinimapDrawing;

  // A 40 by 30 metre map: two islands, a bridge, a dot and a truck.
  const drawing: Drawing = {
    box: { x: -20, z: -15, w: 40, d: 30 },
    unit: 40 / 202,
    islands: [
      {
        key: "home",
        name: "Studio",
        path: "M0 0L5 0L5 5Z",
        nameAt: { x: 0, z: 3 },
        down: false,
      },
      {
        key: "far",
        name: "Far",
        path: "M10 0L15 0L15 5Z",
        nameAt: { x: 12, z: 3 },
        down: true,
      },
    ],
    buildings: [
      { key: "api", x: -4, z: -4, w: 3, d: 2, ask: true },
      { key: "web", x: 2, z: -4, w: 3, d: 2, ask: false },
    ],
    bridges: [
      { key: "far", from: { x: 5, z: 2 }, to: { x: 10, z: 2 }, down: true },
    ],
    dots: [{ key: "agent:a", x: 1, z: 1, r: 3, tone: "ask" }],
    trucks: [{ key: "t", x: 2, z: 2 }],
  };

  function mount({
    placeOpen = false,
    bus,
  }: {
    placeOpen?: boolean;
    bus?: () => { x: number; z: number } | null;
  } = {}) {
    const flights: Pose[] = [];
    const calls: (string | Pose)[] = [];
    const views = new Set<() => void>();
    const state = {
      pose: {
        x: 0,
        z: 0,
        distance: 200,
        azimuth: 0.3,
        elevation: 0.92,
      } as Pose,
    };
    const stage = {
      get view() {
        return state.pose;
      },
      size: { width: 1440, height: 900 },
      fly: (pose: Pose) => flights.push(pose),
      frame: (pose: Pose) => {
        calls.push(pose);
        state.pose = pose;
      },
      // Where the camera stood before the building it looks into opened.
      level: () => ({ pose: { ...state.pose, distance: 60 }, lift: 1 }),
      onView(listener: () => void) {
        views.add(listener);
        return () => views.delete(listener);
      },
    } as unknown as Stage;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render(
        createElement(IslesMinimap, {
          stage,
          drawing,
          placeOpen,
          onLeave: () => calls.push("leave"),
          bus,
        }),
      ),
    );
    return {
      host,
      flights,
      calls,
      move(pose: Pose) {
        state.pose = pose;
        for (const listener of views) listener();
      },
      unmount() {
        act(() => root.unmount());
        host.remove();
      },
    };
  }

  /** The map, 220 by 165 CSS pixels at (100, 600). */
  function laid(host: HTMLElement) {
    const svg = host.querySelector("svg")!;
    svg.getBoundingClientRect = () =>
      ({ left: 100, top: 600, width: 220, height: 165 }) as DOMRect;
    /** A pointer or mouse event at a part of the map's width and height. */
    const at = (type: string, fx: number, fy: number, buttons = 1) =>
      act(() => {
        svg.dispatchEvent(
          new MouseEvent(type, {
            bubbles: true,
            buttons,
            clientX: 100 + 220 * fx,
            clientY: 600 + 165 * fy,
          }),
        );
      });
    return at;
  }

  test("drawn from the drawing, the buildings an agent needs you in marked", () => {
    const view = mount();
    const nav = view.host.querySelector<HTMLElement>("nav.isles-minimap")!;
    expect(nav.getAttribute("aria-label")).toBe("Archipelago map");
    const svg = nav.querySelector("svg")!;
    expect(svg.getAttribute("viewBox")).toBe("-20 -15 40 30");
    expect(svg.getAttribute("aria-label")).toBe(
      "Minimap. Click to fly there, drag to move along.",
    );
    expect(
      [...svg.querySelectorAll("text")].map((text) => text.textContent),
    ).toEqual(["Studio", "Far"]);
    expect(svg.querySelectorAll("path.isl.down")).toHaveLength(1);
    expect(svg.querySelectorAll("line.br.down")).toHaveLength(1);
    expect(svg.querySelector("circle.dot.ask")!.getAttribute("cx")).toBe("1");
    expect(svg.querySelectorAll("rect.truck")).toHaveLength(1);
    expect(svg.querySelectorAll("rect.bld")).toHaveLength(2);
    expect(
      [...svg.querySelectorAll("rect.bld.ask")].map((one) =>
        one.getAttribute("x"),
      ),
    ).toEqual(["-4"]);
    view.unmount();
  });

  test("a press flies the camera to the point under it, from its turn and pitch", () => {
    const view = mount();
    laid(view.host)("click", 0.75, 0.5);
    expect(view.flights).toEqual([
      { x: 10, z: 0, distance: 35, azimuth: 0.3, elevation: 0.92 },
    ]);
    view.unmount();
  });

  test("a drag takes the camera along at its distance, and its release flies nowhere; the next press does", () => {
    const view = mount();
    const at = laid(view.host);
    const pose = { distance: 200, azimuth: 0.3, elevation: 0.92 };
    at("pointerdown", 0.5, 0.5);
    // Within a press's own shake: not a drag yet.
    at("pointermove", 0.505, 0.5);
    expect(view.calls).toEqual([]);
    at("pointermove", 0.75, 0.5);
    // Past the map's edge it stays on it.
    at("pointermove", 1.4, 0.75);
    expect(view.calls).toEqual([
      { ...pose, x: 10, z: 0 },
      { ...pose, x: 20, z: 7.5 },
    ]);
    at("click", 1, 0.75);
    expect(view.flights).toEqual([]);
    at("pointerdown", 0.25, 0.5);
    at("click", 0.25, 0.5);
    expect(view.flights).toEqual([{ ...pose, x: -10, z: 0, distance: 35 }]);
    // With no button held, the mouse only passes over.
    at("pointermove", 0.9, 0.9, 0);
    expect(view.calls).toHaveLength(2);
    view.unmount();
  });

  test("with a civic building open, a press leaves it first and goes from where the camera stood before", () => {
    const view = mount({ placeOpen: true });
    laid(view.host)("click", 0.75, 0.5);
    expect(view.calls).toEqual(["leave"]);
    expect(view.flights.map((pose) => [pose.x, pose.distance])).toEqual([
      [10, 35],
    ]);
    view.unmount();
  });

  test("its outline is what the camera shows, cut at the map's edge", () => {
    const view = mount();
    const outline = view.host.querySelector("polygon.vp")!;
    const points = () =>
      outline
        .getAttribute("points")!
        .split(" ")
        .map((pair) => pair.split(",").map(Number) as [number, number]);
    // From far off, the whole map.
    const reach = (axis: 0 | 1) => {
      const all = points().map((point) => point[axis]);
      return [Math.min(...all), Math.max(...all)];
    };
    expect(reach(0)[0]).toBeCloseTo(-20, 0);
    expect(reach(0)[1]).toBeCloseTo(20, 0);
    expect(reach(1)[0]).toBeCloseTo(-15, 0);
    expect(reach(1)[1]).toBeCloseTo(15, 0);
    view.move({ x: 4, z: -2, distance: 15, azimuth: 0, elevation: 0.92 });
    expect(points()).toHaveLength(4);
    // Around the point looked at.
    expect(reach(0)[0]!).toBeLessThan(4);
    expect(reach(0)[1]!).toBeGreaterThan(4);
    expect(reach(1)[0]!).toBeLessThan(-2);
    expect(reach(1)[1]!).toBeGreaterThan(-2);
    // Over the map's right edge: its part on the map, never past it.
    view.move({ x: 19, z: 0, distance: 15, azimuth: 0, elevation: 0.92 });
    expect(reach(0)[1]!).toBeLessThanOrEqual(20);
    expect(reach(0)[1]!).toBeCloseTo(20, 0);
    expect(reach(0)[0]!).toBeLessThan(19);
    view.unmount();
  });

  test("the bin bus's square follows the bus while it is out, on the view's clock, and goes when it is home", () => {
    const ticks: (() => void)[] = [];
    const restore = injectClock({
      setInterval: (callback: () => void) => ticks.push(callback),
      clearInterval: () => {},
    });
    let at: { x: number; z: number } | null = { x: 3, z: -1 };
    const view = mount({ bus: () => at });
    const square = view.host.querySelector("rect.bus")!;
    const half = 1.3 * drawing.unit;
    expect(square.getAttribute("visibility")).toBe("visible");
    expect(Number(square.getAttribute("x"))).toBeCloseTo(3 - half, 2);
    expect(ticks).toHaveLength(1);
    at = { x: 6, z: 2 };
    ticks[0]!();
    expect(Number(square.getAttribute("x"))).toBeCloseTo(6 - half, 2);
    expect(Number(square.getAttribute("y"))).toBeCloseTo(2 - half, 2);
    at = null;
    ticks[0]!();
    expect(square.getAttribute("visibility")).toBe("hidden");
    view.unmount();
    restore();
  });
}
