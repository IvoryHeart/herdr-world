import { describe, expect, test } from "bun:test";
import type { FileSearchResponse } from "../types";
import {
  CODE_SEARCH_LIMITS,
  type CodeSearchTarget,
  codeSearchTargets,
  type FileSearchCall,
  searchCode,
} from "./worldCodeSearch";
import type { WorldObject, WorldSpaceObject } from "./worldObject";

const space = (
  id: string,
  connectionId: string,
  cwd: string,
  extra: Partial<WorldSpaceObject> = {},
) =>
  ({
    id,
    kind: "space",
    connectionId,
    generation: 3,
    hostLabel: connectionId === "local" ? "This computer" : "devbox",
    label: id,
    stale: false,
    children: [],
    capabilities: { files: true },
    workspace: { workspace_id: `w-${id}`, cwd },
    ...extra,
  }) as unknown as WorldSpaceObject;

const world = (spaces: WorldSpaceObject[]) =>
  ({ spaces, leaves: [] }) as unknown as WorldObject;

const target = (
  name: string,
  extra: Partial<CodeSearchTarget> = {},
): CodeSearchTarget => ({
  key: name,
  connectionId: "local",
  generation: 3,
  workspaceId: `w-${name}`,
  label: name,
  hostLabel: "This computer",
  front: false,
  ...extra,
});

const response = (
  results: FileSearchResponse["results"],
  truncated = false,
): FileSearchResponse => ({
  workspace_id: "w",
  root: "/srv/example/",
  results,
  truncated,
});

/** A host answering the same finds for every project; `cut` cuts its file list. */
const answering =
  (
    files: FileSearchResponse["results"],
    lines: FileSearchResponse["results"],
    cut = false,
  ): FileSearchCall =>
  async (_target, mode) =>
    mode === "files" ? response(files, cut) : response(lines);

describe("codeSearchTargets", () => {
  const spaces = [
    space("api", "local", "/srv/example/api"),
    space("web", "remote", "/srv/example/web"),
  ];

  test("the room in front is searched alone", () => {
    const targets = codeSearchTargets(world(spaces), {
      connectionId: "remote",
      workspaceId: "w-web",
    });
    expect(targets).toEqual([
      expect.objectContaining({
        connectionId: "remote",
        workspaceId: "w-web",
        generation: 3,
        front: true,
      }),
    ]);
  });

  test("with nothing in front, every shown project is searched and none is in front", () => {
    const targets = codeSearchTargets(world(spaces), null);
    expect(
      targets.map((entry) => [entry.workspaceId, entry.front]).sort(),
    ).toEqual([
      ["w-api", false],
      ["w-web", false],
    ]);
  });

  test("a connection narrows the projects to its own", () => {
    const targets = codeSearchTargets(world(spaces), null, "remote");
    expect(targets.map((entry) => entry.workspaceId)).toEqual(["w-web"]);
  });

  test("an offline host and a room without files are kept with the reason", () => {
    const targets = codeSearchTargets(
      world([
        space("api", "local", "/srv/example/api", {
          capabilities: { files: false },
        } as Partial<WorldSpaceObject>),
        space("web", "remote", "/srv/example/web", { stale: true }),
      ]),
      null,
    );
    expect(targets.map((entry) => entry.unavailable).sort()).toEqual([
      "api on This computer has no files to search.",
      "devbox is offline; web was not searched.",
    ]);
  });
});

describe("searchCode", () => {
  test("no matches gives no rows and no notes", async () => {
    const found = await searchCode(
      [target("api", { front: true })],
      "zzqx",
      answering([], []),
    );
    expect(found).toEqual({ files: [], content: [], notes: [] });
  });

  test("finds files and lines, labelled with project and host when not in front", async () => {
    const opened: unknown[] = [];
    const found = await searchCode(
      [target("api")],
      "cart",
      answering(
        [{ path: "src/cart.ts" }],
        [
          {
            path: "src/cart.ts",
            line: 12,
            snippet: "export function cart() {",
          },
        ],
      ),
      (entry, path, line) => opened.push([entry.workspaceId, path, line]),
    );
    expect(found.files).toEqual([
      expect.objectContaining({
        path: "src/cart.ts",
        where: "api · This computer",
        workspaceId: "w-api",
      }),
    ]);
    expect(found.content[0]).toMatchObject({
      path: "src/cart.ts",
      line: 12,
      snippet: "export function cart() {",
    });
    found.content[0]!.open!();
    found.files[0]!.open!();
    expect(opened).toEqual([
      ["w-api", "/srv/example/src/cart.ts", 12],
      ["w-api", "/srv/example/src/cart.ts", undefined],
    ]);
  });

  test("a project in front has no project label on its rows", async () => {
    const found = await searchCode(
      [target("api", { front: true })],
      "cart",
      answering([{ path: "src/cart.ts" }], []),
    );
    expect(found.files[0]!.where).toBeUndefined();
  });

  test("an offline host is not asked, and the search says so", async () => {
    const asked: string[] = [];
    const found = await searchCode(
      [
        target("api"),
        target("web", {
          connectionId: "remote",
          hostLabel: "devbox",
          unavailable: "devbox is offline; web was not searched.",
        }),
      ],
      "cart",
      async (entry, mode) => {
        asked.push(`${entry.workspaceId}:${mode}`);
        return response([]);
      },
    );
    expect(asked.sort()).toEqual(["w-api:content", "w-api:files"]);
    expect(found.notes).toEqual(["devbox is offline; web was not searched."]);
  });

  test("a host that doesn't answer is said, and the others' finds stay", async () => {
    const found = await searchCode(
      [
        target("api"),
        target("web", { connectionId: "remote", hostLabel: "devbox" }),
      ],
      "cart",
      async (entry, mode) => {
        if (entry.connectionId === "remote") throw new Error("timed out");
        return response(mode === "files" ? [{ path: "src/cart.ts" }] : []);
      },
    );
    expect(found.files.map((hit) => hit.workspaceId)).toEqual(["w-api"]);
    expect(found.notes).toEqual([
      "devbox didn't answer; web was not fully searched.",
    ]);
  });

  test("a cut list keeps the first rows and says how many there were", async () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        path: `src/file${index}.ts`,
        line: index + 1,
        snippet: "cart",
      }));
    const found = await searchCode(
      [target("api", { front: true })],
      "cart",
      answering(many(8), many(14)),
    );
    expect(found.files).toHaveLength(CODE_SEARCH_LIMITS.files);
    expect(found.content).toHaveLength(CODE_SEARCH_LIMITS.lines);
    expect(found.files[0]!.path).toBe("src/file0.ts");
    expect(found.notes).toEqual([
      "Showing 6 of 8 files. Type more to narrow.",
      "Showing 10 of 14 lines. Type more to narrow.",
    ]);
  });

  test("a list the host cut is said even when it fits", async () => {
    const found = await searchCode(
      [target("api", { front: true })],
      "cart",
      answering([{ path: "src/cart.ts" }], [], true),
    );
    expect(found.notes).toEqual([
      "Showing 1 of 1+ files. Type more to narrow.",
    ]);
  });

  test("too many projects: the first ones are asked and the rest are said", async () => {
    const asked = new Set<string>();
    const targets = Array.from({ length: 7 }, (_, index) =>
      target(`p${index}`),
    );
    const found = await searchCode(targets, "cart", async (entry) => {
      asked.add(entry.workspaceId);
      return response([]);
    });
    expect(asked.size).toBe(CODE_SEARCH_LIMITS.projects);
    expect(found.notes).toEqual([
      "Searched 5 of 7 projects. Select a room to search its project.",
    ]);
  });
});
