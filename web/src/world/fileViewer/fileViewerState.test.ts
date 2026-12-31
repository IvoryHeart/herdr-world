import { describe, expect, test } from "bun:test";
import {
  EMPTY_FILE_VIEWER,
  FILE_VIEWER_FILE_LIMIT,
  FILE_VIEWER_ROOM_LIMIT,
  FILE_VIEWER_STORAGE_KEY,
  closeViewerFile,
  closeViewerRoom,
  createFileViewerStore,
  fileViewerRoomKey,
  openFileInViewer,
  parseFileViewer,
  selectViewerFile,
  serializeFileViewer,
} from "./fileViewerState";

const room = { connectionId: "local", workspaceId: "w1" };
const key = fileViewerRoomKey("local", "w1");
const open = (state = EMPTY_FILE_VIEWER, path = "/repo/a.md", extra = {}) =>
  openFileInViewer(state, { ...room, path, ...extra });

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => void values.set(name, value),
  };
}

describe("file viewer state", () => {
  test("opening a file opens its room's window beside the agent", () => {
    const state = open(EMPTY_FILE_VIEWER, "/repo/a.md", {
      line: 4,
      besideId: "agent-1",
    });
    expect(state.open).toEqual([key]);
    expect(state.windows[key]).toEqual({ besideId: "agent-1", focus: 1 });
    expect(state.rooms[0]).toMatchObject({
      key,
      activePath: "/repo/a.md",
      files: [{ path: "/repo/a.md", line: 4 }],
    });
  });

  test("more files become tabs; reopening one selects it and raises the window", () => {
    let state = open(EMPTY_FILE_VIEWER, "/repo/a.md", { besideId: "agent-1" });
    state = open(state, "/repo/b.ts", { besideId: "agent-2" });
    state = open(state, "/repo/a.md", { fragment: "usage" });
    expect(state.rooms[0]?.files.map((file) => file.path)).toEqual([
      "/repo/a.md",
      "/repo/b.ts",
    ]);
    expect(state.rooms[0]?.activePath).toBe("/repo/a.md");
    expect(state.rooms[0]?.files[0]).toEqual({
      path: "/repo/a.md",
      fragment: "usage",
    });
    // The window stays where it first opened and is raised on every open.
    expect(state.windows[key]).toEqual({ besideId: "agent-1", focus: 3 });
    expect(state.open).toEqual([key]);
  });

  test("each room has its own viewer", () => {
    let state = open();
    state = openFileInViewer(state, {
      connectionId: "remote",
      workspaceId: "w1",
      path: "/repo/a.md",
    });
    expect(state.open).toEqual([key, fileViewerRoomKey("remote", "w1")]);
    expect(state.rooms.map((entry) => entry.connectionId)).toEqual([
      "remote",
      "local",
    ]);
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
    expect(state.rooms[0]?.activePath).toBe("/repo/b.ts");
    expect(selectViewerFile(state, key, "/elsewhere")).toBe(state);
    state = closeViewerFile(state, key, "/repo/b.ts");
    expect(state.rooms[0]?.activePath).toBe("/repo/c.ts");
    state = closeViewerFile(state, key, "/repo/a.md");
    expect(state.rooms[0]?.activePath).toBe("/repo/c.ts");
    state = closeViewerFile(state, key, "/repo/c.ts");
    expect(state.rooms).toEqual([]);
    expect(state.open).toEqual([]);
    expect(state.windows).toEqual({});
  });

  test("closing the window keeps the room's tabs for the next open", () => {
    let state = open(open(), "/repo/b.ts");
    state = closeViewerRoom(state, key);
    expect(state.open).toEqual([]);
    expect(state.rooms[0]?.files).toHaveLength(2);
    state = open(state, "/repo/c.ts", { besideId: "agent-3" });
    expect(state.rooms[0]?.files.map((file) => file.path)).toEqual([
      "/repo/a.md",
      "/repo/b.ts",
      "/repo/c.ts",
    ]);
    expect(state.windows[key]).toEqual({ besideId: "agent-3", focus: 1 });
  });

  test("bounds tabs per room and remembered rooms", () => {
    let state = EMPTY_FILE_VIEWER;
    for (let index = 0; index <= FILE_VIEWER_FILE_LIMIT; index += 1)
      state = open(state, `/repo/${index}.ts`);
    const files = state.rooms[0]?.files.map((file) => file.path) ?? [];
    expect(files).toHaveLength(FILE_VIEWER_FILE_LIMIT);
    expect(files).not.toContain("/repo/0.ts");
    expect(files.at(-1)).toBe(`/repo/${FILE_VIEWER_FILE_LIMIT}.ts`);
    for (let index = 0; index <= FILE_VIEWER_ROOM_LIMIT; index += 1)
      state = openFileInViewer(state, {
        connectionId: "local",
        workspaceId: `room-${index}`,
        path: "/a",
      });
    expect(state.rooms).toHaveLength(FILE_VIEWER_ROOM_LIMIT);
    expect(state.rooms.some((entry) => entry.key === key)).toBe(false);
  });

  test("remembers tabs across reloads, never open windows or notices", () => {
    let state = open(EMPTY_FILE_VIEWER, "/repo/a.md", { line: 7 });
    state = open(state, "/repo/missing.md", { error: "File not found" });
    state = open(state, "/repo/b.ts");
    const restored = parseFileViewer(serializeFileViewer(state));
    expect(restored.open).toEqual([]);
    expect(restored.rooms).toEqual([
      {
        key,
        connectionId: "local",
        workspaceId: "w1",
        files: [{ path: "/repo/a.md", line: 7 }, { path: "/repo/b.ts" }],
        activePath: "/repo/b.ts",
      },
    ]);
  });

  test("ignores damaged stored values", () => {
    expect(parseFileViewer("not json")).toBe(EMPTY_FILE_VIEWER);
    expect(parseFileViewer('{"c":1}')).toBe(EMPTY_FILE_VIEWER);
    const parsed = parseFileViewer(
      JSON.stringify([
        null,
        { c: "local", w: "", f: [{ p: "/a" }] },
        {
          c: "local",
          w: "w1",
          f: [{ p: "" }, { p: "/a", l: -2 }, { p: "/a" }],
          a: "/gone",
        },
        { c: "local", w: "w1", f: [{ p: "/dup" }] },
      ]),
    );
    expect(parsed.rooms).toEqual([
      {
        key,
        connectionId: "local",
        workspaceId: "w1",
        files: [{ path: "/a" }],
        activePath: "/a",
      },
    ]);
  });

  test("the store persists tab changes and survives a failing storage", () => {
    const storage = memoryStorage();
    const store = createFileViewerStore(storage);
    let notified = 0;
    store.subscribe(() => {
      notified += 1;
    });
    store.open({ ...room, path: "/repo/a.md" });
    expect(notified).toBe(1);
    expect(storage.values.get(FILE_VIEWER_STORAGE_KEY)).toBe(
      serializeFileViewer(store.getState()),
    );
    const again = createFileViewerStore(storage);
    expect(again.getState().rooms[0]?.activePath).toBe("/repo/a.md");
    const broken = createFileViewerStore({
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
    });
    broken.open({ ...room, path: "/repo/a.md" });
    expect(broken.getState().open).toEqual([key]);
  });
});
