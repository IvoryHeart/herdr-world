import { expect, test } from "bun:test";
import { spatialWheel } from "./wheel";

test("a pinch or a mouse notch zooms, a two-finger scroll pans (owner try 5)", () => {
  const wheel = (over: Partial<Parameters<typeof spatialWheel>[0]>) =>
    spatialWheel({
      deltaX: 0,
      deltaY: 0,
      deltaMode: 0,
      ctrlKey: false,
      ...over,
    });
  // A Mac trackpad's pinch arrives as ctrl+wheel in small steps: in is closer.
  const pinchIn = wheel({ deltaY: -4, ctrlKey: true });
  expect(pinchIn).toMatchObject({ kind: "zoom" });
  expect(pinchIn!.kind === "zoom" && pinchIn!.scale).toBeGreaterThan(1);
  const pinchOut = wheel({ deltaY: 4, ctrlKey: true });
  expect(pinchOut!.kind === "zoom" && pinchOut!.scale).toBeLessThan(1);
  // One tick moves a little; twenty move about twenty times as far.
  const tick = (n: number) => {
    const w = wheel({ deltaY: -n, ctrlKey: true });
    return w?.kind === "zoom" ? Math.log(w.scale) : 0;
  };
  expect(tick(1)).toBeLessThan(0.02);
  expect(tick(20) / tick(1)).toBeCloseTo(20, 5);
  // A mouse's notch (a multiple of 120, or lines) zooms, gently.
  expect(wheel({ deltaY: 100, wheelDeltaY: -120 })).toMatchObject({
    kind: "zoom",
  });
  expect(wheel({ deltaY: 3, deltaMode: 1 })).toMatchObject({ kind: "zoom" });
  // A wheel a page makes (Chrome sets wheelDeltaY to minus its delta), as
  // Town's browser tests send, zooms as a mouse's does.
  expect(wheel({ deltaY: 100, wheelDeltaY: -100 })).toMatchObject({
    kind: "zoom",
  });
  // Straight down on a trackpad pans: its wheelDeltaY is three times its
  // delta, rounded.
  expect(wheel({ deltaY: 4, wheelDeltaY: -12 })).toMatchObject({
    kind: "pan",
    dy: -4,
  });
  expect(wheel({ deltaY: 1.5, wheelDeltaY: -4 })).toMatchObject({
    kind: "pan",
  });
  // Two fingers on a trackpad move the map with them.
  expect(wheel({ deltaX: 6, deltaY: -3, wheelDeltaY: 9 })).toEqual({
    kind: "pan",
    dx: -6,
    dy: 3,
  });
  expect(wheel({})).toBeNull();
});

if (process.env.SPATIAL_WHEEL_DOM !== "1") {
  test("the wheel guard over a spatial view in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, SPATIAL_WHEEL_DOM: "1" },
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
    Element: browser.Element,
    Event: browser.Event,
    getComputedStyle: browser.getComputedStyle.bind(browser),
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { act, createElement, useState } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { useSpatialWheel } = await import("./wheel");
  const WheelEvent = (
    browser as unknown as { WheelEvent: typeof globalThis.WheelEvent }
  ).WheelEvent;

  test("over every part of the view, a pinch never zooms the page and moves the camera; a panel keeps its own scroll", async () => {
    const seen: string[] = [];
    function View() {
      const [root, setRoot] = useState<HTMLElement | null>(null);
      useSpatialWheel(root, (wheel) => seen.push(wheel.kind));
      return createElement(
        "div",
        { ref: setRoot, className: "view" },
        createElement("canvas"),
        createElement("span", { className: "label" }, "Studio"),
        createElement(
          "nav",
          { className: "bar" },
          createElement("button", null, "All"),
        ),
        createElement(
          "ul",
          { className: "list", style: { overflowY: "auto" } },
          createElement("li", null, "row"),
        ),
      );
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () => root.render(createElement(View)));
    const list = host.querySelector<HTMLElement>(".list")!;
    Object.defineProperties(list, {
      clientHeight: { configurable: true, get: () => 100 },
      scrollHeight: { configurable: true, get: () => 400 },
      scrollTop: { configurable: true, get: () => 0 },
    });
    const send = (selector: string, init: WheelEventInit) => {
      const event = new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        ...init,
      });
      // happy-dom leaves ctrlKey out of a WheelEvent's init.
      Object.defineProperty(event, "ctrlKey", { value: !!init.ctrlKey });
      host.querySelector(selector)!.dispatchEvent(event);
      return event.defaultPrevented;
    };
    // A pinch over the canvas, a label, the bar and even a scrolling panel.
    for (const selector of ["canvas", ".label", ".bar button", ".list li"])
      expect(send(selector, { deltaY: -4, ctrlKey: true })).toBe(true);
    expect(seen).toEqual(["zoom", "zoom", "zoom", "zoom"]);
    // Two fingers over a label pan the map; over the list, the list scrolls.
    expect(send(".label", { deltaY: 6 })).toBe(true);
    expect(send(".list li", { deltaY: 6 })).toBe(false);
    expect(seen.at(-1)).toBe("pan");
    expect(seen.length).toBe(5);
    // A card portaled outside the view (the Town master's greeting): a
    // pinch over it never zooms the page and leaves the camera be; its
    // scroll stays its own (port-64, X13).
    const card = document.createElement("section");
    document.body.append(card);
    const over = (target: Element, init: WheelEventInit) => {
      const event = new WheelEvent("wheel", {
        bubbles: true,
        cancelable: true,
        ...init,
      });
      Object.defineProperty(event, "ctrlKey", { value: !!init.ctrlKey });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(over(card, { deltaY: -4, ctrlKey: true })).toBe(true);
    expect(over(card, { deltaY: 6 })).toBe(false);
    expect(seen.length).toBe(5);
    // With the view gone, the page is the page's again.
    await act(async () => root.unmount());
    expect(over(card, { deltaY: -4, ctrlKey: true })).toBe(false);
    card.remove();
  });
}
