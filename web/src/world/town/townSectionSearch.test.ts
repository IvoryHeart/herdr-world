import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TownSection } from "../../../../shared/townSections";
import { LibrarySectionsFound } from "./LibrarySectionsFound";
import { takeTownPlaceRequest } from "../spatial/placeRequest";
import { townSectionsShown, townSectionTime } from "./townSections";
import {
  TOWN_SECTION_FOUND_LIMIT,
  townSectionResultChosen,
  townSectionResults,
  townSectionSearch,
} from "./townSectionSearch";

/*
 * Search across the per-host buildings' sections (towns-per-host 2.7): the
 * names World published for each section, found by Town's search and each
 * building's own, named by building and host.
 */

const AS_OF = new Date(2026, 11, 6, 14, 5).getTime();
const section = (
  place: TownSection["place"],
  host: string,
  names: string[],
  over: Partial<TownSection> = {},
): TownSection => ({
  id: `${place}/${host}`,
  place,
  host,
  label: host.replace(/^ssh:/, ""),
  this_computer: host === "local",
  colour: null,
  state: "live",
  reason: null,
  fix: null,
  as_of: AS_OF,
  count: names.length,
  needs_you: 0,
  actions: [],
  connection_id: `conn-${host}`,
  generation: 1,
  connections: [`conn-${host}`],
  names,
  ...over,
});

const library = [
  section("library", "local", ["CLAUDE.md", "release-plan.md"], {
    label: "atlas",
  }),
  section("library", "ssh:buildbox", ["deploy notes.md", "AGENTS.md"]),
  section("library", "ssh:pi-lab", ["release checklist.md"], {
    state: "offline",
  }),
  section("library", "ssh:macbook", [], {
    state: "reading",
    as_of: null,
    count: null,
  }),
  section("library", "ssh:nas", ["release.md"], {
    state: "unavailable",
    reason: "World could not read this host's memory files: refused",
  }),
];

describe("a section search", () => {
  test("finds each section's names with every word, `-`, `_` and `.` as spaces", () => {
    const { found, skipped } = townSectionSearch(library, "release");
    expect(found.map(({ section, names }) => [section.label, names])).toEqual([
      ["atlas", ["release-plan.md"]],
      ["pi-lab", ["release checklist.md"]],
    ]);
    // Reading and unavailable sections are not searched, and say why.
    expect(
      skipped.map(({ section, why }) => `${section.label}: ${why}`),
    ).toEqual([
      "macbook: still reading",
      "nas: World could not read this host's memory files: refused",
    ]);
    expect(
      townSectionSearch(library, "release plan").found.map((f) => f.names),
    ).toEqual([["release-plan.md"]]);
    expect(townSectionSearch(library, "claude.md").found).toHaveLength(1);
    expect(townSectionSearch(library, "  ")).toEqual({
      found: [],
      skipped: [],
    });
  });

  test("a section shows a bounded number of matches", () => {
    const many = section(
      "library",
      "ssh:big",
      Array.from({ length: 60 }, (_, i) => `note ${i}.md`),
    );
    expect(townSectionSearch([many], "note").found[0]!.names).toHaveLength(
      TOWN_SECTION_FOUND_LIMIT,
    );
  });
});

describe("Town's search", () => {
  test("a result names its building and host, and choosing it opens that building on that host", () => {
    const results = townSectionResults(library, "deploy notes");
    expect(results[0]!.label).toBe("deploy notes.md · Library · buildbox");
    expect(results[0]!.kind).toBe("landmark");
    expect(townSectionResultChosen(results[0]!, library)).toBe(true);
    expect(takeTownPlaceRequest(() => true)).toEqual({
      key: "library",
      entry: { from: "view", host: "ssh:buildbox" },
    });
    // Another result is not a section's.
    expect(townSectionResultChosen({ nodeId: "town:warehouse" }, library)).toBe(
      false,
    );
  });

  test("an offline result is marked as of; not-searched sections are listed last, with why", () => {
    const results = townSectionResults(library, "release");
    expect(results.map((result) => [result.label, result.place])).toEqual([
      ["release-plan.md · Library · atlas", []],
      [
        "release checklist.md · Library · pi-lab",
        [`offline · as of ${townSectionTime(AS_OF)}`],
      ],
      ["macbook: not searched, still reading", ["Library"]],
      [
        "nas: not searched, World could not read this host's memory files: refused",
        ["Library"],
      ],
    ]);
    expect(results.map((result) => result.rank)).toEqual([1, 1, 2, 2]);
    // Every id is its own.
    expect(new Set(results.map((result) => result.id)).size).toBe(4);
  });

  test("the Hosts filter: a hidden host's section is not searched", () => {
    const shown = townSectionsShown(library, ["conn-local"]);
    expect(townSectionResults(shown, "deploy")).toEqual([]);
    expect(
      townSectionResults(shown, "release").map((result) => result.label),
    ).toEqual(["release-plan.md · Library · atlas"]);
  });

  test("every building's sections are searched", () => {
    const results = townSectionResults(
      [
        section("observatory", "ssh:buildbox", ["Codex"]),
        section("university", "ssh:buildbox", ["Claude Code", "review"]),
        section("apartments", "ssh:buildbox", ["claude-2"]),
      ],
      "claude",
    );
    expect(results.map((result) => result.label)).toEqual([
      "Claude Code · University · buildbox",
      "claude-2 · Apartments · buildbox",
    ]);
  });
});

describe("the Library's own search on other hosts", () => {
  const render = (query: string, open = library[0]!) =>
    renderToStaticMarkup(
      createElement(LibrarySectionsFound, {
        shown: library,
        open,
        query,
        onOpen: () => {},
      }),
    );

  test("other hosts' matches grouped by host, offline as of, not-searched lines, and This host only", () => {
    const html = render("release");
    // The open section's own results are the hall's; others are grouped.
    expect(html).not.toContain("release-plan.md");
    expect(html).toContain('aria-label="On pi-lab"');
    expect(html).toContain(
      `pi-lab · offline · as of ${townSectionTime(AS_OF)}`,
    );
    expect(html).toContain("release checklist.md");
    expect(html).toContain("macbook: not searched, still reading");
    expect(html).toContain("This host only");
    expect(html).toContain('type="checkbox"');
  });

  test("nothing until two letters; nothing with one section", () => {
    expect(render("r")).toBe("");
    expect(
      renderToStaticMarkup(
        createElement(LibrarySectionsFound, {
          shown: [library[0]!],
          open: library[0]!,
          query: "release",
          onOpen: () => {},
        }),
      ),
    ).toBe("");
  });
});
