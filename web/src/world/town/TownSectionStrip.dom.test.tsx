import { expect, test } from "bun:test";

/*
 * The section strip (towns-per-host task 2.3–2.5) as a building shows it,
 * with 1, 3 and 10 hosts on a laptop and a phone: World's published
 * sections in its order, an offline host grey with its reason, the Hosts
 * filter hiding a host's tab, the "Hosts (N)" list past the tabs' room, the
 * first-section rule and `[`/`]`. Runs in its own process with happy-dom,
 * so its globals never reach other tests.
 */
if (process.env.HERDR_WORLD_SECTION_STRIP_DOM_TEST !== "1") {
  test("the section strip shows World's sections for 1, 3 and 10 hosts", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, HERDR_WORLD_SECTION_STRIP_DOM_TEST: "1" },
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
  }, 20_000);
} else {
  const { Window } = await import("happy-dom");
  const browser = new Window({ url: "http://localhost/" });
  let phone = false;
  for (const [key, value] of Object.entries({
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    Element: browser.Element,
    Node: browser.Node,
    Event: browser.Event,
    MouseEvent: browser.MouseEvent,
    KeyboardEvent: browser.KeyboardEvent,
    CustomEvent: browser.CustomEvent,
    MutationObserver: browser.MutationObserver,
    localStorage: browser.localStorage,
    sessionStorage: browser.sessionStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true });
  // A phone is the in-place layer's phone query; nothing else asks.
  (browser as unknown as { matchMedia: unknown }).matchMedia = () => ({
    matches: phone,
    addEventListener() {},
    removeEventListener() {},
  });

  const React = await import("react");
  const { act } = React;
  const { createRoot } = await import("react-dom/client");
  const { spyOn } = await import("bun:test");
  const { worldRuntimeStore } = await import("../runtimeStore");
  const { writeHostsFilter } = await import("../hostsFilter");
  const { TownInPlaceContext, TownInPlaceController } = await import(
    "./TownInPlaceLayer"
  );
  const { TownSectionStrip } = await import("./TownSectionStrip");
  const { useTownSection } = await import("./townSections");
  type Section = import("../../../../shared/townSections").TownSection;

  // World's published sections, as the replica holds them.
  let sections: Section[] = [];
  const listeners = new Set<() => void>();
  const real = worldRuntimeStore.get();
  let published = { ...real, sections };
  spyOn(worldRuntimeStore, "get").mockImplementation(() => published);
  spyOn(worldRuntimeStore, "subscribe").mockImplementation((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  });
  const publish = async (next: Section[]) => {
    sections = next;
    published = { ...real, sections };
    await act(async () => {
      for (const listener of listeners) listener();
    });
  };

  const section = (at: number, over: Partial<Section> = {}): Section => {
    const host = at === 0 ? "local" : `ssh:host-${at}`;
    return {
      id: `university/${host}`,
      place: "university",
      host,
      label: at === 0 ? "This computer" : `host-${at}`,
      this_computer: at === 0,
      colour: at === 2 ? "teal" : null,
      state: "live",
      reason: null,
      fix: null,
      as_of: 60_000,
      count: at + 1,
      needs_you: at === 1 ? 2 : 0,
      actions: ["hire", "teach"],
      connection_id: `conn-${at}`,
      generation: 1,
      connections: [`conn-${at}`],
      ...over,
    };
  };
  const hosts = (count: number) =>
    Array.from({ length: count }, (_, at) => section(at));

  const NOUNS = {
    count: (n: number) => `${n} ready`,
    needs: (n: number) => `${n} need sign-in`,
  };
  function Building() {
    const model = useTownSection("university");
    return <TownSectionStrip model={model} nouns={NOUNS} />;
  }

  const mount = async (opened: { host?: string | null } = {}) => {
    const controller = new TownInPlaceController({ current: null });
    controller.state.enter({ key: "university", shape: { rise: 0 } } as never, {
      from: "building",
      ...opened,
    });
    const element = document.createElement("div");
    document.body.append(element);
    const root = createRoot(element as unknown as Element);
    await act(async () =>
      root.render(
        <TownInPlaceContext.Provider value={controller}>
          <Building />
        </TownInPlaceContext.Provider>,
      ),
    );
    return {
      element,
      controller,
      tabs: () =>
        [...element.querySelectorAll('[role="tab"]')].map((tab) => ({
          section: tab.getAttribute("data-section"),
          state: tab.getAttribute("data-state"),
          selected: tab.getAttribute("aria-selected") === "true",
          label: tab.getAttribute("aria-label"),
        })),
      listButton: () =>
        element.querySelector(
          ".town-section-list-button",
        ) as HTMLButtonElement | null,
      note: () => element.querySelector(".town-section-note")?.textContent,
      unmount: async () => {
        await act(async () => root.unmount());
        element.remove();
      },
    };
  };
  const press = async (code: string) =>
    act(async () => {
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          code,
          key: code === "BracketRight" ? "]" : "[",
        }) as unknown as Event,
      );
    });
  const reset = async () => {
    localStorage.clear();
    writeHostsFilter(null);
    phone = false;
  };

  test("one host: its name and count, and no strip", async () => {
    await reset();
    await publish(hosts(1));
    const view = await mount();
    expect(view.tabs()).toEqual([]);
    expect(view.element.querySelector('[role="tablist"]')).toBeNull();
    expect(
      view.element.querySelector(".town-section-one")?.textContent,
    ).toContain("This computer");
    await view.unmount();
  });

  test("3 hosts: one tab each in World's order, this computer first shown, counts and needs-you", async () => {
    for (const small of [false, true]) {
      await reset();
      phone = small;
      await publish(hosts(3));
      const view = await mount();
      expect(view.tabs().map((tab) => tab.section)).toEqual([
        "university/local",
        "university/ssh:host-1",
        "university/ssh:host-2",
      ]);
      expect(view.tabs().find((tab) => tab.selected)?.section).toBe(
        "university/local",
      );
      expect(view.tabs()[1]!.label).toBe("host-1, 2 ready, 2 need sign-in");
      expect(view.listButton()).toBeNull();
      // The host's colour is its swatch.
      const tab = view.element.querySelector(
        '[data-section="university/ssh:host-2"]',
      ) as HTMLElement;
      expect(tab.style.getPropertyValue("--town-section-colour")).not.toBe("");
      await view.unmount();
    }
  });

  test("10 hosts: six tabs on a laptop and three on a phone, every host in the Hosts (10) list", async () => {
    for (const [small, room] of [
      [false, 6],
      [true, 3],
    ] as const) {
      await reset();
      phone = small;
      await publish(hosts(10));
      const view = await mount({ host: "ssh:host-8" });
      expect(view.tabs()).toHaveLength(room);
      const more = view.listButton()!;
      // The open host is past the tabs: the list button names it.
      expect(more.textContent).toContain("Hosts (10) · host-8");
      await act(async () => more.click());
      const list = view.element.querySelector('[role="menu"]')!;
      expect(list.hasAttribute("data-phone")).toBe(small);
      const rows = [...list.querySelectorAll('[role="menuitemradio"]')];
      expect(rows).toHaveLength(10);
      expect(
        rows
          .find((row) => row.getAttribute("aria-checked") === "true")
          ?.getAttribute("data-section"),
      ).toBe("university/ssh:host-8");
      await act(async () => (rows[4] as unknown as HTMLButtonElement).click());
      expect(view.controller.state.open?.host).toBe("ssh:host-4");
      expect(view.element.querySelector('[role="menu"]')).toBeNull();
      await view.unmount();
    }
  });

  test("an offline host's tab is grey with its tag, and opening it says why, as of when and what fixes it", async () => {
    await reset();
    await publish([
      section(0),
      section(1, {
        state: "offline",
        reason: "This host is offline.",
        fix: "Check it in Settings › Connections.",
        actions: [],
      }),
      section(2),
    ]);
    const view = await mount({ host: "ssh:host-1" });
    expect(view.tabs()[1]).toMatchObject({
      state: "offline",
      selected: true,
    });
    expect(view.tabs()[1]!.label).toMatch(/^host-1, offline · as of /);
    expect(
      view.element.querySelector(
        '[data-section="university/ssh:host-1"] .town-section-tag',
      )?.textContent,
    ).toBe("offline");
    expect(view.note()).toContain("host-1: This host is offline.");
    expect(view.note()).toContain("Its facts are as of");
    expect(view.note()).toContain("Settings › Connections");
    await view.unmount();
  });

  test("a live section stays live with its count and says what World could not read there, and why", async () => {
    await reset();
    const why =
      "Codex limits not read: Codex keeps its sign-in in the system keyring (or in memory only) on this host, which World does not read; its limits come from Codex's session logs.";
    await publish([section(0), section(1, { reason: why })]);
    const view = await mount({ host: "ssh:host-1" });
    expect(view.tabs()[1]).toMatchObject({ state: "live", selected: true });
    expect(
      view.element.querySelector(
        '[data-section="university/ssh:host-1"] .town-section-count',
      )?.textContent,
    ).toBe("2");
    expect(view.note()).toBe(`host-1: ${why}`);
    // A live section with nothing missing has no note.
    await press("BracketLeft");
    expect(view.note()).toBeUndefined();
    await view.unmount();
  });

  test("the Hosts filter hides a host's tab, and a hidden open section falls back to the first shown", async () => {
    await reset();
    await publish(hosts(3));
    const view = await mount({ host: "ssh:host-1" });
    expect(view.tabs().find((tab) => tab.selected)?.section).toBe(
      "university/ssh:host-1",
    );
    await act(async () => writeHostsFilter(["conn-0", "conn-2"]));
    expect(view.tabs().map((tab) => tab.section)).toEqual([
      "university/local",
      "university/ssh:host-2",
    ]);
    expect(view.tabs().find((tab) => tab.selected)?.section).toBe(
      "university/local",
    );
    await act(async () => writeHostsFilter([]));
    expect(view.element.textContent).toContain(
      "The Hosts filter hides every host.",
    );
    await act(async () =>
      (
        [...view.element.querySelectorAll("button")].find(
          (button) => button.textContent === "Show all hosts",
        ) as unknown as HTMLButtonElement
      ).click(),
    );
    expect(view.tabs()).toHaveLength(3);
    await view.unmount();
  });

  test("`]` and `[` move between hosts, and the last one used opens next time", async () => {
    await reset();
    await publish(hosts(3));
    const view = await mount();
    await press("BracketRight");
    expect(view.controller.state.open?.host).toBe("ssh:host-1");
    await press("BracketRight");
    await press("BracketRight");
    expect(view.controller.state.open?.host).toBe("ssh:host-2");
    await press("BracketLeft");
    expect(view.controller.state.open?.host).toBe("ssh:host-1");
    await view.unmount();
    // Opened again without a named host: the last used, in this browser.
    const again = await mount();
    expect(again.tabs().find((tab) => tab.selected)?.section).toBe(
      "university/ssh:host-1",
    );
    await again.unmount();
    // A host World no longer publishes counts as none named.
    await publish(hosts(1).concat(section(2)));
    const gone = await mount();
    expect(gone.tabs().find((tab) => tab.selected)?.section).toBe(
      "university/local",
    );
    await gone.unmount();
  });
}
