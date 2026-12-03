import { expect, test } from "bun:test";

/*
 * The World view's DOM over its stage (world-view design D2, D11) in an
 * isolated React DOM, with a fake stage: the list tree in keyboard order
 * with names that carry state, the stage's keys only while it has focus,
 * the visible controls, the lens chooser, and labels that show only when
 * placed (a hidden one is inert).
 */
if (process.env.ISLES_OVERLAY_DOM !== "1") {
  test("the World view's labels, list tree, keys and controls in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, ISLES_OVERLAY_DOM: "1" },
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
    HTMLButtonElement: browser.HTMLButtonElement,
    KeyboardEvent: browser.KeyboardEvent,
    MouseEvent: browser.MouseEvent,
    FocusEvent: browser.FocusEvent,
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { IslesOverlay } = await import("./IslesOverlay");
  type Target = import("./islesTargets").IslesTarget;
  type Lens = import("./islesLens").IslesLensId;

  const target = (
    key: string,
    kind: Target["kind"],
    island: string,
    x: number,
    extra: Partial<Target> = {},
  ): Target => ({
    key,
    kind,
    island,
    name: `${key} name`,
    text: key,
    x,
    y: 0,
    z: 0,
    radius: 1,
    priority: kind === "agent" ? Number.POSITIVE_INFINITY : 1,
    ...extra,
  });
  const targets: Target[] = [
    target("island:home", "island", "home", 100, { name: "home, 1 room" }),
    target("house:r1", "house", "home", 120, { plot: "r1" }),
    target("agent:a1", "agent", "home", 125, {
      plot: "r1",
      agent: "a1",
      name: "a1, waiting for you, in r1",
      priority: 0,
    }),
    target("agent:a2", "agent", "home", 130, {
      plot: "r1",
      agent: "a2",
      name: "a2, Working, in r1",
    }),
    target("island:far", "island", "far", 400),
    target("place:library", "place", "home", 700, { text: "Library" }),
    target("place:warehouse", "place", "home", 720, { plot: "warehouse" }),
    target("pier:example-org/widgets", "pier", "home", 740),
    target("truck:example-org/widgets#7", "truck", "home", 730, {
      priority: Number.POSITIVE_INFINITY,
    }),
  ];

  function mount() {
    const calls: string[] = [];
    const view = new Set<() => void>();
    const stage = {
      // Every target projects to its x, in front; off screen past 600.
      project: (x: number) => ({ x, y: 300, front: true }),
      size: { width: 600, height: 600 },
      distance: 50,
      focus: (x: number) => calls.push(`focus ${x}`),
      frameIsland: (key: string) => {
        calls.push(`island ${key}`);
        return true;
      },
      frameAll: () => calls.push("frame all"),
      zoomStep: (n: number) => calls.push(`zoom ${n}`),
      turnStep: (n: number) => calls.push(`turn ${n}`),
      onView: (listener: () => void) => {
        view.add(listener);
        return () => void view.delete(listener);
      },
      onTap: () => () => undefined,
      setLens: () => {},
      setDelivery: () => {},
      truckAt: () => null,
    };
    let lens: Lens = "attention";
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    const render = () =>
      act(() =>
        root.render(
          createElement(IslesOverlay, {
            stage,
            targets,
            focused: null,
            onFocus: (key) => calls.push(`focused ${key}`),
            onActivate: (t) => calls.push(`activate ${t.key}`),
            onNext: (n) => calls.push(`next ${n}`),
            status: "",
            lens,
            onLens: (next) => {
              lens = next;
              calls.push(`lens ${next}`);
              render();
            },
          }),
        ),
      );
    render();
    const overlay = host.querySelector(".isles-overlay") as HTMLElement;
    const key = (
      code: string,
      key: string,
      at: Element = overlay,
      shiftKey = false,
    ) =>
      act(() => {
        at.dispatchEvent(
          new KeyboardEvent("keydown", { key, code, shiftKey, bubbles: true }),
        );
      });
    const click = (selector: string) =>
      act(() =>
        (host.querySelector(selector) as HTMLElement).dispatchEvent(
          new MouseEvent("click", { bubbles: true }),
        ),
      );
    const done = () => {
      act(() => root.unmount());
      host.remove();
    };
    return { host, overlay, calls, key, click, done };
  }

  test("the list tree: islands, then within each its houses and their agents, then places with the Warehouse's trucks, then piers; names carry state", () => {
    const { host, done } = mount();
    const tree = host.querySelector(".isles-tree")!;
    const names = [...tree.querySelectorAll("button")].map((b) =>
      b.getAttribute("aria-label"),
    );
    expect(names).toEqual([
      "home, 1 room",
      "house:r1 name",
      "a1, waiting for you, in r1",
      "a2, Working, in r1",
      "island:far name",
      "place:library name",
      "place:warehouse name",
      "truck:example-org/widgets#7 name",
      "pier:example-org/widgets name",
    ]);
    // A truck sits inside the Warehouse's list.
    expect(
      tree
        .querySelector('[data-target="place:warehouse"]')!
        .parentElement!.querySelector(
          '[data-target="truck:example-org/widgets#7"]',
        ),
    ).not.toBeNull();
    // An agent sits inside its house's list.
    const house = tree.querySelector('[data-target="house:r1"]')!
      .parentElement!;
    expect(house.querySelector('[data-target="agent:a1"]')).not.toBeNull();
    done();
  });

  test("the stage's keys turn, zoom, frame islands, step Next and lenses; never while typing", () => {
    const { host, overlay, calls, key, done } = mount();
    key("KeyQ", "q");
    key("KeyE", "e");
    key("Equal", "=");
    key("Minus", "-");
    key("Digit2", "2");
    key("KeyN", "n");
    key("KeyN", "N", overlay, true);
    key("KeyL", "l");
    key("KeyL", "L", overlay, true);
    expect(calls).toEqual([
      "turn 1",
      "turn -1",
      "zoom 1",
      "zoom -1",
      "focused island:far",
      "island far",
      "next 1",
      "next -1",
      "lens spend",
      "lens attention",
    ]);
    // In a text field inside the view, the same keys type.
    const field = document.createElement("input");
    overlay.append(field);
    calls.length = 0;
    key("KeyQ", "q", field);
    key("KeyL", "l", field);
    expect(calls).toEqual([]);
    field.remove();
    expect(host.querySelector('[aria-pressed="true"]')?.textContent).toBe(
      "Attention",
    );
    done();
  });

  test("the controls do what the gestures do, and the lens chooser shows the lens", () => {
    const { host, calls, click, done } = mount();
    click('[aria-label="Zoom in"]');
    click('[aria-label="Zoom out"]');
    click('[aria-label="Turn left"]');
    click('[aria-label="Turn right"]');
    click('[aria-label="Frame all islands"]');
    expect(calls).toEqual([
      "zoom 1",
      "zoom -1",
      "turn 1",
      "turn -1",
      "frame all",
    ]);
    calls.length = 0;
    const spend = [...host.querySelectorAll(".isles-lenses button")].find(
      (b) => b.textContent === "Spend",
    ) as HTMLElement;
    act(() => spend.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(calls).toEqual(["lens spend"]);
    expect(host.querySelector('[aria-pressed="true"]')?.textContent).toBe(
      "Spend",
    );
    // The chooser lists every island; choosing one frames it.
    click('[aria-label="Choose an island"]');
    const items = [...host.querySelectorAll('[role="menuitem"]')];
    expect(items.map((item) => item.getAttribute("aria-label"))).toEqual([
      "home, 1 room",
      "island:far name",
    ]);
    calls.length = 0;
    act(() =>
      (items[1] as HTMLElement).dispatchEvent(
        new MouseEvent("click", { bubbles: true }),
      ),
    );
    expect(calls).toEqual(["focused island:far", "island far"]);
    done();
  });

  test("labels: names and pins that fit show; a hidden label is inert; an agent with nothing to say has none", () => {
    const { host, done } = mount();
    const label = (text: string) =>
      [...host.querySelectorAll<HTMLButtonElement>(".isles-label")].find(
        (element) => element.textContent?.includes(text),
      );
    // The pin outranks the house it would overlap; Library is off screen.
    expect(label("agent:a1")?.hidden).toBe(false);
    expect(label("Library")?.hidden).toBe(true);
    // An agent without a mark has no label at all, only its list entry.
    expect(label("agent:a2")).toBeUndefined();
    expect(host.querySelector('[data-target="agent:a2"]')).not.toBeNull();
    expect(
      host.querySelector(".isles-labels")?.getAttribute("aria-hidden"),
    ).toBe("true");
    for (const element of host.querySelectorAll(".isles-label"))
      expect(element.getAttribute("tabindex")).toBe("-1");
    expect(
      host.querySelector(".isles-overlay")?.getAttribute("data-labels"),
    ).toBe(
      String(
        [...host.querySelectorAll(".isles-label")].filter(
          (element) => !(element as HTMLElement).hidden,
        ).length,
      ),
    );
    done();
  });
}
