import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { MemoryCatalog } from "../../../../shared/memory";
import {
  MEMORY_FIXTURE_AGENT_NAMES,
  MEMORY_FIXTURE_TARGET,
  memoryFixtureClient,
  setMemoryFixtureForTests,
} from "../memory/memoryFixture";
import {
  bookReaders,
  hallPastReaders,
  hallReaders,
} from "../town/townLibraryHallModel";
import {
  libraryFileAt,
  libraryProjectOf,
  libraryReaders,
  libraryShelves,
  projectRules,
} from "./fileViewerLibraryModel";
import { FILE_VIEWER_ALL_PROJECTS } from "./fileViewerState";

let catalog: MemoryCatalog;
beforeAll(async () => {
  setMemoryFixtureForTests(true);
  catalog = await memoryFixtureClient().list(MEMORY_FIXTURE_TARGET);
});
afterAll(() => setMemoryFixtureForTests(undefined));

const entry = (id: string) => catalog.entries.find((one) => one.id === id)!;

describe("file viewer Library (#2035)", () => {
  test("the shown project is the one picked, else the agent's, else the room's", () => {
    expect(libraryProjectOf({ paneId: "p3", workspaceId: "w1" }, catalog)).toBe(
      "w2",
    );
    expect(
      libraryProjectOf({ paneId: "unknown", workspaceId: "w1" }, catalog),
    ).toBe("w1");
    expect(
      libraryProjectOf({ paneId: "", workspaceId: "nowhere" }, catalog),
    ).toBe(FILE_VIEWER_ALL_PROJECTS);
    expect(
      libraryProjectOf(
        { paneId: "p3", workspaceId: "w1", libraryProject: "w3" },
        catalog,
      ),
    ).toBe("w3");
    expect(
      libraryProjectOf(
        {
          paneId: "p3",
          workspaceId: "w1",
          libraryProject: FILE_VIEWER_ALL_PROJECTS,
        },
        catalog,
      ),
    ).toBe(FILE_VIEWER_ALL_PROJECTS);
    // A project the Library no longer lists falls back to the agent's.
    expect(
      libraryProjectOf(
        { paneId: "p3", workspaceId: "w1", libraryProject: "gone" },
        catalog,
      ),
    ).toBe("w2");
  });

  test("a project's shelves are those its agents read, user's first, each file at its absolute path", () => {
    const shelves = libraryShelves(catalog, "w2");
    // Its project shelves hold no files here, so only the user's shows.
    expect(shelves.map((shelf) => shelf.source.id)).toEqual(["fx-claude-user"]);
    // A file source is its own path; a folder's file sits under it.
    expect(shelves[0]!.files[0]!.path).toBe(shelves[0]!.source.path);
    const web = libraryShelves(catalog, "w1");
    expect(web.map((shelf) => shelf.source.scope)).toEqual(
      [...web.map((shelf) => shelf.source.scope)].sort(
        (a, b) =>
          ["user", "project", "agent"].indexOf(a) -
          ["user", "project", "agent"].indexOf(b),
      ),
    );
    const rules = web.find((shelf) => shelf.source.id === "fx-web-rules")!;
    expect(rules.files.map((file) => file.path)).toContain(
      "/workspace/web-app/.claude/rules/style.md",
    );
    // All projects shows every shelf that holds a file.
    expect(
      libraryShelves(catalog, FILE_VIEWER_ALL_PROJECTS).length,
    ).toBeGreaterThan(web.length);
  });

  test("the rules page holds the project's instructions and rules, never its memory", () => {
    const { files, more } = projectRules(catalog, "w1");
    expect(more).toBe(0);
    expect(files.map((file) => file.source.kind)).not.toContain("memory");
    expect(files.map((file) => file.path)).toEqual(
      expect.arrayContaining([
        "/workspace/web-app/AGENTS.md",
        "/workspace/web-app/CLAUDE.md",
        "/workspace/web-app/.claude/rules/privacy.md",
      ]),
    );
  });

  test("a path finds the Library file it is, so Files and the Library share one tab", () => {
    const file = libraryFileAt(
      catalog,
      "/workspace/web-app/.claude/rules/style.md",
    );
    expect(file?.entry.id).toBe("fx-10");
    expect(file?.source.id).toBe("fx-web-rules");
    expect(libraryFileAt(catalog, "/workspace/web-app/README.md")).toBeNull();
  });

  test("Read by names the same agents as the Library hall", () => {
    const names = MEMORY_FIXTURE_AGENT_NAMES;
    for (const id of ["fx-3", "fx-7", "fx-10", "fx-12"]) {
      const who = bookReaders(
        hallReaders(catalog, names, {}),
        hallPastReaders(catalog),
        entry(id),
      );
      expect(libraryReaders(catalog, names, {}, entry(id))).toEqual({
        live: who.live.map((one) => one.name),
        past: who.past.map((one) => one.name),
      });
    }
    // The shared user instructions are read by live agents and a past one.
    const shared = libraryReaders(catalog, names, {}, entry("fx-3"));
    expect(shared.live.length).toBeGreaterThan(0);
    expect(shared.past).toContain("porter");
  });
});
