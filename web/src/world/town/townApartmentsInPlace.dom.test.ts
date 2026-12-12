import { expect, test } from "bun:test";

if (process.env.TOWN_APARTMENTS_IN_PLACE_DOM !== "1") {
  test("Apartments in place in an isolated React DOM", async () => {
    const child = Bun.spawn(
      [
        process.execPath,
        "test",
        "--preload",
        new URL("../../testing/reactDomPreload.ts", import.meta.url).pathname,
        import.meta.path,
      ],
      {
        env: { ...process.env, TOWN_APARTMENTS_IN_PLACE_DOM: "1" },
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
  Object.defineProperty(globalThis, "matchMedia", {
    value: browser.matchMedia.bind(browser),
    configurable: true,
    writable: true,
  });
  const { act, createElement, isValidElement } = await import("react");
  type Element = import("react").ReactElement<Record<string, unknown>>;
  const { createRoot } = await import("react-dom/client");
  const { injectClock } = await import("../../clock");
  const { apartmentBlocks, apartmentCounts, parseApartmentBlocksQuery } =
    await import("../../../../shared/apartmentBlocks");
  const { fixtureApartmentsClient, fixtureBlockResidents } = await import(
    "../testing/apartmentsFixture"
  );
  const { setApartmentsClient } = await import(
    "../places/apartments/useApartments"
  );
  const { TownInPlaceContext, TownInPlaceController } = await import(
    "./TownInPlaceLayer"
  );
  const { useTownApartmentsInPlace } = await import("./TownApartmentsInPlace");
  const { TownWorldObjectContext } = await import("./townWorldObject");
  type WorldObject = import("../worldObject").WorldObject;
  type TownInPlaceControl = import("./TownInPlaceLayer").TownInPlaceControl;

  // Frames never run: the in-place motion is not under test here.
  injectClock({
    monotonic: () => 0,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  });

  const NOW = new Date(2026, 10, 27, 15, 0, 0).getTime();
  const residents = fixtureBlockResidents(NOW);
  const client = fixtureApartmentsClient(NOW, [], [], { residents });
  setApartmentsClient(client);
  /** The service's answer to a Town query, as World computes it. */
  const service = async (query: unknown) =>
    apartmentBlocks(
      (
        (await client.call("world.apartments.list", {})) as {
          residents: typeof residents;
        }
      ).residents,
      parseApartmentBlocksQuery(query)!,
      NOW,
      1,
    );
  let counts: import("../../../../shared/apartmentBlocks").WorldApartmentCounts =
    apartmentCounts(residents, NOW);
  // A lot four 40-pixel blocks wide: one flat a floor below, three above.
  const box = { x0: 0, y0: 200, x1: 160, y1: 300 };
  const door = { x: 80, y: 296 };
  const world = { spaces: [], hosts: [] } as unknown as WorldObject;
  const controller = new TownInPlaceController({ current: null });

  function Apartments() {
    useTownApartmentsInPlace({ box, door, counts });
    return null;
  }
  const root = createRoot(document.createElement("div"));
  const render = () =>
    act(async () =>
      root.render(
        createElement(
          TownInPlaceContext.Provider,
          { value: controller },
          createElement(
            TownWorldObjectContext.Provider,
            { value: world },
            createElement(Apartments),
          ),
        ),
      ),
    );
  const settle = async () => {
    for (let turn = 0; turn < 20; turn += 1)
      await act(async () => {
        await Promise.resolve();
      });
  };
  await render();
  const place = () => controller.place("apartments")!;
  const controls = (): TownInPlaceControl[] => {
    const open = controller.state.open!;
    return [...place().controls(open.level, open.target)];
  };
  const flats = () =>
    controls()
      .filter((control) => control.id.startsWith("flat:"))
      .map((control) => control.id.slice(5));
  const card = () => {
    const open = controller.state.open!;
    return controls().find((control) => control.id === open.card) ?? null;
  };
  /** The resident card's body: its Suspense, keyed by resident. */
  const cardKey = (control: TownInPlaceControl | null) =>
    isValidElement(control?.card?.body)
      ? (control.card.body as Element).key
      : null;

  test("the lobby asks the service for the flats it draws", async () => {
    await act(async () => controller.enter("apartments", { from: "sign" }));
    await settle();
    const lobby = await service({ flats: 1 });
    const shown = lobby.blocks.flatMap((block) =>
      block.floors.flatMap((floor) => floor.residents.map(({ id }) => id)),
    );
    expect(shown.length).toBeGreaterThan(0);
    expect(flats()).toEqual(shown);
  });

  test("each resident's card is its own: no state carries to the next", async () => {
    const [a, b] = flats();
    await act(async () => controller.showCard(`flat:${a}`));
    expect(cardKey(card())).toBe(a!);
    await act(async () => controller.showCard(`flat:${b}`));
    expect(cardKey(card())).toBe(b!);
  });

  test("older floors render every resident the service picked for them", async () => {
    await act(async () =>
      controller.stepTo(2, JSON.stringify({ h: "claude" })),
    );
    await settle();
    const older = await service({ harness: "claude", flats: 3 });
    const picked = older.blocks[0]!.floors.flatMap((floor) =>
      floor.residents.map(({ id }) => id),
    );
    // Today's floor alone holds three of its 28.
    expect(older.blocks[0]!.floors[0]!.residents).toHaveLength(3);
    expect(flats()).toEqual(picked);
  });

  test("older floors name their block in the path's chooser; another block's opens in its place", async () => {
    const slot = document.createElement("div");
    const slotRoot = createRoot(slot);
    const draw = () =>
      act(async () =>
        slotRoot.render(
          createElement(
            TownInPlaceContext.Provider,
            { value: controller },
            place().slot as Element,
          ),
        ),
      );
    await draw();
    const chooser = slot.querySelector<HTMLSelectElement>(
      'select[aria-label="Block"]',
    )!;
    expect(chooser.selectedOptions[0]!.textContent).toMatch(/^Claude Code · /);
    const other = [...chooser.options].find(
      (option) => !option.selected && option.value,
    )!;
    await act(async () => {
      chooser.value = other.value;
      chooser.dispatchEvent(new browser.Event("change", { bubbles: true }));
    });
    await settle();
    expect(controller.state.open!.level).toBe(2);
    expect(controller.state.open!.target).not.toBe(
      JSON.stringify({ h: "claude" }),
    );
    expect(JSON.parse(controller.state.open!.target!).h).not.toBe("claude");
    await act(async () => slotRoot.unmount());
    await act(async () =>
      controller.stepTo(2, JSON.stringify({ h: "claude" })),
    );
    await settle();
  });

  test("a resident without a flat on screen opens its own card", async () => {
    // The first Claude Code resident of today: 28th newest, no flat.
    const hidden = residents.find((r) => r.id === "r-block1")!;
    expect(flats()).not.toContain(hidden.id);
    const day = controls().find((c) => c.id.startsWith("day:"))!;
    const pick = (day.card!.body as Element).props.children as Element;
    await act(async () =>
      (pick.props.onPick as (r: typeof hidden) => void)(hidden),
    );
    await settle();
    expect(card()?.id).toBe(`resident:${hidden.id}`);
    expect(card()?.pinned).toBe(true);
    expect(cardKey(card())).toBe(hidden.id);
    // Picking it again keeps its card open.
    await act(async () =>
      (pick.props.onPick as (r: typeof hidden) => void)(hidden),
    );
    await settle();
    expect(card()?.id).toBe(`resident:${hidden.id}`);
  });

  test("Resume agents walks each confirmed agent out of the building", async () => {
    await act(async () => controller.stepTo(1));
    await settle();
    const slot = place().slot as Element;
    // Shown while World publishes away agents; it reads its own pages.
    expect(counts.away).toBeGreaterThan(0);
    const resume = (slot.props.children as (Element | null)[]).find(
      (child) => child?.props && "onStarted" in child.props,
    )!;
    expect(resume.props).not.toHaveProperty("residents");
    const away = residents.filter((resident) => resident.away_agent_id);
    expect(away.length).toBeGreaterThan(0);
    const onStarted = resume.props.onStarted as (
      resident: (typeof residents)[number],
      started: { connectionId: string; generation: number; terminalId: string },
    ) => void;
    await act(async () =>
      away.forEach((resident, index) =>
        onStarted(resident, {
          connectionId: "fixture",
          generation: 1,
          terminalId: `t-back${index}`,
        }),
      ),
    );
    const walkers = place().overlay as Element[];
    expect(walkers.map((walker) => walker.key)).toEqual(
      away.map((_, index) => `t-back${index}`),
    );
  });

  test("a host's section lists its own day and resumes only its away agents, when World allows", async () => {
    const { spyOn } = await import("bun:test");
    const { worldRuntimeStore } = await import("../runtimeStore");
    type Section = import("../../../../shared/townSections").TownSection;
    const section = (
      host: string,
      connection: string,
      actions: Section["actions"],
    ): Section => ({
      id: `apartments/${host}`,
      place: "apartments",
      host,
      label: host,
      this_computer: host === "local",
      colour: null,
      state: "live",
      reason: null,
      fix: null,
      as_of: NOW,
      count: counts.total,
      needs_you: 0,
      actions,
      connection_id: connection,
      generation: 1,
      connections: [connection],
    });
    const real = worldRuntimeStore.get();
    let published = real;
    const get = spyOn(worldRuntimeStore, "get").mockImplementation(
      () => published,
    );
    const whole = counts;
    const publish = async (actions: Section["actions"]) => {
      published = {
        ...real,
        sections: [
          section("local", "fixture", actions),
          section("ssh:box", "box", ["resume"]),
        ],
      };
      counts = { ...whole, hosts: { local: whole, "ssh:box": whole } };
      await render();
      await settle();
    };
    try {
      await act(async () => controller.stepTo(1));
      await publish(["resume"]);
      const day = controls().find((c) => c.id.startsWith("day:"))!;
      const list = (day.card!.body as Element).props.children as Element;
      expect(list.props.connections).toEqual(["fixture"]);
      const children = () =>
        ((place().slot as Element).props.children as (Element | null)[])
          .filter(Boolean)
          .filter((child) => child!.props && "onStarted" in child!.props);
      expect(children().map((child) => child!.props.connections)).toEqual([
        ["fixture"],
      ]);
      // World publishes no resume for this host's section: no Resume agents.
      await publish([]);
      expect(children()).toEqual([]);
    } finally {
      get.mockRestore();
      counts = whole;
      await render();
      await settle();
    }
  });

  test("while World's first census reads, the board says so and an empty lobby is not called empty", async () => {
    /** A card's body as the page shows it. */
    const shown = async (control: TownInPlaceControl | undefined) => {
      const host = document.createElement("div");
      const body = createRoot(host);
      await act(async () => body.render(control!.card!.body as Element));
      const text = host.textContent ?? "";
      await act(async () => body.unmount());
      return text;
    };
    const board = () => controls().find((control) => control.id === "board");
    await act(async () => controller.stepTo(1));
    await settle();
    expect(await shown(board())).not.toContain("Still reading");
    expect(await shown(board())).toMatch(/today \d+ · yesterday \d+/);
    counts = { ...counts, reading: true };
    await render();
    await settle();
    expect(await shown(board())).toContain("Still reading past agents");
    // Each block is still a way in, but shows no number that keeps climbing.
    expect(await shown(board())).not.toMatch(/\d/);
    // Nothing read yet: it says it is reading, not that no one lives here.
    counts = {
      total: 0,
      today: 0,
      yesterday: 0,
      away: 0,
      harnesses: [],
      reading: true,
    };
    setApartmentsClient(
      fixtureApartmentsClient(NOW, [], [], { residents: [] }),
    );
    await render();
    await settle();
    const ids = controls().map((control) => control.id);
    expect(ids).not.toContain("empty");
    expect(ids).toContain("reading");
    // The census finished with no one found: now it is empty.
    counts = { total: 0, today: 0, yesterday: 0, away: 0, harnesses: [] };
    await render();
    await settle();
    expect(controls().map((control) => control.id)).toContain("empty");
  });

  test("teardown", async () => {
    await act(async () => root.unmount());
  });
}
