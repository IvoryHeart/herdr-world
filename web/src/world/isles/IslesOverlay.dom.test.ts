import { expect, test } from "bun:test";

/*
 * The World view's DOM over its stage (world-view design D2, D11) in an
 * isolated React DOM, with a fake stage: the list tree in keyboard order
 * with names that carry state, the view's keys from anywhere on the page,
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
  const { act, createElement, useState } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { IslesOverlay } = await import("./IslesOverlay");
  const { islesPlanView } = await import("./islesPlanView");
  const { islesPlayPorts } = await import("./islesPlayPorts");
  const { setMakeRoom } = await import("../spatial/play/shownAt");
  const { usePlayKeys } = await import("../spatial/play/usePlayKeys");
  const { deleteShortcutPreset, getShortcutSnapshot, updateShortcut } =
    await import("../../shortcutPreferences");
  const { islesRailRows, useIslesRail } = await import("./useIslesRail");
  const { usePublishMobileControls } = await import(
    "../../components/MobileControls"
  );
  type Target = import("./islesTargets").IslesTarget;
  type IslesStageHandle = import("./islesStage").IslesStageHandle;
  type HerdrOfficeProjection =
    import("../herdrOfficeProjection").HerdrOfficeProjection;
  type WorldObject = import("../worldObject").WorldObject;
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
      mark: "blocked",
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

  /** The shell on the phone layout: it publishes its floating controls. */
  let more = 0;
  function PhoneShell() {
    const [moreOpen, setMoreOpen] = useState(false);
    usePublishMobileControls({
      tabCount: 1,
      attention: false,
      tabsDisabled: false,
      tabsOpen: false,
      showTabs: () => {},
      moreOpen,
      toggleMore: () => {
        more++;
        setMoreOpen((open) => !open);
      },
      workspacesOpen: false,
      toggleWorkspaces: () => {},
    });
    return null;
  }

  function mount(
    list: Target[] = targets,
    phone = false,
    placeOpen = false,
    hides?: (target: Target) => boolean,
  ) {
    const calls: string[] = [];
    const view = new Set<() => void>();
    const stage = {
      // Every target projects to its x, in front; off screen past 600.
      project: (x: number) => ({ x, y: 300, front: true, metre: 40 }),
      size: { width: 600, height: 600 },
      distance: 50,
      focus: (x: number) => calls.push(`focus ${x}`),
      focusHouse: (x: number) => calls.push(`house ${x}`),
      level: () => null,
      back: () => {},
      frameIsland: (key: string) => {
        calls.push(`island ${key}`);
        return true;
      },
      frameAll: () => calls.push("frame all"),
      setFrameBand: () => {},
      shiftView: () => {},
      frame: () => calls.push("frame"),
      zoomStep: (n: number) => calls.push(`zoom ${n}`),
      turnStep: (n: number) => calls.push(`turn ${n}`),
      onView: (listener: () => void) => {
        view.add(listener);
        return () => void view.delete(listener);
      },
      onTap: () => () => undefined,
      onHover: () => () => undefined,
      rayAt: () => {
        throw new Error("The overlay casts no rays");
      },
      open: false,
      closeUp: false,
      roofless: false,
      down: false,
      setRoofless: () => undefined,
      lookDown: () => undefined,
      setGhosts: () => undefined,
      onHands: () => () => undefined,
      setSelecting: () => undefined,
      takePointer: () => undefined,
      cancelHands: () => undefined,
      setSigns: () => undefined,
      setHoverMark: () => undefined,
      setSelectMark: () => undefined,
      setLens: () => {},
      setDelivery: () => {},
      truckAt: () => null,
      setBus: () => {},
      setPlace: () => undefined,
      flying: false,
      view: null,
      fly: () => undefined,
      movePlace: () => undefined,
      settlePlace: () => undefined,
      settleGround: () => undefined,
      seeOnGround: () => undefined,
      setCampuses: () => undefined,
      makeRoom: () => undefined,
    };
    let lens: Lens = "attention";
    /** The one key listener with the World view's ports, as IslesLayer has them. */
    function Keys() {
      const ports = islesPlayPorts({
        world: {} as WorldObject,
        office: { roster: [], rooms: [] } as unknown as HerdrOfficeProjection,
        windowsOpen: 0,
        choosing: false,
        stage: stage as unknown as IslesStageHandle,
        targets: list,
        byKey: new Map(list.map((one) => [one.key, one])),
        hides: () => false,
        enter: () => {},
        setFocused: (key) => calls.push(`focused ${key}`),
        shows: () => {
          if (placeOpen) calls.push("leave");
          return false;
        },
        placeOpen,
        leavePlace: () => calls.push("leave"),
        openPlace: (one) => calls.push(`open ${one.key}`),
        lens,
        onLens: (next) => {
          lens = next;
          calls.push(`lens ${next}`);
          render();
        },
        openCard: () => {},
        openChat: () => {},
        move: () => {},
        team: () => {},
        toast: () => {},
      });
      usePlayKeys({
        off: phone,
        mode: "map",
        map: ports.map,
        onKey(key) {
          if (key.kind !== "shortcut") return false;
          if (key.id === "town.next") calls.push("next 1");
          else if (key.id === "town.previous") calls.push("next -1");
          else {
            const island = /^stage\.island([1-9])$/.exec(key.id);
            return island
              ? ports.goIsland(Number(island[1]) - 1)
              : ports.stage(key.id) === null;
          }
          return true;
        },
      });
      return null;
    }
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    let meant: { hovered?: string; selected?: string } = {};
    const render = () =>
      act(() =>
        root.render([
          phone ? createElement(PhoneShell, { key: "shell" }) : null,
          // The stage beside the overlay, as IslesView draws it.
          createElement("div", { key: "stage", className: "isles-stage" }),
          createElement(Keys, { key: "keys" }),
          createElement(IslesOverlay, {
            key: "overlay",
            stage,
            targets: list,
            focused: null,
            ...meant,
            onFocus: (key) => calls.push(`focused ${key}`),
            onActivate: (t) => calls.push(`activate ${t.key}`),
            onNext: (n) => calls.push(`next ${n}`),
            status: "",
            lens,
            placeOpen,
            hides,
            onLeavePlace: () => calls.push("leave"),
            map: createElement("nav", { className: "isles-minimap" }),
            legend: createElement("div", { className: "isles-legend" }),
            onLens: (next) => {
              lens = next;
              calls.push(`lens ${next}`);
              render();
            },
          }),
        ]),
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
    /** The camera straight down or not, with what is pointed at or selected. */
    const look = (down: boolean, next: typeof meant = {}, roofless = false) => {
      stage.down = down;
      stage.roofless = roofless;
      meant = next;
      render();
      act(() => view.forEach((listener) => listener()));
    };
    return { host, overlay, calls, key, click, look, done };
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

  test("a big room's plate counts its desks by state after its name; a small one keeps a dot each", () => {
    const { host, done } = mount([
      target("Control room", "house", "home", 100, {
        dots: [
          ...Array.from({ length: 16 }, () => "done" as const),
          "blocked",
          "ask",
        ],
      }),
      target("api", "house", "home", 300, { dots: ["done", "blocked"] }),
    ]);
    const plates = [...host.querySelectorAll(".isles-label-house")].map(
      (plate) => ({
        text: plate.textContent,
        dots: [...plate.querySelectorAll<HTMLElement>("i")].map(
          (dot) => dot.dataset.state,
        ),
      }),
    );
    expect(plates).toEqual([
      { text: "Control room216", dots: ["a", "d"] },
      { text: "api", dots: ["d", "a"] },
    ]);
    done();
  });

  test("the list holds the robots: a checker under its truck, a tick in its room", () => {
    // Robots have no agent; their key alone lists them.
    const robot = (id: string, extra: Partial<Target>) =>
      target(`robot:${id}`, "robot" as Target["kind"], "home", 740, extra);
    const truck = "truck:example-org/widgets#7";
    const { host, done } = mount([
      ...targets.map((one) =>
        one.key === truck ? { ...one, item: "pr-7" } : one,
      ),
      robot("checker:pr-7", { item: "pr-7", name: "Checks failed" }),
      robot("tick:m1", { item: "m1", plot: "r1", name: "nightly, waiting" }),
      robot("tick:m2", { item: "m2", plot: "gone", name: "sweep, late" }),
    ]);
    const under = (key: string) =>
      host
        .querySelector(`.isles-tree [data-target="robot:${key}"]`)!
        .closest("ul")!
        .parentElement!.querySelector("button")!.dataset.target;
    expect(under("checker:pr-7")).toBe(truck);
    expect(under("tick:m1")).toBe("house:r1");
    // Its room is not drawn: it is still reached, on its island.
    expect(under("tick:m2")).toBe("island:home");
    for (const key of ["checker:pr-7", "tick:m1", "tick:m2"])
      expect(
        host.querySelectorAll(`.isles-tree [data-target="robot:${key}"]`),
      ).toHaveLength(1);
    done();
  });

  test("those in the bin are listed at their island's bus stop, by its gate", () => {
    const { host, done } = mount([
      ...targets,
      target("gate:far", "gate", "far", 410),
      target("stop:far", "stop", "far", 412, {
        name: "Bin bus stop, 1 waiting, no bus due: open the bin",
      }),
      target("rider:e1", "rider", "far", 415, {
        name: "a3, in the bin, waiting at the stop",
        item: "e1",
        priority: Number.POSITIVE_INFINITY,
      }),
    ]);
    const tree = host.querySelector(".isles-tree")!;
    const stop = tree.querySelector('[data-target="stop:far"]')!.parentElement!;
    expect(
      stop
        .querySelector('[data-target="rider:e1"]')
        ?.getAttribute("aria-label"),
    ).toBe("a3, in the bin, waiting at the stop");
    done();
    // An island with no stop shown: its riders are listed on the island.
    const home = mount([
      ...targets,
      target("rider:e2", "rider", "home", 105, {
        name: "a4, in the bin, waiting at the stop",
        item: "e2",
        priority: Number.POSITIVE_INFINITY,
      }),
    ]);
    const island = home.host.querySelector(
      '.isles-tree [data-target="island:home"]',
    )!.parentElement!;
    expect(island.querySelector('[data-target="rider:e2"]')).not.toBeNull();
    home.done();
  });

  test("a phone's More holds the zoom steps and the sky, whose panel opens beside the rail", () => {
    const sheet = document.createElement("div");
    sheet.className = "mobile-controls-stack";
    document.body.append(sheet);
    const phone = mount(targets, true, false);
    expect(sheet.querySelector(".isles-more-rows")).toBeNull();
    phone.click('.isles-controls [aria-label="More options"]');
    const rows = [...sheet.querySelectorAll(".isles-more-rows button")];
    expect(rows.map((row) => row.getAttribute("aria-label"))).toEqual([
      "Zoom in",
      "Zoom out",
      "Sky",
    ]);
    // Each row acts and closes More, as the sheet's own rows do.
    const row = (label: string) => {
      if (!sheet.querySelector(".isles-more-rows"))
        phone.click('.isles-controls [aria-label="More options"]');
      const button = sheet.querySelector<HTMLElement>(
        `.isles-more-rows button[aria-label="${label}"]`,
      )!;
      act(() =>
        button.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
      expect(sheet.querySelector(".isles-more-rows")).toBeNull();
    };
    row("Zoom in");
    row("Zoom out");
    expect(phone.calls).toEqual(["zoom 1", "zoom -1"]);
    expect(
      phone.host.querySelector('[role="dialog"][aria-label="Sky"]'),
    ).toBeNull();
    row("Sky");
    const panel = phone.host.querySelector('[role="dialog"][aria-label="Sky"]');
    expect(panel?.closest(".isles-controls")).not.toBeNull();
    phone.done();
    sheet.remove();
  });

  test("a place open keeps the whole dock, and the phone's rail all but All, which its path's World does; a desktop's dock zooms, its More holds the lenses and the sky", () => {
    const labels = (host: HTMLElement) =>
      [...host.querySelectorAll(".isles-controls button")].map((b) =>
        b.getAttribute("aria-label"),
      );
    const phone = mount(targets, true, true);
    const phoneOpen = labels(phone.host);
    phone.done();
    const phoneClosed = mount(targets, true, false);
    // One fewer, so the rail keeps one column under the place's search.
    expect(phoneOpen).toEqual(
      labels(phoneClosed.host).filter((label) => label !== "Frame all islands"),
    );
    // A camera rail of five: All, the turns, the lenses and More; pinch
    // zooms, and the zoom steps and the sky wait in More.
    expect(labels(phoneClosed.host)).toEqual([
      "Frame all islands",
      "Turn left",
      "Turn right",
      "Lenses and islands",
      "More options",
    ]);
    phoneClosed.done();
    // A desktop's zoom is in the dock (owner try 5, item 13); its More
    // holds the sky and what World adds, the lenses on the summary card
    // (owner try 6, item 6).
    const desk = mount(targets, false, true);
    expect(labels(desk.host).slice(0, 2)).toEqual(["Zoom out", "Zoom in"]);
    desk.click('.isles-controls [aria-label="More"]');
    expect(
      [...desk.host.querySelectorAll('[role^="menuitem"]')]
        .map((item) => item.getAttribute("aria-label"))
        .slice(0, 3),
    ).toEqual(["Sky", "Town Master", expect.stringMatching(/^Bin/)]);
    expect(desk.host.querySelector('[role="menuitemradio"]')).toBeNull();
    desk.done();
  });

  test("while a place is open the camera's keys and Next act: an island flight leaves it first, and a lens waits", () => {
    const { calls, key, overlay, done } = mount(targets, false, true);
    key("ArrowLeft", "ArrowLeft", overlay, true);
    key("Minus", "-");
    key("KeyN", "n");
    key("KeyN", "N", overlay, true);
    key("KeyL", "l");
    // Next leaves the place itself before it goes (IslesLayer.dom.test.ts).
    expect(calls.splice(0)).toEqual([
      "turn -1",
      "zoom -1",
      "next 1",
      "next -1",
    ]);
    key("KeyG", "g");
    key("Digit2", "2");
    expect(calls).toEqual(["focused island:far", "leave", "island far"]);
    done();
  });

  test("the view's keys work as it loads, with nothing pressed first; an open place's own panels keep them, a dialog, a menu, a terminal or a field does not", () => {
    (document.activeElement as HTMLElement | null)?.blur();
    const { calls, key, done } = mount(targets, false, true);
    expect(document.activeElement).toBe(document.body);
    key("KeyN", "n", document.body);
    expect(calls.splice(0)).toEqual(["next 1"]);
    /** N pressed on `at` in `markup`, beside the view. */
    const from = (markup: string, at = "button") => {
      const holder = document.createElement("div");
      holder.innerHTML = markup;
      document.body.append(holder);
      key("KeyN", "n", holder.querySelector(at)!);
      holder.remove();
      return calls.splice(0);
    };
    for (const panel of ["hall", "card", "sheet"])
      expect(
        from(
          `<div class="town-in-place-${panel}" role="dialog"><button></button></div>`,
        ),
      ).toEqual(["next 1"]);
    for (const [markup, at] of [
      // An open place's search field types, as any field.
      ['<div class="town-in-place-hall" role="dialog"><input></div>', "input"],
      ['<div role="dialog"><button></button></div>'],
      ['<div role="listbox"><button></button></div>'],
      // An agent's question keeps its keys, one it does not offer too.
      ['<div class="agent-chat-ask" tabindex="0"></div>', ".agent-chat-ask"],
      ['<div class="agent-chat-ask"><button></button></div>'],
      ['<div class="agent-chat-prompt"><button></button></div>'],
      ['<div class="xterm"><textarea></textarea></div>', "textarea"],
      ['<div class="xterm"><button></button></div>'],
      // A menu or a modal open anywhere owns the keys, wherever the focus is.
      ['<div role="menu"></div><button></button>'],
      ['<div class="modal-backdrop"></div><button></button>'],
      ['<div class="command-popover"></div><button></button>'],
    ] as const)
      expect({ markup, calls: from(markup, at) }).toEqual({
        markup,
        calls: [],
      });
    // The control: with those gone they are the view's again.
    expect(from("<button></button>")).toEqual(["next 1"]);
    // Once the view is gone, so are its keys.
    done();
    key("KeyN", "n", document.body);
    expect(calls).toEqual([]);
  });

  test("a key held down turns the camera on but never steps Next again; a key another handler took, or with Ctrl, is left alone", () => {
    const { calls, done } = mount();
    const press = (init: KeyboardEventInit, taken = false) =>
      act(() => {
        const event = new KeyboardEvent("keydown", {
          bubbles: true,
          cancelable: true,
          ...init,
        });
        if (taken) event.preventDefault();
        document.body.dispatchEvent(event);
      });
    press({
      code: "ArrowLeft",
      key: "ArrowLeft",
      shiftKey: true,
      repeat: true,
    });
    press({ code: "KeyN", key: "n", repeat: true });
    press({ code: "KeyN", key: "n" }, true);
    press({ code: "KeyN", key: "n", ctrlKey: true });
    expect(calls).toEqual(["turn -1"]);
    done();
  });

  test("a remapped key is the view's at once and the old one is not; a dock button shows the key it really has, none when taken off", () => {
    const { host, calls, key, done } = mount();
    const shown = () =>
      host.querySelector<HTMLElement>(
        '.isles-controls [aria-label="Next that needs you"]',
      )!.dataset.playKey ?? null;
    expect(shown()).toBe("N");
    act(() => updateShortcut("town.next", ["J"]));
    key("KeyN", "n", document.body);
    expect(calls).toEqual([]);
    key("KeyJ", "j", document.body);
    expect(calls).toEqual(["next 1"]);
    expect(shown()).toBe("J");
    act(() => updateShortcut("town.next", []));
    expect(shown()).toBeNull();
    act(() => deleteShortcutPreset(getShortcutSnapshot().preset.id));
    expect(shown()).toBe("N");
    done();
  });

  test("while a place is open the dock's All, Next and islands leave it first; its sky and turns keep it open", () => {
    const labels = (host: HTMLElement) =>
      [...host.querySelectorAll(".isles-controls button")].map(
        (b) => b.getAttribute("aria-label") ?? b.textContent,
      );
    const open = mount(targets, false, true);
    // The dock (owner try 5, item 13): zoom, the turns, All, Next and More,
    // which holds the sky.
    expect(labels(open.host)).toEqual([
      "Zoom out",
      "Zoom in",
      "Turn left",
      "Turn right",
      "Roofs off",
      "Straight down",
      "Frame all islands",
      "Next that needs you",
      "More",
    ]);
    open.click('.isles-controls [aria-label="Turn left"]');
    expect(open.calls).toEqual(["turn -1"]);
    open.calls.length = 0;
    open.click('.isles-controls [aria-label="Frame all islands"]');
    open.click('.isles-controls [aria-label="Next that needs you"]');
    expect(open.calls).toEqual(["leave", "frame all", "leave", "next 1"]);
    // The world's list is out of the Tab order and the reading order.
    const tree = open.host.querySelector<HTMLElement>(".isles-tree")!;
    expect(tree.hidden).toBe(true);
    open.done();
    // The control: with no place open they are all there.
    const closed = mount(targets, false, false);
    for (const there of [
      "Zoom out",
      "Zoom in",
      "Frame all islands",
      "Next that needs you",
      "More",
    ])
      expect(labels(closed.host)).toContain(there);
    expect(closed.host.querySelector<HTMLElement>(".isles-tree")!.hidden).toBe(
      false,
    );
    closed.done();
  });

  test("a desktop's map stands over the controls whatever is open, under a lens's legend; a phone has the legend alone", () => {
    for (const placeOpen of [false, true]) {
      const desk = mount(targets, false, placeOpen);
      const corner = desk.host.querySelector(".isles-corner")!;
      expect(corner.firstElementChild!.className).toBe("isles-legend");
      const panel = corner.lastElementChild!;
      expect([...panel.children].map((child) => child.classList[0])).toEqual([
        "isles-minimap",
        "isles-controls",
      ]);
      expect(panel.firstElementChild!.hasAttribute("hidden")).toBe(false);
      desk.done();
    }
    const phone = mount(targets, true, false);
    expect(phone.host.querySelector(".isles-minimap")).toBeNull();
    expect(phone.host.querySelectorAll(".isles-legend")).toHaveLength(1);
    phone.done();
  });

  test("Roofs off and Straight down are switches beside the turns, and show whether they are on", () => {
    islesPlanView.reset();
    const { host, click, done } = mount();
    const on = () =>
      ["Roofs off", "Straight down"].map((label) =>
        host
          .querySelector(`.isles-controls [aria-label="${label}"]`)!
          .getAttribute("aria-pressed"),
      );
    expect(on()).toEqual(["false", "false"]);
    click('[aria-label="Roofs off"]');
    expect(on()).toEqual(["true", "false"]);
    click('[aria-label="Straight down"]');
    expect(on()).toEqual(["true", "true"]);
    click('[aria-label="Roofs off"]');
    expect(on()).toEqual(["false", "true"]);
    islesPlanView.reset();
    done();
  });

  test("the stage's keys turn, zoom, frame islands, step Next and lenses; never while typing", () => {
    const { host, overlay, calls, key, done } = mount();
    key("ArrowLeft", "ArrowLeft", overlay, true);
    key("ArrowRight", "ArrowRight", overlay, true);
    key("Equal", "=");
    key("Minus", "-");
    key("Digit0", "0");
    key("KeyG", "g");
    key("Digit2", "2");
    key("KeyN", "n");
    key("KeyN", "N", overlay, true);
    key("KeyL", "l");
    key("KeyL", "L", overlay, true);
    expect(calls).toEqual([
      "turn -1",
      "turn 1",
      "zoom 1",
      "zoom -1",
      "frame all",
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
    key("Minus", "-", field);
    key("KeyL", "l", field);
    expect(calls).toEqual([]);
    field.remove();
    // More holds no lens: they stand on the summary card (owner try 6).
    act(() =>
      host
        .querySelector<HTMLElement>('.isles-controls [aria-label="More"]')!
        .dispatchEvent(new MouseEvent("click", { bubbles: true })),
    );
    expect(host.querySelector('[role="menuitemradio"]')).toBeNull();
    done();
  });

  test("the controls do what the gestures do", () => {
    const { host, calls, click, done } = mount();
    // The dock's own zoom buttons (owner try 5, item 13).
    click('.isles-controls [aria-label="Zoom in"]');
    click('.isles-controls [aria-label="Zoom out"]');
    click('[aria-label="Turn left"]');
    click('[aria-label="Turn right"]');
    click('[aria-label="Frame all islands"]');
    click('[aria-label="Next that needs you"]');
    expect(calls).toEqual([
      "zoom 1",
      "zoom -1",
      "turn -1",
      "turn 1",
      "frame all",
      "next 1",
    ]);
    calls.length = 0;
    // More: the sky, the Town Master, the bin and every island; choosing
    // an island frames it, the sky opens its panel.
    click('[aria-label="More"]');
    const items = [...host.querySelectorAll('[role="menuitem"]')];
    expect(items.map((item) => item.getAttribute("aria-label"))).toEqual([
      "Sky",
      "Town Master",
      "Bin, empty",
      "home, 1 room",
      "island:far name",
    ]);
    // An island's number key follows its name, as a shortcut does, so
    // every row's label starts at one edge (port review 48).
    for (const item of items.slice(3)) {
      expect(item.firstChild?.nodeType).toBe(Node.TEXT_NODE);
      expect(item.lastElementChild?.tagName).toBe("KBD");
    }
    calls.length = 0;
    act(() =>
      (items[4] as HTMLElement).dispatchEvent(
        new MouseEvent("click", { bubbles: true }),
      ),
    );
    expect(calls).toEqual(["focused island:far", "island far"]);
    // The sky, chosen from More, opens its panel.
    expect(host.querySelector('[role="dialog"][aria-label="Sky"]')).toBeNull();
    click('[aria-label="More"]');
    click('[role="menuitem"][aria-label="Sky"]');
    expect(
      host.querySelector('[role="dialog"][aria-label="Sky"]'),
    ).not.toBeNull();
    done();
  });

  test("the top right on a desktop: chimes switch and Spec opens Help here; the one search and the one Needs you are World's own bar's", () => {
    const heard: string[] = [];
    const listen = (name: string, as: string) => {
      const on = (event: Event) =>
        heard.push(
          event instanceof CustomEvent && event.detail?.tab
            ? `${as} ${event.detail.tab}`
            : as,
        );
      window.addEventListener(name, on);
      return () => window.removeEventListener(name, on);
    };
    const stops = [listen("herdr-world:open-help", "help")];
    const { host, click, done } = mount();
    const group = host.querySelector(".isles-topright")!;
    expect(
      [...group.querySelectorAll("button")].map((b) => b.textContent),
    ).toEqual(["", "Spec"]);
    click('.isles-topright [aria-label^="Spec"]');
    expect(heard).toEqual(["help world"]);
    expect(host.querySelector('[aria-label="Find or act"]')).toBeNull();
    const chimes = () =>
      group.querySelector<HTMLElement>('[aria-label^="Chimes"]')!;
    const was = chimes().getAttribute("aria-pressed");
    click('.isles-topright [aria-label^="Chimes"]');
    expect(chimes().getAttribute("aria-pressed")).toBe(
      was === "true" ? "false" : "true",
    );
    click('.isles-topright [aria-label^="Chimes"]');
    expect(chimes().getAttribute("aria-pressed")).toBe(was);
    expect(host.querySelector('[aria-label^="Needs you"]')).toBeNull();
    for (const stop of stops) stop();
    done();
    // A phone's frame has none (World's bar carries search and Needs you);
    // an open place keeps it whole, as the prototype's does.
    const phone = mount(targets, true);
    expect(phone.host.querySelector(".isles-topright")).toBeNull();
    phone.done();
    const open = mount(targets, false, true);
    expect(
      [...open.host.querySelectorAll(".isles-topright button")].map(
        (b) => b.textContent,
      ),
    ).toEqual(["", "Spec"]);
    open.done();
  });

  test("the phone's rail stacks its controls in the rows its band holds, one column where they fit, measured again as the view grows or its edges move", async () => {
    // Eight controls of 40 px: one column needs 8 + 8 * 42 - 2 = 342 px.
    expect(islesRailRows(342, 40, 8)).toBe(8);
    expect(islesRailRows(341, 40, 8)).toBe(4);
    expect(islesRailRows(173, 40, 8)).toBe(3);
    expect(islesRailRows(20, 40, 8)).toBe(1);
    // The owner's try: showing the bars live left the rail at a stale
    // width. Its rows follow the view's height and the edges it keeps
    // clear of (here a fake ResizeObserver and the view's style).
    const resizes: (() => void)[] = [];
    const Observer = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(callback: () => void) {
        resizes.push(callback);
      }
      observe() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    const computed = window.getComputedStyle;
    let height = 531;
    window.getComputedStyle = ((element: Element) =>
      element.classList.contains("isles-controls")
        ? ({
            top: getComputedStyleTop(),
            bottom: "140px",
            getPropertyValue: () => "40px",
          } as unknown as CSSStyleDeclaration)
        : computed(element)) as typeof window.getComputedStyle;
    const view = document.createElement("div");
    view.className = "isles-view";
    Object.defineProperty(view, "clientHeight", { get: () => height });
    const getComputedStyleTop = () =>
      view.style.getPropertyValue("--isles-card") || "218px";
    document.body.append(view);
    function Rail() {
      const rail = useIslesRail(true);
      return createElement(
        "div",
        { ref: rail, className: "isles-controls" },
        ...Array.from({ length: 8 }, (_, n) =>
          createElement("button", { key: n }),
        ),
      );
    }
    const root = createRoot(view);
    try {
      act(() => root.render(createElement(Rail)));
      const rail = view.querySelector<HTMLElement>(".isles-controls")!;
      const rows = () => rail.style.getPropertyValue("--isles-rail-rows");
      // 531 - 218 - 140 = 173: three rows of three columns.
      expect(rows()).toBe("3");
      // The bars hide (Zen): the view grows, and the rail is laid out again.
      height = 667;
      act(() => resizes.forEach((resize) => resize()));
      expect(rows()).toBe("4");
      // The card grows over it (667 - 420 - 140 = 107): two rows of four,
      // measured as its edge moves, with no resize.
      await act(async () => view.style.setProperty("--isles-card", "420px"));
      expect(rows()).toBe("2");
      act(() => root.unmount());
    } finally {
      view.remove();
      globalThis.ResizeObserver = Observer;
      window.getComputedStyle = computed;
    }
  });

  test("two views on the phone: the shell's controls stay hidden until the last lets go", () => {
    const flag = () => "stageControls" in document.documentElement.dataset;
    // The first brings the shell; the second shares it, as Town and the
    // World view share the page's shell.
    const one = mount(targets, true);
    const two = mount(targets);
    expect(flag()).toBe(true);
    two.done();
    expect(flag()).toBe(true);
    one.done();
    expect(flag()).toBe(false);
  });

  test("a menu closes on Escape, or on a press on the map or another control", () => {
    const { host, click, done } = mount(targets, true);
    const menu = () => host.querySelector('[role="menu"]');
    const press = (element: Element) =>
      act(() =>
        element.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true })),
      );
    click('[aria-label="Lenses and islands"]');
    expect(menu()).not.toBeNull();
    press(host.querySelector(".isles-stage")!);
    expect(menu()).toBeNull();
    click('[aria-label="Lenses and islands"]');
    press(host.querySelector('[aria-label="Turn left"]')!);
    expect(menu()).toBeNull();
    click('[aria-label="Lenses and islands"]');
    // A press inside the menu keeps it.
    press(menu()!.querySelector("button")!);
    expect(menu()).not.toBeNull();
    act(() =>
      menu()!
        .querySelector("button")!
        .dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        ),
    );
    expect(menu()).toBeNull();
    done();
  });

  for (const phone of [false, true])
    test(`${phone ? "on the phone the controls are World's camera rail with the turns, the lens, Next and the islands in its More, the shell's More button with them" : "off the phone the dock zooms, its lenses wait in More, and the shell keeps its own controls"}`, () => {
      more = 0;
      const { host, calls, click, done } = mount(targets, phone);
      const controls = host.querySelector<HTMLElement>(".isles-controls")!;
      expect(controls.dataset.phone).toBe(phone ? "true" : undefined);
      expect(
        host.querySelector('.isles-controls [aria-label="Zoom in"]') === null,
      ).toBe(phone);
      expect("stageControls" in document.documentElement.dataset).toBe(phone);
      const moreButton = host.querySelector<HTMLElement>(
        '.isles-controls [aria-label="More options"]',
      );
      expect(moreButton === null).toBe(!phone);
      if (phone) {
        // A rail, as Town's: no bar of its own along the bottom.
        expect(controls.getAttribute("aria-orientation")).toBe("vertical");
        // Its zoom steps wait in More (the test above), as pinch zooms.
        expect(
          host.querySelector('.isles-controls [aria-label="Zoom in"]'),
        ).toBeNull();
        click('.isles-controls [aria-label="Turn left"]');
        click('.isles-controls [aria-label="Turn right"]');
        click('.isles-controls [aria-label="Frame all islands"]');
        expect(calls).toEqual(["turn -1", "turn 1", "frame all"]);
        calls.length = 0;
        // Its More: one radio item per lens, the shown one checked, then
        // Next, the Town Master, the bin and the islands.
        click('.isles-controls [aria-label="Lenses and islands"]');
        const items = () => [
          ...host.querySelectorAll<HTMLElement>(
            '[role="menu"][aria-label="Lenses and islands"] button',
          ),
        ];
        expect(items().map((item) => item.getAttribute("aria-label"))).toEqual([
          "Attention",
          "Spend",
          "Pull requests",
          "Roofs off",
          "Straight down",
          "Next that needs you",
          "Town Master",
          expect.stringMatching(/^Bin/),
          "home, 1 room",
          "island:far name",
        ]);
        expect(
          items()
            .slice(0, 3)
            .map((item) => item.getAttribute("aria-checked")),
        ).toEqual(["true", "false", "false"]);
        act(() =>
          items()[1].dispatchEvent(new MouseEvent("click", { bubbles: true })),
        );
        expect(calls).toEqual(["lens spend"]);
        expect(host.querySelector('[role="menu"]')).toBeNull();
        calls.length = 0;
        click('.isles-controls [aria-label="Lenses and islands"]');
        const switches = () =>
          items()
            .filter((item) => item.getAttribute("role") === "menuitemcheckbox")
            .map((item) => item.getAttribute("aria-checked"));
        expect(switches()).toEqual(["false", "false"]);
        act(() =>
          items()[3].dispatchEvent(new MouseEvent("click", { bubbles: true })),
        );
        expect(islesPlanView.get()).toEqual({ roofless: true, down: false });
        click('.isles-controls [aria-label="Lenses and islands"]');
        expect(switches()).toEqual(["true", "false"]);
        act(() => islesPlanView.reset());
        act(() =>
          items()[5].dispatchEvent(new MouseEvent("click", { bubbles: true })),
        );
        expect(calls).toEqual(["next 1"]);
        click('.isles-controls [aria-label="More options"]');
        expect(more).toBe(1);
      }
      done();
      // Gone, it gives the shell its controls back.
      expect("stageControls" in document.documentElement.dataset).toBe(false);
    });

  test("a desk's bubble stands where its layout puts it: leaning as its target says, back in at the stage's edge", () => {
    const agent = (key: string, x: number, lean: "left" | "right") =>
      target(key, "agent", "home", x, {
        plot: "r1",
        agent: key,
        name: `${key}, Working, in r1`,
        priority: 0,
        mark: "blocked",
        work: "Redraw the icon set",
        lean,
      });
    // The stage is 600 px wide; a bubble not yet laid out is 214 px.
    const { host, done } = mount([
      agent("agent:l", 250, "left"),
      agent("agent:edge-r", 560, "right"),
    ]);
    const label = (key: string) =>
      [...host.querySelectorAll<HTMLElement>(".isles-label")].find(
        (element) => !element.hidden && element.textContent?.includes(key),
      )!;
    const bubble = (key: string) =>
      label(key).querySelector<HTMLElement>(".isles-pin-work")!.style.transform;
    // Leaning left: 86% of it left of its desk.
    expect(label("agent:l").dataset.lean).toBe("left");
    expect(bubble("agent:l")).toBe("translate(-184px, 0px)");
    // Leaning right at the edge: back in, 4 px from it.
    expect(label("agent:edge-r").dataset.lean).toBe("left");
    expect(bubble("agent:edge-r")).toBe("translate(-178px, 0px)");
    done();
  });

  test("with the roofs off or from straight above a shut office's desks say their work on their screens; a bubble stands only for the one pointed at or selected", () => {
    const desk = (key: string, x: number) =>
      target(key, "agent", "home", x, {
        plot: "r1",
        agent: key,
        name: `${key}, Working, in r1`,
        priority: 0,
        work: "Redraw the icon set",
        lean: "left",
      });
    const { host, look, done } = mount([
      desk("agent:one", 150),
      desk("agent:two", 450),
    ]);
    const silent = () =>
      ["agent:one", "agent:two"].filter(
        (key) =>
          host.querySelector<HTMLElement>(`[data-names="${key}"]`)!.dataset
            .silent === "true",
      );
    expect(silent()).toEqual([]);
    look(true);
    expect(silent()).toEqual(["agent:one", "agent:two"]);
    look(true, { hovered: "agent:one" });
    expect(silent()).toEqual(["agent:two"]);
    look(true, { selected: "agent:two" });
    expect(silent()).toEqual(["agent:one"]);
    look(false, { selected: "agent:two" }, true);
    expect(silent()).toEqual(["agent:one"]);
    // Open, its desks are whole and apart: all say it.
    setMakeRoom(
      Object.assign((spot: { x: number; z: number }) => spot, {
        floor: () => ({ x0: 0, x1: 900, z0: 0, z1: 900 }),
      }),
    );
    try {
      look(true);
      expect(silent()).toEqual([]);
    } finally {
      setMakeRoom(null);
    }
    look(false);
    expect(silent()).toEqual([]);
    done();
  });

  test("a label standing behind the building opened close up is not drawn over its floors", () => {
    const behind = (target: Target) => target.key === "agent:a1";
    const { host, done } = mount(targets, false, false, behind);
    const label = (text: string) =>
      [...host.querySelectorAll<HTMLButtonElement>(".isles-label")].find(
        (element) => element.textContent?.includes(text),
      );
    expect(label("agent:a1")?.hidden).toBe(true);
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

  test("pins carry the agent's own mark: ! needs you, ? asks, ✓ finished, the pump out of fuel", () => {
    const marks = ["blocked", "ask", "done", "fuel"] as const;
    const { host, done } = mount(
      marks.map((mark, n) =>
        target(`agent:${mark}`, "agent", "home", 100 + n * 120, {
          agent: mark,
          mark,
          priority: 0,
        }),
      ),
    );
    const pin = (mark: string) =>
      [...host.querySelectorAll<HTMLButtonElement>(".isles-label")].find(
        (element) => element.textContent?.includes(`agent:${mark}`),
      )!;
    const glyph = (mark: string) =>
      pin(mark).querySelector('[aria-hidden="true"]')?.textContent;
    expect(glyph("blocked")).toBe("!");
    expect(glyph("ask")).toBe("?");
    expect(glyph("done")).toBe("✓");
    expect(glyph("fuel")).toBe("\u26fd\ufe0e");
    // Each in its mark's colour, never one amber for all.
    const colours = new Set(marks.map((mark) => pin(mark).style.background));
    expect(colours.size).toBe(marks.length);
    done();
  });

  test("a press on the map gives the stage focus, so its keys work at once", () => {
    const { host, overlay, calls, done } = mount();
    (document.activeElement as HTMLElement | null)?.blur();
    const stage = host.querySelector(".isles-stage")!;
    const press = new MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      stage.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      stage.dispatchEvent(press);
    });
    expect(document.activeElement).toBe(overlay);
    // The press's mousedown does not take focus back to the page.
    expect(press.defaultPrevented).toBe(true);
    act(() => {
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "-",
          code: "Minus",
          bubbles: true,
        }),
      );
    });
    expect(calls).toContain("zoom -1");
    done();
  });

  test("the list is the map's first Tab stop, and a label focused is the keyboard's target", () => {
    const { host, calls, done } = mount();
    const stop = host.querySelector<HTMLElement>('.isles-tree [tabindex="0"]')!;
    expect(stop.dataset.target).toBe(targets[0]!.key);
    const label = [...host.querySelectorAll<HTMLElement>(".isles-label")].find(
      (element) => !element.hidden && element.textContent?.includes("agent:a1"),
    )!;
    calls.length = 0;
    act(() => label.focus());
    expect(calls).toEqual(["focused agent:a1"]);
    done();
  });

  test("the list is one Tab stop before the controls, even at thirty hosts; the arrow keys move through it", () => {
    // Thirty islands, each with a gate, a reception, two houses and ten agents.
    const many: Target[] = [];
    for (let n = 0; n < 30; n++) {
      many.push(target(`island:i${n}`, "island", `i${n}`, 900));
      many.push(target(`gate:i${n}`, "gate", `i${n}`, 900));
      many.push(target(`reception:i${n}`, "reception", `i${n}`, 900));
      for (const r of [0, 1]) {
        many.push(
          target(`house:i${n}r${r}`, "house", `i${n}`, 900, {
            plot: `i${n}r${r}`,
          }),
        );
        for (let a = 0; a < 5; a++)
          many.push(
            target(`agent:i${n}r${r}a${a}`, "agent", `i${n}`, 900, {
              plot: `i${n}r${r}`,
              agent: `i${n}r${r}a${a}`,
            }),
          );
      }
    }
    const { host, calls, done } = mount(many);
    const tabbable = [
      ...host.querySelectorAll<HTMLElement>("button, [tabindex]"),
    ].filter((element) => element.tabIndex >= 0 && !element.hidden);
    const controls = tabbable.findIndex((element) =>
      element.closest(".isles-controls"),
    );
    // The overlay itself and the list's one stop come first.
    expect(controls).toBeLessThanOrEqual(2);
    const tree = host.querySelector(".isles-tree")!;
    expect(
      [...tree.querySelectorAll<HTMLElement>("button")].filter(
        (element) => element.tabIndex === 0,
      ),
    ).toHaveLength(1);
    const first = tree.querySelector<HTMLButtonElement>("button")!;
    act(() => first.focus());
    const arrow = (key: string) =>
      act(() => {
        document.activeElement!.dispatchEvent(
          new KeyboardEvent("keydown", {
            key,
            bubbles: true,
            cancelable: true,
          }),
        );
      });
    arrow("ArrowDown");
    expect((document.activeElement as HTMLElement).dataset.target).toBe(
      "gate:i0",
    );
    arrow("End");
    expect((document.activeElement as HTMLElement).dataset.target).toBe(
      "agent:i29r1a4",
    );
    arrow("Home");
    expect((document.activeElement as HTMLElement).dataset.target).toBe(
      "island:i0",
    );
    // Each step reaches its target, as a Tab used to.
    expect(calls).toContain("focused gate:i0");
    done();
  });
}
