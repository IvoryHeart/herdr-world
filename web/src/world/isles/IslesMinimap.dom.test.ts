import { expect, test } from "bun:test";

/*
 * The desktop's minimap (IslesMinimap) in an isolated React DOM: it shows
 * the drawing at the bottom left with what else stands there above it, a
 * press flies the camera to the point under it, its outline follows the
 * camera once it is closer than the whole world, and it is not there on a
 * phone or while a place is open.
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
  const { islesFitInBand } = await import("./islesCamera");
  const { usePublishMobileControls } = await import(
    "../../components/MobileControls"
  );
  type Stage = import("./islesStage").IslesStageHandle;
  type Pose = import("./islesCamera").IslesCameraPose;
  type Drawing = import("./islesMinimapDrawing").IslesMinimapDrawing;

  function PhoneShell() {
    usePublishMobileControls({
      tabCount: 1,
      attention: false,
      tabsDisabled: false,
      tabsOpen: false,
      showTabs: () => {},
      moreOpen: false,
      toggleMore: () => {},
      workspacesOpen: false,
      toggleWorkspaces: () => {},
    });
    return null;
  }

  // A 40 by 30 metre map: two islands, a bridge, a dot and a truck.
  const drawing: Drawing = {
    box: { x: -20, z: -15, w: 40, d: 30 },
    fit: { x0: -18, x1: 18, z0: -13, z1: 13 },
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
    bridges: [
      { key: "far", from: { x: 5, z: 2 }, to: { x: 10, z: 2 }, down: true },
    ],
    dots: [{ key: "agent:a", x: 1, z: 1, r: 3, tone: "ask" }],
    trucks: [{ key: "t", x: 2, z: 2 }],
  };

  function mount({
    phone = false,
    placeOpen = false,
    bus,
  }: {
    phone?: boolean;
    placeOpen?: boolean;
    bus?: () => { x: number; z: number } | null;
  } = {}) {
    const flights: Pose[] = [];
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
      onView(listener: () => void) {
        views.add(listener);
        return () => views.delete(listener);
      },
    } as unknown as Stage;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() =>
      root.render([
        phone ? createElement(PhoneShell, { key: "shell" }) : null,
        createElement(
          IslesMinimap,
          { key: "map", stage, drawing, placeOpen, bus },
          createElement("div", { className: "isles-legend" }, "Spend"),
        ),
      ]),
    );
    return {
      host,
      flights,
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

  test("on a desktop: the map at the bottom left, under what else stands there, drawn from the drawing", () => {
    const view = mount();
    const corner = view.host.querySelector(".isles-corner")!;
    expect(corner.firstElementChild!.className).toBe("isles-legend");
    const nav = corner.querySelector<HTMLElement>("nav.isles-minimap")!;
    expect(nav.getAttribute("aria-label")).toBe("Archipelago map");
    expect(nav.hidden).toBe(false);
    const svg = nav.querySelector("svg")!;
    expect(svg.getAttribute("viewBox")).toBe("-20 -15 40 30");
    expect(svg.getAttribute("aria-label")).toBe("Minimap. Click to fly there.");
    expect(
      [...svg.querySelectorAll("text")].map((text) => text.textContent),
    ).toEqual(["Studio", "Far"]);
    expect(svg.querySelectorAll("path.isl.down")).toHaveLength(1);
    expect(svg.querySelectorAll("line.br.down")).toHaveLength(1);
    expect(svg.querySelector("circle.dot.ask")!.getAttribute("cx")).toBe("1");
    expect(svg.querySelectorAll("rect.truck")).toHaveLength(1);
    view.unmount();
  });

  test("a press flies the camera to the point under it, from its turn and pitch", () => {
    const view = mount();
    const svg = view.host.querySelector("svg")!;
    svg.getBoundingClientRect = () =>
      ({ left: 100, top: 600, width: 220, height: 165 }) as DOMRect;
    act(() =>
      svg.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          clientX: 100 + 220 * 0.75,
          clientY: 600 + 165 * 0.5,
        }),
      ),
    );
    expect(view.flights).toEqual([
      { x: 10, z: 0, distance: 35, azimuth: 0.3, elevation: 0.92 },
    ]);
    view.unmount();
  });

  test("its outline follows the camera once closer than the whole world, and goes when it steps back", () => {
    const view = mount();
    const outline = view.host.querySelector("polygon.vp")!;
    // From far off, no outline.
    expect(outline.getAttribute("points")).toBe("");
    view.move({ x: 4, z: -2, distance: 15, azimuth: 0, elevation: 0.92 });
    const points = outline
      .getAttribute("points")!
      .split(" ")
      .map((pair) => pair.split(",").map(Number) as [number, number]);
    expect(points).toHaveLength(4);
    // Around the point looked at: the top edge north of it, the bottom south.
    const [tl, tr, , bl] = points as [number, number][];
    expect((tl![0] + tr![0]) / 2).toBeCloseTo(4, 1);
    expect(tl![1]).toBeLessThan(-2);
    expect(bl![1]).toBeGreaterThan(-2);
    view.move({ x: 0, z: 0, distance: 200, azimuth: 0, elevation: 0.92 });
    expect(outline.getAttribute("points")).toBe("");
    // An island's view, a little closer than the whole world, shows it too.
    const all = islesFitInBand(drawing.fit, 1440, 900, null).distance;
    view.move({
      x: 0,
      z: 0,
      distance: all * 0.85,
      azimuth: 0,
      elevation: 0.92,
    });
    expect(outline.getAttribute("points")).not.toBe("");
    view.move({ x: 0, z: 0, distance: all, azimuth: 0, elevation: 0.92 });
    expect(outline.getAttribute("points")).toBe("");
    view.unmount();
  });

  test("not on a phone, nor while a place is open; what stands at the bottom left stays", () => {
    const phone = mount({ phone: true });
    expect(phone.host.querySelector(".isles-minimap")).toBeNull();
    expect(phone.host.querySelector(".isles-legend")).not.toBeNull();
    phone.unmount();
    const open = mount({ placeOpen: true });
    expect(open.host.querySelector<HTMLElement>(".isles-minimap")!.hidden).toBe(
      true,
    );
    expect(open.host.querySelector(".isles-legend")).not.toBeNull();
    open.unmount();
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
