import { expect, test } from "bun:test";

if (process.env.TOWN_OBSERVATORY_TABLE_DOM !== "1") {
  test("the sky chart's Table card in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, TOWN_OBSERVATORY_TABLE_DOM: "1" },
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
    HTMLButtonElement: browser.HTMLButtonElement,
    HTMLElement: browser.HTMLElement,
    MouseEvent: browser.MouseEvent,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    matchMedia: browser.matchMedia.bind(browser),
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { injectClock } = await import("../../clock");
  const { usageFixture } = await import("../usage/usageFixture");
  const { usageRunCard } = await import("../usage/usageOpener");
  const { TableCard } = await import("./TownObservatoryCards");
  const {
    TownInPlaceContext,
    TownInPlaceController,
    TownInPlaceStage,
    useTownInPlace,
  } = await import("./TownInPlaceLayer");
  const { townSky, townStarLabelled } = await import(
    "./townObservatoryInsideModel"
  );
  type TownInPlacePlace = import("./TownInPlaceLayer").TownInPlacePlace;
  type TownLayout = import("./townLayout").TownLayout;

  // Frames never run: the in-place motion is not under test here.
  injectClock({
    monotonic: () => 0,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  });

  const NOW = Date.UTC(2026, 10, 18, 12);

  test("every run opens its card from the Table by keyboard, and focus lands on its star", async () => {
    const data = usageFixture(NOW, "busy", { group_by: "run", window: "7d" });
    const sky = townSky(data, "agent", {
      agent: () => null,
      room: () => null,
    });
    const box = { x0: 0, y0: 100, x1: 100, y1: 200 };
    const point = { x0: 10, y0: 10, x1: 11, y1: 11 };
    // The sky chart: its Table card, and a control per star; an unlabelled
    // star is out of the Tab order.
    const place: TownInPlacePlace = {
      key: "observatory",
      name: "Observatory",
      shape: {
        box,
        wall: box,
        keep: null,
        rise: 60,
        artPixel: 0.25,
        door: { x: 50, y: 200 },
      },
      layers: [],
      controls: (level) =>
        level === 2
          ? [
              {
                id: "table",
                label: "Table",
                box: point,
                card: {
                  title: "Table",
                  body: createElement(TableCard, { sky, data }),
                },
              },
              ...sky.stars.map((star) => ({
                id: usageRunCard(star.key),
                label: star.key,
                box: point,
                card: { title: star.key, body: star.key },
                ...(townStarLabelled(star) ? {} : { tab: false as const }),
              })),
            ]
          : [],
      steps: () => [],
    };
    const controller = new TownInPlaceController({ current: null });
    function Observatory() {
      useTownInPlace(place);
      return null;
    }
    // As in Town: the places inside the buildings' provider, the stage that
    // renders their controls and cards beside it, outside it.
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(
          "div",
          null,
          createElement(
            TownInPlaceContext.Provider,
            { value: controller },
            createElement(Observatory),
          ),
          createElement(TownInPlaceStage, {
            controller,
            layout: { width: 10, height: 10 } as TownLayout,
          }),
        ),
      ),
    );
    await act(async () => {
      controller.enter("observatory", { from: "sign" });
      controller.stepTo(2, null);
      controller.showCard("table");
    });
    const openers = [
      ...host.querySelectorAll<HTMLButtonElement>("tr[data-run] button"),
    ];
    // One opener per star, each a button in the Tab order.
    expect(openers.map((b) => b.closest("tr")!.dataset.run).sort()).toEqual(
      sky.stars.map((star) => star.key).sort(),
    );
    expect(openers.every((b) => b.tabIndex === 0)).toBe(true);
    const quiet = sky.stars.find((star) => !townStarLabelled(star))!;
    const opener = openers.find(
      (b) => b.closest("tr")!.dataset.run === quiet.key,
    )!;
    await act(async () => opener.click());
    expect(controller.state.open?.card).toBe(usageRunCard(quiet.key));
    const star = host.querySelector<HTMLElement>(
      `[data-control="${usageRunCard(quiet.key)}"]`,
    )!;
    expect(star.tabIndex).toBe(-1);
    expect(document.activeElement).toBe(star);
    await act(async () => root.unmount());
  });
}
