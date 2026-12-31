import { expect, test } from "bun:test";

if (process.env.TOWN_WAREHOUSE_DOM !== "1") {
  test("the warehouse in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, TOWN_WAREHOUSE_DOM: "1" },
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
  }, 30_000);
} else {
  const browser = globalThis.window as unknown as typeof globalThis;
  for (const [key, value] of Object.entries({
    HTMLButtonElement: browser.HTMLButtonElement,
    KeyboardEvent: browser.KeyboardEvent,
    CustomEvent: browser.CustomEvent,
    NodeFilter: browser.NodeFilter,
    PointerEvent: browser.PointerEvent ?? browser.MouseEvent,
    MouseEvent: browser.MouseEvent,
    FocusEvent: browser.FocusEvent,
    ResizeObserver: browser.ResizeObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
    // Settings' lazy IDE rows keep their reload guard in session storage.
    localStorage: browser.localStorage,
    sessionStorage: browser.sessionStorage,
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { injectClock } = await import("../../clock");
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { fixturePullRequest } = await import("../testing/pullRequestFixture");
  const { worldSourcesStore } = await import("../worldSources");
  const { WORLD_INTEGRATIONS_EVENT } = await import("../../integrations");
  const { layoutTown, TOWN_SHAPES } = await import("./townLayout");
  const { TownWarehouse, TOWN_WAREHOUSE_LEAVE_MS } = await import(
    "./TownWarehouse"
  );
  const {
    TownInPlaceChrome,
    TownInPlaceContext,
    TownInPlaceController,
    TownInPlaceStage,
  } = await import("./TownInPlaceLayer");
  const { TownWorkLens } = await import("./TownWorkLens");
  const { TownPlaces } = await import("./townPlaces");
  const { TownPlacesContext } = await import("./useTownPlace");
  const { fixtureWorld } = await import("../board/boardFixture");
  const { PULL_REQUEST_LANES, openPullRequestsByRepo, withPullRequestBays } =
    await import("../../../../shared/worldSources");
  type Snapshot =
    import("../../../../shared/worldSources").WorldSourcesSnapshot;
  type Item = import("../../../../shared/worldSources").WorkItem;

  // The store never reaches a service here; tests publish what it read.
  worldSourcesStore.useFetch(() => new Promise<Response>(() => {}));

  const town = (narrow: boolean) =>
    layoutTown(
      {
        hosts: [{ key: "a", displayOrder: 0 }],
        rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
      },
      narrow ? TOWN_SHAPES.phone : TOWN_SHAPES.wide,
    ).layout;

  function source(
    state: "connected" | "not_connected" | "disabled" | "error",
    detail = "Up to date",
  ) {
    return {
      id: "github" as const,
      label: "GitHub",
      enabled: state !== "disabled",
      state,
      detail,
      checkedAt: Date.now(),
      lastSuccessAt: state === "not_connected" ? null : Date.now(),
      itemCount: 0,
      config: { kind: "github" as const, mergedDays: 7, repos: [] },
    };
  }

  /**
   * What the service publishes: every open pull request in World's bay, and
   * World's order of the projects with open pull requests.
   */
  const publish = (
    items: Item[],
    state: Parameters<typeof source>[0] = "connected",
    detail?: string,
  ) =>
    act(async () => {
      const now = Date.now();
      const published = withPullRequestBays(items, now, state === "error");
      worldSourcesStore.publishSettled({
        observedAt: now,
        refreshing: false,
        sources: [source(state, detail)],
        items: published,
        links: [],
        actions: [],
        pullRequestProjects: openPullRequestsByRepo(published),
      } satisfies Snapshot);
    });

  /** A phone viewport for the media queries the warehouse reads. */
  function phoneViewport() {
    const real = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      ...real.call(window, query),
      matches: query.includes("max-width: 640px"),
      addEventListener() {},
      removeEventListener() {},
    })) as typeof window.matchMedia;
    return () => {
      window.matchMedia = real;
    };
  }

  /** Mounts the warehouse in a Town whose places open in place. */
  async function mount(narrow = false) {
    const host = document.createElement("div");
    host.className = "town-world";
    document.body.append(host);
    const root = createRoot(host);
    const places = new TownPlaces();
    const layout = town(narrow);
    const controller = new TownInPlaceController({ current: null });
    const detach = controller.attach();
    await act(async () =>
      root.render(
        createElement(
          TownPlacesContext.Provider,
          { value: places },
          createElement(
            TownInPlaceContext.Provider,
            { value: controller },
            createElement(TownWarehouse, {
              layout,
              renderer: { current: null },
            }),
            createElement(TownInPlaceStage, { controller, layout }),
            createElement(TownInPlaceChrome, { controller }),
          ),
        ),
      ),
    );
    const all = (selector: string) => [
      ...host.querySelectorAll<HTMLElement>(selector),
    ];
    return {
      places,
      host,
      controller,
      sign: () => host.querySelector<HTMLButtonElement>(".town-warehouse-sign"),
      parcels: () => all("button.town-warehouse-parcel") as HTMLButtonElement[],
      level: () =>
        host.querySelector<HTMLElement>(".town-in-place")?.dataset.level ?? "0",
      control: (id: string) =>
        host.querySelector<HTMLButtonElement>(`[data-control="${id}"]`),
      controls: () =>
        all(".town-in-place-control").map((c) => c.dataset.control!),
      label: (id: string) =>
        host.querySelector<HTMLElement>(`[data-label="${id}"]`)?.textContent ??
        null,
      card: () =>
        host.querySelector<HTMLElement>('.town-in-place-card[role="dialog"]') ??
        host.querySelector<HTMLElement>('.town-in-place-sheet[role="dialog"]'),
      path: () => all(".town-in-place-path li").map((step) => step.textContent),
      async press(element: HTMLElement | null) {
        if (!element) throw new Error("nothing to press");
        await act(async () => element.click());
      },
      async choose(name: string, value: string) {
        const select = [
          ...host.querySelectorAll<HTMLLabelElement>(
            ".town-warehouse-filter label",
          ),
        ]
          .find((label) => label.textContent?.startsWith(name))!
          .querySelector<HTMLSelectElement>("select")!;
        await act(async () => {
          select.value = value;
          select.dispatchEvent(new Event("change", { bubbles: true }));
        });
      },
      async close() {
        await act(async () => root.unmount());
        detach();
        host.remove();
      },
    };
  }

  test("signed out, it stays closed and says how to connect: the sign and building open Integrations", async () => {
    await publish([], "not_connected", "Sign in with gh auth login.");
    const office = await mount();
    const sign = office.sign()!;
    expect(sign.getAttribute("aria-label")).toBe(
      "Warehouse: Closed · connect GitHub in Integrations",
    );
    expect(sign.title).toBe("Sign in with gh auth login.");
    expect(sign.textContent).not.toMatch(/\d/);
    expect(office.parcels()).toEqual([]);
    // Integrations opens in Town's one window (#1170), not in Settings.
    let settings = 0;
    const onSettings = () => (settings += 1);
    window.addEventListener(WORLD_INTEGRATIONS_EVENT, onSettings);
    await act(async () => sign.click());
    window.removeEventListener(WORLD_INTEGRATIONS_EVENT, onSettings);
    expect(settings).toBe(0);
    expect(office.level()).toBe("0");
    const frame = () =>
      document.querySelector<HTMLElement>(
        '.modal.place-window[data-place-window="integrations"]',
      );
    expect(frame()?.getAttribute("aria-label")).toBe("Integrations");
    await act(async () =>
      frame()!
        .querySelector<HTMLButtonElement>(
          '.place-window-head [aria-label="Close Integrations"]',
        )!
        .click(),
    );
    expect(frame()).toBeNull();
    // The building itself opens the same window as its sign, not the inside.
    await act(async () => {
      office.places.open("warehouse");
    });
    expect(frame()).not.toBeNull();
    expect(office.level()).toBe("0");
    // A press on dimmed Town around the window closes it.
    await act(async () => {
      frame()!.parentElement!.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true }),
      );
    });
    expect(frame()).toBeNull();
    await publish([fixturePullRequest(9)], "disabled");
    expect(office.sign()!.textContent).toContain("GitHub source is off");
    expect(office.parcels()).toEqual([]);
    await office.close();
  });

  test("a yard crate opens the warehouse with its pull request docked; a merged one is posted", async () => {
    const items = [
      fixturePullRequest(3, { checks: "pending", updatedAt: 9 }),
      fixturePullRequest(1, { title: "Synthetic ready change" }),
      fixturePullRequest(2, { checks: "fail", lane: "fixing" }),
    ];
    await publish(items);
    const office = await mount();
    expect(office.sign()!.getAttribute("aria-label")).toBe(
      "Warehouse: 1 ready to merge, 1 failing, 1 waiting. Open the warehouse",
    );
    expect(
      [...office.sign()!.querySelectorAll("[data-state]")].map(
        (part) => part.textContent,
      ),
    ).toEqual(["1 ready", "1 failing", "1 waiting"]);
    const parcels = office.parcels();
    expect(parcels.map((parcel) => parcel.dataset.state)).toEqual([
      "ready",
      "failing",
      "waiting",
    ]);
    expect(parcels[0]!.getAttribute("aria-label")).toBe(
      "#1 Synthetic ready change, example-org/web-app, ready to merge. Open pull request",
    );
    // A failing crate opens the warehouse with that pull request docked.
    await office.press(parcels[1]!);
    expect(office.level()).toBe("1");
    expect(office.path()).toEqual(["Town", "Warehouse", "Loading floor"]);
    expect(office.card()!.getAttribute("aria-label")).toBe(
      "#2 Synthetic card change 2",
    );
    expect(office.card()!.querySelector(".pr-card")).not.toBeNull();
    // Pressing a row swaps the card.
    await office.press(office.control(`row:${items[1]!.key}`));
    expect(office.card()!.getAttribute("aria-label")).toBe(
      "#1 Synthetic ready change",
    );
    expect(office.card()!.textContent).toContain("Merge…");

    // GitHub reports it merged: it leaves the yard, carried off.
    // The carried parcel's leave timer is caught, then run by the test.
    const leaves: (() => void)[] = [];
    const windowTimeout = browser.setTimeout;
    const restoreClock = injectClock({
      setTimeout: ((
        callback: () => void,
        delay?: number,
        ...rest: unknown[]
      ) =>
        delay === TOWN_WAREHOUSE_LEAVE_MS
          ? leaves.push(callback)
          : (windowTimeout as (...args: unknown[]) => number).call(
              browser,
              callback,
              delay,
              ...rest,
            )) as typeof windowTimeout,
    });
    try {
      await publish([{ ...items[1]!, lane: "merged" }, items[0]!, items[2]!]);
    } finally {
      restoreClock();
    }
    expect(office.parcels().map((parcel) => parcel.dataset.state)).toEqual([
      "failing",
      "waiting",
    ]);
    const leaving = office.host.querySelector<HTMLElement>("[data-leaving]")!;
    expect(leaving.dataset.leaving).toBe("loaded");
    expect(leaving.getAttribute("aria-hidden")).toBe("true");
    expect(office.host.querySelector('[role="status"]')!.textContent).toBe(
      "#1 Synthetic ready change merged.",
    );
    // The card stays on the merged pull request.
    expect(office.card()!.querySelector(".pr-card")).not.toBeNull();
    expect(office.card()!.getAttribute("aria-label")).toBe(
      "#1 Synthetic ready change",
    );
    expect(leaves).toHaveLength(1);
    await act(async () => leaves[0]!());
    expect(office.host.querySelector("[data-leaving]")).toBeNull();
    // A closed pull request just goes.
    await publish([items[0]!]);
    expect(
      office.host.querySelector<HTMLElement>("[data-leaving]")!.dataset.leaving,
    ).toBe("gone");
    await office.close();
  });

  test("the sign opens the loading floor with the most urgent pull request docked; the board filters it", async () => {
    const items = [
      fixturePullRequest(1, { title: "Synthetic ready change" }),
      fixturePullRequest(2, { checks: "fail", lane: "fixing", updatedAt: 5 }),
      fixturePullRequest(4, {
        checks: "fail",
        lane: "fixing",
        key: "github:pr:example-org/docs#4",
        ref: "example-org/docs#4",
        repo: "example-org/docs",
        url: "https://github.com/example-org/docs/pull/4",
        author: "synthetic-colleague",
      }),
      fixturePullRequest(5, { draft: true }),
    ];
    await publish(items);
    const office = await mount();
    await office.press(office.sign());
    expect(office.level()).toBe("1");
    // The Ready one is already open, and the first control has the focus.
    expect(office.card()!.getAttribute("aria-label")).toBe(
      "#1 Synthetic ready change",
    );
    // The bays' heads once along the top, counting the whole floor; under
    // them a storey per repository, the one with the most recently updated
    // pull request first (web-app's #2), read across its lanes.
    expect(office.label("lane:ready")).toBe("Ready · 1");
    expect(office.label("lane:failing")).toBe("Failing · 2");
    expect(office.label("lane:your_review")).toBe("Your review · 0");
    expect(office.label("lane:example-org/web-app:ready")).toBeNull();
    expect(office.label("storey:example-org/docs")).toBe(
      "example-org/docs · 1",
    );
    expect(office.label("storey:example-org/web-app")).toBe(
      "example-org/web-app · 3",
    );
    // The crates are the buttons, storey by storey: the first has the focus.
    expect(document.activeElement).toBe(office.control(`row:${items[0]!.key}`));
    expect(office.control(`row:${items[0]!.key}`)!.textContent).toMatch(
      // Its paper label: "#n title" over author · age; the storey names the repository.
      /^#1 Synthetic ready changeunknown · \d+d$/,
    );
    expect(office.label("board")).toContain("Showing 4 of 4");

    // One repository and Failing: the other storey folds away, its storey
    // reads "1 of 3", its lanes only the matches; "Showing 1 of 4".
    await office.choose("Repository", "example-org/web-app");
    await office.choose("State", "failing");
    expect(office.label("storey:example-org/docs")).toBeNull();
    expect(office.label("storey:example-org/web-app")).toBe(
      "example-org/web-app · 1 of 3",
    );
    expect(office.label("lane:failing")).toBe("Failing · 1 of 2");
    expect(office.label("lane:ready")).toBe("Ready · 0 of 1");
    expect(office.control(`row:${items[0]!.key}`)).toBeNull();
    expect(office.label("board")).toContain("Showing 1 of 4");
    expect(office.card()!.getAttribute("aria-label")).toBe(
      "#2 Synthetic card change 2",
    );
    expect(office.control(`row:${items[2]!.key}`)).toBeNull();
    await office.press(
      office.host.querySelector<HTMLButtonElement>(
        ".town-warehouse-filter button",
      ),
    );
    expect(office.label("board")).toContain("Showing 4 of 4");
    expect(
      office.host.querySelector(".town-warehouse-filter button"),
    ).toBeNull();

    // Up to Merged this week, in plain words with its count; the storeys
    // stay labelled below it.
    expect(office.control("up")!.textContent).toBe("Merged this week: 0 ↑");
    expect(office.control("up")!.getAttribute("aria-label")).toBe(
      "Merged this week: 0. Go up",
    );
    await office.press(office.control("up"));
    expect(office.level()).toBe("2");
    expect(office.path()).toEqual([
      "Town",
      "Warehouse",
      "Loading floor",
      "Merged this week",
    ]);
    // The docked pull request's card stays open beside the merged days.
    expect(office.card()!.getAttribute("aria-label")).toBe(
      "#1 Synthetic ready change",
    );
    expect(office.label("title:merged")).toBe(
      "Merged this week · nothing merged yet",
    );
    expect(office.label("storey:example-org/docs")).toBe(
      "example-org/docs · 1",
    );
    await office.press(office.control("down"));
    expect(office.level()).toBe("1");
    // A level change closes the card; a row opens it again.
    expect(office.card()).toBeNull();
    await office.press(office.control(`row:${items[2]!.key}`));
    // Escape steps out one level at a time: the card, then the warehouse.
    const escape = () =>
      act(async () => {
        document.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
      });
    expect(office.card()).not.toBeNull();
    await escape();
    expect(office.card()).toBeNull();
    await escape();
    expect(office.controller.state.open).toBeNull();
    await office.close();
  });

  test("the card and its choices belong to the pressed pull request, and the filter keeps it while it matches", async () => {
    // #1 and #11 share one head (one branch, two bases).
    const items = [
      fixturePullRequest(1, { title: "Synthetic ready change" }),
      fixturePullRequest(11, { checks: "pending", updatedAt: 9 }),
    ];
    expect(items[0]!.headSha).toBe(items[1]!.headSha);
    await publish(items);
    const office = await mount();
    await office.press(office.sign());
    expect(office.card()!.getAttribute("aria-label")).toBe(
      "#1 Synthetic ready change",
    );
    const button = (text: string) =>
      [...office.card()!.querySelectorAll("button")].find(
        (entry) => entry.textContent === text,
      ) ?? null;
    // A docked pull request opens with its details shown.
    expect(button("Details")!.getAttribute("aria-expanded")).toBe("true");
    await office.press(button("Close…"));
    expect(office.card()!.querySelector('[data-verb="close"]')).not.toBeNull();
    // Another pull request on the same head: its card starts with no confirm.
    await office.press(office.control(`row:${items[1]!.key}`));
    expect(office.card()!.getAttribute("aria-label")).toBe(
      "#11 Synthetic card change 11",
    );
    expect(office.card()!.querySelector("[data-verb]")).toBeNull();
    // A filter or sort that still matches #11 keeps it docked (D5)...
    await office.choose("Your role", "author");
    expect(office.card()!.getAttribute("aria-label")).toBe(
      "#11 Synthetic card change 11",
    );
    await office.choose("Sort", "number");
    expect(office.card()!.getAttribute("aria-label")).toBe(
      "#11 Synthetic card change 11",
    );
    // ...and one that excludes it shows the new top one.
    await office.choose("State", "ready");
    expect(office.card()!.getAttribute("aria-label")).toBe(
      "#1 Synthetic ready change",
    );
    await office.close();
  });

  test("every repository's storey and every merged day stay reachable", async () => {
    const repos = Array.from(
      { length: 8 },
      (_, index) => `example-org/repo-${index + 1}`,
    );
    const open = repos.map((repo, index) =>
      fixturePullRequest(index + 1, {
        key: `github:pr:${repo}#${index + 1}`,
        ref: `${repo}#${index + 1}`,
        repo,
        url: `https://github.com/${repo}/pull/${index + 1}`,
      }),
    );
    // Ten merged days inside a fourteen-day window.
    const merged = Array.from({ length: 10 }, (_, index) =>
      fixturePullRequest(100 + index, {
        lane: "merged",
        status: "merged",
        finishedAt: new Date(2026, 0, 20 - index, 12).getTime(),
      }),
    );
    await publish([...open, ...merged]);
    const office = await mount();
    await office.press(office.sign());
    // Three storeys at once; the floor pager turns to the next three.
    const floors = () => office.control("floors")!.textContent;
    expect(floors()).toBe("Floors 1–3 of 8 ›");
    expect(office.label("storey:example-org/repo-3")).toBe(
      "example-org/repo-3 · 1",
    );
    expect(office.label("storey:example-org/repo-4")).toBeNull();
    await office.press(office.control("floors"));
    expect(floors()).toBe("Floors 4–6 of 8 ›");
    expect(office.label("storey:example-org/repo-4")).not.toBeNull();
    await office.press(office.control("floors"));
    expect(floors()).toBe("Floors 7–8 of 8 ›");
    await office.press(office.control("floors"));
    expect(floors()).toBe("Floors 1–3 of 8 ›");
    // The eighth repository, chosen in Repository, is the one storey left.
    await office.choose("Repository", "example-org/repo-8");
    expect(office.label("storey:example-org/repo-8")).toBe(
      "example-org/repo-8 · 1",
    );
    expect(office.control(`row:${open[7]!.key}`)).not.toBeNull();
    expect(office.label("storey:example-org/repo-1")).toBeNull();
    expect(office.control("floors")).toBeNull();
    await office.press(office.control("up"));
    expect(office.level()).toBe("2");

    // Six days to a page; the last slot pages to the older ones.
    const days = () => office.controls().filter((id) => id.startsWith("day:"));
    expect(days()).toHaveLength(6);
    expect(office.control("more:days")!.getAttribute("aria-label")).toBe(
      "4 older days",
    );
    const newest = days();
    await office.press(office.control("more:days"));
    const older = days();
    expect(older).toHaveLength(4);
    expect(new Set([...newest, ...older]).size).toBe(10);
    // The oldest day opens its merged pull request.
    await office.press(office.control(older[3]!));
    expect(office.control(`merged:${merged[9]!.key}`)).not.toBeNull();
    expect(office.control("more:days")!.getAttribute("aria-label")).toBe(
      "Newest days",
    );
    await office.press(office.control("more:days"));
    expect(days()).toEqual(newest);
    await office.close();
  });

  test("details out of date: the yard, the sign and the floor read World's bay alike", async () => {
    const ready = fixturePullRequest(1);
    await publish([ready]);
    const office = await mount();
    expect(office.parcels()[0]!.dataset.state).toBe("ready");
    // The service publishes the bay again once the detail read expires.
    const expired = {
      ...ready,
      prObservation: { ...ready.prObservation!, expiresAt: Date.now() - 1 },
    };
    await publish([expired]);
    const parcel = office.parcels()[0]!;
    expect(parcel.dataset.state).toBe("unknown");
    expect(parcel.getAttribute("aria-label")).toContain("details out of date");
    expect(office.sign()!.getAttribute("aria-label")).toBe(
      "Warehouse: 0 ready to merge, 0 failing, 0 waiting, 1 unknown. Open the warehouse",
    );
    await office.press(office.sign());
    expect(office.label("lane:waiting")).toBe("Waiting · 1");
    expect(
      office.control(`row:${ready.key}`)!.getAttribute("aria-label"),
    ).toContain("details out of date");
    await office.close();
  });

  test("projects with open pull requests come first, newest first, with no empty storey, on a desktop and a phone", async () => {
    const hours = (count: number) => Date.now() - count * 3_600_000;
    const pull = (
      number: number,
      repo: string,
      updated: number,
      fields: Partial<Item> = {},
    ) =>
      fixturePullRequest(number, {
        key: `github:pr:${repo}#${number}`,
        ref: `${repo}#${number}`,
        repo,
        url: `https://github.com/${repo}/pull/${number}`,
        updatedAt: hours(updated),
        ...fields,
      });
    const failing = { checks: "fail", lane: "fixing" } as const;
    const items = [
      pull(1, "example-org/alpha", 30, failing),
      pull(2, "example-org/beta", 1),
      pull(3, "example-org/gamma", 40, failing),
      pull(4, "example-org/gamma", 5),
      pull(5, "example-org/gamma", 8),
      pull(6, "example-org/delta", 3),
      // A project with only a merged pull request has no storey at all.
      pull(7, "example-org/quiet", 0, {
        lane: "merged",
        status: "merged",
        finishedAt: hours(0),
      }),
    ];
    const order = [
      "example-org/beta",
      "example-org/delta",
      "example-org/gamma",
      "example-org/alpha",
    ];
    await publish(items);
    const storeysOnShow = (office: Awaited<ReturnType<typeof mount>>) =>
      [
        ...office.host.querySelectorAll<HTMLElement>('[data-label^="storey:"]'),
      ].map((label) => label.dataset.label!.slice("storey:".length));
    const cratesOf = (
      office: Awaited<ReturnType<typeof mount>>,
      repo: string,
    ) =>
      office
        .controls()
        .filter((id) => id.startsWith(`row:github:pr:${repo}#`))
        .map((id) => Number(id.slice(id.indexOf("#") + 1)));

    // A desktop: three storeys at once, the newest project's first.
    const office = await mount();
    await office.press(office.sign());
    expect(office.card()!.getAttribute("aria-label")).toBe(
      "#2 Synthetic card change 2",
    );
    expect(office.control("floors")!.textContent).toBe("Floors 1–3 of 4 ›");
    expect(storeysOnShow(office)).toEqual(order.slice(0, 3));
    // Every storey on show holds crates: none is an empty shelf.
    for (const repo of order.slice(0, 3))
      expect(cratesOf(office, repo).length).toBeGreaterThan(0);
    // Inside a project, the newest first (its Failing lane after Ready).
    expect(cratesOf(office, "example-org/gamma")).toEqual([4, 5, 3]);
    await office.press(office.control("floors"));
    expect(storeysOnShow(office)).toEqual(["example-org/alpha"]);
    expect(office.label("storey:example-org/quiet")).toBeNull();
    // A filter keeps the matching projects first, in the same order.
    await office.choose("State", "failing");
    expect(storeysOnShow(office)).toEqual([
      "example-org/gamma",
      "example-org/alpha",
    ]);
    // Sort orders the crates; the projects keep World's order.
    await office.choose("State", "");
    await office.choose("Sort", "number");
    expect(storeysOnShow(office)).toEqual(order.slice(0, 3));
    expect(cratesOf(office, "example-org/gamma")).toEqual([4, 5, 3]);
    await office.close();

    // A phone: one storey at a time, in the same order.
    const restore = phoneViewport();
    try {
      const phone = await mount(true);
      await phone.press(phone.sign());
      for (const [index, repo] of order.entries()) {
        expect(phone.control("floors")!.textContent).toBe(
          `Floor ${index + 1} of 4 ›`,
        );
        expect(storeysOnShow(phone)).toEqual([repo]);
        expect(cratesOf(phone, repo).length).toBeGreaterThan(0);
        await phone.press(phone.control("floors"));
      }
      await phone.close();
    } finally {
      restore();
    }
  });

  test("the sign opens at the newest project, even when an older one holds a pull request ready to merge; a crate opens at its own", async () => {
    const hours = (count: number) => Date.now() - count * 3_600_000;
    const pull = (
      number: number,
      repo: string,
      updated: number,
      fields: Partial<Item> = {},
    ) =>
      fixturePullRequest(number, {
        key: `github:pr:${repo}#${number}`,
        ref: `${repo}#${number}`,
        repo,
        url: `https://github.com/${repo}/pull/${number}`,
        updatedAt: hours(updated),
        ...fields,
      });
    // The newest project holds only a draft; the older one a ready one,
    // whose bay comes first on the floor.
    await publish([
      pull(1, "example-org/newest", 1, { draft: true, lane: "review" }),
      pull(2, "example-org/older", 10),
    ]);
    const storeysOnShow = (office: Awaited<ReturnType<typeof mount>>) =>
      [
        ...office.host.querySelectorAll<HTMLElement>('[data-label^="storey:"]'),
      ].map((label) => label.dataset.label!.slice("storey:".length));
    const restore = phoneViewport();
    try {
      // From the sign: the first floor, the newest project's top one docked.
      const phone = await mount(true);
      await phone.press(phone.sign());
      expect(phone.control("floors")!.textContent).toBe("Floor 1 of 2 ›");
      expect(storeysOnShow(phone)).toEqual(["example-org/newest"]);
      expect(phone.card()!.getAttribute("aria-label")).toBe(
        "#1 Synthetic card change 1",
      );
      await phone.close();

      // From the older project's crate: its own floor, it docked.
      const again = await mount(true);
      const crate = again
        .parcels()
        .find((parcel) =>
          parcel.getAttribute("aria-label")?.startsWith("#2 "),
        )!;
      await again.press(crate);
      expect(again.control("floors")!.textContent).toBe("Floor 2 of 2 ›");
      expect(storeysOnShow(again)).toEqual(["example-org/older"]);
      expect(again.card()!.getAttribute("aria-label")).toBe(
        "#2 Synthetic card change 2",
      );
      await again.close();
    } finally {
      restore();
    }
  });

  test("more than the yard holds make a pile; it opens the warehouse at the top one", async () => {
    await publish(
      Array.from({ length: 30 }, (_, index) =>
        fixturePullRequest(index + 1, { checks: "pending" }),
      ),
    );
    const office = await mount();
    expect(office.parcels().length).toBe(20);
    const pile = office.host.querySelector<HTMLButtonElement>(
      ".town-warehouse-pile",
    )!;
    expect(pile.textContent).toBe("+10");
    expect(pile.getAttribute("aria-label")).toBe(
      "10 more pull requests. Open the warehouse",
    );
    await office.press(pile);
    expect(office.level()).toBe("1");
    // The one storey's Waiting lane shows ten, then "+20 more" turns the page.
    const lane = "more:example-org/web-app:waiting";
    expect(office.control(lane)!.textContent).toBe("+20 more");
    await office.press(office.control(lane));
    expect(office.control(lane)!.textContent).toBe("+10 more");
    expect(office.card()).not.toBeNull();
    await office.close();
  });

  test("a narrow town keeps it on the shore; on a phone the filter and card are sheets", async () => {
    await publish([
      fixturePullRequest(1),
      fixturePullRequest(2, { draft: true }),
    ]);
    const restore = phoneViewport();
    try {
      const office = await mount(true);
      // The warehouse stands on the harbour's shore, as on a wide town, with
      // the same sign and counts; the town center carries no sign for it.
      const sign = office.sign()!;
      expect(sign.getAttribute("aria-label")).toBe(
        "Warehouse: 1 ready to merge, 0 failing, 0 waiting, 1 draft. Open the warehouse",
      );
      expect(office.parcels().length).toBe(2);
      expect(office.host.querySelector(".town-warehouse-fold")).toBeNull();
      await office.press(sign);
      // The docked card is a bottom sheet; the board is behind "Filter".
      expect(office.card()!.className).toBe("town-in-place-sheet");
      expect(office.card()!.querySelector(".pr-card")).not.toBeNull();
      expect(office.label("board")).toBeNull();
      // One storey on show: its non-empty lanes stacked under their own heads.
      expect(office.label("lane:example-org/web-app:ready")).toBe("Ready · 1");
      expect(office.label("lane:ready")).toBeNull();
      expect(office.controls()[0]).toBe("filter");
      await office.press(office.control("filter"));
      expect(office.card()!.getAttribute("aria-label")).toBe("Filter");
      expect(office.card()!.textContent).toContain("Showing 2 of 2");
      await office.close();
    } finally {
      restore();
    }
  });

  test("before GitHub answers, the sign opens nothing", async () => {
    // A cold page: the first sources request has not returned any source.
    await act(async () =>
      worldSourcesStore.publishSettled({
        observedAt: Date.now(),
        refreshing: true,
        sources: [],
        items: [],
        links: [],
        actions: [],
      } satisfies Snapshot),
    );
    const office = await mount();
    const sign = office.sign()!;
    expect(sign.getAttribute("aria-label")).not.toContain("Open the warehouse");
    await act(async () => sign.click());
    expect(office.level()).toBe("0");
    await office.close();
  });

  test("Town's Work lens says how many GitHub issues it shows of how many, in World's words", async () => {
    await act(async () => {
      const now = Date.now();
      worldSourcesStore.publishSettled({
        observedAt: now,
        refreshing: false,
        sources: [
          {
            ...source("connected"),
            issueCoverage: {
              shown: 200,
              total: 260,
              detail: "Showing 200 of 260 GitHub issues.",
            },
          },
        ],
        items: [],
        links: [],
        actions: [],
      } satisfies Snapshot);
    });
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(TownWorkLens, {
          world: fixtureWorld([]),
          tab: "tickets",
          onSelectAgent: () => {},
          onClose: () => {},
        }),
      ),
    );
    const note = document.querySelector<HTMLElement>(
      ".work-lens.town-work [data-issue-coverage]",
    );
    expect(note?.textContent).toBe("Showing 200 of 260 GitHub issues.");
    await act(async () => root.unmount());
    host.remove();
  });

  test("Town's Work lens is Board's kanban, over the warehouse's pull requests", async () => {
    await publish([
      fixturePullRequest(1, { title: "Synthetic ready change" }),
      fixturePullRequest(2, { checks: "fail", lane: "fixing" }),
    ]);
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    let closed = 0;
    await act(async () =>
      root.render(
        createElement(TownWorkLens, {
          world: fixtureWorld([]),
          onSelectAgent: () => {},
          onClose: () => {
            closed += 1;
          },
        }),
      ),
    );
    // Town's one window frames it (#1170), outside the Town it covers.
    const frame = document.querySelector<HTMLElement>(
      '.modal.place-window[data-place-window="work"]',
    )!;
    const lens = frame.querySelector<HTMLElement>(".work-lens.town-work")!;
    expect(
      [...lens.querySelectorAll<HTMLElement>(".work-lens-column")].map(
        (column) => column.dataset.lane,
      ),
    ).toEqual([...PULL_REQUEST_LANES]);
    expect(
      lens.querySelector('.work-lens-column[data-lane="fixing"]')!.textContent,
    ).toContain("#2");
    expect(lens.textContent).toContain("Synthetic ready change");
    // Keys carry on in the lens, not the sign beneath it.
    expect(document.activeElement?.textContent).toBe("Pull requests");
    // One close, the frame's: the lens draws none of its own.
    expect(frame.querySelectorAll('[aria-label="Close Work"]').length).toBe(1);
    expect(lens.querySelector('[aria-label="Close Work"]')).toBeNull();
    await act(async () =>
      frame
        .querySelector<HTMLButtonElement>(
          '.place-window-head [aria-label="Close Work"]',
        )!
        .click(),
    );
    expect(closed).toBe(1);
    await act(async () => root.unmount());
    host.remove();
  });
}
