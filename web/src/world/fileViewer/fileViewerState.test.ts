import { describe, expect, test } from "bun:test";
import {
  EMPTY_FILE_VIEWER,
  FILE_VIEWER_EXPANDED_LIMIT,
  FILE_VIEWER_FILE_LIMIT,
  FILE_VIEWER_PANE_LIMIT,
  FILE_VIEWER_STORAGE_KEY,
  chooseViewerWorktree,
  closeViewerFile,
  closeViewerWindow,
  createFileViewerStore,
  expandViewerFolders,
  fileViewerPaneKey,
  livePaneIds,
  openFileInViewer,
  parseFileViewer,
  pruneFileViewer,
  scrollViewerFile,
  selectViewerFile,
  serializeFileViewer,
  spacesViewerPaneId,
} from "./fileViewerState";

const pane = { connectionId: "local", paneId: "p1", workspaceId: "w1" };
const key = fileViewerPaneKey(pane);
const open = (state = EMPTY_FILE_VIEWER, path = "/repo/a.md", extra = {}) =>
  openFileInViewer(state, { ...pane, path, ...extra });

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => void values.set(name, value),
  };
}

describe("file viewer state", () => {
  test("opening a file opens its pane's window beside the agent", () => {
    const state = open(EMPTY_FILE_VIEWER, "/repo/a.md", {
      line: 4,
      besideId: "agent-1",
    });
    expect(state.open).toEqual([key]);
    expect(state.windows[key]).toEqual({ besideId: "agent-1", focus: 1 });
    expect(state.panes[0]).toMatchObject({
      key,
      paneId: "p1",
      workspaceId: "w1",
      activePath: "/repo/a.md",
      files: [{ path: "/repo/a.md", line: 4 }],
    });
  });

  test("more files become tabs; reopening one selects it and raises the window", () => {
    let state = open(EMPTY_FILE_VIEWER, "/repo/a.md", { besideId: "agent-1" });
    state = open(state, "/repo/b.ts", { besideId: "agent-2" });
    state = open(state, "/repo/a.md", { fragment: "usage" });
    expect(state.panes[0]?.files.map((file) => file.path)).toEqual([
      "/repo/a.md",
      "/repo/b.ts",
    ]);
    expect(state.panes[0]?.activePath).toBe("/repo/a.md");
    expect(state.panes[0]?.files[0]).toEqual({
      path: "/repo/a.md",
      fragment: "usage",
    });
    // The window stays where it first opened and is raised on every open.
    expect(state.windows[key]).toEqual({ besideId: "agent-1", focus: 3 });
    expect(state.open).toEqual([key]);
  });

  test("each pane has its own viewer, keyed by connection and pane, not room", () => {
    let state = open();
    state = openFileInViewer(state, { ...pane, paneId: "p2", path: "/b" });
    state = openFileInViewer(state, {
      ...pane,
      connectionId: "remote",
      path: "/c",
    });
    expect(state.open).toEqual([
      key,
      fileViewerPaneKey({ ...pane, paneId: "p2" }),
      fileViewerPaneKey({ ...pane, connectionId: "remote" }),
    ]);
    expect(state.panes.map((entry) => entry.files[0]?.path)).toEqual([
      "/c",
      "/b",
      "/repo/a.md",
    ]);
    // A pane moved to another room keeps its viewer and reads in its new room.
    state = openFileInViewer(state, { ...pane, workspaceId: "w2", path: "/d" });
    expect(state.panes[0]).toMatchObject({ key, workspaceId: "w2" });
    expect(state.panes[0]?.files).toHaveLength(2);
  });

  test("an open with no pane uses the room's own viewer", () => {
    const state = openFileInViewer(EMPTY_FILE_VIEWER, {
      connectionId: "local",
      workspaceId: "w1",
      path: "/a",
    });
    expect(state.panes[0]?.paneId).toBe("room:w1");
    expect(state.open).toEqual([
      fileViewerPaneKey({ connectionId: "local", workspaceId: "w1" }),
    ]);
  });

  test("Spaces uses the room's active pane", () => {
    const panes = [
      { pane_id: "p1", workspace_id: "w1" },
      { pane_id: "p2", workspace_id: "w2" },
    ];
    expect(spacesViewerPaneId(panes, "p1", "w1")).toBe("p1");
    expect(spacesViewerPaneId(panes, "p2", "w1")).toBeUndefined();
    expect(spacesViewerPaneId(panes, undefined, "w1")).toBeUndefined();
  });

  test("refuses a request without a path, connection or room", () => {
    expect(open(EMPTY_FILE_VIEWER, "")).toBe(EMPTY_FILE_VIEWER);
    expect(
      openFileInViewer(EMPTY_FILE_VIEWER, {
        connectionId: "",
        workspaceId: "w1",
        path: "/a",
      }),
    ).toBe(EMPTY_FILE_VIEWER);
    expect(open(EMPTY_FILE_VIEWER, `/${"x".repeat(5000)}`)).toBe(
      EMPTY_FILE_VIEWER,
    );
  });

  test("selecting and closing tabs; the last tab closes the window", () => {
    let state = open(open(open(), "/repo/b.ts"), "/repo/c.ts");
    state = selectViewerFile(state, key, "/repo/b.ts");
    expect(state.panes[0]?.activePath).toBe("/repo/b.ts");
    expect(selectViewerFile(state, key, "/elsewhere")).toBe(state);
    state = closeViewerFile(state, key, "/repo/b.ts");
    expect(state.panes[0]?.activePath).toBe("/repo/c.ts");
    state = closeViewerFile(state, key, "/repo/a.md");
    expect(state.panes[0]?.activePath).toBe("/repo/c.ts");
    state = closeViewerFile(state, key, "/repo/c.ts");
    expect(state.panes[0]?.files).toEqual([]);
    expect(state.open).toEqual([]);
    expect(state.windows).toEqual({});
  });

  test("closing the window keeps the pane's tabs for the next open", () => {
    let state = open(open(), "/repo/b.ts");
    state = closeViewerWindow(state, key);
    expect(state.open).toEqual([]);
    expect(state.panes[0]?.files).toHaveLength(2);
    state = open(state, "/repo/c.ts", { besideId: "agent-3" });
    expect(state.panes[0]?.files.map((file) => file.path)).toEqual([
      "/repo/a.md",
      "/repo/b.ts",
      "/repo/c.ts",
    ]);
    expect(state.windows[key]).toEqual({ besideId: "agent-3", focus: 1 });
  });

  test("remembers scroll; a reopen without a place keeps it, a line replaces it", () => {
    let state = open(EMPTY_FILE_VIEWER, "/repo/a.md", { line: 9 });
    state = scrollViewerFile(state, key, "/repo/a.md", 420.4);
    expect(state.panes[0]?.files[0]).toEqual({
      path: "/repo/a.md",
      scroll: 420,
    });
    expect(scrollViewerFile(state, key, "/repo/a.md", 420)).toBe(state);
    expect(scrollViewerFile(state, key, "/missing", 10)).toBe(state);
    state = open(state, "/repo/a.md");
    expect(state.panes[0]?.files[0]).toEqual({
      path: "/repo/a.md",
      scroll: 420,
    });
    state = open(state, "/repo/a.md", { line: 3 });
    expect(state.panes[0]?.files[0]).toEqual({ path: "/repo/a.md", line: 3 });
  });

  test("remembers the tree's open folders and the chosen worktree per pane", () => {
    let state = expandViewerFolders(EMPTY_FILE_VIEWER, pane, [
      "",
      "src",
      "src",
    ]);
    expect(state.panes[0]).toMatchObject({ key, expanded: ["", "src"] });
    // The same folders in another order change nothing, nor move the pane.
    const other = expandViewerFolders(state, { ...pane, paneId: "p2" }, [
      "docs",
    ]);
    expect(expandViewerFolders(other, pane, ["src", ""])).toBe(other);
    const many = Array.from({ length: 100 }, (_, index) => `d${index}`);
    expect(
      expandViewerFolders(state, pane, many).panes[0]?.expanded,
    ).toHaveLength(FILE_VIEWER_EXPANDED_LIMIT);
    state = chooseViewerWorktree(state, pane, "candidate-1");
    expect(state.panes[0]).toMatchObject({ key, worktree: "candidate-1" });
    expect(chooseViewerWorktree(state, pane, "")).toBe(state);
    expect(state.open).toEqual([]);
  });

  test("forgets closed panes only on a fully observed connection", () => {
    let state = open();
    state = openFileInViewer(state, { ...pane, paneId: "p2", path: "/b" });
    state = openFileInViewer(state, {
      connectionId: "local",
      workspaceId: "w1",
      path: "/c",
    });
    state = openFileInViewer(state, {
      ...pane,
      connectionId: "remote",
      paneId: "p9",
      path: "/d",
    });
    const pruned = pruneFileViewer(state, (connectionId) =>
      connectionId === "local" ? livePaneIds(["p1"], ["w1"]) : null,
    );
    expect(pruned.panes.map((entry) => entry.paneId)).toEqual([
      "p9",
      "room:w1",
      "p1",
    ]);
    expect(pruned.open).not.toContain(
      fileViewerPaneKey({ ...pane, paneId: "p2" }),
    );
    expect(
      pruneFileViewer(pruned, () => livePaneIds(["p1", "p9"], ["w1"])),
    ).toBe(pruned);
  });

  test("bounds tabs per pane and remembered panes", () => {
    let state = EMPTY_FILE_VIEWER;
    for (let index = 0; index <= FILE_VIEWER_FILE_LIMIT; index += 1)
      state = open(state, `/repo/${index}.ts`);
    const files = state.panes[0]?.files.map((file) => file.path) ?? [];
    expect(files).toHaveLength(FILE_VIEWER_FILE_LIMIT);
    expect(files).not.toContain("/repo/0.ts");
    expect(files.at(-1)).toBe(`/repo/${FILE_VIEWER_FILE_LIMIT}.ts`);
    for (let index = 0; index <= FILE_VIEWER_PANE_LIMIT; index += 1)
      state = openFileInViewer(state, {
        ...pane,
        paneId: `pane-${index}`,
        path: "/a",
      });
    expect(state.panes).toHaveLength(FILE_VIEWER_PANE_LIMIT);
    expect(state.panes.some((entry) => entry.key === key)).toBe(false);
  });

  test("remembers tabs, scroll, folders and worktree across reloads, never windows or notices", () => {
    let state = open(EMPTY_FILE_VIEWER, "/repo/a.md", { line: 7 });
    state = open(state, "/repo/missing.md", { error: "File not found" });
    state = open(state, "/repo/b.ts");
    state = scrollViewerFile(state, key, "/repo/b.ts", 80);
    state = expandViewerFolders(state, pane, ["src"]);
    state = chooseViewerWorktree(state, pane, "candidate-1");
    state = expandViewerFolders(state, { ...pane, paneId: "p2" }, []);
    const restored = parseFileViewer(serializeFileViewer(state));
    expect(restored.open).toEqual([]);
    expect(restored.panes).toEqual([
      {
        key,
        connectionId: "local",
        paneId: "p1",
        workspaceId: "w1",
        files: [
          { path: "/repo/a.md", line: 7 },
          { path: "/repo/b.ts", scroll: 80 },
        ],
        activePath: "/repo/b.ts",
        expanded: ["src"],
        worktree: "candidate-1",
      },
    ]);
  });

  test("reads an entry stored per room as that room's viewer", () => {
    const parsed = parseFileViewer(
      JSON.stringify([{ c: "local", w: "w1", f: [{ p: "/a" }] }]),
    );
    expect(parsed.panes).toEqual([
      {
        key: fileViewerPaneKey({ connectionId: "local", workspaceId: "w1" }),
        connectionId: "local",
        paneId: "room:w1",
        workspaceId: "w1",
        files: [{ path: "/a" }],
        activePath: "/a",
      },
    ]);
  });

  test("ignores damaged stored values", () => {
    expect(parseFileViewer("not json")).toBe(EMPTY_FILE_VIEWER);
    expect(parseFileViewer('{"c":1}')).toBe(EMPTY_FILE_VIEWER);
    const parsed = parseFileViewer(
      JSON.stringify([
        null,
        { c: "local", p: "p1", w: "", f: [{ p: "/a" }] },
        {
          c: "local",
          p: "p1",
          w: "w1",
          f: [{ p: "" }, { p: "/a", l: -2, s: "x" }, { p: "/a" }],
          a: "/gone",
          e: [3, "src"],
          t: 5,
        },
        { c: "local", p: "p1", w: "w1", f: [{ p: "/dup" }] },
        { c: "local", p: "p3", w: "w1", f: [] },
      ]),
    );
    expect(parsed.panes).toEqual([
      {
        key,
        connectionId: "local",
        paneId: "p1",
        workspaceId: "w1",
        files: [{ path: "/a" }],
        activePath: "/a",
        expanded: ["src"],
      },
    ]);
  });

  test("the store persists changes and survives a failing storage", () => {
    const storage = memoryStorage();
    const store = createFileViewerStore(storage);
    let notified = 0;
    store.subscribe(() => {
      notified += 1;
    });
    store.open({ ...pane, path: "/repo/a.md" });
    expect(notified).toBe(1);
    expect(storage.values.get(FILE_VIEWER_STORAGE_KEY)).toBe(
      serializeFileViewer(store.getState()),
    );
    store.expand(pane, ["src"]);
    store.chooseWorktree(pane, "candidate-1");
    const again = createFileViewerStore(storage);
    expect(again.pane(pane)).toMatchObject({
      activePath: "/repo/a.md",
      expanded: ["src"],
      worktree: "candidate-1",
    });
    expect(again.pane({ ...pane, paneId: "p2" })).toBeNull();
    const broken = createFileViewerStore({
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
    });
    broken.open({ ...pane, path: "/repo/a.md" });
    expect(broken.getState().open).toEqual([key]);
  });
});
