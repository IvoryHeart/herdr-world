import { afterAll, beforeAll, expect, test } from "bun:test";
import type { MemoryCatalog, MemoryEntry } from "../../../../../shared/memory";
import {
  memoryFixtureClient,
  setMemoryFixtureForTests,
} from "../../memory/memoryFixture";
import { MEMORY_FIXTURE_TARGET } from "../../memory/memoryFixtureSwitch";
import {
  bookReaders,
  entriesBySource,
  hallBooksNamed,
  hallCases,
  hallCompare,
  hallCounts,
  hallLit,
  hallModeOf,
  hallPastReaders,
  hallProjects,
  hallReaders,
  hallReads,
  hallShutAtFirst,
  librarySourceName,
  spineState,
  type HallCase,
} from "./model";

let catalog: MemoryCatalog;
beforeAll(async () => {
  setMemoryFixtureForTests(true);
  catalog = await memoryFixtureClient().list(MEMORY_FIXTURE_TARGET);
});

afterAll(() => setMemoryFixtureForTests(undefined));

const readers = () => hallReaders(catalog, {}, {}, {});
const reader = (id: string) => readers().find((one) => one.id === id)!;
const past = (id: string) =>
  hallPastReaders(catalog, {}).find((one) => one.id === id)!;
const entry = (id: string) => catalog.entries.find((one) => one.id === id)!;
const source = (id: string) => catalog.sources.find((one) => one.id === id)!;

test("counts are the service's; a kind the harness has no shelf of is null, never zero", () => {
  expect(hallCounts(catalog, reader("w1:p1"))).toEqual({
    instructions: 2,
    rules: 2,
    memory: 4,
  });
  // Codex has no rules shelf on this host: no count, not zero.
  expect(hallCounts(catalog, reader("p2"))).toEqual({
    instructions: 2,
    rules: null,
    memory: 2,
  });
  // Claude has rules and memory shelves, so its zero is a real zero.
  expect(hallCounts(catalog, reader("p3"))).toEqual({
    instructions: 1,
    rules: 0,
    memory: 0,
  });
  expect(hallCounts(catalog, reader("p5"))).toEqual({
    instructions: 2,
    rules: null,
    memory: null,
  });
  // The live counts are the reading list's, even if the files disagree.
  const live = reader("w1:p1");
  const told = {
    ...live,
    reading: { ...live.reading, counts: { ...live.reading.counts, rules: 7 } },
  };
  expect(hallCounts(catalog, told).rules).toBe(7);
});

test("a reader's list puts counted files first and keeps the ones it skips", () => {
  const items = hallReads(catalog, reader("w1:p1"), "instructions");
  expect(items.map((one) => [one.entry.id, one.mode, one.counted])).toEqual([
    ["fx-3", "startup-candidate", true],
    ["fx-8", "startup-candidate", true],
    ["fx-7", "shadowed", false],
  ]);
  expect(
    hallReads(catalog, reader("w1:p1"), "rules").map((one) => [
      one.entry.path,
      one.counted,
    ]),
  ).toEqual([
    ["style.md", true],
    ["privacy.md", true],
    ["empty-rule.md", false],
  ]);
});

test("lighting a reader lights only the books it counts", () => {
  expect([...hallLit(catalog, reader("w1:p1"))].sort()).toEqual(
    [
      "fx-3",
      "fx-8",
      "fx-10",
      "fx-11",
      "fx-12",
      "fx-13",
      "fx-14",
      "fx-15",
    ].sort(),
  );
  expect(hallLit(catalog, null).size).toBe(0);
  expect(hallModeOf(reader("w1:p1"), entry("fx-7"))).toBe("shadowed");
  expect(hallModeOf(reader("p3"), entry("fx-11"))).toBeNull();
});

test("compare splits two readers' books into only A, only B and both", () => {
  const a = hallLit(catalog, reader("w1:p1"));
  const b = hallLit(catalog, reader("p3"));
  const { onlyA, onlyB, both } = hallCompare(a, b);
  expect(both).toEqual(["fx-3"]);
  expect(onlyB).toEqual([]);
  expect(onlyA).not.toContain("fx-3");
  expect(onlyA).toHaveLength(a.size - 1);
  // Builder skips AGENTS.md (hidden by CLAUDE.md); Codex counts it.
  const codex = hallCompare(a, hallLit(catalog, reader("p2")));
  expect(codex.onlyB).toContain("fx-7");
  expect(codex.both).toEqual([]);
});

test("past readers sign the Visitors' book and read only shelves the catalog holds", () => {
  const book = hallPastReaders(catalog, {});
  expect(book.map((one) => [one.id, one.project, one.live])).toEqual([
    ["r-porter", "web-app", false],
    ["r-archivist", "old-site", false],
  ]);
  // Porter's project is still live: user and project shelves, Claude loads.
  expect(hallCounts(catalog, past("r-porter"))).toEqual({
    instructions: 2,
    rules: 2,
    memory: 4,
  });
  // Archivist's project is gone: only the user's shelves.
  expect([...hallLit(catalog, past("r-archivist"))]).toEqual(["fx-3"]);
  expect(hallModeOf(past("r-archivist"), entry("fx-8"))).toBeNull();
  // Room names are World's, the catalog's label stands only for a gone project.
  expect(hallPastReaders(catalog, { w1: "Web" })[0]!.project).toBe("Web");
});

test("an open book's readers: live readers that count it, then past readers of its shelf", () => {
  const all = readers();
  const book = hallPastReaders(catalog, {});
  const agents = bookReaders(all, book, entry("fx-7"));
  expect(agents.live.map((one) => one.id)).toEqual(["p2"]);
  expect(agents.past.map((one) => one.id)).toEqual(["r-porter"]);
  const user = bookReaders(all, book, entry("fx-3"));
  expect(user.live.map((one) => one.id)).toEqual(["w1:p1", "p3"]);
  expect(user.past.map((one) => one.id)).toEqual(["r-porter", "r-archivist"]);
});

test("project chips count readers per project in seat order", () => {
  expect(hallProjects(readers())).toEqual([
    { id: "w1", label: "web-app", count: 2 },
    { id: "w2", label: "docs-site", count: 1 },
    { id: "w3", label: "opencode-app", count: 1 },
  ]);
});

test("the Stacks: Yours, projects with readers first, then Agents; a chip narrows them", () => {
  const cases = hallCases(catalog, readers(), {}, "example-host", "all");
  expect(cases.map((one) => one.id)).toEqual([
    "yours",
    "project:w1",
    "project:w2",
    "project:w3",
    "agents",
  ]);
  expect(cases[0]!.sub).toBe("every project on example-host");
  expect(cases[0]!.sources.every((one) => one.scope === "user")).toBe(true);
  // Instructions before rules before memory, inside a scope.
  expect(cases[1]!.sources.map((one) => one.kind)).toEqual([
    "instructions",
    "instructions",
    "rules",
    "memory",
  ]);
  expect(
    hallCases(catalog, readers(), {}, "example-host", "w2").map(
      (one) => one.id,
    ),
  ).toEqual(["yours", "project:w2"]);
  expect(
    hallCases(catalog, readers(), { w1: "Web" }, "h", "w1").map(
      (one) => one.title,
    ),
  ).toEqual(["Yours", "Web", "Agents"]);
});

test("with more than four projects every case after the first project starts shut", () => {
  const make = (n: number): HallCase[] => [
    { id: "yours", title: "Yours", sub: "", sources: [] },
    ...Array.from({ length: n }, (_, i) => ({
      id: `project:p${i}`,
      title: `p${i}`,
      sub: "project",
      sources: [],
    })),
    { id: "agents", title: "Agents", sub: "", sources: [] },
  ];
  expect(hallShutAtFirst(make(4)).size).toBe(0);
  expect([...hallShutAtFirst(make(6))]).toEqual([
    "project:p1",
    "project:p2",
    "project:p3",
    "project:p4",
    "project:p5",
  ]);
});

test("spines: empty, hidden from all, refused and read-only rules", () => {
  expect(spineState(entry("fx-11"))).toBe("ok");
  expect(spineState(entry("fx-9"))).toBe("empty");
  // Hidden for Claude but read by Codex: still on the shelf as a book.
  expect(spineState(entry("fx-7"))).toBe("ok");
  const hidden: MemoryEntry = {
    ...entry("fx-7"),
    harness_loads: { claude: { ...entry("fx-7").harness_loads.claude! } },
  };
  expect(spineState(hidden)).toBe("hidden");
  expect(spineState({ ...entry("fx-11"), path: "style.mdc" })).toBe("readonly");
  expect(spineState({ ...entry("fx-11"), state: "refused" })).toBe("refused");
});

test("shelf names keep a dot folder's parent; the index opens a memory shelf", () => {
  expect(librarySourceName(source("fx-web-rules"))).toBe(".claude/rules");
  expect(librarySourceName(source("fx-web-memory"))).toBe("memory");
  expect(librarySourceName(source("fx-reviewer-memory"))).toBe("reviewer");
  expect(librarySourceName(source("fx-web-agents"))).toBe("AGENTS.md");
  expect(
    entriesBySource(catalog)
      .get("fx-web-memory")!
      .map((one) => one.path),
  ).toEqual(["MEMORY.md", "decisions.md", "release.md", "testing.md"]);
});

test("search names books literally", () => {
  expect(hallBooksNamed(catalog, " PRIV ").map((one) => one.id)).toEqual([
    "fx-11",
  ]);
  expect(hallBooksNamed(catalog, "p")).toEqual([]);
  expect(hallBooksNamed(catalog, ".*")).toEqual([]);
});
