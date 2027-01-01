import { expect, test } from "bun:test";

/*
 * The Library's reader shows the shelf's current record (#1327): a made
 * file deleted at its source and read again shows as deleted, without the
 * old record's contents or its Open in Files. A host whose agents have all
 * stopped (#1342) still shows what they made. Both open Town's Library in
 * place (#1593) without Town's renderer. Runs in its own process with
 * happy-dom, so its globals never reach other tests.
 */
if (process.env.HERDR_WORLD_LIBRARY_DOM_TEST !== "1") {
  test("the Library's reader follows the current record", async () => {
    const child = Bun.spawn([process.execPath, "test", import.meta.path], {
      env: { ...process.env, HERDR_WORLD_LIBRARY_DOM_TEST: "1" },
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
  const domWindow = async () => {
    const { Window } = await import("happy-dom");
    const browser = new Window({ url: "http://localhost/" });
    for (const [key, value] of Object.entries({
      window: browser,
      document: browser.document,
      navigator: browser.navigator,
      HTMLElement: browser.HTMLElement,
      Element: browser.Element,
      Node: browser.Node,
      DOMParser: browser.DOMParser,
      NodeFilter: browser.NodeFilter,
      localStorage: browser.localStorage,
      sessionStorage: browser.sessionStorage,
      Event: browser.Event,
      MouseEvent: browser.MouseEvent,
      KeyboardEvent: browser.KeyboardEvent,
      CustomEvent: browser.CustomEvent,
      MutationObserver: browser.MutationObserver,
      matchMedia: browser.matchMedia.bind(browser),
      ResizeObserver: class {
        observe() {}
        disconnect() {}
      },
      IS_REACT_ACT_ENVIRONMENT: true,
    }))
      Object.defineProperty(globalThis, key, { value, configurable: true });
    return browser;
  };

  /**
   * Test time for the Library's clock port: timers and frames wait until
   * `advance` passes them, so live search's pause is stepped, not slept.
   */
  const manualClock = async () => {
    const { injectClock } = await import("../../clock");
    let now = 0;
    let next = 1;
    const timers = new Map<number, { at: number; run: () => void }>();
    const restore = injectClock({
      now: () => now,
      monotonic: () => now,
      setTimeout: (run, delay = 0) => {
        timers.set(next, { at: now + delay, run });
        return next++;
      },
      clearTimeout: (id) => {
        if (id !== undefined) timers.delete(id);
      },
      requestAnimationFrame: (run) => {
        const id = next++;
        timers.set(id, { at: now + 16, run: () => run(now) });
        return id;
      },
      cancelAnimationFrame: (id) => {
        timers.delete(id);
      },
    });
    const advance = (ms: number) => {
      const until = now + ms;
      for (;;) {
        const due = [...timers].filter(([, timer]) => timer.at <= until);
        if (!due.length) break;
        due.sort((a, b) => a[1].at - b[1].at);
        const [id, timer] = due[0]!;
        timers.delete(id);
        now = Math.max(now, timer.at);
        timer.run();
      }
      now = until;
    };
    return { advance, restore };
  };

  /** Town's Library opened in place at `request`, as an entry point asks. */
  const openLibrary = async (
    request: import("./memoryEvents").MemoryLibraryRequest,
    route: import("./LibraryArtefacts").ArtefactRoute,
  ) => {
    const { requestLibrary, publishLibraryRoute } = await import(
      "./libraryRequest"
    );
    const { LibraryInPlaceFixture, libraryFixtureLayout } = await import(
      "../town/libraryInPlace.fixture"
    );
    publishLibraryRoute(route);
    requestLibrary(request);
    return <LibraryInPlaceFixture layout={libraryFixtureLayout()} />;
  };

  test("a made file deleted and read again shows as deleted in the reader", async () => {
    const browser = await domWindow();

    const React = await import("react");
    const { act } = React;
    const { createRoot } = await import("react-dom/client");
    const { setMemoryClientForTests, publishMemoryHosts } = await import(
      "./memoryClient"
    );
    const { setArtefactShelfClientForTests, requestArtefactShelf } =
      await import("./artefactShelfClient");
    const { MEMORY_LIMITS } = await import("../../../../shared/memory");
    type Shelf = import("../../../../shared/agentArtefacts").ArtefactShelf;
    type Artefact = import("../../../../shared/agentArtefacts").ShelvedArtefact;

    const host = {
      connection_id: "c1",
      connection_generation: 1,
      label: "Laptop",
      names: { p1: "builder" },
      rooms: { w1: "Project Alpha" },
    };
    const report: Artefact = {
      id: "artefact-report",
      title: "weekly-notes.txt",
      kind: "report",
      where: { type: "file", path: "/srv/example/alpha/weekly-notes.txt" },
      made_at: "2026-11-20T09:00:00.000Z",
      evidence: "file_write",
      exists: true,
      made_by: {
        connection_id: "c1",
        pane_id: "p1",
        agent: "claude",
        workspace_id: "w1",
        session: null,
      },
      gone_maker: null,
      gone_room: null,
    };
    let exists = true;
    let lists = 0;
    setMemoryClientForTests({
      list: async (target: typeof host) => ({
        ...target,
        observed_at: 0,
        projects: [
          { id: "w1", label: "Project Alpha", path: "/srv/example/alpha" },
        ],
        room_projects: { w1: "w1" },
        agents: [],
        sources: [],
        entries: [],
        unsupported: [],
        readers: [],
        past_readers: [],
        fixes: [],
        warnings: [],
        truncated: false,
        limits: MEMORY_LIMITS,
      }),
      search: () => Promise.reject(new Error("unused")),
      read: () => Promise.reject(new Error("unused")),
      create: () => Promise.reject(new Error("unused")),
      update: () => Promise.reject(new Error("unused")),
    } as unknown as import("./memoryClient").MemoryClient);
    setArtefactShelfClientForTests({
      list: async (target): Promise<Shelf> => {
        lists += 1;
        return {
          connection_id: target.connection_id,
          connection_generation: target.connection_generation,
          observed_at: lists,
          artefacts: [{ ...report, exists }],
          truncated: false,
        };
      },
      read: async (_target, _workspace, path) =>
        ({
          path,
          text: "Synthetic weekly notes",
          truncated: false,
        }) as unknown as import("../../types").FilePreview,
    });
    publishMemoryHosts([host]);

    const container = browser.document.createElement("div");
    browser.document.body.append(container);
    const root = createRoot(container as unknown as Element);
    const flushTasks = async () => {
      for (let index = 0; index < 5; index++)
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
    };
    const page = browser.document.body;
    const text = () => page.textContent ?? "";
    const time = await manualClock();
    const library = await openLibrary(
      { connectionId: "c1", wing: "artefacts" },
      { workspace: () => "w1", openInFiles: () => () => {} },
    );
    await act(async () => {
      root.render(library);
    });
    await flushTasks();
    expect(
      page.querySelector('.lamp-cork[aria-label="Made by agents"]'),
    ).not.toBeNull();
    const click = async (selector: string) => {
      const target = page.querySelector(selector) as unknown as {
        click(): void;
      } | null;
      if (!target) throw new Error(`No ${selector} in the Library`);
      await act(async () => target.click());
    };
    await click('[data-artefact-id="artefact-report"]');
    await flushTasks();
    expect(text()).toContain("Synthetic weekly notes");
    expect(text()).toContain("Open in Files");

    // The file is deleted at its source, and the host is read again while
    // the reader is open.
    exists = false;
    await act(async () => {
      await requestArtefactShelf(host, { force: true });
    });
    await flushTasks();
    expect(lists).toBeGreaterThanOrEqual(2);
    expect(text()).toContain("This file was deleted.");
    expect(text()).not.toContain("Synthetic weekly notes");
    expect(text()).not.toContain("Open in Files");

    await act(async () => root.unmount());
    time.restore();
    setArtefactShelfClientForTests(null);
    setMemoryClientForTests(null);
  });

  test("a host with no memory agent left shows what its gone agents made", async () => {
    const browser = await domWindow();
    const React = await import("react");
    const { act } = React;
    const { createRoot } = await import("react-dom/client");
    const { setMemoryClientForTests, publishMemoryHosts, libraryHosts } =
      await import("./memoryClient");
    const { setArtefactShelfClientForTests, requestArtefactShelf } =
      await import("./artefactShelfClient");
    const { MEMORY_LIMITS } = await import("../../../../shared/memory");
    type Shelf = import("../../../../shared/agentArtefacts").ArtefactShelf;
    type Artefact = import("../../../../shared/agentArtefacts").ShelvedArtefact;

    const host = {
      connection_id: "c1",
      connection_generation: 1,
      label: "Laptop",
      names: {},
      rooms: { w1: "Project Alpha" },
      memory: false,
    };
    const made = (id: string, title: string): Artefact => ({
      id,
      title,
      kind: "report",
      where: { type: "file", path: `/srv/example/alpha/${title}` },
      made_at: "2026-11-20T09:00:00.000Z",
      evidence: "file_write",
      exists: true,
      made_by: {
        connection_id: "c1",
        pane_id: "p1",
        agent: "claude",
        workspace_id: "w1",
        session: null,
      },
      gone_maker: "report-writer",
      gone_room: "Project Alpha",
    });
    let catalogReads = 0;
    setMemoryClientForTests({
      list: async (target: typeof host) => {
        catalogReads += 1;
        return {
          ...target,
          observed_at: 0,
          projects: [],
          room_projects: { w1: "w1" },
          agents: [],
          sources: [],
          entries: [],
          unsupported: [],
          readers: [],
          past_readers: [],
          fixes: [],
          warnings: [],
          truncated: false,
          limits: MEMORY_LIMITS,
        };
      },
      search: () => Promise.reject(new Error("memory is not searched")),
    } as unknown as import("./memoryClient").MemoryClient);
    setArtefactShelfClientForTests({
      list: async (target): Promise<Shelf> => ({
        connection_id: target.connection_id,
        connection_generation: target.connection_generation,
        observed_at: 1,
        artefacts: [
          made("artefact-report", "weekly-report.md"),
          made("artefact-plan", "launch-plan.md"),
        ],
        truncated: false,
      }),
      read: async (_target, _workspace, path) =>
        ({
          path,
          text: "Synthetic weekly report, see [next](/srv/example/beta/next.md:4) and [sibling](plan-b.md).",
          truncated: false,
        }) as unknown as import("../../types").FilePreview,
    });
    publishMemoryHosts([host]);
    // Offered once its shelf is read and holds something.
    expect(libraryHosts()).toEqual([]);
    await requestArtefactShelf(host);
    expect(libraryHosts().map((one) => one.connection_id)).toEqual(["c1"]);

    const container = browser.document.createElement("div");
    browser.document.body.append(container);
    const root = createRoot(container as unknown as Element);
    const flushTasks = async () => {
      for (let index = 0; index < 5; index++)
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
    };
    const page = browser.document.body;
    const text = () => page.textContent ?? "";
    const time = await manualClock();
    const linked: unknown[] = [];
    const library = await openLibrary(
      {},
      {
        workspace: () => "w1",
        openInFiles: (_artefact, file) =>
          file ? () => void linked.push(file) : null,
      },
    );
    await act(async () => {
      root.render(library);
    });
    await flushTasks();
    // Memory's own controls: the wider search over books, lines and readers.
    const search = () =>
      page.querySelector(
        'input[aria-label="Search the Library"]',
      ) as unknown as HTMLInputElement;
    const memoryShown = () =>
      search()?.getAttribute("placeholder") ===
      "Search books, lines and readers";
    expect(catalogReads).toBe(0);
    // A host with only what agents made opens on its board.
    expect(
      page.querySelector('.lamp-cork[aria-label="Made by agents"]'),
    ).not.toBeNull();
    expect(memoryShown()).toBe(false);
    expect(text()).toContain("only what agents made is here");
    expect(text()).toContain("weekly-report.md");
    expect(text()).toContain("report-writer (gone)");

    // Search looks through the made things alone.
    const input = search();
    expect(input.getAttribute("placeholder")).toBe("Search what agents made");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(input),
        "value",
      )!.set!;
      setter.call(input, "launch");
      input.dispatchEvent(
        new browser.Event("input", { bubbles: true }) as never,
      );
    });
    // Typing alone searches, after a short pause.
    await act(async () => time.advance(300));
    await flushTasks();
    expect(page.querySelector(".lamp-results")).not.toBeNull();
    expect(page.querySelector(".lamp-results-h")?.textContent ?? "").toContain(
      "1 found",
    );
    const madeFound = () =>
      Array.from(
        page.querySelectorAll(
          '.lamp-results section[aria-label="Made by agents"] .lamp-res',
        ) as unknown as ArrayLike<{ textContent: string | null }>,
      );
    expect(madeFound().map((one) => one.textContent ?? "")).toEqual([
      expect.stringContaining("launch-plan.md"),
    ]);
    expect(text()).not.toContain("weekly-report.md");

    // The made report reads through its room.
    await act(async () => {
      (madeFound()[0] as unknown as { click(): void }).click();
    });
    await flushTasks();
    expect(text()).toContain("Synthetic weekly report");
    // #1981: a full path in the document opens exactly as written, at its
    // line; a relative one opens from the document's own folder.
    for (const name of ["next", "sibling"]) {
      const link = Array.from(
        page.querySelectorAll("a[data-source-file]") as unknown as ArrayLike<{
          textContent: string | null;
          click(): void;
        }>,
      ).find((one) => one.textContent === name);
      if (!link) throw new Error(`No ${name} link in the document`);
      await act(async () => link.click());
    }
    expect(linked).toEqual([
      { path: "/srv/example/beta/next.md", line: 4 },
      { path: "/srv/example/alpha/plan-b.md" },
    ]);

    // An agent that keeps memory starts there: memory is read again.
    publishMemoryHosts([{ ...host, memory: true }]);
    await flushTasks();
    expect(catalogReads).toBe(1);
    expect(memoryShown()).toBe(true);

    await act(async () => root.unmount());
    time.restore();
    setArtefactShelfClientForTests(null);
    setMemoryClientForTests(null);
  });

  test("every host without memory has its shelf read, a few at a time", async () => {
    await domWindow();
    const React = await import("react");
    const { act } = React;
    const { createRoot } = await import("react-dom/client");
    const {
      useMemoryHostPublisher,
      libraryAvailable,
      libraryDecided,
      subscribeLibrary,
    } = await import("./memoryTargets");
    const { libraryHosts, publishMemoryHosts } = await import("./memoryClient");
    const { setArtefactShelfClientForTests } = await import(
      "./artefactShelfClient"
    );
    type WorldObject = import("../worldObject").WorldObject;

    // Five connected hosts, no agent anywhere; only the fifth made a report.
    const world = {
      hosts: ["c1", "c2", "c3", "c4", "c5"].map((id) => ({
        connectionId: id,
        connection: { generation: 1 },
        label: id,
        stale: false,
        actionable: true,
      })),
      leaves: [],
    } as unknown as WorldObject;
    const read: string[] = [];
    // Each read is held until the test lets it answer.
    const gates: (() => void)[] = [];
    let running = 0;
    let most = 0;
    setArtefactShelfClientForTests({
      list: async (target) => {
        read.push(target.connection_id);
        running += 1;
        most = Math.max(most, running);
        await new Promise<void>((resolve) => gates.push(resolve));
        running -= 1;
        return {
          connection_id: target.connection_id,
          connection_generation: target.connection_generation,
          observed_at: 1,
          artefacts:
            target.connection_id === "c5"
              ? [{ id: "artefact-report" } as never]
              : [],
          truncated: false,
        };
      },
      read: () => Promise.reject(new Error("unused")),
    });
    function Publisher() {
      useMemoryHostPublisher(world);
      return null;
    }
    const root = createRoot(document.createElement("div"));
    await act(async () => root.render(<Publisher />));
    const until = async (done: () => boolean) => {
      while (!done())
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
    };
    // `herdr-world open library` (#1383) waits for the shelf it names; a
    // host World has not heard from is not known yet either.
    let changes = 0;
    const stopChanges = subscribeLibrary(() => {
      changes += 1;
    });
    expect(libraryDecided(world, { connectionId: "c5" })).toBe(false);
    expect(libraryDecided(world, { connectionId: "c9" })).toBe(false);
    // A few at a time: the first reads wait for an answer, the rest queue.
    await until(() => read.length >= 4);
    expect(read).toHaveLength(4);
    expect(libraryDecided(world, { connectionId: "c5" })).toBe(false);
    gates.shift()!();
    await until(() => read.length === 5);
    expect(libraryDecided(world, { connectionId: "c1" })).toBe(true);
    expect(libraryAvailable(world, { connectionId: "c1" })).toBe(false);
    expect(libraryDecided(world, { connectionId: "c5" })).toBe(false);
    while (gates.length) gates.shift()!();
    await until(() => libraryHosts().length === 1);
    expect(read.sort()).toEqual(["c1", "c2", "c3", "c4", "c5"]);
    expect(most).toBeLessThanOrEqual(4);
    expect(libraryHosts().map((one) => one.connection_id)).toEqual(["c5"]);
    expect(libraryAvailable(world, { connectionId: "c5" })).toBe(true);
    expect(libraryDecided(world, { connectionId: "c5" })).toBe(true);
    expect(changes).toBeGreaterThan(0);
    stopChanges();

    await act(async () => root.unmount());
    publishMemoryHosts([]);
    setArtefactShelfClientForTests(null);
  });
}
