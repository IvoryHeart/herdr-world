import { describe, expect, test } from "bun:test";
import {
  APARTMENT_DAYS_PER_PAGE,
  APARTMENT_PAGE_BYTES,
  apartmentBlockName,
  apartmentBlockOrder,
  apartmentBlocks,
  apartmentCounts,
  apartmentDays,
  parseApartmentBlocksQuery,
  parseWorldApartmentCounts,
} from "./apartmentBlocks";
import { type ApartmentResident, apartmentDay } from "./apartments";

/** Local noon on 2026-11-27: the service's today. */
const NOW = new Date(2026, 10, 27, 12, 0, 0).getTime();
const HOUR = 60 * 60 * 1000;
/** A moment `back` days before NOW, at local 10:00 plus `minute`. */
const on = (back: number, minute = 0) =>
  new Date(2026, 10, 27 - back, 10, minute).getTime();

let next = 0;
const resident = (
  harness: string | null,
  at: number,
  extra: Partial<ApartmentResident> = {},
): ApartmentResident => {
  next += 1;
  return {
    id: `r${String(next).padStart(4, "0")}`,
    name: `agent-${next}`,
    harness,
    cwd: "/srv/example/project",
    room: "project",
    tab: null,
    connection_id: "fixture",
    connection_label: "Fixture host",
    runtime: "herdr",
    terminal_id: `t${next}`,
    first_seen_at: at - HOUR,
    moved_out_at: at,
    move_out: "ended",
    summary: null,
    last_report: null,
    links: [],
    session_id: `0f0e0d0c-0000-4000-8000-${String(next).padStart(12, "0")}`,
    appearance: null,
    ...extra,
  };
};
const many = (count: number, harness: string | null, back: number) =>
  Array.from({ length: count }, (_, index) =>
    resident(harness, on(back, index)),
  );

describe("apartment blocks", () => {
  test("names and orders blocks: Claude Code, Codex, Pi, Oh My Pi, others by name, Other", () => {
    const harnesses = [null, "zed", "omp", "aider", "pi", "codex", "claude"];
    expect(harnesses.sort(apartmentBlockOrder).map(apartmentBlockName)).toEqual(
      ["Claude Code", "Codex", "Pi", "Oh My Pi", "Aider", "Zed", "Other"],
    );
  });

  test("the service's today and yesterday are local calendar days", () => {
    expect(apartmentDays(NOW)).toEqual({
      today: "2026-11-27",
      yesterday: "2026-11-26",
    });
    // Just after local midnight still counts the new day.
    const early = new Date(2026, 11, 1, 0, 5).getTime();
    expect(apartmentDays(early)).toEqual({
      today: "2026-12-01",
      yesterday: "2026-11-30",
    });
  });

  test("counts residents by harness, today, yesterday and away agents", () => {
    const residents = [
      ...many(3, "codex", 0),
      ...many(2, "claude", 1),
      resident("claude", on(0)),
      resident("pi", on(5)),
      resident(null, on(1)),
      // Two residents of one away agent count once.
      resident("claude", on(2), { away_agent_id: "agent-a" }),
      resident("claude", on(3), { away_agent_id: "agent-a" }),
      resident("codex", on(4), { away_agent_id: "agent-b" }),
      // Pi has no resume command: World cannot bring it back.
      resident("pi", on(4), { away_agent_id: "agent-c", session_id: null }),
    ];
    const counts = apartmentCounts(residents, NOW);
    expect(counts).toEqual({
      total: 12,
      today: 4,
      yesterday: 3,
      away: 2,
      harnesses: [
        { harness: "claude", total: 5, today: 1, yesterday: 2 },
        { harness: "codex", total: 4, today: 3, yesterday: 0 },
        { harness: "pi", total: 2, today: 0, yesterday: 0 },
        { harness: null, total: 1, today: 0, yesterday: 1 },
      ],
    });
    expect(parseWorldApartmentCounts(counts)).toEqual(counts);
    expect(apartmentCounts([], NOW)).toEqual({
      total: 0,
      today: 0,
      yesterday: 0,
      away: 0,
      harnesses: [],
    });
  });

  test("parses published counts and drops malformed harnesses", () => {
    expect(parseWorldApartmentCounts(null)).toBeNull();
    expect(
      parseWorldApartmentCounts({ total: -1, today: 0, yesterday: 0, away: 0 }),
    ).toBeNull();
    expect(
      parseWorldApartmentCounts({
        total: 2,
        today: 1,
        yesterday: 1,
        away: 0,
        harnesses: [
          { harness: "claude", total: 1, today: 1, yesterday: 0 },
          { harness: "", total: 1, today: 0, yesterday: 1 },
          { harness: "codex", total: 1.5, today: 0, yesterday: 0 },
          "x",
        ],
      })?.harnesses,
    ).toEqual([{ harness: "claude", total: 1, today: 1, yesterday: 0 }]);
    // A first census still reading says so; anything else is not reading.
    const base = { total: 3, today: 0, yesterday: 0, away: 0, harnesses: [] };
    expect(parseWorldApartmentCounts({ ...base, reading: true })).toEqual({
      ...base,
      reading: true,
    });
    expect(
      parseWorldApartmentCounts({ ...base, reading: "yes" }),
    ).not.toHaveProperty("reading");
  });

  test("parses a query from untrusted params", () => {
    expect(parseApartmentBlocksQuery(undefined)).toBeNull();
    expect(parseApartmentBlocksQuery([])).toBeNull();
    expect(parseApartmentBlocksQuery({})).toEqual({ flats: 3 });
    expect(parseApartmentBlocksQuery({ flats: 9, page: 2 })).toEqual({
      flats: 3,
    });
    expect(
      parseApartmentBlocksQuery({
        harness: null,
        flats: 0,
        page: 99,
        day: "2026-11-01",
        resident: "r1",
      }),
    ).toEqual({
      harness: null,
      flats: 1,
      page: 99,
      day: "2026-11-01",
      resident: "r1",
    });
    expect(
      parseApartmentBlocksQuery({
        harness: "codex",
        flats: 2,
        page: -1,
        day: "yesterday",
      }),
    ).toEqual({ harness: "codex", flats: 2 });
  });

  test("the lobby shows every block's two newest days with residents, newest first, newest flats first, with how many more (owner try 6, item 9)", () => {
    const today = many(28, "claude", 0);
    const residents = [
      ...today,
      ...many(3, "claude", 1),
      ...many(2, "codex", 0),
      ...many(1, "codex", 3),
      ...many(2, "omp", 1),
      ...many(1, "pi", 0),
    ];
    const result = apartmentBlocks(residents, { flats: 3 }, NOW, 7);
    expect(result.revision).toBe(7);
    expect(result.today).toBe("2026-11-27");
    expect(result.yesterday).toBe("2026-11-26");
    expect(result.directory).toBeUndefined();
    expect(
      result.blocks.map((block) => [
        block.harness,
        block.count,
        block.floors.map((floor) => [
          floor.day,
          floor.count,
          floor.residents.length,
        ]),
      ]),
    ).toEqual([
      [
        "claude",
        31,
        [
          ["2026-11-27", 28, 3],
          ["2026-11-26", 3, 3],
        ],
      ],
      // No one moved in yesterday: its floors are today and three days
      // ago, each named by its real day.
      [
        "codex",
        3,
        [
          ["2026-11-27", 2, 2],
          ["2026-11-24", 1, 1],
        ],
      ],
      // One day with residents: one floor, never an empty day.
      ["pi", 1, [["2026-11-27", 1, 1]]],
      ["omp", 2, [["2026-11-26", 2, 2]]],
    ]);
    // Today's floor holds its newest three: "+25 more".
    expect(result.blocks[0]!.floors[0]!.residents.map((r) => r.id)).toEqual(
      today
        .slice(-3)
        .reverse()
        .map((r) => r.id),
    );
    expect(
      apartmentBlocks(residents, { flats: 1 }, NOW, 7).blocks[0]!.floors[0]!
        .residents,
    ).toHaveLength(1);
  });

  test("a block's directory pages its days, six per page, newest first, back to its oldest day (owner try 6, item 9)", () => {
    // 130 days of one resident each: 22 pages, the last holding four.
    const residents = Array.from({ length: 130 }, (_, back) =>
      resident("claude", on(back)),
    );
    const first = apartmentBlocks(
      residents,
      { harness: "claude", flats: 3 },
      NOW,
      1,
    );
    expect(first.directory?.page).toBe(0);
    expect(first.directory?.pages).toHaveLength(22);
    expect(first.directory?.pages[0]).toEqual({
      from: apartmentDay(on(5)),
      to: apartmentDay(on(0)),
      days: APARTMENT_DAYS_PER_PAGE,
      residents: 6,
    });
    expect(first.directory?.pages.at(-1)).toEqual({
      from: apartmentDay(on(129)),
      to: apartmentDay(on(126)),
      days: 4,
      residents: 4,
    });
    expect(first.blocks[0]!.floors.map((floor) => floor.day)).toEqual(
      [0, 1, 2, 3, 4, 5].map((back) => apartmentDay(on(back))),
    );
    const second = apartmentBlocks(
      residents,
      { harness: "claude", page: 1, flats: 3 },
      NOW,
      1,
    );
    expect(second.directory?.page).toBe(1);
    expect(second.blocks[0]!.floors.map((floor) => floor.day)).toEqual(
      [6, 7, 8, 9, 10, 11].map((back) => apartmentDay(on(back))),
    );
    // The oldest page holds the oldest day; a page past it shows the last.
    const last = apartmentBlocks(
      residents,
      { harness: "claude", page: 99, flats: 3 },
      NOW,
      1,
    );
    expect(last.directory?.page).toBe(21);
    expect(last.blocks[0]!.floors.map((floor) => floor.day)).toEqual(
      [126, 127, 128, 129].map((back) => apartmentDay(on(back))),
    );
  });

  test("a resident's query opens the page and full list of its day", () => {
    const residents = [
      ...Array.from({ length: 14 }, (_, back) => resident("codex", on(back))),
      ...many(4, "codex", 8),
      ...many(2, "claude", 8),
    ];
    const wanted = residents[16]!;
    const result = apartmentBlocks(
      residents,
      { harness: "codex", resident: wanted.id, flats: 1 },
      NOW,
      1,
    );
    expect(result.directory?.page).toBe(1);
    expect(result.day?.day).toBe(apartmentDay(on(8)));
    expect(result.day?.count).toBe(5);
    expect(result.day?.residents.map((r) => r.harness)).toEqual(
      Array(5).fill("codex"),
    );
    expect(result.day?.residents.map((r) => r.id)).toContain(wanted.id);
    // Another block's resident is not found in this one.
    const other = apartmentBlocks(
      residents,
      { harness: "codex", resident: residents[19]!.id, flats: 1 },
      NOW,
      1,
    );
    expect(other.directory?.page).toBe(0);
    expect(other.day).toBeUndefined();
    // A day query lists that day without moving an asked page.
    const day = apartmentBlocks(
      residents,
      { harness: "codex", day: apartmentDay(on(8)), page: 0, flats: 1 },
      NOW,
      1,
    );
    expect(day.directory?.page).toBe(0);
    expect(day.day?.count).toBe(5);
  });

  test("the Other block holds residents with no harness", () => {
    const residents = [...many(2, null, 0), ...many(1, "claude", 0)];
    const result = apartmentBlocks(
      residents,
      { harness: null, flats: 3 },
      NOW,
      1,
    );
    expect(result.blocks).toEqual([
      expect.objectContaining({ harness: null, count: 2 }),
    ]);
  });

  test("floors and a day's list stop within one reply's bytes; counts stay whole (#1740)", () => {
    // A day of 200 residents with long summaries and reports.
    const long = "x".repeat(10_000);
    const residents = Array.from({ length: 200 }, (_, at) =>
      resident("claude", on(0, at % 50), { summary: long, last_report: long }),
    );
    const size = (value: unknown) => JSON.stringify(value).length;
    const day = apartmentBlocks(
      residents,
      { harness: "claude", day: "2026-11-27", flats: 3 },
      NOW,
      1,
    );
    expect(day.day?.count).toBe(200);
    expect(day.day!.residents.length).toBeLessThan(200);
    expect(size(day)).toBeLessThan(APARTMENT_PAGE_BYTES + 4096);
    // The floors come first: each still shows its first flat.
    expect(day.blocks[0]!.floors[0]!.residents.length).toBeGreaterThan(0);
    const lobby = apartmentBlocks(residents, { flats: 3 }, NOW, 1);
    expect(lobby.blocks[0]).toMatchObject({ harness: "claude", count: 200 });
    expect(lobby).not.toHaveProperty("away");
    // Short records fit whole.
    const short = many(30, "claude", 0);
    const all = apartmentBlocks(
      short,
      { harness: "claude", day: "2026-11-27", flats: 3 },
      NOW,
      1,
    );
    expect(all.day!.residents).toHaveLength(30);
  });
});
