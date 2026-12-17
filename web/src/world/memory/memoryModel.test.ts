import { afterAll, beforeAll, expect, test } from "bun:test";
import type { MemoryCatalog } from "../../../../shared/memory";
import { memoryFixtureClient, setMemoryFixtureForTests } from "./memoryFixture";
import {
  MEMORY_FIXTURE_AGENT_NAMES as NAMES,
  MEMORY_FIXTURE_TARGET,
} from "./memoryFixtureSwitch";
import {
  formatAge,
  formatBytes,
  memorySummary,
  newEntryName,
  searchAgents,
  sharingList,
  shortPath,
} from "./memoryModel";
import {
  entriesBySource,
  hallCases,
  hallReaders,
  hallReads,
  hallTables,
  LIBRARY_KINDS,
} from "../places/library/model";

let catalog: MemoryCatalog;
beforeAll(async () => {
  setMemoryFixtureForTests(true);
  catalog = await memoryFixtureClient().list(MEMORY_FIXTURE_TARGET);
});

afterAll(() => setMemoryFixtureForTests(undefined));

const source = (id: string) => catalog.sources.find((s) => s.id === id)!;

test("readers: each agent that reads memory sits at its project's table", () => {
  const seats = hallReaders(catalog, {}, {}, {});
  expect(seats.map((seat) => seat.agent.id)).toEqual([
    "w1:p1",
    "p2",
    "p3",
    "p5",
  ]);
  expect(
    hallTables(seats, "all").map((one) => [
      one.projectId,
      one.readers.map((seat) => seat.agent.id),
    ]),
  ).toEqual([
    ["w1", ["w1:p1", "p2"]],
    ["w2", ["p3"]],
    ["w3", ["p5"]],
  ]);
  // Each reading list is the service's, not counted by the view.
  for (const seat of seats)
    expect(seat.reading).toBe(
      catalog.readers.find((one) => one.agent_id === seat.agent.id)!,
    );
});

test("shells read nothing and never sit", () => {
  const withShell: MemoryCatalog = {
    ...catalog,
    agents: [
      ...catalog.agents,
      { id: "t9", project_id: "w1", harness: null, path: "/workspace/web-app" },
    ],
  };
  expect(
    hallReaders(withShell, {}, {}, { t9: 9 }).map((seat) => seat.agent.id),
  ).not.toContain("t9");
});

test("cases go yours, projects, agents; instructions first, the index first", () => {
  const cases = hallCases(
    catalog,
    hallReaders(catalog, {}, {}, {}),
    {},
    "h",
    "all",
  );
  expect(cases.map((c) => c.title)).toEqual([
    "Yours",
    "web-app",
    "docs-site",
    "opencode-app",
    "Agents",
  ]);
  const projects = cases[1]!.sources.map((s) => s.kind);
  expect(projects).toEqual(
    [...projects].sort(
      (a, b) =>
        ["instructions", "rules", "memory"].indexOf(a) -
        ["instructions", "rules", "memory"].indexOf(b),
    ),
  );
  expect(
    entriesBySource(catalog)
      .get("fx-web-memory")!
      .map((e) => e.path),
  ).toEqual(["MEMORY.md", "decisions.md", "release.md", "testing.md"]);
});

test("a reader reads only its shelves; a project shows only its own cases", () => {
  const docs = hallReaders(catalog, {}, {}, {}).find((r) => r.id === "p3")!;
  const read = LIBRARY_KINDS.flatMap((kind) =>
    hallReads(catalog, docs, kind).map((item) => item.source.id),
  );
  expect([...new Set(read)]).toEqual(["fx-claude-user"]);
  // Its project's sources hold no file yet: the reading list names them.
  expect([...docs.reading.missing_source_ids].sort()).toEqual([
    "fx-docs-agents",
    "fx-docs-memory",
  ]);
  const web = hallCases(
    catalog,
    hallReaders(catalog, {}, {}, {}),
    {},
    "h",
    "w1",
  );
  expect(
    web
      .filter((c) => c.id !== "yours")
      .flatMap((c) => c.sources.map((s) => s.id))
      .sort(),
  ).toEqual([
    "fx-reviewer-memory",
    "fx-web-agents",
    "fx-web-claude",
    "fx-web-memory",
    "fx-web-rules",
  ]);
});

test("an agent's load: start, when needed and skipped by its harness", () => {
  const seats = hallReaders(catalog, {}, {}, {});
  const reads = (id: string) =>
    LIBRARY_KINDS.flatMap((kind) =>
      hallReads(catalog, seats.find((r) => r.id === id)!, kind),
    );
  const paths = (id: string, keep: (mode: string) => boolean) =>
    reads(id)
      .filter((item) => keep(item.mode))
      .map((item) => item.entry.path)
      .sort();
  // AGENTS.md is hidden by CLAUDE.md for Claude; an empty rule is skipped.
  expect(paths("w1:p1", (m) => m === "startup-candidate")).toEqual([
    "CLAUDE.md",
    "CLAUDE.md",
    "MEMORY.md",
    "privacy.md",
    "style.md",
  ]);
  expect(paths("w1:p1", (m) => m === "on-demand")).toEqual([
    "decisions.md",
    "release.md",
    "testing.md",
  ]);
  expect(
    reads("w1:p1")
      .filter((item) => !item.counted)
      .map((item) => item.entry.path)
      .sort(),
  ).toEqual(["AGENTS.md", "empty-rule.md"]);
  // Codex reads the same AGENTS.md at start.
  expect(paths("p2", (m) => m === "startup-candidate")).toEqual([
    "AGENTS.md",
    "AGENTS.md",
  ]);
  // An agent whose harness has no reader has no reading list, never zeros.
  expect(seats.some((r) => r.id === "p4" || r.id === "nobody")).toBe(false);
});

test("the service's reading lists: counts by kind, hidden, empty and refused listed", () => {
  const builder = catalog.readers.find((r) => r.agent_id === "w1:p1")!;
  expect(builder.counts).toEqual({ instructions: 2, rules: 2, memory: 4 });
  const modes = Object.fromEntries(
    builder.files.map((file) => [
      catalog.entries.find((e) => e.id === file.entry_id)!.path,
      file.mode,
    ]),
  );
  expect(modes["AGENTS.md"]).toBe("shadowed");
  expect(modes["empty-rule.md"]).toBe("empty");
  expect(catalog.readers.map((r) => r.agent_id)).toEqual([
    "w1:p1",
    "p2",
    "p3",
    "p5",
  ]);
});

test("to fix: derived once from the catalog, each naming its agents", () => {
  const name = (id: string) => catalog.entries.find((e) => e.id === id)!.path;
  expect(
    catalog.fixes.map((fix) => [
      fix.kind,
      fix.project_id,
      fix.source_id,
      fix.entry_ids.map(name).sort(),
      fix.harness,
      fix.agent_ids,
    ]),
  ).toEqual([
    // docs-site's agent reads no project instructions: create AGENTS.md.
    ["no-instructions", "w2", "fx-docs-agents", [], null, ["p3"]],
    ["hidden", "w1", "fx-web-agents", ["AGENTS.md"], "claude", ["w1:p1"]],
    ["empty", "w1", "fx-web-rules", ["empty-rule.md"], null, ["w1:p1"]],
    [
      "old",
      null,
      null,
      ["old-hosting.md", "release.md"],
      null,
      ["w1:p1", "p2"],
    ],
  ]);
  expect(catalog.fixes[1]!.reason).toBe(
    "CLAUDE.md in the same folder comes first",
  );
  // A missing source an agent would read is named on its reading list.
  expect(
    catalog.readers.find((r) => r.agent_id === "p3")!.missing_source_ids,
  ).toEqual(["fx-docs-agents", "fx-docs-memory"]);
});

test("past readers: newest first, supported harnesses only, no new sources", () => {
  expect(
    catalog.past_readers.map((r) => [r.name, r.project_id, r.project_label]),
  ).toEqual([
    ["porter", "w1", "web-app"],
    ["archivist", null, "old-site"],
  ]);
  const porter = catalog.past_readers[0]!;
  const ids = new Set(catalog.sources.map((s) => s.id));
  expect(porter.source_ids.every((id) => ids.has(id))).toBe(true);
  expect(porter.source_ids).toContain("fx-web-memory");
  expect(catalog.past_readers[1]!.source_ids).toEqual(["fx-claude-user"]);
});

test("sharing in names", () => {
  expect(sharingList(source("fx-web-agents"), catalog, NAMES)).toEqual({
    projects: ["web-app"],
    agents: ["web-builder", "web-reviewer"],
  });
});

test("summary counts files, stale files and shared shelves", () => {
  expect(memorySummary(catalog)).toEqual({
    files: catalog.entries.length,
    stale: 3,
    shared: 2,
  });
});

test("new note names: relative Markdown in a folder, never a file shelf", () => {
  const folder = source("fx-web-memory");
  expect(newEntryName(folder, "decisions")).toBe("decisions.md");
  expect(newEntryName(folder, " ./notes/today.md ")).toBe("notes/today.md");
  for (const bad of [
    "",
    "/etc/x.md",
    "../up.md",
    "a//b.md",
    "a\\b.md",
    "a/b/c/d/e.md",
  ])
    expect(newEntryName(folder, bad)).toBeNull();
  expect(newEntryName(source("fx-docs-agents"), "AGENTS.md")).toBeNull();
});

test("sizes, ages and paths read short", () => {
  expect(formatBytes(812)).toBe("812 B");
  expect(formatBytes(4200)).toBe("4.2 KB");
  expect(formatBytes(42_000)).toBe("42 KB");
  expect(formatBytes(1_300_000)).toBe("1.3 MB");
  expect(formatAge(10_000)).toBe("just now");
  expect(formatAge(5 * 60_000)).toBe("5 min ago");
  expect(formatAge(3 * 3600_000)).toBe("3 h ago");
  expect(formatAge(86_400_000)).toBe("1 day ago");
  expect(formatAge(61 * 86_400_000)).toBe("2 months ago");
  expect(shortPath("/a/b/c/d")).toBe("…/c/d");
  expect(shortPath("/a/b")).toBe("/a/b");
});

test("unsupported-only projects and unsupported agents have no seat or bookcase", () => {
  const unsupported: MemoryCatalog = {
    ...catalog,
    projects: [
      ...catalog.projects,
      { id: "no-memory", label: "No memory", path: "/workspace/plain" },
    ],
    agents: [
      ...catalog.agents,
      {
        id: "plain",
        project_id: "no-memory",
        harness: "letta",
        path: "/workspace/plain",
      },
    ],
  };
  const activity = { plain: 9, p4: 9 };
  const seats = hallReaders(unsupported, {}, {}, activity);
  expect(seats.some((seat) => ["p4", "plain"].includes(seat.agent.id))).toBe(
    false,
  );
  expect(hallTables(seats, "all").map((one) => one.projectId)).not.toContain(
    "no-memory",
  );
});

test("OpenCode fixture describes project and user instructions loaded at start", () => {
  const opencode = hallReaders(catalog, {}, {}, {}).find((r) => r.id === "p5")!;
  const reads = LIBRARY_KINDS.flatMap((kind) =>
    hallReads(catalog, opencode, kind),
  );
  expect(
    reads.filter((item) => item.mode === "startup-candidate"),
  ).toHaveLength(2);
  expect(reads.filter((item) => item.mode === "on-demand")).toEqual([]);
  const sources = catalog.sources.filter((s) => s.agent_ids.includes("p5"));
  expect(sources.map((s) => s.scope).sort()).toEqual(["project", "user"]);
  expect(sources.every((s) => s.description.includes("OpenCode"))).toBe(true);
});

test("agent search: literal and case-blind over what the tags show, never on blank words", () => {
  const agents = [
    { id: "a1", tag: "web-builder · Claude · web-app" },
    { id: "a2", tag: "Reviewer · Codex · api" },
    { id: "a3", tag: "a.b* · Pi · (gone)" },
  ];
  const find = (query: string) =>
    searchAgents(agents, query, (one) => one.tag).map((one) => one.id);
  expect(find("WEB")).toEqual(["a1"]);
  expect(find(" codex ")).toEqual(["a2"]);
  expect(find("a.b*")).toEqual(["a3"]);
  expect(find(".*")).toEqual([]);
  expect(find("  ")).toEqual([]);
});
