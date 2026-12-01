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
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { usageFixture } = await import("../usage/usageFixture");
  const { usageRunCard } = await import("../usage/usageOpener");
  const { TableCard } = await import("./TownObservatoryCards");
  const { TownInPlaceContext } = await import("./TownInPlaceLayer");
  const { townSky, townStarLabelled } = await import(
    "./townObservatoryInsideModel"
  );
  type Controller = NonNullable<
    Parameters<typeof TownInPlaceContext.Provider>[0]["value"]
  >;

  const NOW = Date.UTC(2026, 10, 18, 12);

  test("every run opens its card from the Table by keyboard, and focus lands on its star", async () => {
    const data = usageFixture(NOW, "busy", { group_by: "run", window: "7d" });
    const sky = townSky(data, "agent", {
      agent: () => null,
      room: () => null,
    });
    // The place's stars: an unlabelled one is out of the Tab order.
    const stage = document.createElement("div");
    for (const star of sky.stars) {
      const control = document.createElement("button");
      control.dataset.control = usageRunCard(star.key);
      if (!townStarLabelled(star)) control.tabIndex = -1;
      stage.append(control);
    }
    document.body.append(stage);
    const shown: (string | null)[] = [];
    const controller = {
      stage,
      showCard: (id: string | null) => shown.push(id),
    } as unknown as Controller;
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(
          TownInPlaceContext.Provider,
          { value: controller },
          createElement(TableCard, { sky, data }),
        ),
      ),
    );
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
    expect(shown).toEqual([usageRunCard(quiet.key)]);
    expect(document.activeElement).toBe(
      stage.querySelector(`[data-control="${usageRunCard(quiet.key)}"]`),
    );
    await act(async () => root.unmount());
  });
}
