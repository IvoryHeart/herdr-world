import { expect, test } from "bun:test";
import { Window } from "happy-dom";

if (process.env.BOARD_CONTROLS_DOM_TEST !== "1") {
  test("unchanged Board control measurements do not commit", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, BOARD_CONTROLS_DOM_TEST: "1" },
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    if (code) throw new Error(`${stdout}\n${stderr}`);
    expect(code).toBe(0);
  }, 15_000);
} else {
  test("initial observer delivery after phone layout adds no commit", async () => {
    const browser = new Window({ url: "https://world.example.test" });
    for (const [key, value] of Object.entries({
      window: browser,
      document: browser.document,
      navigator: browser.navigator,
      HTMLElement: browser.HTMLElement,
      Element: browser.Element,
      Node: browser.Node,
      getComputedStyle: browser.getComputedStyle.bind(browser),
      IS_REACT_ACT_ENVIRONMENT: true,
    }))
      Object.defineProperty(globalThis, key, {
        value,
        configurable: true,
        writable: true,
      });
    let deliver = () => {};
    Object.defineProperty(globalThis, "ResizeObserver", {
      configurable: true,
      value: class {
        constructor(callback: () => void) {
          deliver = callback;
        }
        observe() {}
        disconnect() {}
      },
    });
    let available = 366;
    Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get: () => available,
    });
    browser.HTMLElement.prototype.getBoundingClientRect = function () {
      const width = this.classList.contains("board-control-work") ? 76 : 36;
      return new browser.DOMRect(0, 0, width, 36);
    };
    const { act, createElement: h, Profiler } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { BoardControls } = await import("./BoardControls");
    const host = document.body.appendChild(document.createElement("div"));
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = ".board-controls-space { --board-control-phone: 1; }";
    const root = createRoot(host);
    let commits = 0;
    await act(async () =>
      root.render(
        h(
          Profiler,
          {
            id: "controls",
            onRender: () => commits++,
          },
          h(BoardControls, {
            workRef: { current: null },
            workOpen: false,
            appearance: { surface: "theme", statusColors: {} },
            onAppearance() {},
            count: 0,
            onWork() {},
            lens: null,
            onLens() {},
            onHome() {},
            onZoom() {},
            onFit() {},
            onTidy() {},
            tidyLabel: "Tidy",
            pulses: false,
            onPulses() {},
            tracing: false,
          }),
        ),
      ),
    );
    const mountedCommits = commits;
    await act(async () => deliver());
    expect(commits).toBe(mountedCommits);
    await act(async () => deliver());
    expect(commits).toBe(mountedCommits);
    const inline = () =>
      host.querySelector(".board-controls:not(.board-controls-measure)")!;
    expect(
      inline().querySelector('[aria-label="Fit everything"]'),
    ).not.toBeNull();
    available = 128;
    await act(async () => {
      deliver();
      deliver();
    });
    expect(commits).toBe(mountedCommits + 1);
    expect(inline().querySelector('[aria-label="Fit everything"]')).toBeNull();
    await act(async () => deliver());
    expect(commits).toBe(mountedCommits + 1);
    available = 366;
    await act(async () => deliver());
    expect(commits).toBe(mountedCommits + 2);
    expect(
      inline().querySelector('[aria-label="Fit everything"]'),
    ).not.toBeNull();
    await act(async () => deliver());
    expect(commits).toBe(mountedCommits + 2);
    await act(async () => root.unmount());
    await browser.happyDOM.close();
  });

  test("on a phone the row keeps clear of the Zen corner and the bin's dock (#1918)", async () => {
    const browser = new Window({ url: "https://world.example.test" });
    for (const [key, value] of Object.entries({
      window: browser,
      document: browser.document,
      navigator: browser.navigator,
      HTMLElement: browser.HTMLElement,
      Element: browser.Element,
      Node: browser.Node,
      getComputedStyle: browser.getComputedStyle.bind(browser),
      IS_REACT_ACT_ENVIRONMENT: true,
    }))
      Object.defineProperty(globalThis, key, {
        value,
        configurable: true,
        writable: true,
      });
    Object.defineProperty(globalThis, "ResizeObserver", {
      configurable: true,
      value: class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    });
    // A 390 px phone: the row's space spans 12–378, 776–830 until lifted.
    Object.defineProperty(browser.HTMLElement.prototype, "clientWidth", {
      configurable: true,
      get: () => 366,
    });
    const boxes = new Map<unknown, [number, number, number, number]>();
    browser.HTMLElement.prototype.getBoundingClientRect = function () {
      const fixed = boxes.get(this);
      if (fixed) {
        const [left, right, top, bottom] = fixed;
        return new browser.DOMRect(left, top, right - left, bottom - top);
      }
      if (this.classList.contains("board-controls-space")) {
        const lift =
          Number.parseFloat(
            this.style.getPropertyValue("--board-controls-lift"),
          ) || 0;
        return new browser.DOMRect(12, 776 - lift, 366, 54);
      }
      const width = this.classList.contains("board-control-work") ? 76 : 36;
      return new browser.DOMRect(0, 0, width, 36);
    };
    const { act, createElement: h } = await import("react");
    const { createRoot } = await import("react-dom/client");
    const { BoardControls } = await import("./BoardControls");
    const { setZenExtraCorner, setZenViewsCorner } = await import(
      "../zenCorner"
    );
    const { setBinDock } = await import("../bin/binDock");
    const host = document.body.appendChild(document.createElement("div"));
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = ".board-controls-space { --board-control-phone: 1; }";
    const root = createRoot(host);
    const element = (box: [number, number, number, number]) => {
      const node = document.createElement("div");
      boxes.set(node, box);
      return node as unknown as HTMLElement;
    };
    const views = element([12, 64, 778, 830]);
    const needsYou = element([72, 180, 786, 820]);
    await act(async () => {
      setZenViewsCorner(views);
      setZenExtraCorner(needsYou);
      root.render(
        h(BoardControls, {
          workRef: { current: null },
          workOpen: false,
          appearance: { surface: "theme", statusColors: {} },
          onAppearance() {},
          count: 0,
          onWork() {},
          lens: null,
          onLens() {},
          onNext() {},
          onHome() {},
          onZoom() {},
          onFit() {},
          onTidy() {},
          tidyLabel: "Tidy",
          pulses: false,
          onPulses() {},
          tracing: false,
        }),
      );
    });
    const space = () =>
      host.querySelector<HTMLElement>(".board-controls-space")!;
    const inline = () =>
      [
        ...host.querySelectorAll<HTMLElement>(
          ".board-controls:not(.board-controls-measure) > .board-control, .board-controls:not(.board-controls-measure) > .board-menu-wrap > .board-control",
        ),
      ].map((button) => button.getAttribute("aria-label"));
    const widthOf = (labels: (string | null)[]) =>
      labels.reduce(
        (total, label) =>
          total + (label === "Work: pull requests and tickets" ? 76 : 36),
        0,
      );
    // Zen: the views button and Needs you take the row's left; Work and the
    // menu stand right of them, and what doesn't fit waits in the menu.
    expect(inline()).toContain("Work: pull requests and tickets");
    expect(inline()).toContain("Board settings");
    expect(widthOf(inline())).toBeLessThanOrEqual(378 - (180 + 12));
    expect(space().style.getPropertyValue("--board-controls-lift")).toBe("");
    // Out of Zen the corner goes and the bin's dock stands centred on the
    // row's band, leaving less than Work and the menu: the row rises above
    // it, every control back in view.
    await act(async () => {
      setZenViewsCorner(null);
      setZenExtraCorner(null);
      setBinDock(element([110, 280, 782, 826]));
    });
    expect(space().style.getPropertyValue("--board-controls-lift")).toBe(
      `${830 - 782 + 12}px`,
    );
    expect(inline()).toContain("Fit everything");
    await act(async () => setBinDock(null));
    expect(space().style.getPropertyValue("--board-controls-lift")).toBe("");
    await act(async () => root.unmount());
    await browser.happyDOM.close();
  });
}
