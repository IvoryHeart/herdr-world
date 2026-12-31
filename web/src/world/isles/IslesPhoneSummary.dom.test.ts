import { expect, test } from "bun:test";

/*
 * World at a glance (IslesPhoneSummary) in an isolated React DOM, on a
 * synthetic World: the card's counts are World's published status counts
 * and Needs you count, the review count and the tray's first item come
 * from the shared Needs you list, filtered as the prototype's All, Asks
 * and Done, pressing the tray opens Needs you (at the item), the chevron
 * folds the counts, a desktop shows the card without
 * the tray, and nothing shows while a place is open. On a phone the stage
 * is told the band the card and the tool bar leave free.
 */
if (process.env.ISLES_PHONE_SUMMARY_DOM !== "1") {
  test("a phone's World at a glance in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, ISLES_PHONE_SUMMARY_DOM: "1" },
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
    MouseEvent: browser.MouseEvent,
    ResizeObserver: browser.ResizeObserver,
    localStorage: browser.localStorage,
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { IslesPhoneSummary } = await import("./IslesPhoneSummary");
  const { usePublishMobileControls } = await import(
    "../../components/MobileControls"
  );
  const { publishNeedsYouForFixture } = await import("../useWorldNeedsYou");
  const { needsYouState, closeNeedsYou, needsYouAskKey } = await import(
    "../needsYou"
  );
  type WorldObject = import("../worldObject").WorldObject;
  type WorldAsk = import("../worldAsks").WorldAsk;
  type Stage = import("./islesStage").IslesStageHandle;

  function PhoneShell() {
    usePublishMobileControls({
      tabCount: 1,
      attention: false,
      tabsDisabled: false,
      tabsOpen: false,
      showTabs: () => {},
      moreOpen: false,
      toggleMore: () => {},
      workspacesOpen: false,
      toggleWorkspaces: () => {},
    });
    return null;
  }

  // One finished agent whose work is still to review, and one question.
  const finished = {
    id: "leaf-1",
    kind: "agent",
    connectionId: "conn-1",
    pane: { pane_id: "p1" },
    name: "builder",
    status: "done",
    stale: false,
    actionable: true,
    lastActivityAt: 10,
  };
  const others = [
    "working",
    "working",
    "working",
    "working",
    "working",
    "idle",
  ];
  const leaves = [
    finished,
    ...others.map((status, index) => ({
      ...finished,
      id: `leaf-${index + 2}`,
      pane: { pane_id: `p${index + 2}` },
      name: `agent-${index + 2}`,
      status,
    })),
  ];
  const world = {
    leaves,
    nodeById: new Map(leaves.map((leaf) => [leaf.id, leaf])),
    coverage: {
      spaces: 1,
      tabs: 3,
      leaves: 3,
      agents: 7,
      shells: 0,
      status: { working: 5, idle: 1, blocked: 0, done: 1, unknown: 0 },
    },
  } as unknown as WorldObject;
  const ask: WorldAsk = {
    id: "ask-1",
    at: 5,
    actor: { label: "reviewer", verified: true, name: "reviewer" },
    question: "Merge it?",
    options: [],
    owner_only: false,
  };

  function mount({
    phone = true,
    placeOpen = false,
    rail = false,
    lenses = [] as string[],
  } = {}) {
    publishNeedsYouForFixture({
      entries: [{ kind: "ask", askId: ask.id, at: ask.at }],
      count: 1,
      byConnection: {},
    });
    const bands: unknown[] = [];
    const stage = {
      setFrameBand: (band: unknown) => bands.push(band),
    } as unknown as Stage;
    const host = document.createElement("div");
    host.className = "isles-view";
    document.body.append(host);
    // The phone's camera rail (IslesDock.tsx), beside the summary.
    if (rail) {
      const controls = document.createElement("div");
      controls.className = "isles-controls";
      controls.dataset.phone = "true";
      host.append(controls);
    }
    const container = document.createElement("div");
    host.append(container);
    const root = createRoot(container);
    act(() =>
      root.render([
        phone ? createElement(PhoneShell, { key: "shell" }) : null,
        createElement(IslesPhoneSummary, {
          key: "summary",
          world,
          asks: [ask],
          work: { toReview: (leaf) => leaf.id === finished.id },
          islands: 2,
          placeOpen,
          now: 20,
          stage,
          lens: "attention",
          onLens: (lens: string) => lenses.push(lens),
        }),
      ]),
    );
    return {
      host,
      bands,
      done: () => {
        act(() => root.unmount());
        host.remove();
        publishNeedsYouForFixture(null);
        closeNeedsYou();
      },
    };
  }

  const click = (element: Element | null) =>
    act(() => {
      element?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });

  test("the card shows World's agents, islands and four counts", () => {
    const { host, done } = mount();
    const card = host.querySelector(".isles-phone-card")!;
    expect(card.querySelector("header")?.textContent).toBe(
      "Herdr World7 agents · 2 islands",
    );
    const tiles = [...card.querySelectorAll("li")].map((tile) => [
      tile.dataset.tile,
      tile.querySelector("b")?.textContent,
    ]);
    expect(tiles).toEqual([
      ["busy", "5"],
      ["needs", "1"],
      ["review", "1"],
      ["quiet", "1"],
    ]);
    done();
  });

  test("work reviewed elsewhere leaves the card's count at once, as it leaves the list its key steps through", async () => {
    const { sharedDeskStore } = await import("../deskStateStore");
    const { deskIdentity } = await import("../useDeskState");
    const { reviewStop, useReviewedWork } = await import("../useReviewedWork");
    const { spatialQueues } = await import("../spatial/next");
    const { worldBinStore } = await import("../bin/useWorldBin");
    const store = sharedDeskStore();
    const get = store.get;
    const start = store.start;
    const subscribe = store.subscribe;
    const listeners = new Set<() => void>();
    let state = { ...store.get(), verified: true };
    store.get = () => state;
    store.start = () => {};
    store.subscribe = (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    };
    const asks: WorldAsk[] = [];
    function Card() {
      return createElement(IslesPhoneSummary, {
        world,
        asks,
        work: useReviewedWork(),
        islands: 2,
        placeOpen: false,
        now: 20,
        stage: null,
      });
    }
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    try {
      act(() => root.render(createElement(Card)));
      const count = () =>
        Number(container.querySelector('[data-tile="review"] b')?.textContent);
      expect(count()).toBe(1);
      const leaf = finished as unknown as Parameters<typeof reviewStop>[0];
      const record = {
        ...deskIdentity(leaf),
        reviewed_stop: null,
        stopped_at: 10,
        opened_at: null,
      };
      state = {
        ...state,
        records: [{ ...record, reviewed_stop: reviewStop(leaf, record) }],
      };
      act(() => {
        for (const listener of listeners) listener();
      });
      expect(
        spatialQueues(world, asks, worldBinStore().get()).finished,
      ).toHaveLength(0);
      expect(count()).toBe(0);
    } finally {
      act(() => root.unmount());
      container.remove();
      Object.assign(store, { get, start, subscribe });
    }
  });

  test("the phone's camera rail stands between the card and the tray, at their own sizes, and the stage frames there", () => {
    // The judge's port-42 phone with nothing waiting: the empty tray is
    // taller than a fixed guess. The owner's try 2: the card and the tray
    // never cover the rail.
    const proto = Object.getPrototypeOf(document.createElement("section"));
    const original = Object.getOwnPropertyDescriptor(proto, "offsetHeight");
    const rect = Element.prototype.getBoundingClientRect;
    let trayHeight = 98;
    Object.defineProperty(proto, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains("isles-phone-tray") ? trayHeight : 0;
      },
    });
    const box = (top: number, bottom: number) =>
      ({
        top,
        bottom,
        left: 0,
        right: 390,
        width: 390,
        height: bottom - top,
      }) as DOMRect;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this.classList.contains("isles-view")) return box(61, 769);
      if (this.classList.contains("isles-phone-card")) return box(73, 180);
      if (this.classList.contains("isles-phone-tray")) return box(659, 757);
      if (this.classList.contains("town-in-place-search")) return box(157, 203);
      if (this.classList.contains("isles-controls"))
        return { ...box(188, 651), left: 326, width: 56 } as DOMRect;
      return box(0, 0);
    };
    try {
      const { host, bands, done } = mount();
      expect(host.style.getPropertyValue("--isles-tray")).toBe("98px");
      expect(host.style.getPropertyValue("--isles-card")).toBe("119px");
      expect(bands.at(-1)).toEqual({ top: 127, bottom: 590 });
      done();
      // With the camera rail on the right edge, the scene frames left of it.
      const railed = mount({ rail: true });
      expect(railed.bands.at(-1)).toEqual({
        top: 127,
        bottom: 590,
        right: 318,
      });
      railed.done();
      expect(host.style.getPropertyValue("--isles-tray")).toBe("");
      expect(host.style.getPropertyValue("--isles-card")).toBe("");
      // A desktop has no tray or rail and sets nothing.
      trayHeight = 140;
      const desk = mount({ phone: false });
      expect(desk.host.style.getPropertyValue("--isles-tray")).toBe("");
      expect(desk.host.style.getPropertyValue("--isles-card")).toBe("");
      desk.done();
    } finally {
      Element.prototype.getBoundingClientRect = rect;
      if (original) Object.defineProperty(proto, "offsetHeight", original);
      else delete (proto as { offsetHeight?: number }).offsetHeight;
    }
  });

  test("the tray names what needs you and opens Needs you, at the item", () => {
    const { host, done } = mount();
    const tray = host.querySelector(".isles-phone-tray")!;
    expect(tray.querySelector(".isles-phone-tray-head")?.textContent).toBe(
      "1 need you1 to review · 5 agents working",
    );
    // The prototype's filter: All first, the question leading.
    const filters = [
      ...tray.querySelectorAll<HTMLButtonElement>(
        ".isles-phone-tray-filter button",
      ),
    ];
    expect(filters.map((one) => one.textContent)).toEqual([
      "All",
      "Asks",
      "Done",
    ]);
    expect(filters.map((one) => one.getAttribute("aria-pressed"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    const rows = [...tray.querySelectorAll("li")];
    expect(rows.map((row) => row.textContent)).toEqual(["?reviewerasks you"]);
    // Done lists the finished work to review, Asks the questions.
    click(filters[2]!);
    expect(filters[2]!.getAttribute("aria-pressed")).toBe("true");
    expect(
      [...tray.querySelectorAll("li")].map((row) => row.textContent),
    ).toEqual(["✓builderto review"]);
    click(filters[1]!);
    expect(
      [...tray.querySelectorAll("li")].map((row) => row.textContent),
    ).toEqual(["?reviewerasks you"]);
    click(filters[0]!);
    click(tray.querySelector("li button"));
    expect(needsYouState().open).toBe(true);
    expect(needsYouState().request.itemKey).toBe(needsYouAskKey(ask.id));
    closeNeedsYou();
    click(tray.querySelector(".isles-phone-tray-head"));
    expect(needsYouState().open).toBe(true);
    expect(needsYouState().request.itemKey).toBeUndefined();
    done();
  });

  test("the stage frames in the band left free, and gets the screen back", () => {
    const { bands, done } = mount();
    expect(bands.length).toBeGreaterThan(0);
    expect(bands.at(-1)).toMatchObject({
      top: expect.any(Number),
      bottom: expect.any(Number),
    });
    done();
    expect(bands.at(-1)).toBeNull();
  });

  test("the chevron folds the counts and shows them again", () => {
    const { host, done } = mount();
    const fold = host.querySelector<HTMLButtonElement>(
      ".isles-phone-card-fold",
    )!;
    expect(fold.getAttribute("aria-expanded")).toBe("true");
    click(fold);
    expect(fold.getAttribute("aria-expanded")).toBe("false");
    expect(fold.getAttribute("aria-label")).toBe("Show World's counts");
    expect(host.querySelectorAll(".isles-phone-card li")).toHaveLength(0);
    click(fold);
    expect(host.querySelectorAll(".isles-phone-card li")).toHaveLength(4);
    done();
  });

  test("a desktop's card holds the lenses, Attention and Spend first, the shown one checked; a phone's keeps them on its rail (owner try 6, item 6)", () => {
    const lenses: string[] = [];
    const desk = mount({ phone: false, lenses });
    const radios = [
      ...desk.host.querySelectorAll(
        '.isles-phone-card [role="radiogroup"][aria-label="Lens"] [role="radio"]',
      ),
    ];
    expect(
      radios.map((one) => [one.textContent, one.getAttribute("aria-checked")]),
    ).toEqual([
      ["Attention", "true"],
      ["Spend", "false"],
      ["Pull requests", "false"],
    ]);
    click(radios[1]!);
    expect(lenses).toEqual(["spend"]);
    desk.done();
    const phone = mount({ phone: true });
    expect(phone.host.querySelector('[aria-label="Lens"]')).toBeNull();
    phone.done();
  });

  test("a desktop shows the card with the same counts, without the tray or a framing band", () => {
    const { host, bands, done } = mount({ phone: false });
    const card = host.querySelector<HTMLElement>(".isles-phone-card")!;
    expect(card.dataset.form).toBe("desktop");
    expect(card.querySelector("header")?.textContent).toBe(
      "Herdr World7 agents · 2 islands",
    );
    expect(
      [...card.querySelectorAll("li")].map((tile) => [
        tile.dataset.tile,
        tile.querySelector("b")?.textContent,
      ]),
    ).toEqual([
      ["busy", "5"],
      ["needs", "1"],
      ["review", "1"],
      ["quiet", "1"],
    ]);
    expect(host.querySelector(".isles-phone-tray")).toBeNull();
    expect(bands).toEqual([]);
    done();
  });

  test("while a place is open the card gives way; a phone keeps its tray, as the prototype its sheet", () => {
    const head = (host: HTMLElement) =>
      host.querySelector(".isles-phone-tray-head")?.textContent;
    const closed = mount();
    const shown = head(closed.host);
    closed.done();
    const { host, done } = mount({ placeOpen: true });
    expect(host.querySelector(".isles-phone-card")).toBeNull();
    expect(host.querySelector(".isles-phone-tray")).not.toBeNull();
    expect(shown).toBeTruthy();
    expect(head(host)).toBe(shown);
    done();
    // A desktop shows nothing while a place is open.
    const desk = mount({ phone: false, placeOpen: true });
    expect(desk.host.querySelector(".isles-phone-card")).toBeNull();
    expect(desk.host.querySelector(".isles-phone-tray")).toBeNull();
    desk.done();
  });
}
