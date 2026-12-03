import { expect, test } from "bun:test";

if (process.env.TOWN_IN_PLACE_SCROLL_DOM !== "1") {
  test("a place's scrolling panel in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, TOWN_IN_PLACE_SCROLL_DOM: "1" },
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
    Event: browser.Event,
    getComputedStyle: browser.getComputedStyle.bind(browser),
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { TownInPlaceScroll } = await import("./TownInPlaceScroll");

  test("the panel shows its own bar only while its content is taller, follows the scroll and takes the keyboard", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(TownInPlaceScroll, {
          label: "Other harnesses",
          className: "town-other-rows",
          children: createElement("button", { type: "button" }, "Pi"),
        }),
      ),
    );
    const panel = host.querySelector<HTMLElement>(".town-in-place-scroll")!;
    const view = panel.querySelector<HTMLElement>(
      ".town-in-place-scroll-view",
    )!;
    const bar = () =>
      panel.querySelector<HTMLElement>(".town-in-place-scroll-bar");
    // The content fits: no bar, no region, Town's zoom goes through it.
    expect(panel.className).toBe("town-in-place-scroll town-other-rows");
    expect(bar()).toBeNull();
    expect(panel.hasAttribute("data-scrolls")).toBe(false);
    expect(view.getAttribute("role")).toBeNull();
    expect(view.tabIndex).toBe(-1);

    // Taller content: the bar shows, a quarter tall, at the top.
    let top = 0;
    let height = 400;
    Object.defineProperties(view, {
      clientHeight: { configurable: true, get: () => 100 },
      scrollHeight: { configurable: true, get: () => height },
      scrollTop: {
        configurable: true,
        get: () => top,
        set: (value: number) => {
          top = value;
        },
      },
    });
    const scrolled = () =>
      act(async () => {
        view.dispatchEvent(new Event("scroll"));
      });
    await scrolled();
    expect(panel.hasAttribute("data-scrolls")).toBe(true);
    expect(bar()?.getAttribute("aria-hidden")).toBe("true");
    const thumb = () => bar()!.querySelector<HTMLElement>("i")!.style;
    expect(thumb().top).toBe("0%");
    expect(thumb().height).toBe("25%");
    // It is a named region in the tab order, so the keys scroll it.
    expect(view.getAttribute("role")).toBe("region");
    expect(view.getAttribute("aria-label")).toBe("Other harnesses");
    expect(view.tabIndex).toBe(0);

    // Scrolled to the end, the thumb sits at the end of its track.
    top = 300;
    await scrolled();
    expect(thumb().top).toBe("75%");

    // The wheel over the bar scrolls the panel.
    await act(async () => {
      bar()!.dispatchEvent(
        new (
          browser as unknown as { WheelEvent: typeof WheelEvent }
        ).WheelEvent("wheel", { deltaY: -100, bubbles: true }),
      );
    });
    expect(top).toBe(200);

    // The content fits again: the bar and the region go.
    height = 100;
    top = 0;
    await scrolled();
    expect(bar()).toBeNull();
    expect(view.getAttribute("role")).toBeNull();
    await act(async () => root.unmount());
  });
}
