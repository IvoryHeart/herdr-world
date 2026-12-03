import { expect, test } from "bun:test";
import type {
  MemoryAgent,
  MemoryCatalog,
  MemoryEntry,
  MemoryFix,
  MemorySource,
} from "../../../../shared/memory";
import { TOWN_TILE } from "./townLayout";
import { TOWN_LIBRARY_WIDTH } from "./townLibraryLot";
import {
  LIBRARY_TABLE_SEATS,
  libraryActivity,
  libraryBookBoxes,
  libraryBookSlots,
  libraryCardAgent,
  libraryCaseEntries,
  libraryFloor,
  libraryFloorChoices,
  libraryFloorLayout,
  libraryFloorOf,
  libraryRoom,
  libraryRoomLayout,
  librarySeats,
  libraryShape,
  librarySourceName,
  libraryWall,
} from "./townLibraryInside";

// Synthetic catalogs: what the service derived goes in; nothing here is
// counted by the view beyond the lists the service gave.

const source = (
  id: string,
  scope: MemorySource["scope"],
  extra: Partial<MemorySource> = {},
): MemorySource => ({
  id,
  harnesses: ["claude"],
  kind: "memory",
  scope,
  path: `/synthetic/${id}`,
  shape: "directory",
  load: "on-demand",
  description: "",
  details: {},
  project_ids: [],
  agent_ids: [],
  state: "available",
  ...extra,
});

const entry = (
  source_id: string,
  path: string,
  modified_at = 0,
): MemoryEntry => ({
  id: `${source_id}/${path}`,
  source_id,
  path,
  size: 1,
  modified_at,
  age_ms: 0,
  stale: false,
  state: "available",
  load: "on-demand",
  harness_loads: {},
});

const agent = (
  id: string,
  project_id: string,
  harness: string | null = "claude",
): MemoryAgent => ({ id, project_id, harness, path: `/synthetic/${id}` });

function catalog(parts: {
  agents?: MemoryAgent[];
  sources?: MemorySource[];
  entries?: MemoryEntry[];
  projects?: string[];
  fixes?: MemoryFix[];
}): MemoryCatalog {
  const agents = parts.agents ?? [];
  return {
    connection_id: "c1",
    runtime_generation: 1,
    observed_at: 0,
    projects: (parts.projects ?? []).map((id) => ({
      id,
      label: `Project ${id}`,
    })),
    agents,
    sources: parts.sources ?? [],
    entries: parts.entries ?? [],
    unsupported: [],
    readers: agents
      .filter((one) => one.harness === "claude")
      .map((one) => ({
        agent_id: one.id,
        harness: "claude",
        counts: { instructions: 0, rules: 0, memory: 0 },
        files: [],
        missing_source_ids: [],
      })),
    past_readers: [],
    fixes: parts.fixes ?? [],
    warnings: [],
    truncated: false,
  } as unknown as MemoryCatalog;
}

test("agents sit by their project's latest activity, newest first, and only readers sit", () => {
  const read = catalog({
    agents: [
      agent("a1", "p1"),
      agent("b1", "p2"),
      agent("a2", "p1"),
      agent("x", "p2", "no-memory-app"),
    ],
  });
  const seats = librarySeats(read, { a1: 1, a2: 5, b1: 3, x: 9 });
  expect(seats.map((seat) => seat.agent.id)).toEqual(["a2", "a1", "b1"]);
});

const harness = (id: string) => (id === "claude" ? "Claude" : id);

/** Six projects with sources and an agent each, and a user source. */
function busy() {
  const projects = ["p1", "p2", "p3", "p4", "p5", "p6"];
  return catalog({
    projects,
    agents: [
      ...projects.map((id) => agent(`a-${id}`, id)),
      agent("a2-p1", "p1"),
      agent("a3-p1", "p1"),
    ],
    sources: [
      source("u", "user"),
      ...projects.map((id) =>
        source(`s-${id}`, "project", { project_ids: [id] }),
      ),
    ],
    entries: [
      entry("u", "MEMORY.md"),
      entry("u", "b.md"),
      entry("s-p1", "x.md"),
    ],
  });
}

test("the reading room holds Yours, at most three projects then More, each with its table", () => {
  const read = busy();
  const activity = { "a-p1": 9, "a2-p1": 8, "a3-p1": 7, "a-p2": 5 };
  const room = libraryRoom(read, activity, {}, false);
  expect(room.map((one) => one.id)).toEqual([
    "yours",
    "project:p1",
    "project:p2",
    "project:p3",
    "more",
  ]);
  // At most two at a table; "+N more" stands for the rest.
  const p1 = room[1]!;
  expect(p1.seated.map((seat) => seat.agent.id)).toEqual(["a-p1", "a2-p1"]);
  expect(p1.seated).toHaveLength(LIBRARY_TABLE_SEATS);
  expect(p1.more).toBe(1);
  // More holds the rest and opens the first of them.
  expect(room[4]!.plaque.line).toBe("3 projects");
  expect(room[4]!.floor).toBe("project:p4");
  expect(room[4]!.seated.map((seat) => seat.agent.id)).toEqual([
    "a-p4",
    "a-p5",
  ]);
  expect(room[4]!.more).toBe(1);
  // A phone has room for two projects.
  expect(libraryRoom(read, activity, {}, true).map((one) => one.id)).toEqual([
    "yours",
    "project:p1",
    "project:p2",
    "more",
  ]);
});

test("a plaque says a name and one line, amber when something is to fix", () => {
  const read = catalog({
    projects: ["p1", "p2", "p3"],
    agents: [agent("a", "p1"), agent("b", "p2"), agent("c", "p3")],
    sources: [
      source("u", "user"),
      source("s1", "project", { project_ids: ["p1"], kind: "instructions" }),
      source("s2", "project", { project_ids: ["p2"], state: "missing" }),
      source("s3", "project", { project_ids: ["p3"] }),
    ],
    entries: [
      entry("u", "MEMORY.md"),
      entry("u", "b.md"),
      entry("s1", "AGENTS.md"),
      entry("s1", "CLAUDE.md"),
      entry("s3", "one.md"),
    ],
    fixes: [
      {
        kind: "no-instructions",
        project_id: "p2",
        source_id: "s2",
        entry_ids: [],
        agent_ids: ["b"],
        harness: null,
        reason: null,
      },
      {
        kind: "hidden",
        project_id: "p1",
        source_id: "s1",
        entry_ids: ["s1/AGENTS.md"],
        agent_ids: ["a"],
        harness: "claude",
        reason: "CLAUDE.md in the same folder wins",
      },
    ] as MemoryFix[],
  });
  const room = libraryRoom(read, { a: 3, b: 2, c: 1 }, {}, false);
  const plaques = Object.fromEntries(room.map((one) => [one.id, one.plaque]));
  expect(plaques.yours).toEqual({
    name: "Yours",
    line: "2 files · all projects",
    short: "2 files",
    warn: false,
  });
  expect(plaques["project:p1"]).toEqual({
    name: "Project p1",
    line: "2 files · 1 to fix",
    short: "1 to fix",
    warn: true,
  });
  expect(plaques["project:p2"]).toEqual({
    name: "Project p2",
    line: "No instructions",
    short: "No instr.",
    warn: true,
  });
  expect(plaques["project:p3"]).toEqual({
    name: "Project p3",
    line: "1 file",
    short: "1 file",
    warn: false,
  });
});

test("bookcases and floors take World's room names, the catalog's only for a project World no longer has", () => {
  const read = catalog({
    projects: ["p1", "p2"],
    agents: [agent("a", "p1"), agent("b", "p2")],
    sources: [
      source("s1", "project", { project_ids: ["p1"], agent_ids: ["a"] }),
      source("s2", "project", { project_ids: ["p2"], agent_ids: ["b"] }),
    ],
  });
  // World renamed p1's room after the catalog was read; p2 is gone from it.
  const rooms = { p1: "Renamed project" };
  const activity = { a: 2, b: 1 };
  expect(
    libraryRoom(read, activity, rooms, false).map((one) => one.plaque.name),
  ).toEqual(["Renamed project", "Project p2"]);
  expect(libraryFloorChoices(read, activity, rooms)).toEqual([
    { id: "project:p1", label: "Renamed project" },
    { id: "project:p2", label: "Project p2" },
  ]);
  expect(
    libraryFloor(read, activity, rooms, "project:p1", false, harness)!.label,
  ).toBe("Renamed project");
});

test("a project floor has a bookcase per source, missing ones too, and one table", () => {
  const agents = Array.from({ length: 8 }, (_, index) =>
    agent(`a${index}`, "p1"),
  );
  const read = catalog({
    projects: ["p1"],
    agents,
    sources: [
      source("i", "project", {
        project_ids: ["p1"],
        kind: "instructions",
        shape: "file",
        path: "/synthetic/p1/CLAUDE.md",
      }),
      source("local", "project", {
        project_ids: ["p1"],
        kind: "instructions",
        shape: "file",
        path: "/synthetic/p1/CLAUDE.local.md",
        state: "missing",
      }),
      source("r", "project", {
        project_ids: ["p1"],
        kind: "rules",
        path: "/synthetic/p1/.claude/rules",
      }),
      source("m", "project", {
        project_ids: ["p1"],
        path: "/synthetic/memory",
      }),
      source("sub", "agent", {
        project_ids: ["p1"],
        path: "/synthetic/p1/.claude/agents/reviewer",
      }),
    ],
    entries: [
      entry("i", "CLAUDE.md"),
      entry("r", "empty-rule.md"),
      entry("m", "a.md"),
      entry("m", "b.md"),
      entry("sub", "notes.md"),
    ],
    fixes: [
      {
        kind: "empty",
        project_id: "p1",
        source_id: "r",
        entry_ids: ["r/empty-rule.md"],
        agent_ids: ["a0"],
        harness: "claude",
        reason: null,
      },
    ] as MemoryFix[],
  });
  const floor = libraryFloor(read, {}, {}, "project:p1", false, harness)!;
  expect(floor.cases.map((one) => [one.plaque.name, one.plaque.line])).toEqual([
    ["CLAUDE.local.md", "No file yet"],
    ["CLAUDE.md", "Instructions · 1"],
    [".claude/rules", "Rules · 1 empty"],
    ["memory", "Memory · 2"],
    ["reviewer", "Subagent · 1"],
  ]);
  expect(floor.cases[2]!.plaque.warn).toBe(true);
  // Up to six at the table on a desktop, four on a phone.
  expect(floor.seated).toHaveLength(6);
  expect(floor.more).toBe(2);
  const phone = libraryFloor(read, {}, {}, "project:p1", true, harness)!;
  expect(phone.seated).toHaveLength(4);
  expect(phone.more).toBe(4);
  expect(libraryFloorOf(read, "p1")).toBe("project:p1");
  expect(libraryFloorOf(read, "elsewhere")).toBe("yours");
  expect(libraryFloor(read, {}, {}, "project:gone", false, harness)).toBeNull();
});

test("a hidden file's plaque names the harness it is hidden for", () => {
  const read = catalog({
    projects: ["p1"],
    agents: [agent("a", "p1")],
    sources: [
      source("s", "project", {
        project_ids: ["p1"],
        kind: "instructions",
        shape: "file",
        path: "/synthetic/p1/AGENTS.md",
      }),
    ],
    entries: [entry("s", "AGENTS.md")],
    fixes: [
      {
        kind: "hidden",
        project_id: "p1",
        source_id: "s",
        entry_ids: ["s/AGENTS.md"],
        agent_ids: ["a"],
        harness: "claude",
        reason: "CLAUDE.md in the same folder wins",
      },
    ] as MemoryFix[],
  });
  const floor = libraryFloor(read, {}, {}, "project:p1", false, harness)!;
  expect(floor.cases[0]!.plaque).toEqual({
    name: "AGENTS.md",
    line: "Hidden for Claude",
    short: "Hidden for Claude",
    warn: true,
  });
});

test("with an agent chosen, the books it skips lie flat, after the ones it reads", () => {
  const read = catalog({
    projects: ["p1"],
    agents: [agent("a", "p1")],
    sources: [source("m", "project", { project_ids: ["p1"] })],
    entries: [entry("m", "a.md"), entry("m", "b.md"), entry("m", "c.md")],
  });
  const reading = {
    ...read.readers[0]!,
    files: [
      { entry_id: "m/a.md", kind: "memory", mode: "shadowed" },
      { entry_id: "m/b.md", kind: "memory", mode: "on-demand" },
      { entry_id: "m/c.md", kind: "memory", mode: "startup-candidate" },
    ],
  } as MemoryCatalog["readers"][number];
  const floor = libraryFloor(
    read,
    {},
    {},
    "project:p1",
    false,
    harness,
    reading,
  )!;
  expect(
    floor.cases[0]!.books.map((book) => [book.entry.path, book.skipped]),
  ).toEqual([
    ["b.md", false],
    ["c.md", false],
    ["a.md", true],
  ]);
  // Without one, only what every reader skips lies flat.
  const plain = libraryFloor(read, {}, {}, "project:p1", false, harness)!;
  expect(plain.cases[0]!.books.every((book) => !book.skipped)).toBe(true);
  expect(libraryCaseEntries(read, read.sources[0]!).map((e) => e.path)).toEqual(
    ["a.md", "b.md", "c.md"],
  );
});

test("a source's name is its last part, a dot folder with its parent", () => {
  expect(
    librarySourceName(
      source("r", "project", { path: "/synthetic/p1/.claude/rules" }),
    ),
  ).toBe(".claude/rules");
  expect(
    librarySourceName(
      source("i", "project", {
        path: "/synthetic/p1/CLAUDE.md",
        shape: "file",
      }),
    ),
  ).toBe("CLAUDE.md");
  expect(
    librarySourceName(
      source("a", "agent", { path: "/synthetic/p1/.claude/agents/reviewer" }),
    ),
  ).toBe("reviewer");
});

test("activity comes from World's published agents", () => {
  expect(libraryActivity(null)).toEqual({});
  expect(
    libraryActivity({ agents: { a: { activeAt: 4 }, b: { activeAt: 7 } } }),
  ).toEqual({ a: 4, b: 7 });
});

test("both levels open inside the house, and everything stands inside its wall", () => {
  const box = {
    x0: 0,
    y0: 0,
    x1: TOWN_LIBRARY_WIDTH * TOWN_TILE,
    y1: 96,
  };
  const shape = libraryShape(box);
  expect(shape.rise).toBe(0);
  expect(shape.inside).toBe(true);
  expect(shape.box).toEqual(box);
  const wall = libraryWall(box);
  expect(shape.wall).toEqual(wall);
  const inside = (one: { x0: number; y0: number; x1: number; y1: number }) =>
    one.x0 >= wall.x0 - 1e-9 &&
    one.x1 <= wall.x1 + 1e-9 &&
    one.y0 >= wall.y0 - 1e-9 &&
    one.y1 <= wall.y1 + 1e-9;
  const apart = (list: readonly { x0: number; x1: number }[]) =>
    list.every((one, index) => index === 0 || one.x0 >= list[index - 1]!.x1);
  for (const phone of [false, true]) {
    const tables = phone
      ? [
          { seated: 2, more: 0 },
          { seated: 2, more: 3 },
          { seated: 1, more: 0 },
          { seated: 2, more: 1 },
        ]
      : [
          { seated: 2, more: 0 },
          { seated: 2, more: 3 },
          { seated: 1, more: 0 },
          { seated: 2, more: 0 },
          { seated: 2, more: 9 },
        ];
    const room = libraryRoomLayout(wall, tables, phone);
    // The board stands left of the cases on a desktop only.
    expect(room.board === null).toBe(phone);
    if (room.board) {
      expect(inside(room.board)).toBe(true);
      expect(room.cases[0]!.x0).toBeGreaterThan(room.board.x1);
    }
    expect(room.cases).toHaveLength(tables.length);
    expect(apart(room.cases)).toBe(true);
    for (const [index, one] of room.cases.entries()) {
      expect(inside(one)).toBe(true);
      // Its plaque on the beam above it.
      const plaque = room.plaques[index]!;
      expect(inside(plaque)).toBe(true);
      expect(plaque.y1).toBeLessThanOrEqual(one.y0);
      expect(plaque.y0).toBeGreaterThanOrEqual(room.beam.y0);
      expect(room.seats[index]).toHaveLength(tables[index]!.seated);
      for (const seat of room.seats[index]!) {
        expect(inside(seat.agent)).toBe(true);
        expect(inside(seat.plate)).toBe(true);
      }
      expect(room.more[index] !== null).toBe(tables[index]!.more > 0);
      if (room.more[index]) expect(inside(room.more[index]!)).toBe(true);
      // Books stand inside their case.
      for (const slot of libraryBookSlots(one)) {
        expect(slot.x0).toBeGreaterThanOrEqual(one.x0);
        expect(slot.x1).toBeLessThanOrEqual(one.x1);
        expect(slot.y0).toBeGreaterThanOrEqual(one.y0);
        expect(slot.y1).toBeLessThanOrEqual(one.y1);
      }
    }
    const floor = libraryFloorLayout(wall, 6, phone ? 4 : 6, true, phone);
    expect(floor.board).toBeNull();
    expect(floor.cases).toHaveLength(6);
    expect(apart(floor.cases)).toBe(true);
    expect(floor.seats[0]).toHaveLength(phone ? 4 : 6);
    for (const one of [
      ...floor.cases,
      ...floor.plaques,
      ...floor.seats[0]!.map((seat) => seat.agent),
      floor.more[0]!,
    ])
      expect(inside(one)).toBe(true);
  }
});

test("a skipped book lies flat across two slots; the rest stand one to a slot", () => {
  const box = { x0: 0, y0: 0, x1: 20, y1: 20 };
  const slots = libraryBookSlots(box);
  const { boxes, used } = libraryBookBoxes(box, [
    { skipped: false },
    { skipped: true },
    { skipped: false },
  ]);
  expect(used).toBe(4);
  expect(boxes[0]).toEqual(slots[0]!);
  expect(boxes[1]!.x0).toBe(slots[1]!.x0);
  expect(boxes[1]!.x1).toBe(slots[2]!.x1);
  expect(boxes[1]!.y1).toBe(slots[1]!.y1);
  expect(boxes[1]!.y1 - boxes[1]!.y0).toBeLessThan(1);
  expect(boxes[2]).toEqual(slots[3]!);
  // No more books than slots.
  const many = libraryBookBoxes(
    box,
    Array.from({ length: slots.length + 5 }, () => ({ skipped: false })),
  );
  expect(many.boxes).toHaveLength(slots.length);
});

test("a Library card names its agent whole, colons and all", () => {
  // A Herdr TUI pane is `w1:p1`; a herdr-core terminal has no colon.
  expect(libraryCardAgent("what:w1:p1")).toEqual({ agentId: "w1:p1" });
  expect(libraryCardAgent("kind:w1:p1:memory")).toEqual({
    agentId: "w1:p1",
    kind: "memory",
  });
  expect(libraryCardAgent("kind:p2:rules")).toEqual({
    agentId: "p2",
    kind: "rules",
  });
  expect(libraryCardAgent("what:p2")).toEqual({ agentId: "p2" });
  // Not a kind, or not an agent's card at all.
  expect(libraryCardAgent("kind:w1:p1")).toBeNull();
  expect(libraryCardAgent("kind:memory")).toBeNull();
  expect(libraryCardAgent("case:w1:p1")).toBeNull();
  expect(libraryCardAgent("results")).toBeNull();
  expect(libraryCardAgent(null)).toBeNull();
});
