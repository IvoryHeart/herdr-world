import { expect, test } from "bun:test";
import * as React from "react";

if (process.env.HERDR_GLOBAL_TOOLTIP_DOM_TEST !== "1") {
  test("hover tooltip in an isolated DOM runtime", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, HERDR_GLOBAL_TOOLTIP_DOM_TEST: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code !== 0) throw new Error(`${stdout}\n${stderr}`);
    expect(code).toBe(0);
  }, 15_000);
} else {
  test("a scroll that leaves the anchor in place keeps the tooltip; a move hides it", async () => {
    const { Window } = await import("happy-dom");
    const browser = new Window({ url: "http://localhost" });
    // The tooltip's delay runs on this manual timer queue, not on real time.
    const timers = new Map<number, () => void>();
    let nextTimer = 0;
    Object.assign(browser, {
      setTimeout: (callback: () => void) => {
        timers.set(++nextTimer, callback);
        return nextTimer;
      },
      clearTimeout: (id: number) => timers.delete(id),
    });
    const elapse = () =>
      React.act(async () => {
        const due = [...timers.values()];
        timers.clear();
        for (const callback of due) callback();
      });
    const originals = new Map<string, PropertyDescriptor | undefined>();
    for (const [key, value] of Object.entries({
      window: browser,
      document: browser.document,
      HTMLElement: browser.HTMLElement,
      Element: browser.Element,
      Node: browser.Node,
      getComputedStyle: browser.getComputedStyle.bind(browser),
      IS_REACT_ACT_ENVIRONMENT: true,
    })) {
      originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, {
        value,
        configurable: true,
        writable: true,
      });
    }
    const { createRoot } = await import("react-dom/client");
    const { GlobalTooltip } = await import("./GlobalTooltip");
    const container = document.createElement("div");
    const list = document.createElement("div");
    const help = document.createElement("button");
    help.setAttribute("title", "About this setting");
    let top = 200;
    help.getBoundingClientRect = () =>
      ({
        left: 100,
        top,
        width: 40,
        height: 40,
        right: 140,
        bottom: top + 40,
      }) as DOMRect;
    document.body.append(container, list, help);
    const root = createRoot(container);
    const tooltip = () => document.querySelector("[role='tooltip']");
    const hover = () =>
      React.act(async () => {
        help.dispatchEvent(
          new browser.PointerEvent("pointerover", {
            bubbles: true,
            pointerType: "mouse",
          }) as unknown as Event,
        );
      });
    const scroll = () =>
      React.act(async () => {
        list.dispatchEvent(new browser.Event("scroll") as unknown as Event);
      });
    try {
      await React.act(async () => root.render(<GlobalTooltip />));

      // A container settling during the delay (a hidden list resetting its
      // offset, a sheet's backdrop clamping) does not cancel a pending
      // tooltip while the pointer rests on its button (#1705).
      await hover();
      await scroll();
      await elapse();
      expect(tooltip()?.textContent).toBe("About this setting");

      // A scroll that leaves the anchor where it was keeps the tooltip.
      await scroll();
      expect(tooltip()).not.toBeNull();

      // Once the anchor moves, the tooltip would point at the old place.
      top = 120;
      await scroll();
      expect(tooltip()).toBeNull();
      expect(help.getAttribute("title")).toBe("About this setting");

      // A resize that changes the viewport hides a shown tooltip too.
      top = 200;
      await hover();
      await elapse();
      expect(tooltip()).not.toBeNull();
      await React.act(async () => {
        browser.happyDOM.setViewport({ width: 500, height: 400 });
        browser.dispatchEvent(new browser.Event("resize"));
      });
      expect(tooltip()).toBeNull();
    } finally {
      await React.act(async () => root.unmount());
      for (const [key, descriptor] of originals)
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      await browser.happyDOM.close();
    }
  });
}
