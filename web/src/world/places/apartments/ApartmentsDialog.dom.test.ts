import { expect, test } from "bun:test";

if (process.env.APARTMENTS_DOM !== "1") {
  test("Apartments in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../../testing/reactDomPreload.ts", import.meta.url)
          .pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, APARTMENTS_DOM: "1" },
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
    HTMLInputElement: browser.HTMLInputElement,
    KeyboardEvent: browser.KeyboardEvent,
    CustomEvent: browser.CustomEvent,
    NodeFilter: browser.NodeFilter,
    PointerEvent: browser.PointerEvent ?? browser.MouseEvent,
    MouseEvent: browser.MouseEvent,
    FocusEvent: browser.FocusEvent,
    ResizeObserver: browser.ResizeObserver,
    DOMParser: browser.DOMParser,
    location: browser.location,
    history: browser.history,
    localStorage: browser.localStorage,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
  }))
    Object.defineProperty(globalThis, key, {
      value,
      configurable: true,
      writable: true,
    });
  const { act, createElement } = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { fixtureApartmentsClient } = await import(
    "../../testing/apartmentsFixture"
  );
  const useApartments = await import("./useApartments");
  /** Apartments reads still out, so a step awaits their answers (#1740). */
  const reading = new Set<Promise<unknown>>();
  const setApartmentsClient = (
    client: Parameters<typeof useApartments.setApartmentsClient>[0],
  ) =>
    useApartments.setApartmentsClient({
      ...client,
      call(method, params) {
        const read = client.call(method, params);
        reading.add(read);
        void read.then(
          () => reading.delete(read),
          () => reading.delete(read),
        );
        return read;
      },
    });
  /** Until every read the view asked for, and those its answers ask, is in. */
  async function answered() {
    while (reading.size)
      await act(async () => {
        await Promise.allSettled([...reading]);
      });
  }
  const { fixtureLoglessResident, fixtureResidents } = await import(
    "../../testing/apartmentsFixture"
  );
  const { bridge } = await import("../../../api");
  const { resetUsageFixture } = await import("../../usage/usageFixture");
  const { resetUsageStores } = await import("../../usage/usageStore");
  const { WORLD_SHOW_TOWN_EVENT, takeTownPlaceRequest, townPlaceRequests } =
    await import("../../spatial/placeRequest");
  // The service is never reached: usage reads fail unless the fixture is on.
  bridge.call = (async () => {
    throw new Error("no service in this test");
  }) as typeof bridge.call;
  /** `?usageFixture` as a page load: usage reads answer synthetic runs. */
  function usageFixtureOn(on: boolean) {
    history.replaceState(null, "", on ? "/?usageFixture" : "/");
    resetUsageFixture();
    resetUsageStores();
  }
  setApartmentsClient(fixtureApartmentsClient(Date.now()));
  const { ApartmentsDialog } = await import("./ApartmentsDialog");
  const { awayAgentResumes, resumeRooms } = await import("./ResumeAgents");
  const { fixtureHost, fixtureWorld } = await import(
    "../../board/boardFixture"
  );

  const world = fixtureWorld([
    fixtureHost("local", [{ label: "alpha", tabs: [] }]),
  ]);

  async function mount(initialQuery = "") {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    let closed = 0;
    await act(async () =>
      root.render(
        createElement(ApartmentsDialog, {
          world,
          initialQuery,
          onOpen: () => undefined,
          onClose: () => (closed += 1),
        }),
      ),
    );
    // The fixture answers on the next tick.
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    const dialog = () =>
      document.body.querySelector<HTMLElement>(
        '[role="dialog"][aria-label="Apartments"]',
      )!;
    return {
      dialog,
      names: () =>
        [...document.body.querySelectorAll(".apartments-row strong")].map(
          (name) => name.textContent,
        ),
      button: (text: string) =>
        [...document.body.querySelectorAll<HTMLButtonElement>("button")].find(
          (item) => item.textContent?.includes(text),
        )!,
      closed: () => closed,
      async search(text: string) {
        const input = document.body.querySelector<HTMLInputElement>(
          'input[aria-label="Search residents"]',
        )!;
        await act(async () => {
          const setter = Object.getOwnPropertyDescriptor(
            Object.getPrototypeOf(input),
            "value",
          )!.set!;
          setter.call(input, text);
          input.dispatchEvent(new window.Event("input", { bubbles: true }));
        });
        // The service's page for it.
        await answered();
      },
      async turn(label: "Older" | "Newer") {
        const nav = document.body.querySelector<HTMLElement>(
          '[aria-label="Resident pages"]',
        )!;
        const button = [...nav.querySelectorAll("button")].find(
          (item) => item.textContent === label,
        )!;
        await act(async () => button.click());
        await answered();
      },
      async unmount() {
        await act(async () => root.unmount());
        host.remove();
      },
    };
  }

  test("residents list newest first and search covers name, project, summary, PR and date", async () => {
    const view = await mount();
    expect(view.names()).toEqual([
      "ada",
      "grace",
      "linus",
      "hopper",
      "lovelace",
      "turing",
    ]);
    expect(view.dialog().textContent).toContain("6 residents");
    await view.search("#42");
    expect(view.names()).toEqual(["ada"]);
    await view.search("project-beta");
    expect(view.names()).toEqual(["grace", "turing"]);
    await view.search("flaky menu");
    expect(view.names()).toEqual(["hopper"]);
    await view.search("grace");
    expect(view.names()).toEqual(["grace"]);
    const today = new Date(Date.now() - 2 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);
    await view.search(today);
    expect(view.names()).toContain("ada");
    await view.search("nobody-by-this-name");
    expect(view.dialog().textContent).toContain("No resident matches.");
    await view.unmount();
  });

  test("every resident shows an avatar on its colour with its harness icon, kept or nearest", async () => {
    const view = await mount();
    const rows = [
      ...view.dialog().querySelectorAll<HTMLElement>(".apartments-row"),
    ];
    const avatars = rows.map((row) => {
      const avatar = row.querySelector<HTMLElement>(".apartments-avatar")!;
      return {
        name: row.querySelector("strong")!.textContent,
        source: avatar.dataset.avatarSource,
        sprite: !!avatar.querySelector("canvas.profile-sprite"),
        harness:
          avatar.querySelector<HTMLElement>(".agent-icon")?.dataset.agent,
        colour: avatar.style.getPropertyValue("--agent-colour"),
        title: avatar.title,
      };
    });
    // World listed them with no profiles loaded: a resident whose look was
    // not kept gets World's default (server/src/service/apartments-service.test.ts
    // covers profile and harness).
    expect(avatars).toEqual([
      {
        name: "ada",
        source: "own",
        sprite: true,
        harness: "claude",
        colour: "#9a7555",
        title: "",
      },
      {
        name: "grace",
        source: "own",
        sprite: true,
        harness: "codex",
        colour: "#83759f",
        title: "",
      },
      {
        name: "linus",
        source: "own",
        sprite: true,
        harness: "claude",
        colour: "#4b8a87",
        title: "",
      },
      {
        name: "hopper",
        source: "default",
        sprite: true,
        harness: "codex",
        colour: "",
        title: "World's default avatar",
      },
      {
        name: "lovelace",
        source: "default",
        sprite: true,
        harness: "codex",
        colour: "#5f80a3",
        title: "World's default avatar",
      },
      {
        name: "turing",
        source: "default",
        sprite: true,
        harness: "pi",
        colour: "",
        title: "World's default avatar",
      },
    ]);
    // The opened resident shows the same avatar, larger.
    await act(async () => view.button("turing").click());
    const head = view
      .dialog()
      .querySelector<HTMLElement>(
        ".apartments-detail-head .apartments-avatar",
      )!;
    expect(head.dataset.large).toBe("true");
    expect(head.dataset.avatarSource).toBe("default");
    expect(head.querySelector("canvas.profile-sprite")).not.toBeNull();
    expect(view.dialog().textContent).toContain(
      "Pi · project-beta · Fixture core",
    );
    await view.unmount();
  });

  test("a resident shows what it did, reads its history and can be evicted", async () => {
    const view = await mount("ada");
    await act(async () => view.button("ada").click());
    const text = () => view.dialog().textContent ?? "";
    expect(text()).toContain("/srv/example/project-alpha");
    expect(text()).toContain("Its terminal ended");
    expect(text()).toContain("Opened PR #42; checks are green.");
    const link = view
      .dialog()
      .querySelector<HTMLAnchorElement>('section[aria-label="Linked work"] a')!;
    expect(link.href).toBe("https://example.com/example/project/pull/42");
    expect(link.rel).toBe("noreferrer");
    // Its host is not connected here, so it says where to resume.
    expect(text()).toContain("Connect Fixture host to resume it there.");
    expect(text()).toContain(
      "claude --resume 0f0e0d0c-0000-4000-8000-000000000000",
    );

    await act(async () => view.button("Read history").click());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(text()).toContain("Please: Fixed the widget parser and opened a PR");

    await act(async () => view.button("Evict…").click());
    expect(text()).toContain("Forget ada? Its transcript stays on the host.");
    await act(async () => view.button("Evict").click());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    // Back on the list, and ada no longer lives here.
    expect(view.names()).toEqual([]);
    await view.search("");
    expect(view.names()).toEqual([
      "grace",
      "linus",
      "hopper",
      "lovelace",
      "turing",
    ]);
    await view.unmount();
  });

  test("a resident that never reported its session cannot be resumed", async () => {
    const view = await mount("turing");
    await act(async () => view.button("turing").click());
    expect(view.dialog().textContent).toContain(
      "World cannot resume this agent: it never reported its session.",
    );
    await view.unmount();
  });

  test("agents found in harness histories live here asleep; a long list shows the newest", async () => {
    const now = Date.now();
    const asleep = Array.from({ length: 250 }, (_, index) => ({
      ...fixtureResidents(now)[0]!,
      id: `r-found${index}`,
      name: "claude",
      room: null,
      move_out: "found" as const,
      terminal_id: `session:0f0e0d0c-0000-4000-8000-1${String(index).padStart(11, "0")}`,
      session_id: `0f0e0d0c-0000-4000-8000-1${String(index).padStart(11, "0")}`,
      moved_out_at: now - (30 + index) * 24 * 60 * 60 * 1000,
      summary: `Asleep task ${index}`,
      last_report: null,
      links: [],
    }));
    setApartmentsClient(fixtureApartmentsClient(now, asleep));
    const view = await mount();
    expect(view.names()).toHaveLength(200);
    // One page at a time from the service, newest first (#1740).
    expect(view.dialog().textContent).toContain(
      "256 residents · 1–200 shown, newest first",
    );
    await view.turn("Older");
    expect(view.names()).toHaveLength(56);
    expect(view.dialog().textContent).toContain("201–256 shown, newest first");
    expect(view.dialog().textContent).toContain("Asleep task 249");
    await view.turn("Newer");
    expect(view.names()).toHaveLength(200);
    expect(view.dialog().textContent).toContain("1–200 shown");
    await view.search("Asleep task 249");
    expect(view.names()).toEqual(["claude"]);
    await act(async () => view.button("claude").click());
    const text = view.dialog().textContent ?? "";
    expect(text).toContain("Asleep: found in its harness's history");
    expect(text).toContain(
      "claude --resume 0f0e0d0c-0000-4000-8000-100000000249",
    );
    await view.unmount();
    setApartmentsClient(fixtureApartmentsClient(Date.now()));
  });

  test("while World's first census still reads, the count says so instead of climbing", async () => {
    setApartmentsClient(
      fixtureApartmentsClient(Date.now(), [], [], { reading: true }),
    );
    const view = await mount();
    const text = view.dialog().textContent ?? "";
    expect(text).toContain("Still reading past agents…");
    expect(text).not.toContain("newest kept");
    // Residents read so far are listed and searchable all the same.
    expect(view.names()).toHaveLength(6);
    await view.unmount();
    setApartmentsClient(fixtureApartmentsClient(Date.now()));
  });

  test("a notice re-reads the shown page once, never in a loop when the answer is older (#1740)", async () => {
    const base = fixtureApartmentsClient(Date.now());
    const controls = new Set<
      (control: { type: string; revision?: number }) => void
    >();
    let reads = 0;
    setApartmentsClient({
      ...base,
      async call(method, params) {
        if (method === "world.apartments.list") reads += 1;
        return base.call(method, params);
      },
      onControl(callback) {
        controls.add(callback as never);
        return () => controls.delete(callback as never);
      },
    });
    const view = await mount();
    expect(view.names()).toHaveLength(6);
    expect(reads).toBe(1);
    // A notice past the service's answer: the page is asked once more.
    await act(async () => {
      for (const callback of controls)
        callback({ type: "world_apartments_changed", revision: 1_000_000 });
    });
    await answered();
    expect(reads).toBe(2);
    expect(view.names()).toHaveLength(6);
    await view.unmount();
    setApartmentsClient(fixtureApartmentsClient(Date.now()));
  });

  test("Esc goes back to the list, then closes", async () => {
    const view = await mount();
    await act(async () => view.button("grace").click());
    const esc = () =>
      act(async () => {
        document.dispatchEvent(
          new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
      });
    await esc();
    expect(view.names().length).toBeGreaterThan(0);
    expect(view.closed()).toBe(0);
    await esc();
    expect(view.closed()).toBe(1);
    await view.unmount();
  });

  test("each resident shows its own week of usage; unknown and not-available say so", async () => {
    usageFixtureOn(true);
    const now = Date.now();
    const ada = fixtureResidents(now).find((r) => r.name === "ada")!;
    setApartmentsClient(
      fixtureApartmentsClient(now, [
        fixtureLoglessResident(now),
        // The next run in ada's shell terminal: usage counted them as one.
        {
          ...ada,
          id: "r-fixture-next-run",
          name: "babbage",
          session_id: "0f0e0d0c-0000-4000-8000-0000000000bb",
          moved_out_at: ada.moved_out_at - 1000,
        },
      ]),
    );
    const view = await mount();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    const lines = () =>
      Object.fromEntries(
        [...view.dialog().querySelectorAll(".apartments-list li")].map(
          (item) => [
            item.querySelector(".apartments-row strong")!.textContent,
            {
              text: item.querySelector(".apartments-usage")?.textContent,
              tag: item.querySelector(".apartments-usage")?.tagName,
            },
          ],
        ),
      );
    const shown = lines();
    expect(shown.ada!.text).toMatch(
      /^This week, with 1 other run in its terminal: at work .+ · waited on you .+ · .+ tokens$/,
    );
    expect(shown.babbage!.text).toBe(shown.ada!.text);
    expect(shown.grace!.text).toMatch(/^This week: at work /);
    // Two runs of linus (a resumed session) add up.
    expect(shown.linus!.text).toBe(
      "This week: at work 5 h · waited on you 0 min · 14M tokens",
    );
    // A resident World never counted says why its usage is unknown.
    expect(shown.hopper).toEqual({
      text: "Usage unknown: World did not record it while it ran",
      tag: "BUTTON",
    });
    expect(shown.hamilton!.text).toEndWith(
      "tokens and cost not available for this harness",
    );
    // From Town or Board, each line opens the observatory (#1591).
    expect(shown.ada!.tag).toBe("BUTTON");
    await view.unmount();
    setApartmentsClient(fixtureApartmentsClient(Date.now()));
    usageFixtureOn(false);
  });

  test("a resident's line closes Apartments, shows Town and opens the observatory's sky chart on that agent", async () => {
    usageFixtureOn(true);
    // What Town would take: the request, and World asked to show Town.
    const opened: unknown[] = [];
    const stop = townPlaceRequests(() => {
      opened.push(takeTownPlaceRequest(() => true));
    });
    let shownTown = 0;
    const showTown = () => (shownTown += 1);
    window.addEventListener(WORLD_SHOW_TOWN_EVENT, showTown);
    const view = await mount();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 0)));
    const line = () =>
      view
        .dialog()
        .querySelector<HTMLButtonElement>(
          'button.apartments-usage[aria-label$="Open ada in the observatory"]',
        );
    expect(line()).not.toBeNull();
    await act(async () => line()!.click());
    expect(view.closed()).toBe(1);
    expect(shownTown).toBe(1);
    expect(opened).toEqual([
      {
        key: "observatory",
        entry: {
          from: "view",
          level: 2,
          target: "agent",
          card: "group:agent:fixture-agent-5",
        },
      },
    ]);
    // A resident with no usage this week opens the sky chart by agent.
    const hopper = view
      .dialog()
      .querySelector<HTMLButtonElement>(
        'button.apartments-usage[aria-label$="Open hopper in the observatory"]',
      );
    expect(hopper?.textContent).toBe(
      "Usage unknown: World did not record it while it ran",
    );
    await act(async () => hopper!.click());
    expect(opened[opened.length - 1]).toEqual({
      key: "observatory",
      entry: { from: "view", level: 2, target: "agent", card: null },
    });
    expect(shownTown).toBe(2);
    // The opened resident shows the same line under its heading.
    await act(async () => view.button("grace").click());
    const detail = view
      .dialog()
      .querySelector(".apartments-detail-head .apartments-usage");
    expect(detail?.textContent).toStartWith("This week: at work");
    stop();
    window.removeEventListener(WORLD_SHOW_TOWN_EVENT, showTown);
    await view.unmount();
    usageFixtureOn(false);
  });

  test("resume rooms are the resident's own host, connected and current", () => {
    const stale = fixtureWorld([
      fixtureHost("local", [{ label: "alpha", tabs: [] }], { stale: true }),
    ]);
    expect(
      resumeRooms(world, { connection_id: "local" }).map((room) => room.label),
    ).toEqual(["alpha"]);
    expect(resumeRooms(world, { connection_id: "other" })).toEqual([]);
    expect(resumeRooms(stale, { connection_id: "local" })).toEqual([]);
  });

  test("Resume agents offers each away World agent once, newest run, in its room or the host's first", () => {
    const [ada, grace, third] = fixtureResidents(Date.now()).filter(
      (resident) => resident.session_id,
    );
    const here = { connection_id: "local", connection_label: "Fixture host" };
    const residents = [
      // Its newest run sat in a room still there.
      { ...ada!, ...here, room: "alpha", away_agent_id: "a-1" },
      { ...grace!, ...here, moved_out_at: 1, away_agent_id: "a-1" },
      // Its room is gone: the host's first room.
      { ...grace!, ...here, id: "r-other", room: "gone", away_agent_id: "a-2" },
      // Not an away World agent, or on a host not connected here.
      { ...third!, ...here },
      { ...third!, id: "r-far", away_agent_id: "a-3" },
    ];
    expect(
      awayAgentResumes(world, residents).map(({ resident, room }) => [
        resident.id,
        room.label,
      ]),
    ).toEqual([
      [ada!.id, "alpha"],
      ["r-other", "alpha"],
    ]);
  });

  test("Resume agents reads the away agents one bounded page at a time, and resumes every one (#1740)", async () => {
    const now = Date.now();
    // Long records: one page holds a few, so the rest are later pages.
    const away = Array.from({ length: 30 }, (_, n) => ({
      ...fixtureResidents(now)[0]!,
      id: `r-away-${n}`,
      name: `away-${n}`,
      connection_id: "local",
      room: null,
      move_out: "found" as const,
      summary: "x".repeat(20_000),
      moved_out_at: now - 1_000 * (n + 1),
      session_id: `0f0e0d0c-0000-4000-8000-${String(n).padStart(12, "0")}`,
      away_agent_id: `a-away-${n}`,
    }));
    const base = fixtureApartmentsClient(now, away);
    const asked: Record<string, unknown>[] = [];
    setApartmentsClient({
      ...base,
      async call(method, params) {
        const page = (params as { page?: { away?: true } } | undefined)?.page;
        if (method === "world.apartments.list" && page?.away) asked.push(page);
        return base.call(method, params);
      },
    });
    const view = await mount();
    const panel = () =>
      document.body.querySelector<HTMLElement>('[aria-label="Away agents"]');
    expect(panel()?.textContent).toContain("30 agents are away");
    // One away page before the press.
    expect(asked).toEqual([{ away: true }]);
    await act(async () => view.button("Resume agents").click());
    await answered();
    // Then the rest, page by page, and a resume for every one.
    expect(asked.length).toBeGreaterThan(2);
    expect(asked.slice(1).every((page) => (page.offset as number) > 0)).toBe(
      true,
    );
    const failed = panel()?.querySelector('[role="alert"]')?.textContent ?? "";
    for (const resident of away) expect(failed).toContain(`${resident.name}:`);
    await view.unmount();
    setApartmentsClient(fixtureApartmentsClient(Date.now()));
  });

  test("an away agent's resident shows Resume agents; a failed resume says why and stays", async () => {
    const now = Date.now();
    const away = {
      ...fixtureResidents(now)[0]!,
      id: "r-away",
      name: "grace",
      connection_id: "local",
      room: null,
      move_out: "found" as const,
      away_agent_id: "a-away",
    };
    setApartmentsClient(fixtureApartmentsClient(now, [away]));
    const view = await mount();
    const panel = () =>
      document.body.querySelector<HTMLElement>('[aria-label="Away agents"]');
    expect(panel()?.textContent).toContain("1 agent is away");
    // The service is not reached here: the launch fails and says so.
    await act(async () => view.button("Resume agents").click());
    expect(panel()?.querySelector('[role="alert"]')?.textContent).toContain(
      "grace: no service in this test",
    );
    expect(view.closed()).toBe(0);
    await act(async () => view.button("grace").click());
    expect(view.dialog().textContent).toContain(
      "Away: its terminal is gone; Resume agents brings it back",
    );
    await view.unmount();
    setApartmentsClient(fixtureApartmentsClient(Date.now()));
  });
}
