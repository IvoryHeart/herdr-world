import { describe, expect, test } from "bun:test";
import {
  EMPTY_FILE_VIEWER,
  FILE_VIEWER_EXPANDED_LIMIT,
  FILE_VIEWER_FILE_LIMIT,
  FILE_VIEWER_PANE_LIMIT,
  FILE_VIEWER_RULES_TAB,
  changeViewerDraft,
  chooseViewerLibraryProject,
  chooseViewerRoot,
  chooseViewerSide,
  chooseViewerWorktree,
  closeViewerFile,
  closeViewerWindow,
  createFileViewerStore,
  editViewerFile,
  expandViewerFolders,
  fileViewerDirty,
  fileViewerDraftsFull,
  fileViewerPaneKey,
  livePaneIds,
  openLibraryRules,
  openFileInViewer,
  pruneFileViewer,
  resetViewerDraft,
  savedViewerDraft,
  scrollViewerFile,
  selectViewerFile,
  showViewerDraft,
  showViewerNavigator,
  spacesFileViewerPane,
  spacesViewerPaneId,
} from "./fileViewerState";

const pane = { connectionId: "local", paneId: "p1", workspaceId: "w1" };
const key = fileViewerPaneKey(pane);
const open = (state = EMPTY_FILE_VIEWER, path = "/repo/a.md", extra = {}) =>
  openFileInViewer(state, { ...pane, path, ...extra });

describe("file viewer state", () => {
  test("opening a file opens its pane's window beside the agent", () => {
    const state = open(EMPTY_FILE_VIEWER, "/repo/a.md", {
      line: 4,
      besideId: "agent-1",
    });
    expect(state.open).toEqual([key]);
    expect(state.windows[key]).toEqual({
      besideId: "agent-1",
      focus: 1,
      opened: 1,
    });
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
    expect(state.windows[key]).toEqual({
      besideId: "agent-1",
      focus: 3,
      opened: 3,
    });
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

  test("Spaces docks the viewer a file last opened in", () => {
    const inspector = { connectionId: "local", workspaceId: "w2" };
    const other = fileViewerPaneKey(inspector);
    expect(
      spacesFileViewerPane(EMPTY_FILE_VIEWER, [inspector, pane]),
    ).toBeUndefined();
    // The focused room's viewer shows while the Inspector's room has none.
    let state = open();
    expect(spacesFileViewerPane(state, [inspector, pane])?.key).toBe(key);
    // The Inspector shows room B: a file opened from its tree shows, though
    // room A is focused.
    state = openFileInViewer(state, { ...inspector, path: "/other/b.md" });
    expect(spacesFileViewerPane(state, [inspector, pane])?.key).toBe(other);
    // Then a path clicked in room A's terminal opens in A's pane viewer: A's
    // file shows, not B's.
    state = open(state, "/repo/c.md");
    const shown = spacesFileViewerPane(state, [inspector, pane]);
    expect(shown?.key).toBe(key);
    expect(shown?.activePath).toBe("/repo/c.md");
    // Choosing a tab, scrolling or opening tree folders is no open.
    state = selectViewerFile(state, other, "/other/b.md");
    state = scrollViewerFile(state, other, "/other/b.md", 40);
    state = expandViewerFolders(state, inspector, ["/other"]);
    expect(spacesFileViewerPane(state, [inspector, pane])?.key).toBe(key);
    // Another open from the Inspector tree shows B's viewer again.
    state = openFileInViewer(state, { ...inspector, path: "/other/d.md" });
    expect(spacesFileViewerPane(state, [inspector, pane])?.key).toBe(other);
    // Without an Inspector, or once its viewer closes, the focused room's.
    expect(spacesFileViewerPane(state, [undefined, pane])?.key).toBe(key);
    state = closeViewerWindow(state, other);
    expect(spacesFileViewerPane(state, [inspector, pane])?.key).toBe(key);
    // Another room's open viewer never shows for the focused room.
    state = closeViewerWindow(state, key);
    state = openFileInViewer(state, { ...inspector, path: "/other/b.md" });
    expect(spacesFileViewerPane(state, [undefined, pane])).toBeUndefined();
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
    expect(state.windows[key]).toEqual({
      besideId: "agent-3",
      focus: 1,
      opened: 1,
    });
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

  test("keeps the tree's open folders and the picked checkout per pane", () => {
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

  test("bounds tabs per pane and kept panes", () => {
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

  test("the store keeps panes in page memory only; a new page starts fresh", () => {
    const store = createFileViewerStore();
    let notified = 0;
    store.subscribe(() => {
      notified += 1;
    });
    store.open({ ...pane, path: "/repo/a.md" });
    expect(notified).toBe(1);
    store.expand(pane, ["src"]);
    store.chooseWorktree(pane, "candidate-1");
    expect(store.pane(pane)).toMatchObject({
      activePath: "/repo/a.md",
      expanded: ["src"],
      worktree: "candidate-1",
    });
    expect(store.getState().open).toEqual([key]);
    // Nothing is stored (#1988): a reload is a new store with nothing in it.
    const reloaded = createFileViewerStore();
    expect(reloaded.getState()).toBe(EMPTY_FILE_VIEWER);
    expect(reloaded.pane(pane)).toBeNull();
  });
});

describe("file viewer drafts (#2035)", () => {
  const file = (state: ReturnType<typeof open>, path = "/repo/a.md") =>
    state.panes[0]?.files.find((entry) => entry.path === path);

  test("an edit keeps its draft with the tab, marked unsaved once changed", () => {
    let state = open();
    state = editViewerFile(state, key, "/repo/a.md", "one\n", "fp1");
    expect(file(state)?.draft).toEqual({
      text: "one\n",
      original: "one\n",
      base: "fp1",
      editing: true,
    });
    expect(fileViewerDirty(file(state)!)).toBe(false);
    state = changeViewerDraft(state, key, "/repo/a.md", "two\n");
    expect(fileViewerDirty(file(state)!)).toBe(true);
    // Starting the edit again keeps what was typed.
    state = showViewerDraft(state, key, "/repo/a.md", false);
    state = editViewerFile(state, key, "/repo/a.md", "disk\n", "fp2");
    expect(file(state)?.draft).toMatchObject({ text: "two\n", base: "fp1" });
    // Reopening the file from elsewhere keeps the draft too.
    state = open(state, "/repo/a.md", { line: 3 });
    expect(file(state)?.draft?.text).toBe("two\n");
  });

  test("a save moves the draft's start; typing since stays unsaved", () => {
    let state = editViewerFile(open(), key, "/repo/a.md", "one\n", "fp1");
    state = changeViewerDraft(state, key, "/repo/a.md", "two\n");
    state = savedViewerDraft(state, key, "/repo/a.md", "two\n", "fp2");
    expect(file(state)?.draft).toMatchObject({
      original: "two\n",
      base: "fp2",
    });
    expect(fileViewerDirty(file(state)!)).toBe(false);
    state = savedViewerDraft(
      state,
      key,
      "/repo/a.md",
      "one-and-a-half\n",
      "fp3",
    );
    expect(fileViewerDirty(file(state)!)).toBe(true);
  });

  test("reload takes the host's text; discard drops the draft", () => {
    let state = editViewerFile(open(), key, "/repo/a.md", "one\n", "fp1");
    state = changeViewerDraft(state, key, "/repo/a.md", "mine\n");
    state = resetViewerDraft(state, key, "/repo/a.md", {
      text: "theirs\n",
      base: "fp9",
    });
    expect(file(state)?.draft).toEqual({
      text: "theirs\n",
      original: "theirs\n",
      base: "fp9",
      editing: true,
    });
    state = resetViewerDraft(state, key, "/repo/a.md", null);
    expect(file(state)?.draft).toBeUndefined();
  });

  test("the tab limit closes saved files before unsaved ones", () => {
    let state = editViewerFile(open(), key, "/repo/a.md", "a", "fp");
    state = changeViewerDraft(state, key, "/repo/a.md", "a2");
    for (let index = 0; index < FILE_VIEWER_FILE_LIMIT; index += 1)
      state = open(state, `/repo/f${index}.ts`);
    const paths = state.panes[0]!.files.map((entry) => entry.path);
    expect(paths).toHaveLength(FILE_VIEWER_FILE_LIMIT);
    expect(paths).toContain("/repo/a.md");
    expect(paths).not.toContain("/repo/f0.ts");
  });

  test("unsaved drafts are never dropped: twelve edited tabs and a thirteenth keep every draft", () => {
    let state = EMPTY_FILE_VIEWER;
    const edited = Array.from(
      { length: FILE_VIEWER_FILE_LIMIT },
      (_, index) => `/repo/e${index}.ts`,
    );
    for (const path of edited) {
      state = open(state, path);
      state = editViewerFile(state, key, path, "old", `fp-${path}`);
      state = changeViewerDraft(state, key, path, `new ${path}`);
    }
    expect(fileViewerDraftsFull(state.panes[0]!, "/repo/thirteenth.ts")).toBe(
      true,
    );
    expect(fileViewerDraftsFull(state.panes[0]!, edited[0]!)).toBe(false);
    state = open(state, "/repo/thirteenth.ts");
    const files = state.panes[0]!.files;
    expect(files.map((entry) => entry.path)).toEqual([
      ...edited,
      "/repo/thirteenth.ts",
    ]);
    for (const path of edited)
      expect(file(state, path)?.draft?.text).toBe(`new ${path}`);
    // A thirteenth edit waits until one is saved, discarded or closed.
    expect(
      editViewerFile(state, key, "/repo/thirteenth.ts", "text", "fp13"),
    ).toBe(state);
    state = resetViewerDraft(state, key, edited[0]!, null);
    expect(fileViewerDraftsFull(state.panes[0]!, "/repo/thirteenth.ts")).toBe(
      false,
    );
    state = editViewerFile(state, key, "/repo/thirteenth.ts", "text", "fp13");
    expect(file(state, "/repo/thirteenth.ts")?.draft?.base).toBe("fp13");
  });

  test("saving one of twelve edited files frees its place for another edit", () => {
    let state = EMPTY_FILE_VIEWER;
    const edited = Array.from(
      { length: FILE_VIEWER_FILE_LIMIT },
      (_, index) => `/repo/e${index}.ts`,
    );
    for (const path of edited) {
      state = open(state, path);
      state = editViewerFile(state, key, path, "old", `fp-${path}`);
      state = changeViewerDraft(state, key, path, `new ${path}`);
    }
    state = open(state, "/repo/thirteenth.ts");
    expect(
      editViewerFile(state, key, "/repo/thirteenth.ts", "text", "fp13"),
    ).toBe(state);

    // Select and save one of the twelve: its draft stays, now unchanged.
    const saved = edited[3]!;
    state = selectViewerFile(state, key, saved);
    state = savedViewerDraft(state, key, saved, `new ${saved}`, "fp-saved");
    expect(file(state, saved)?.draft?.editing).toBe(true);
    expect(fileViewerDirty(file(state, saved)!)).toBe(false);

    // The thirteenth now edits.
    state = selectViewerFile(state, key, "/repo/thirteenth.ts");
    expect(fileViewerDraftsFull(state.panes[0]!, "/repo/thirteenth.ts")).toBe(
      false,
    );
    state = editViewerFile(state, key, "/repo/thirteenth.ts", "text", "fp13");
    state = changeViewerDraft(state, key, "/repo/thirteenth.ts", "text 2");
    expect(fileViewerDirty(file(state, "/repo/thirteenth.ts")!)).toBe(true);

    // The saved file holds no place any more: back at twelve unsaved
    // files, it waits too, and typing into it changes nothing.
    expect(fileViewerDraftsFull(state.panes[0]!, saved)).toBe(true);
    expect(changeViewerDraft(state, key, saved, "more")).toBe(state);
    expect(
      state.panes[0]!.files.filter((entry) => fileViewerDirty(entry)),
    ).toHaveLength(FILE_VIEWER_FILE_LIMIT);
  });

  test("a pane with unsaved changes outlives the kept-pane limit", () => {
    let state = editViewerFile(open(), key, "/repo/a.md", "a", "fp");
    state = changeViewerDraft(state, key, "/repo/a.md", "a2");
    for (let index = 0; index <= FILE_VIEWER_PANE_LIMIT; index += 1)
      state = openFileInViewer(state, {
        connectionId: "local",
        paneId: `other-${index}`,
        workspaceId: "w1",
        path: "/repo/x.ts",
      });
    expect(state.panes).toHaveLength(FILE_VIEWER_PANE_LIMIT);
    expect(
      state.panes.find((entry) => entry.key === key)?.files[0]?.draft?.text,
    ).toBe("a2");
  });

  test("one file, one tab: Files and the Library open the same tab and draft", () => {
    const library = { sourceId: "src-1", path: "MEMORY.md" };
    const path = "/work/example/notes/MEMORY.md";
    // Opened from Files first: the Library's open selects that tab.
    let state = open(EMPTY_FILE_VIEWER, path);
    state = editViewerFile(state, key, path, "one", "fp1");
    state = changeViewerDraft(state, key, path, "mine");
    state = open(state, path, { library });
    expect(state.panes[0]?.files).toHaveLength(1);
    expect(file(state, path)).toMatchObject({ draft: { text: "mine" } });
    expect(file(state, path)?.library).toBeUndefined();
    // Opened from the Library first: Files selects it, read the same way.
    let other = open(EMPTY_FILE_VIEWER, path, { library });
    other = editViewerFile(other, key, path, "one", "rev1");
    other = changeViewerDraft(other, key, path, "mine");
    other = open(other, path, { line: 2 });
    expect(other.panes[0]?.files).toEqual([
      {
        path,
        library,
        line: 2,
        draft: { text: "mine", original: "one", base: "rev1", editing: true },
      },
    ]);
  });

  test("the Library button opens the rules page on the Library side", () => {
    let state = open();
    state = chooseViewerLibraryProject(state, key, "proj-2");
    state = openLibraryRules(state, { ...pane, besideId: "agent-1" });
    const shown = state.panes[0]!;
    expect(shown.side).toBe("library");
    // The page follows the agent's project again.
    expect(shown.libraryProject).toBeUndefined();
    expect(shown.activePath).toBe(FILE_VIEWER_RULES_TAB);
    expect(shown.files.at(-1)).toEqual({
      path: FILE_VIEWER_RULES_TAB,
      rules: true,
    });
    expect(state.open).toEqual([key]);
    // Pressing it again raises the same tab, and it is never edited.
    const again = openLibraryRules(state, pane);
    expect(again.panes[0]?.files).toHaveLength(2);
    expect(editViewerFile(again, key, FILE_VIEWER_RULES_TAB, "x", "fp")).toBe(
      again,
    );
    // A file open cannot take the rules tab's place.
    expect(open(again, FILE_VIEWER_RULES_TAB)).toBe(again);
  });

  test("the navigator's root and visibility stay with the pane", () => {
    let state = open();
    expect(state.panes[0]?.root).toBeUndefined();
    state = chooseViewerRoot(state, key, "w2");
    expect(state.panes[0]?.root).toBe("w2");
    expect(chooseViewerRoot(state, key, "w2")).toBe(state);
    expect(state.panes[0]?.side).toBeUndefined();
    state = chooseViewerSide(state, key, "library");
    expect(state.panes[0]?.side).toBe("library");
    expect(chooseViewerSide(state, key, "library")).toBe(state);
    state = chooseViewerLibraryProject(state, key, "all");
    expect(state.panes[0]?.libraryProject).toBe("all");
    expect(state.panes[0]?.navigator).toBeUndefined();
    state = showViewerNavigator(state, key, false);
    expect(state.panes[0]?.navigator).toBe(false);
    state = showViewerNavigator(state, key, true);
    expect(state.panes[0]?.navigator).toBe(true);
  });
});
