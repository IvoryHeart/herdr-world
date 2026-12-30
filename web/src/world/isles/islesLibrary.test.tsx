import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { MemoryCatalog, MemorySource } from "../../../../shared/memory";
import type { HallCase, HallReader } from "../places/library/model";
import { LIBRARY_SHELVES, libraryCampus, zoneOf } from "../spatial/civicCampus";
import { campusBuilding, onCampus, overlapping } from "./islesCampus.fixture";
import { type IslesLibraryFacts, islesLibraryPlace } from "./islesLibrary";

/*
 * The Library opened on one floor: its garden's readers and buttons at the
 * gate, its wings of shelves behind. Synthetic facts.
 */

const facts = (over: Partial<IslesLibraryFacts> = {}): IslesLibraryFacts => ({
  host: "studio",
  catalog: null,
  seats: [],
  cases: [],
  past: 1284,
  made: over.madeList?.length ?? 0,
  madeList: undefined,
  note: null,
  ...over,
});

const place = (over: Partial<IslesLibraryFacts> = {}, phone = false) =>
  islesLibraryPlace(facts(over), campusBuilding("library"), phone);

const source = (id: string) =>
  ({
    id,
    kind: "memory",
    state: "ok",
    label: id,
    path: `/synthetic/${id}`,
  }) as unknown as MemorySource;
const caseOf = (id: string, sources: readonly string[]) =>
  ({
    id,
    title: id,
    sub: "",
    sources: sources.map(source),
  }) as unknown as HallCase;
const seat = (n: number, project: string) => ({
  reader: {
    id: `agent-${n}`,
    name: `Reader ${n}`,
    harness: "Claude Code",
    project,
    projectId: project,
    agent: { harness: "claude" },
  } as unknown as HallReader,
  look: {
    skin: "#e0b090",
    hair: "#402a1a",
    shirt: "#4060a0",
    pants: "#303848",
    style: 0 as const,
  },
});
const catalog = {
  sources: [],
  entries: [
    { id: "e1", source_id: "s1", path: "a.md" },
    { id: "e2", source_id: "s1", path: "b.md" },
  ],
  readers: [],
} as unknown as MemoryCatalog;

test("the garden's buttons: All shelves and Past readers on the walk, Made by agents over its boards", () => {
  const library = place({
    madeList: [
      { id: "a1", title: "release-report.md", kind: "report" },
      { id: "a2", title: "docs.example.com/guide", kind: "page" },
    ],
  });
  const controls = library.controls(1, null);
  expect(
    controls
      .filter((control) => control.look?.startsWith("library-bar"))
      .map((control) => [control.id, control.look, control.text]),
  ).toEqual([
    ["shelves", "library-bar", "All shelves"],
    ["past", "library-bar-sec", "Past readers · 1,284"],
    ["made-list", "library-bar-sec", "Made by agents · 2"],
  ]);
  const at = (id: string) =>
    controls.find((control) => control.id === id)!.rect;
  expect(at("shelves").x).toBeLessThan(at("past").x);
  expect(at("shelves").z).toBe(at("past").z);
  // Made by agents opens the newest things agents made here.
  const made = controls.find((control) => control.id === "made-list")!;
  expect(made.card?.title).toBe("Made by agents");
  const list = renderToStaticMarkup(<>{made.card!.body}</>);
  expect(list).toContain("release-report.md");
  expect(list).toContain("docs.example.com/guide");
  expect(list.indexOf("release-report.md")).toBeLessThan(
    list.indexOf("docs.example.com/guide"),
  );
});

test("with nothing made here, the card says so", () => {
  const made = place({ madeList: [] })
    .controls(1, null)
    .find((control) => control.id === "made-list")!;
  expect(made.text).toBe("Made by agents · 0");
  expect(renderToStaticMarkup(<>{made.card!.body}</>)).toContain(
    "Nothing agents made here yet.",
  );
});

test("search stands under the path at every width, with the prototype's words", () => {
  for (const phone of [false, true]) {
    const library = place({}, phone);
    expect(library.search).toEqual({
      placeholder: "Search memory and what agents made",
    });
    for (const level of [1, 2] as const)
      expect(library.labels!(level, null).some((label) => label.search)).toBe(
        false,
      );
  }
});

test("a wing per case, each named, and nearer them a plaque per shelf with its count", () => {
  const cases = [
    caseOf("yours", ["s1", "s2"]),
    caseOf("project:one", ["s3"]),
    caseOf("agents", ["s4"]),
  ];
  for (const phone of [false, true]) {
    const library = place({ cases, catalog }, phone);
    for (const level of [1, 2] as const)
      expect(
        library.labels!(level, null)
          .filter((label) => label.look === "library-sign")
          .map((label) => label.id),
      ).toEqual(["case:yours", "case:project:one", "case:agents"]);
    const shelves = library.labels!(2, null).filter(
      (label) => label.look === "library-shelf",
    );
    expect(shelves.map((label) => label.id)).toEqual([
      "shelf:yours:s1",
      "shelf:yours:s2",
      "shelf:project:one:s3",
      "shelf:agents:s4",
    ]);
    expect(renderToStaticMarkup(<>{shelves[0]!.content}</>)).toContain(
      "MEMORY 2",
    );
    expect(renderToStaticMarkup(<>{shelves[1]!.content}</>)).toContain(
      "MEMORY 0",
    );
    // Closer is the same ground: the names stay where they stood.
    const named = (level: 1 | 2) =>
      library.labels!(level, null)
        .filter((label) => label.look === "library-sign")
        .map((label) => label.rect);
    expect(named(2)).toEqual(named(1));
  }
});

test("each reader sits by its project with its name, the rest are counted, and no words lie over others", () => {
  for (const phone of [false, true])
    for (const count of [1, 5, 12, 20]) {
      const seats = Array.from({ length: count }, (_, n) =>
        seat(n, n < 3 ? "atlas" : "harbour"),
      );
      const full = Array.from({ length: LIBRARY_SHELVES }, (_, n) => `s${n}`);
      const cases = [caseOf("yours", full), caseOf("project:atlas", full)];
      const library = place({ seats, cases, catalog }, phone);
      const readers = library
        .controls(1, null)
        .filter((control) => control.id.startsWith("reader:"));
      const shown = count > 12 ? 11 : count;
      expect(readers.length).toBe(shown);
      expect(readers.every((control) => control.card)).toBe(true);
      const more = library.labels!(1, null).find(
        (label) => label.id === "more",
      );
      if (count > 12)
        expect(renderToStaticMarkup(<>{more!.content}</>)).toContain(
          `+${count - 11} more`,
        );
      else expect(more).toBeUndefined();
      const plan = libraryCampus(
        cases.map((one) => `wing:${one.id}`),
        Math.min(12, count),
        phone,
      );
      const garden = zoneOf(plan, "garden");
      for (const { rect } of readers) {
        const at = onCampus(library, rect);
        expect(Math.abs(at.x - garden.x)).toBeLessThan(garden.w / 2);
        expect(Math.abs(at.z - garden.z)).toBeLessThan(garden.d / 2);
      }
      for (const level of [1, 2] as const)
        expect({
          phone,
          count,
          level,
          over: overlapping(
            library,
            [...library.controls(level, null), ...library.labels!(level, null)],
            phone,
          ),
        }).toEqual({ phone, count, level, over: [] });
    }
});
