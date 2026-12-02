import { expect, test } from "bun:test";
import type {
  MemoryAgent,
  MemoryCatalog,
  MemoryEntry,
  MemorySource,
} from "../../../../shared/memory";
import { TOWN_TILE } from "./townLayout";
import { TOWN_LIBRARY_WIDTH } from "./townLibraryLot";
import {
  LIBRARY_FLOOR_HEIGHT,
  LIBRARY_PROJECT_FLOORS,
  LIBRARY_SEATS,
  libraryActivity,
  libraryBookSlots,
  libraryCardAgent,
  libraryCaseEntries,
  libraryFloorBoxes,
  libraryFloorCases,
  libraryFloors,
  libraryRoomLayout,
  librarySeated,
  librarySeating,
  librarySeats,
  libraryShape,
  libraryTables,
  libraryWall,
  libraryWallCases,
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
      })),
    past_readers: [],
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
  expect(libraryTables(seats)).toEqual([
    { project: "p1", from: 0, to: 2 },
    { project: "p2", from: 2, to: 3 },
  ]);
});

test("at most twelve sit, the last seat says how many more", () => {
  const agents = Array.from({ length: LIBRARY_SEATS + 3 }, (_, index) =>
    agent(`a${index}`, "p1"),
  );
  const seats = librarySeats(catalog({ agents }), {});
  const { seated, more } = librarySeated(seats);
  expect(seated).toHaveLength(LIBRARY_SEATS - 1);
  expect(more).toBe(4);
  expect(librarySeated(seats.slice(0, LIBRARY_SEATS))).toEqual({
    seated: seats.slice(0, LIBRARY_SEATS),
    more: 0,
  });
});

test("however many agents read here, the seated ones fit inside the house and the rest are + N more", () => {
  const box = {
    x0: 0,
    y0: 0,
    x1: TOWN_LIBRARY_WIDTH * TOWN_TILE,
    y1: 160,
  };
  const wall = libraryWall(box);
  const inside = (one: { x0: number; x1: number }) =>
    one.x0 >= wall.x0 && one.x1 <= wall.x1;
  for (const [count, projects] of [
    [3, 1],
    [12, 1],
    [40, 1],
    [40, 40],
    [200, 7],
  ] as const) {
    const agents = Array.from({ length: count }, (_, index) =>
      agent(`a${index}`, `p${index % projects}`),
    );
    const seats = librarySeats(catalog({ agents }), {});
    const { seated, more, tables } = librarySeating(seats, wall.x1 - wall.x0);
    expect(seated.length).toBeLessThanOrEqual(LIBRARY_SEATS);
    expect(seated.length + more).toBe(count);
    expect(seated).toEqual(seats.slice(0, seated.length));
    const room = libraryRoomLayout(wall, 0, seated.length, more > 0, tables);
    for (const one of [...room.seats, ...(room.more ? [room.more] : [])])
      expect(inside(one)).toBe(true);
    if (count > LIBRARY_SEATS) expect(room.more).not.toBeNull();
  }
  // A few readers all sit, with no "+ N more".
  const few = librarySeats(
    catalog({ agents: [agent("a", "p1"), agent("b", "p2")] }),
    {},
  );
  expect(librarySeating(few, wall.x1 - wall.x0).more).toBe(0);
});

test("floors grow Yours, projects (the seventh onward on More projects), then Agents", () => {
  const projects = Array.from(
    { length: LIBRARY_PROJECT_FLOORS + 2 },
    (_, index) => `p${index}`,
  );
  const read = catalog({
    projects,
    agents: [agent("a", "p3")],
    sources: [
      source("agents-1", "agent"),
      source("user-1", "user"),
      ...projects.map((id) =>
        source(`s-${id}`, "project", { project_ids: [id] }),
      ),
    ],
    entries: projects.map((id, index) => entry(`s-${id}`, "x.md", index)),
  });
  const floors = libraryFloors(read, { a: 1 });
  expect(floors.map((floor) => floor.id)).toEqual([
    "yours",
    // The active project first, then by its files' latest change.
    "project:p3",
    "project:p7",
    "project:p6",
    "project:p5",
    "project:p4",
    "more",
    "agents",
  ]);
  expect(
    floors
      .at(-2)!
      .sources.map((one) => one.id)
      .sort(),
  ).toEqual(["s-p0", "s-p1", "s-p2"]);
  // A floor with nothing on it is left out.
  expect(
    libraryFloors(catalog({ sources: [source("u", "user")] }), {}).map(
      (floor) => floor.id,
    ),
  ).toEqual(["yours"]);
});

test("the back wall holds Yours and the active projects, with their files and readers", () => {
  const read = catalog({
    projects: ["p1", "p2"],
    agents: [agent("a", "p1"), agent("b", "p1")],
    sources: [
      source("u", "user", { agent_ids: ["a", "b"] }),
      source("s1", "project", { project_ids: ["p1"], agent_ids: ["a"] }),
      source("s2", "project", { project_ids: ["p2"] }),
    ],
    entries: [
      entry("u", "b.md"),
      entry("u", "MEMORY.md"),
      entry("s1", "notes.md"),
      entry("s2", "idle.md"),
    ],
  });
  const cases = libraryWallCases(read, { a: 2, b: 1 });
  expect(cases.map((one) => one.id)).toEqual(["yours", "project:p1"]);
  // MEMORY.md first; the count shown is the length of the service's list.
  expect(cases[0]!.entries.map((one) => one.path)).toEqual([
    "MEMORY.md",
    "b.md",
  ]);
  expect(cases[0]!.readers).toBe(2);
  expect(cases[1]!.label).toBe("Project p1");
  expect(libraryCaseEntries(read, read.sources[1]!).map((e) => e.path)).toEqual(
    ["notes.md"],
  );
});

test("floors and bookcases take World's room names, the catalog's only for a project World no longer has", () => {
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
  const labels = (list: readonly { id: string; label: string }[]) =>
    Object.fromEntries(list.map((one) => [one.id, one.label]));
  expect(labels(libraryWallCases(read, { a: 2, b: 1 }, rooms))).toEqual({
    "project:p1": "Renamed project",
    "project:p2": "Project p2",
  });
  expect(labels(libraryFloors(read, { a: 2, b: 1 }, rooms))).toEqual({
    "project:p1": "Renamed project",
    "project:p2": "Project p2",
  });
});

test("more active projects than the wall holds end on More projects", () => {
  const projects = ["p1", "p2", "p3", "p4", "p5", "p6"];
  const read = catalog({
    projects,
    agents: projects.map((id) => agent(`a-${id}`, id)),
    sources: [
      source("u", "user"),
      ...projects.map((id) =>
        source(`s-${id}`, "project", { project_ids: [id] }),
      ),
    ],
  });
  const cases = libraryWallCases(read, {});
  expect(cases).toHaveLength(5);
  expect(cases.at(-1)!.id).toBe("all");
  expect(cases.at(-1)!.label).toBe("More projects");
});

test("activity comes from World's published agents", () => {
  expect(libraryActivity(null)).toEqual({});
  expect(
    libraryActivity({ agents: { a: { activeAt: 4 }, b: { activeAt: 7 } } }),
  ).toEqual({ a: 4, b: 7 });
});

test("the room fits inside the wall, and floors stack above the house", () => {
  const box = { x0: 0, y0: 0, x1: 200, y1: 160 };
  const wall = libraryWall(box);
  const inside = (one: { x0: number; y0: number; x1: number; y1: number }) =>
    one.x0 >= wall.x0 &&
    one.x1 <= wall.x1 &&
    one.y0 >= wall.y0 &&
    one.y1 <= wall.y1;
  const tables = [
    { project: "p1", from: 0, to: 2 },
    { project: "p2", from: 2, to: 3 },
  ];
  const room = libraryRoomLayout(wall, 3, 3, true, tables);
  expect(room.cases).toHaveLength(3);
  expect(room.seats).toHaveLength(3);
  expect(room.tables).toHaveLength(2);
  for (const one of [room.board, ...room.cases, ...room.seats, room.more!])
    expect(inside(one)).toBe(true);
  // Cases sit right of the board, side by side.
  expect(room.cases[0]!.x0).toBeGreaterThan(room.board.x1);
  expect(room.cases[1]!.x0).toBeGreaterThan(room.cases[0]!.x1);

  expect(libraryShape(box, 0).rise).toBe(0);
  const shape = libraryShape(box, 3);
  const floors = libraryFloorBoxes(box, 3);
  expect(floors[0]!.y1).toBe(box.y0);
  expect(floors[2]!.y0).toBe(box.y0 - 3 * LIBRARY_FLOOR_HEIGHT);
  expect(shape.rise).toBeGreaterThanOrEqual(box.y0 - floors[2]!.y0);

  const cases = libraryFloorCases(floors[0]!, 4);
  expect(cases).toHaveLength(4);
  for (const one of cases) {
    expect(one.x0).toBeGreaterThanOrEqual(floors[0]!.x0);
    expect(one.x1).toBeLessThanOrEqual(floors[0]!.x1);
    expect(one.y1).toBeLessThanOrEqual(floors[0]!.y1);
    // Books stand inside their case.
    const slots = libraryBookSlots(one);
    expect(slots.length).toBeGreaterThan(0);
    for (const slot of slots) {
      expect(slot.x0).toBeGreaterThanOrEqual(one.x0);
      expect(slot.x1).toBeLessThanOrEqual(one.x1);
      expect(slot.y0).toBeGreaterThanOrEqual(one.y0);
      expect(slot.y1).toBeLessThanOrEqual(one.y1);
    }
  }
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
