import { expect, test } from "bun:test";
import { parseApartmentPageQuery } from "../../../shared/apartmentPages";
import { memoryApartmentsPort } from "../storage/testing/apartments";
import { createApartmentsService } from "../features/apartments/service";

const NOW = 1_800_000_000_000;
const SESSION = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

/**
 * A core agent's rows carry no session; the service asks the session Chat
 * knows (a process record, a linked Codex session) while the agent lives.
 */
test("a core agent's session Chat knows is the one its resident keeps", async () => {
  const asked: string[] = [];
  const lease = {};
  const none = {
    has: () => false,
    list: () => [],
    readyRuntimeLease: () => null,
  };
  const service = createApartmentsService({
    port: memoryApartmentsPort([], () => NOW),
    now: () => NOW,
    tui: () => none,
    core: () => ({
      manager: {
        has: (id) => id === "core",
        list: () => [{ id: "core", label: "core host" }],
        readyRuntimeLease: () => lease,
      },
      hostRuntime: () => ({
        agentSessionFiles: {} as never,
        agentSessions: () => ({
          knownSession: async (address, agent) => {
            asked.push(`${address}:${agent}`);
            return { id: SESSION, holder: "1:70" };
          },
        }),
      }),
    }),
    publish: () => {},
    log: () => {},
  });
  const pane = { pane_id: "t1", terminal_id: "t1", agent: "claude" };
  service.fresh(() => {})("core", 1, [pane], NOW - 1000, [], {});
  service.complete(() => {})("core", 1, [], 0);
  await service.apartments.settled();
  expect(asked).toEqual(["t1:claude"]);
  expect(service.apartments.list().residents[0]).toMatchObject({
    runtime: "herdr-core",
    connection_label: "core host",
    session_id: SESSION,
  });
});

/**
 * A live agent's look, the way Town draws it: the avatar chosen for its pane,
 * else its profile's look; and its table's colour, else its room's.
 */
test("a resident keeps its avatar, its profile and its table's colour", async () => {
  const { STARTER_PROFILES } = await import("../../../shared/agentProfile");
  const { appearanceKey } = await import("../../../shared/appearance");
  const { defaultRoomColorFor } = await import("../../../shared/terminalColor");
  const look = (id: string) =>
    STARTER_PROFILES.find((profile) => profile.id === id)!.look;
  const target = {
    connection_id: "local",
    kind: "pane" as const,
    native_id: "p1",
  };
  const service = createApartmentsService({
    port: memoryApartmentsPort([], () => NOW),
    now: () => NOW,
    tui: () => ({
      has: (id) => id === "local",
      list: () => [{ id: "local", label: "This computer" }],
      readyRuntimeLease: () => null,
    }),
    core: () => null,
    board: () => ({
      get: () => ({
        appearance: {
          [appearanceKey(target)]: {
            ...target,
            witness: ["t1"],
            avatar: "designer",
          },
        },
        layout: { colors: { "local:tab1": "pink" } },
      }),
    }),
    profiles: () => ({
      get: () => ({ profiles: STARTER_PROFILES, assignments: [] }),
    }),
    publish: () => {},
    log: () => {},
  });
  const launched = (pane: string, terminal: string, tab: string) => ({
    pane_id: pane,
    terminal_id: terminal,
    workspace_id: "w1",
    tab_id: tab,
    agent: "claude",
    tokens: {
      world_terminal: terminal,
      world_profile: "builder",
      world_profile_name: "Builder",
    },
  });
  const panes = [
    // An avatar chosen for it, on a table with its own colour.
    launched("p1", "t1", "tab1"),
    // Its profile's look, on its room's default colour.
    launched("p2", "t2", "tab2"),
    // Started by hand: neither (Town draws it from its key).
    {
      pane_id: "p3",
      terminal_id: "t3",
      workspace_id: "w1",
      tab_id: "tab3",
      agent: "codex",
    },
  ];
  const topology = { workspaces: [{ workspace_id: "w1", label: "alpha" }] };
  service.fresh(() => {})("local", 1, panes, NOW - 1000, [], topology);
  service.complete(() => {})("local", 1, [], 0);
  await service.apartments.settled();
  const kept = Object.fromEntries(
    service.apartments
      .list()
      .residents.map((resident) => [resident.terminal_id, resident.appearance]),
  );
  expect(kept).toEqual({
    t1: { profile_id: "builder", look: look("designer"), color: "pink" },
    t2: {
      profile_id: "builder",
      look: look("builder"),
      color: defaultRoomColorFor("local:w1"),
    },
    t3: {
      profile_id: null,
      look: null,
      color: defaultRoomColorFor("local:w1"),
    },
  });
});

/**
 * A spawned agent on a table without its own colour shows its parent's
 * table colour in Town (withInheritedColors); its resident keeps that one,
 * not its room's, whether the parent is named by its token or a saved claim.
 */
test("a spawned resident keeps the colour it inherited from its parent", async () => {
  const room = (terminal: string, tab: string, tokens?: object) => ({
    pane_id: `p-${terminal}`,
    terminal_id: terminal,
    workspace_id: "w1",
    tab_id: tab,
    agent: "claude",
    ...(tokens ? { tokens } : {}),
  });
  const service = createApartmentsService({
    port: memoryApartmentsPort([], () => NOW),
    now: () => NOW,
    tui: () => ({
      has: (id) => id === "local",
      list: () => [{ id: "local", label: "This computer" }],
      readyRuntimeLease: () => null,
    }),
    core: () => null,
    board: () => ({
      get: () => ({
        layout: { colors: { "local:w1": "pink", "local:tab1": "teal" } },
        relations: {
          spawns: [
            {
              child: { connection_id: "local", terminal_id: "t3" },
              parent: { connection_id: "local", terminal_id: "t1" },
              source: "test",
              generation: 1,
              observed_at: NOW - 5000,
            },
          ],
          groups: [],
        },
      }),
    }),
    publish: () => {},
    log: () => {},
  });
  const panes = [
    room("t1", "tab1"),
    // Named by its spawn token.
    room("t2", "tab2", { spawned_by_terminal: "t1" }),
    // Named by Board's saved claim only.
    room("t3", "tab3"),
    // Not spawned: its room's colour.
    room("t4", "tab4"),
  ];
  const topology = { workspaces: [{ workspace_id: "w1", label: "alpha" }] };
  service.fresh(() => {})("local", 1, panes, NOW - 1000, [], topology);
  service.complete(() => {})("local", 1, [], 0);
  await service.apartments.settled();
  const colors = Object.fromEntries(
    service.apartments
      .list()
      .residents.map((resident) => [
        resident.terminal_id,
        resident.appearance?.color,
      ]),
  );
  expect(colors).toEqual({ t1: "teal", t2: "teal", t3: "teal", t4: "pink" });
});

/**
 * The look the Apartments window shows is World's (residentShownLook): the
 * kept one, else the nearest from the profiles it has now.
 */
test("World lists each resident with the look it shows", async () => {
  const { STARTER_PROFILES } = await import("../../../shared/agentProfile");
  const reviewer = STARTER_PROFILES.find((item) => item.harness === "codex")!;
  const builder = STARTER_PROFILES.find((item) => item.harness === "claude")!;
  const resident = (
    id: string,
    harness: string,
    appearance: import("../../../shared/apartments").ApartmentAppearance | null,
  ): import("../../../shared/apartments").ApartmentResident => ({
    id,
    name: id,
    harness,
    cwd: null,
    room: null,
    tab: null,
    connection_id: "local",
    connection_label: "This computer",
    runtime: "herdr",
    terminal_id: `t-${id}`,
    first_seen_at: NOW - 2000,
    moved_out_at: NOW - 1000,
    move_out: "ended",
    summary: null,
    last_report: null,
    links: [],
    session_id: null,
    appearance,
  });
  const none = {
    has: () => false,
    list: () => [],
    readyRuntimeLease: () => null,
  };
  const service = createApartmentsService({
    port: memoryApartmentsPort(
      [
        resident("kept", "claude", {
          profile_id: null,
          look: builder.look,
          color: null,
        }),
        resident("old", "codex", null),
      ],
      () => NOW,
    ),
    now: () => NOW,
    tui: () => none,
    core: () => null,
    profiles: () => ({
      get: () => ({ profiles: STARTER_PROFILES, assignments: [] }),
    }),
    publish: () => {},
    log: () => {},
  });
  const shown = Object.fromEntries(
    service.apartments
      .list()
      .residents.map((item) => [item.name, item.shown_look]),
  );
  expect(shown).toEqual({
    kept: { look: builder.look, source: "own" },
    old: { look: reviewer.look, source: "harness", profile: reviewer.name },
  });
});

/**
 * Apartments' blocks (town-apartments-blocks D8): `world.snapshot` carries
 * counts by harness, counted again only when the list or the service's day
 * changes; a query returns the floors World picked.
 */
test("World counts residents by harness and answers a block query", async () => {
  const { apartmentDay } = await import("../../../shared/apartments");
  let now = new Date(2026, 10, 27, 12).getTime();
  const at = (back: number, hour = 10) =>
    new Date(2026, 10, 27 - back, hour).getTime();
  const resident = (
    id: string,
    harness: string | null,
    movedOut: number,
    connection = "local",
  ): import("../../../shared/apartments").ApartmentResident => ({
    id,
    name: id,
    harness,
    cwd: null,
    room: null,
    tab: null,
    connection_id: connection,
    connection_label: "This computer",
    runtime: "herdr",
    terminal_id: `t-${id}`,
    first_seen_at: movedOut - 1000,
    moved_out_at: movedOut,
    move_out: "ended",
    summary: null,
    last_report: null,
    links: [],
    session_id: null,
    appearance: null,
  });
  const none = {
    has: () => false,
    list: () => [],
    readyRuntimeLease: () => null,
  };
  const service = createApartmentsService({
    port: memoryApartmentsPort(
      [
        resident("c1", "claude", at(0, 9)),
        resident("c2", "claude", at(0, 11)),
        resident("c3", "claude", at(1)),
        resident("x1", "codex", at(1)),
        resident("p1", "pi", at(9), "box"),
        resident("o1", null, at(0)),
      ],
      () => now,
    ),
    now: () => now,
    tui: () => none,
    core: () => null,
    publish: () => {},
    log: () => {},
  });
  // The store issues its own resident IDs: look them up by name.
  const idOf = (name: string) =>
    service.apartments.list().residents.find((item) => item.name === name)!.id;
  const counts = service.counts();
  expect(counts).toEqual({
    total: 6,
    today: 3,
    yesterday: 2,
    away: 0,
    harnesses: [
      { harness: "claude", total: 3, today: 2, yesterday: 1 },
      { harness: "codex", total: 1, today: 0, yesterday: 1 },
      { harness: "pi", total: 1, today: 0, yesterday: 0 },
      { harness: null, total: 1, today: 1, yesterday: 0 },
    ],
  });
  // Unchanged list, same day: the same counts, not counted again.
  expect(service.counts()).toBe(counts);
  // A new day moves today's residents to yesterday.
  now = new Date(2026, 10, 28, 8).getTime();
  expect(service.counts()).toMatchObject({ today: 0, yesterday: 3 });
  // A changed list is counted again.
  await service.apartments.evict([idOf("c1")]);
  expect(service.counts()).toMatchObject({ total: 5, yesterday: 2 });

  const lobby = service.blocks({ flats: 1 });
  expect(lobby.revision).toBe(service.apartments.list().revision);
  expect(lobby.today).toBe("2026-11-28");
  expect(
    lobby.blocks.map((block) => [
      block.harness,
      block.floors.map((floor) => floor.residents.map((item) => item.name)),
    ]),
  ).toEqual([
    // Each block's newest days with residents, newest first (owner try
    // 6, item 9), never an empty calendar day.
    ["claude", [["c2"], ["c3"]]],
    ["codex", [["x1"]]],
    ["pi", [["p1"]]],
    [null, [["o1"]]],
  ]);
  const claude = service.blocks({
    harness: "claude",
    resident: idOf("c3"),
    flats: 3,
  });
  expect(claude.day).toEqual({
    day: apartmentDay(at(1)),
    count: 1,
    residents: [expect.objectContaining({ name: "c3" })],
  });
  expect(claude.directory?.pages).toEqual([
    {
      from: apartmentDay(at(1)),
      to: apartmentDay(at(0)),
      days: 2,
      residents: 2,
    },
  ]);

  // Each host's section (towns-per-host 3.3): the residents found through
  // its connections, its blocks and its floors only.
  const hosts = [
    { key: "local", connections: ["local"] },
    { key: "ssh:box", connections: ["box"] },
  ];
  const perHost = service.hostCounts(hosts)!;
  expect(perHost.at).toBe(now);
  expect(perHost.counts.local).toMatchObject({ total: 4 });
  expect(perHost.counts["ssh:box"]).toEqual({
    total: 1,
    today: 0,
    yesterday: 0,
    away: 0,
    harnesses: [{ harness: "pi", total: 1, today: 0, yesterday: 0 }],
  });
  // Its residents' names, newest first, for search.
  expect(perHost.names?.["ssh:box"]).toEqual(["p1"]);
  expect(perHost.names?.local).toHaveLength(4);
  // Unchanged: not counted again.
  expect(service.hostCounts(hosts)).toEqual(perHost);
  expect(service.hostCounts(hosts)!.counts).toBe(perHost.counts);
  expect(
    service
      .blocks({ flats: 1, connections: ["box"] })
      .blocks.map((block) => block.harness),
  ).toEqual(["pi"]);
  // A section's day list and pages hold its own residents only.
  expect(
    service.blocks({
      harness: "claude",
      day: apartmentDay(at(0)),
      flats: 1,
      connections: ["box"],
    }).day?.count ?? 0,
  ).toBe(0);
  expect(
    service.blocks({
      harness: "claude",
      day: apartmentDay(at(0)),
      flats: 1,
      connections: ["local"],
    }).day?.count,
  ).toBe(1);
  const boxPage = service.page(
    parseApartmentPageQuery({ connections: ["box"] }) ?? {},
  );
  expect(boxPage.residents.map((r) => r.name)).toEqual(["p1"]);
  expect(boxPage.found).toBe(1);
  expect(service.page({}).found).toBe(5);
});

test("pages hold at most 200 residents and 256 KiB, and answer a search, a card and the sign's arrivals (#1740)", async () => {
  const { APARTMENT_PAGE_BYTES } = await import(
    "../../../shared/apartmentBlocks"
  );
  const none = {
    has: () => false,
    list: () => [],
    readyRuntimeLease: () => null,
  };
  const resident = (
    n: number,
    summary: string | null = null,
  ): import("../../../shared/apartments").ApartmentResident => ({
    id: `r${n}`,
    name: n % 2 ? `odd-${n}` : `even-${n}`,
    harness: "claude",
    cwd: null,
    room: null,
    tab: null,
    connection_id: "local",
    connection_label: "This computer",
    runtime: "herdr",
    terminal_id: `t-${n}`,
    first_seen_at: NOW - 10_000 + n,
    moved_out_at: NOW - 5_000 + n,
    move_out: "ended",
    summary,
    last_report: null,
    links: [],
    session_id: null,
    appearance: null,
  });
  const service = createApartmentsService({
    port: memoryApartmentsPort(
      Array.from({ length: 501 }, (_, n) => resident(n)),
      () => NOW,
    ),
    now: () => NOW,
    tui: () => none,
    core: () => null,
    publish: () => {},
    log: () => {},
  });
  const first = service.page({});
  expect(first).toMatchObject({ total: 501, found: 501, offset: 0 });
  expect(first.residents).toHaveLength(200);
  // Newest first, and the next page continues where this one stopped.
  expect(first.residents[0]?.name).toBe("even-500");
  const last = service.page({ offset: 400 });
  expect(last.residents.map((item) => item.name).slice(-1)).toEqual(["even-0"]);
  expect(last.residents).toHaveLength(101);
  // A search counts every match and shows the newest.
  const odd = service.page({ text: "ODD" });
  expect(odd).toMatchObject({ found: 250, total: 501 });
  expect(odd.residents[0]?.name).toBe("odd-499");
  // A card's resident, and the terminals the sign saw walk in.
  const id = first.residents[3]!.id;
  expect(
    service.page({ ids: [id, "gone"] }).residents.map((r) => r.id),
  ).toEqual([id]);
  expect(
    service.page({
      terminals: [
        { connection_id: "local", terminal_id: "t-7" },
        { connection_id: "local", terminal_id: "t-9999" },
      ],
    }).listed,
  ).toEqual([{ connection_id: "local", terminal_id: "t-7" }]);
  // The same revision reads the list once: one page source per revision.
  expect(service.page({}).residents[0]).toBe(first.residents[0]);

  // Long records end a page before its JSON passes the byte bound.
  const long = createApartmentsService({
    port: memoryApartmentsPort(
      Array.from({ length: 200 }, (_, n) => resident(n, "x".repeat(1900))),
      () => NOW,
    ),
    now: () => NOW,
    tui: () => none,
    core: () => null,
    publish: () => {},
    log: () => {},
  });
  const bounded = long.page({});
  expect(bounded.residents.length).toBeLessThan(200);
  expect(JSON.stringify(bounded).length).toBeLessThan(
    APARTMENT_PAGE_BYTES + 4096,
  );
  expect(
    long.page({ offset: bounded.residents.length }).residents[0]?.id,
  ).not.toBe(bounded.residents.at(-1)?.id);
});

test("away agents, floors and a day's list are bounded pages; host and profile changes reach shown pages (#1740)", async () => {
  const { APARTMENT_PAGE_BYTES } = await import(
    "../../../shared/apartmentBlocks"
  );
  const session = (n: number) =>
    `0a1b2c3d-4e5f-4a6b-8c7d-${String(n).padStart(12, "0")}`;
  const resident = (
    n: number,
    long: string | null,
  ): import("../../../shared/apartments").ApartmentResident => ({
    id: `r${n}`,
    name: `agent-${n}`,
    harness: "claude",
    cwd: null,
    room: null,
    tab: null,
    connection_id: "local",
    connection_label: "local",
    runtime: "herdr",
    terminal_id: `t-${n}`,
    first_seen_at: NOW - 10_000 + n,
    moved_out_at: NOW - 5_000 + n,
    move_out: "ended",
    summary: long,
    last_report: long,
    links: [],
    session_id: session(n),
    appearance: null,
  });
  // 400 residents of today with long summaries and reports, each one the
  // conversation of an away World agent.
  const long = "x".repeat(8000);
  const port = memoryApartmentsPort(
    Array.from({ length: 400 }, (_, n) => resident(n, long)),
    () => NOW,
  );
  let label = "Original host";
  // The profile port gives a new copy on every read.
  let profiles = [{ id: "builder", harness: "claude" }];
  const revisions: number[] = [];
  const service = createApartmentsService({
    port,
    now: () => NOW,
    tui: () => ({
      has: (id: string) => id === "local",
      list: () => [{ id: "local", label }],
      readyRuntimeLease: () => null,
    }),
    core: () => null,
    profiles: () => ({
      get: () => structuredClone({ profiles, assignments: {} }) as never,
    }),
    agents: () =>
      Array.from({ length: 400 }, (_, n) => ({
        id: `agent-${n}`,
        seat: null,
        appearance: null,
        conversation: `claude/${session(n)}`,
        ended_at: null,
        harness: "claude",
        folder: null,
        name: null,
      })) as never,
    publish: (revision) => revisions.push(revision),
    log: () => {},
  });
  const size = (value: unknown) => JSON.stringify(value).length;
  // Away agents come page by page, never in one reply.
  expect(service.counts()?.away).toBe(400);
  const away = service.page({ away: true });
  expect(away.found).toBe(400);
  expect(away.residents.length).toBeLessThan(400);
  expect(size(away)).toBeLessThan(APARTMENT_PAGE_BYTES + 4096);
  const seen = new Set<string>();
  for (let offset = 0; offset < away.found; ) {
    const page = service.page({ away: true, offset });
    expect(page.residents.length).toBeGreaterThan(0);
    expect(size(page)).toBeLessThan(APARTMENT_PAGE_BYTES + 4096);
    for (const item of page.residents) seen.add(item.away_agent_id!);
    offset += page.residents.length;
  }
  expect(seen.size).toBe(400);
  // Another host's section has none of this host's away agents.
  expect(service.page({ away: true, connections: ["box"] }).found).toBe(0);
  expect(service.page({ away: true, connections: ["local"] }).found).toBe(400);
  // Floors and a day's list share one reply's bytes; counts stay whole.
  const lobby = service.blocks({ flats: 3 });
  expect(lobby).not.toHaveProperty("away");
  const day = service.blocks({
    harness: "claude",
    day: lobby.today,
    flats: 3,
  });
  expect(day.day?.count).toBe(400);
  expect(day.day!.residents.length).toBeLessThan(200);
  expect(size(day)).toBeLessThan(APARTMENT_PAGE_BYTES + 4096);

  // A write keeps every unchanged resident the same object, though the
  // profile port copies its document on each read.
  const before = service.page({});
  const revision = before.revision;
  // The oldest resident: not on the newest page.
  const oldest = service.page({ offset: 399 }).residents[0]!.id;
  await service.apartments.evict([oldest]);
  const after = service.page({});
  expect(after.revision).toBeGreaterThan(revision);
  expect(after.total).toBe(399);
  expect(after.residents.length).toBe(before.residents.length);
  for (const [at, item] of after.residents.entries())
    expect(item).toBe(before.residents[at]!);

  // A renamed host moves the revision: shown pages ask again and see it.
  const id = after.residents[5]!.id;
  const shown = service.page({ ids: [id] });
  expect(shown.residents[0]?.connection_label).toBe("Original host");
  label = "Renamed host";
  service.counts();
  expect(revisions.at(-1)).toBeGreaterThan(shown.revision);
  const renamed = service.page({ ids: [id] });
  expect(renamed.revision).toBe(revisions.at(-1)!);
  expect(renamed.residents[0]?.connection_label).toBe("Renamed host");
  // So does a changed profile; an unchanged one moves nothing.
  const quiet = revisions.length;
  service.counts();
  service.page({});
  expect(revisions).toHaveLength(quiet);
  profiles = [{ id: "builder", harness: "codex" }];
  service.page({ ids: [id] });
  expect(revisions.length).toBe(quiet + 1);
  expect(revision).toBeLessThan(revisions.at(-1)!);
});

test("without World storage there are no counts to publish", () => {
  const none = {
    has: () => false,
    list: () => [],
    readyRuntimeLease: () => null,
  };
  const service = createApartmentsService({
    port: undefined,
    now: () => NOW,
    tui: () => none,
    core: () => null,
    publish: () => {},
    log: () => {},
  });
  expect(service.counts()).toBeNull();
});

test("World's counts say a first census longer than one pass is still reading", async () => {
  const { CENSUS_READS_PER_PASS } = await import("../world/apartment-census");
  let now = NOW;
  const published: number[] = [];
  // More synthetic transcripts than one pass reads; none is a conversation.
  const files = Array.from({ length: CENSUS_READS_PER_PASS + 1 }, (_, n) => ({
    harness: "claude" as const,
    path: `/home/example/.claude/projects/long/${n}.jsonl`,
    mtimeMs: NOW - 24 * 3600_000 - n,
    size: 10,
  }));
  const lease = {
    runtime: {
      agentSessionFiles: {
        listCensusFiles: async () => files,
        readPrefixes: async (paths: readonly string[]) =>
          new Map(paths.map((path) => [path, new Uint8Array()])),
      } as never,
    },
  };
  const service = createApartmentsService({
    port: memoryApartmentsPort([], () => now),
    now: () => now,
    tui: () => ({
      has: (id) => id === "local",
      list: () => [{ id: "local", label: "This computer" }],
      readyRuntimeLease: () => lease,
    }),
    core: () => null,
    publish: (revision) => published.push(revision),
    log: () => {},
  });
  expect(service.counts()).not.toHaveProperty("reading");
  service.fresh(() => {})("local", 1, [], NOW, [], {});
  await service.census?.settled();
  // Published as reading, so views say so instead of a climbing count.
  expect(service.counts()).toMatchObject({ total: 0, reading: true });
  expect(published).toHaveLength(1);
  now += 60_000;
  service.fresh(() => {})("local", 1, [], now, [], {});
  await service.census?.settled();
  expect(service.counts()).not.toHaveProperty("reading");
  expect(published).toHaveLength(2);
  await service.stop();
});
