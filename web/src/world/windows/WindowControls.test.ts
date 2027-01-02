import { expect, mock, test } from "bun:test";

if (process.env.WINDOW_CONTROLS_DOM !== "1") {
  test("window menu fit choices run in an isolated DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, WINDOW_CONTROLS_DOM: "1" },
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
  });
} else {
  for (const key of ["HTMLButtonElement", "MutationObserver", "CustomEvent"])
    Object.defineProperty(globalThis, key, {
      value: (window as unknown as Record<string, unknown>)[key],
      configurable: true,
    });
  Object.defineProperty(globalThis, "getComputedStyle", {
    value: window.getComputedStyle.bind(window),
    configurable: true,
  });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { WindowControls } = await import("./WindowControls");
  const { OPEN_MENU_EVENT, setMenuParked } = await import(
    "../../components/menuReach"
  );
  const { injectClock } = await import("../../clock");

  const renderMenu = async (
    compact: boolean,
    extra: Partial<Parameters<typeof WindowControls>[0]["controls"]> = {},
  ) => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const onFit = mock(() => {});
    const onSnap = mock(() => {});
    await act(async () =>
      root.render(
        createElement(WindowControls, {
          label: "Agent window",
          controls: {
            compact,
            maximized: false,
            onMinimize() {},
            onMaximize() {},
            onClose() {},
            onFloat() {},
            onSnap,
            onFit,
            ...extra,
          },
        }),
      ),
    );
    await act(async () =>
      host.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]')!.click(),
    );
    const items = () =>
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '[aria-label="Window actions"] [role^="menuitem"]',
        ),
      );
    return {
      host,
      items,
      labels: () => items().map((item) => item.textContent?.trim()),
      onFit,
      onSnap,
      async unmount() {
        await act(async () => root.unmount());
        host.remove();
      },
    };
  };

  test("⋯ offers Fit right and Fit left above the half and quarter snaps", async () => {
    const menu = await renderMenu(false);
    try {
      const labels = menu.labels();
      expect(labels.slice(0, 4)).toEqual([
        "Minimize",
        "Fit right",
        "Fit left",
        "Left half",
      ]);
      expect(labels).toContain("Right half");
      await act(async () =>
        menu
          .items()
          .find((item) => item.textContent?.trim() === "Fit right")!
          .click(),
      );
      expect(menu.onFit).toHaveBeenLastCalledWith("right");
      expect(menu.onSnap).not.toHaveBeenCalled();
    } finally {
      await menu.unmount();
    }
    const again = await renderMenu(false);
    try {
      await act(async () =>
        again
          .items()
          .find((item) => item.textContent?.trim() === "Fit left")!
          .click(),
      );
      expect(again.onFit).toHaveBeenLastCalledWith("left");
    } finally {
      await again.unmount();
    }
  });

  test("a phone layout, where windows fill the screen, has no fit choices", async () => {
    const menu = await renderMenu(true);
    try {
      expect(menu.labels()).not.toContain("Fit right");
      expect(menu.labels()).not.toContain("Fit left");
    } finally {
      await menu.unmount();
    }
  });

  test("a Back the bar has no room for is the first ⋯ item, and Close stays (#1636)", async () => {
    for (const compact of [false, true]) {
      const onBack = mock(() => {});
      const menu = await renderMenu(compact, {
        backItem: { label: "Back to chat", onBack },
      });
      try {
        expect(menu.labels()[0]).toBe("Back to chat");
        expect(
          menu.host.querySelector('[aria-label="Close Agent window"]'),
        ).not.toBeNull();
        await act(async () => menu.items()[0]!.click());
        expect(onBack).toHaveBeenCalledTimes(1);
      } finally {
        await menu.unmount();
      }
    }
  });

  test("an agent window's ⋯ offers Open in Code just above Put in bin (#1942)", async () => {
    const onCode = mock(() => {});
    const menu = await renderMenu(false, {
      code: { onCode },
      bin: { onBin() {} },
    });
    try {
      const labels = menu.labels();
      expect(labels.indexOf("Open in Code")).toBe(
        labels.indexOf("Put in bin") - 1,
      );
      await act(async () =>
        menu
          .items()
          .find((item) => item.textContent?.trim() === "Open in Code")!
          .click(),
      );
      expect(onCode).toHaveBeenCalledTimes(1);
    } finally {
      await menu.unmount();
    }
    const none = await renderMenu(false);
    try {
      expect(none.labels()).not.toContain("Open in Code");
    } finally {
      await none.unmount();
    }
  });

  test("an agent window offers the Menu only while the topbar is parked: on its bar, or in ⋯ when the bar is compact or narrow (#1998)", async () => {
    let opened = 0;
    const onOpen = () => opened++;
    window.addEventListener(OPEN_MENU_EVENT, onOpen);
    const timers: Array<() => void> = [];
    const restore = injectClock({
      setTimeout: (callback) => timers.push(callback),
    });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const render = (
      appMenu: boolean,
      bar: { compact?: boolean; narrow?: boolean } = {},
    ) =>
      act(async () =>
        root.render(
          createElement(WindowControls, {
            label: "Inspector window",
            appMenu,
            controls: {
              compact: bar.compact ?? false,
              narrow: bar.narrow,
              // A phone bar's desk pin stays the first ⋯ item.
              pin: bar.compact ? { pinned: false, onPin() {} } : undefined,
              maximized: false,
              onMinimize() {},
              onMaximize() {},
              onClose() {},
              onFloat() {},
              onSnap() {},
              onFit() {},
            },
          }),
        ),
      );
    const menuButton = () =>
      host.querySelector<HTMLButtonElement>('button[aria-label="Menu"]');
    const openMore = () =>
      act(async () =>
        host
          .querySelector<HTMLButtonElement>(
            'button[aria-label="More actions for Inspector window"]',
          )!
          .click(),
      );
    const menuItem = () =>
      Array.from(
        document.querySelectorAll<HTMLButtonElement>(
          '[role="menu"] [role="menuitem"]',
        ),
      ).find((item) => item.querySelector("span")?.textContent === "Menu");
    try {
      await render(true);
      expect(menuButton()).toBeNull();
      await act(async () => setMenuParked(true));
      expect(menuButton()?.getAttribute("aria-haspopup")).toBe("dialog");
      await act(async () => menuButton()!.click());
      expect(opened).toBe(1);
      // Other windows' bars, such as a view window's, never offer it.
      await render(false);
      expect(menuButton()).toBeNull();
      await openMore();
      expect(menuItem()).toBeUndefined();
      await openMore();
      // A compact (phone) or narrow bar keeps its room for Back to chat:
      // the Menu is a ⋯ item, opened once ⋯ has closed.
      for (const bar of [{ compact: true }, { narrow: true }]) {
        await render(true, bar);
        expect(menuButton()).toBeNull();
        await openMore();
        const item = menuItem();
        if (bar.compact)
          expect(
            Array.from(
              document.querySelectorAll('[role="menu"] [role^="menuitem"]'),
              (entry) => entry.querySelector("span")?.textContent,
            ).slice(0, 2),
          ).toEqual(["Pin desk in Town", "Menu"]);
        expect(item?.querySelector("small")?.textContent).toBe(
          "Settings, Help and more",
        );
        const before = opened;
        await act(async () => item!.click());
        expect(document.querySelector('[role="menu"]')).toBeNull();
        expect(opened).toBe(before);
        expect(timers).toHaveLength(1);
        timers.shift()!();
        expect(opened).toBe(before + 1);
      }
      await act(async () => setMenuParked(false));
      expect(menuButton()).toBeNull();
      await openMore();
      expect(menuItem()).toBeUndefined();
    } finally {
      restore();
      setMenuParked(false);
      window.removeEventListener(OPEN_MENU_EVENT, onOpen);
      await act(async () => root.unmount());
      host.remove();
    }
  });
}
