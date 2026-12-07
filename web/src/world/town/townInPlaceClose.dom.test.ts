import { expect, test } from "bun:test";

if (process.env.TOWN_IN_PLACE_CLOSE_DOM !== "1") {
  test("closing a place open in place, in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, TOWN_IN_PLACE_CLOSE_DOM: "1" },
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
  // An open place stays open until the user closes it (#1665): a press on
  // Town around it (a pan or a tap) never closes it nor steps it out; Close,
  // Escape, Back, the path and opening another place do.
  const browser = globalThis.window as unknown as typeof globalThis;
  Object.defineProperty(globalThis, "matchMedia", {
    value: browser.matchMedia.bind(browser),
    configurable: true,
    writable: true,
  });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { injectClock } = await import("../../clock");
  const { openLayerCount } = await import("../../layerStack");
  const { TownInPlaceChrome, TownInPlaceController, TownInPlaceStage } =
    await import("./TownInPlaceLayer");
  const {
    layoutTown,
    TOWN_SHAPES,
    TOWN_TILE: T,
  } = await import("./townLayout");
  type TownInPlacePlace = import("./TownInPlaceLayer").TownInPlacePlace;

  // Frames never run: the in-place motion is not under test here.
  injectClock({
    monotonic: () => 0,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  });

  const { layout } = layoutTown(
    {
      hosts: [{ key: "a", displayOrder: 0 }],
      rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
    },
    TOWN_SHAPES.wide,
  );
  const box = { x0: 160, y0: 96, x1: 256, y1: 160 };
  const shape = {
    box,
    wall: { ...box, y0: box.y0 + T },
    keep: null,
    rise: 6 * T,
    artPixel: 1 / 4,
    door: { x: 208, y: 160 },
  };
  const place = (
    key: "observatory" | "library",
    name: string,
  ): TownInPlacePlace => ({
    key,
    name,
    shape,
    layers: [],
    controls: (level) =>
      level === 1
        ? [
            {
              id: "desk",
              label: "Desk",
              box: { x0: 170, y0: 120, x1: 190, y1: 140 },
              card: { title: "Desk", body: "A desk" },
            },
            { id: "up", label: "Up", box, up: { target: null } },
          ]
        : [{ id: "room", label: "Room", box }],
    steps: (level) => (level === 2 ? [{ level: 2, label: "Upper floor" }] : []),
  });
  const controller = new TownInPlaceController({ current: null });
  controller.define(place("observatory", "Observatory"));
  controller.define(place("library", "Library"));

  const host = document.createElement("div");
  document.body.append(host);
  // Town's canvas, where a pan or a tap on Town lands.
  const canvas = document.createElement("div");
  canvas.className = "town-canvas-host";
  host.append(canvas);
  const mount = document.createElement("div");
  host.append(mount);
  const root = createRoot(mount);
  await act(async () =>
    root.render(
      createElement(
        "div",
        null,
        createElement(
          "div",
          { className: "town-world" },
          createElement(TownInPlaceStage, { controller, layout }),
        ),
        createElement(TownInPlaceChrome, { controller }),
      ),
    ),
  );
  const settle = async () => {
    for (let turn = 0; turn < 5; turn += 1)
      await act(async () => {
        await Promise.resolve();
      });
  };
  const open = () => controller.state.open;
  const level = () => open()?.level ?? 0;
  const enter = async (level: 1 | 2 = 1) => {
    await act(async () => {
      controller.enter("observatory", { from: "sign", level });
    });
    await settle();
  };
  const press = async (target: Element) => {
    await act(async () => {
      for (const type of ["pointerdown", "pointerup"])
        target.dispatchEvent(
          new browser.PointerEvent(type, {
            bubbles: true,
            pointerId: 1,
            pointerType: "mouse",
            isPrimary: true,
          }),
        );
    });
    await settle();
  };
  const key = async (name: string) => {
    await act(async () => {
      (document.activeElement ?? document.body).dispatchEvent(
        new browser.KeyboardEvent("keydown", { key: name, bubbles: true }),
      );
    });
    await settle();
  };
  const click = async (element: HTMLElement | null) => {
    expect(element).not.toBeNull();
    await act(async () => element?.click());
    await settle();
  };
  const closeButton = () =>
    document.querySelector<HTMLButtonElement>("[data-place-close]");
  const leave = async () => {
    await act(async () => controller.stepTo(0));
    await settle();
    expect(openLayerCount()).toBe(0);
  };

  test("every open place shows the one shared Close, named, with a tooltip", async () => {
    await enter();
    const close = closeButton();
    // The place window's close button (PlaceClose), beside the path, not in it.
    expect(
      close?.matches(".town-in-place-chrome > .close-button.place-close"),
    ).toBe(true);
    expect(close?.closest(".town-in-place-path")).toBeNull();
    expect(close?.getAttribute("aria-label")).toBe("Close Observatory");
    expect(close?.getAttribute("title")).toBe("Close Observatory");
    expect(close?.dataset.placeClose).toBe("Observatory");
    await leave();
    await act(async () => {
      controller.enter("library", { from: "sign" });
    });
    await settle();
    expect(closeButton()?.getAttribute("aria-label")).toBe("Close Library");
    await leave();
  });

  test("a press on Town around an open place keeps it open at its level", async () => {
    await enter(2);
    expect(level()).toBe(2);
    await press(canvas);
    await press(document.body);
    expect(level()).toBe(2);
    expect(openLayerCount()).toBe(2);
    await leave();
  });

  test("a press on Town closes only an open card, not the place", async () => {
    await enter();
    await act(async () => controller.showCard("desk"));
    await settle();
    expect(open()?.card).toBe("desk");
    await press(canvas);
    expect(open()?.card).toBeNull();
    expect(level()).toBe(1);
    await leave();
  });

  test("Close leaves the place at once from either level", async () => {
    await enter(2);
    await click(closeButton());
    expect(open()).toBeNull();
    expect(openLayerCount()).toBe(0);
    expect(closeButton()).toBeNull();
    await enter();
    await act(async () => controller.showCard("desk"));
    await settle();
    await click(closeButton());
    expect(open()).toBeNull();
    expect(openLayerCount()).toBe(0);
  });

  test("Escape steps out one level at a time", async () => {
    await enter(2);
    await key("Escape");
    expect(level()).toBe(1);
    await key("Escape");
    expect(open()).toBeNull();
    expect(openLayerCount()).toBe(0);
  });

  test("Back steps out one level at a time", async () => {
    await enter(2);
    const back = () =>
      document.querySelector<HTMLButtonElement>(".town-in-place-back");
    await click(back());
    expect(level()).toBe(1);
    await click(back());
    expect(open()).toBeNull();
    expect(openLayerCount()).toBe(0);
  });

  test("the path's Town step leaves the place", async () => {
    await enter(2);
    const step = (label: string) =>
      [
        ...document.querySelectorAll<HTMLButtonElement>(
          ".town-in-place-path li button",
        ),
      ].find((button) => button.textContent === label) ?? null;
    await click(step("Observatory"));
    expect(level()).toBe(1);
    await click(step("Town"));
    expect(open()).toBeNull();
    expect(openLayerCount()).toBe(0);
  });

  test("opening another place replaces the open one", async () => {
    await enter(2);
    await act(async () => {
      controller.enter("library", { from: "building" });
    });
    await settle();
    expect(open()?.place.key).toBe("library");
    expect(level()).toBe(1);
    expect(closeButton()?.getAttribute("aria-label")).toBe("Close Library");
    await leave();
  });
}
