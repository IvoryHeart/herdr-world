import { expect, test } from "bun:test";

if (process.env.TOWN_OBSERVATORY_TABLE_DOM !== "1") {
  test("This week's Table card in an isolated React DOM", async () => {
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
  const { usageRunList } = await import("../../../../shared/usageDerived");
  type TownInPlacePlace = import("./TownInPlaceLayer").TownInPlacePlace;
  type TownLayout = import("./townLayout").TownLayout;

  // Frames never run: the in-place motion is not under test here.
  injectClock({
    monotonic: () => 0,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  });

  const NOW = Date.UTC(2026, 10, 18, 12);

  test("every run opens its card from the Table by keyboard, and focus comes to that card", async () => {
    const data = usageFixture(NOW, "busy", { group_by: "run", window: "7d" });
    const runs = usageRunList(data.rows);
    const names = { agent: () => null, room: () => null };
    const box = { x0: 0, y0: 100, x1: 100, y1: 200 };
    const point = { x0: 10, y0: 10, x1: 11, y1: 11 };
    // This week: its Table card, and a pinned card per run.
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
                  body: createElement(TableCard, { data, names }),
                },
              },
              ...runs.map((row) => ({
                id: usageRunCard(row.key),
                label: row.key,
                box: point,
                card: { title: `Run ${row.key}`, body: row.key },
                pinned: true as const,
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
      ...host.querySelectorAll<HTMLButtonElement>("button[data-run]"),
    ];
    // One opener per run, each a button in the Tab order.
    expect(openers.map((b) => b.dataset.run).sort()).toEqual(
      runs.map((row) => row.key).sort(),
    );
    expect(openers.every((b) => b.tabIndex === 0)).toBe(true);
    const opener = openers.at(-1)!;
    const key = opener.dataset.run!;
    opener.focus();
    await act(async () => opener.click());
    expect(controller.state.open?.card).toBe(usageRunCard(key));
    // The pinned run has no button of its own; its card has the focus.
    expect(
      host.querySelector(`[data-control="${usageRunCard(key)}"]`),
    ).toBeNull();
    const card = host.querySelector<HTMLElement>(".town-in-place-card")!;
    expect(card.getAttribute("aria-label")).toBe(`Run ${key}`);
    expect(card.contains(document.activeElement)).toBe(true);
    await act(async () => root.unmount());
  });
}
