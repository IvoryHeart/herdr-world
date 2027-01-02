import { afterEach, describe, expect, test } from "bun:test";
import type { MemoryClient } from "../memory/memoryClient";
import { setMemoryClientForTests } from "../memory/memoryClient";
import type { ConnectionClient } from "../../api";
import type { FilePreview } from "../../types";
import { textFingerprint } from "../../../../shared/textFingerprint";
import {
  fileViewerReadOnly,
  libraryReadOnly,
  readLibraryItem,
  saveLibraryItem,
  saveViewerFile,
} from "./fileViewerSave";

const target = { connection_id: "host-a", connection_generation: 3 };
const note = { sourceId: "notes", path: "plans/today.md" };

function preview(overrides: Partial<FilePreview> = {}): FilePreview {
  return {
    workspace_id: "room-a",
    checkout_path: "/work/example",
    root: "/work/example",
    path: "src/app.ts",
    size: 5,
    mtime_ms: 1,
    text: "hello",
    binary: false,
    truncated: false,
    ...overrides,
  };
}

function client(answer: (method: string, params: unknown) => unknown) {
  const calls: { method: string; params: unknown }[] = [];
  const connection = {
    connectionId: "host-a",
    generation: 3,
    serverRuntimeGeneration: null,
    call: async (method: string, params?: Record<string, unknown>) => {
      calls.push({ method, params });
      return answer(method, params);
    },
  } as unknown as ConnectionClient;
  return { connection, calls };
}

function memory(overrides: Partial<MemoryClient>): MemoryClient {
  const refuse = () => Promise.reject(new Error("unavailable: no"));
  return {
    list: refuse,
    search: refuse,
    read: refuse,
    create: refuse,
    update: refuse,
    remove: refuse,
    ...overrides,
  };
}

afterEach(() => setMemoryClientForTests(null));

describe("file viewer read-only reasons (#2035)", () => {
  test("text files edit; folders, binary, images and big files stay read-only", () => {
    expect(fileViewerReadOnly(null)).toBe("Not read yet");
    expect(fileViewerReadOnly(preview())).toBeNull();
    expect(fileViewerReadOnly(preview({ type: "directory", text: null }))).toBe(
      "A folder",
    );
    expect(fileViewerReadOnly(preview({ binary: true, text: null }))).toBe(
      "Binary files are read-only here",
    );
    expect(
      fileViewerReadOnly(preview({ image_data_url: "data:image/png;base64," })),
    ).toBe("Binary files are read-only here");
    // A preview that omits its text is not text to edit.
    const withoutText: Partial<FilePreview> = preview();
    delete withoutText.text;
    expect(fileViewerReadOnly(withoutText as FilePreview)).toBe(
      "Binary files are read-only here",
    );
    expect(fileViewerReadOnly(preview({ truncated: true }))).toBe(
      "Big files are read-only here",
    );
  });

  test("a Library note edits unless the host refuses or it is not Markdown", () => {
    expect(libraryReadOnly(note, undefined)).toBeNull();
    expect(libraryReadOnly(note, "This host's Library is read-only")).toBe(
      "This host's Library is read-only",
    );
    expect(libraryReadOnly({ ...note, path: "settings.json" }, undefined)).toBe(
      "Only Markdown notes are edited here",
    );
  });
});

describe("saving a file through World (#2035)", () => {
  test("sends file.write as a World action on the file's own connection", async () => {
    const { connection, calls } = client(() => ({ fingerprint: "7-abc" }));
    expect(
      await saveViewerFile(
        connection,
        "room-a",
        "/work/example/a.ts",
        "new",
        "5-x",
      ),
    ).toEqual({ base: "7-abc" });
    expect(calls).toEqual([
      {
        method: "world.act",
        params: {
          verb: "file.write",
          params: {
            workspace_id: "room-a",
            path: "/work/example/a.ts",
            text: "new",
            base: "5-x",
          },
        },
      },
    ]);
  });

  test("names the saved text when the host does not say, and reports a changed file", async () => {
    const quiet = client(() => null);
    expect(
      await saveViewerFile(quiet.connection, "room-a", "a.ts", "new", "b"),
    ).toEqual({
      base: textFingerprint("new"),
    });
    const changed = client(() => {
      throw new Error("The file changed on disk since it was opened");
    });
    expect(
      await saveViewerFile(changed.connection, "room-a", "a.ts", "x", "b"),
    ).toEqual({
      changed: true,
      message: "The file changed on disk since it was opened",
    });
    const offline = client(() => {
      throw new Error("Host offline");
    });
    expect(
      await saveViewerFile(offline.connection, "room-a", "a.ts", "x", "b"),
    ).toEqual({
      changed: false,
      message: "Host offline",
    });
  });
});

describe("Library notes in the viewer (#2035)", () => {
  test("read as a preview with the revision they were read at", async () => {
    setMemoryClientForTests(
      memory({
        read: async () => ({
          ...target,
          source_id: note.sourceId,
          path: note.path,
          content: "# Today",
          revision: "r1",
          size: 7,
          modified_at: 10,
        }),
      }),
    );
    const read = await readLibraryItem(target, note);
    expect(read.revision).toBe("r1");
    expect(read.preview).toMatchObject({
      path: note.path,
      text: "# Today",
      binary: false,
      truncated: false,
    });
  });

  test("save over their revision; a conflict is a changed file", async () => {
    const updates: unknown[] = [];
    setMemoryClientForTests(
      memory({
        update: async (...args) => {
          updates.push(args);
          return {
            ...target,
            source_id: note.sourceId,
            path: note.path,
            status: "updated",
            revision: "r2",
          };
        },
      }),
    );
    expect(await saveLibraryItem(target, note, "# New", "r1")).toEqual({
      base: "r2",
    });
    expect(updates).toEqual([
      [target, note.sourceId, note.path, "r1", "# New"],
    ]);

    setMemoryClientForTests(
      memory({
        update: () => Promise.reject(new Error("conflict: The note changed")),
      }),
    );
    expect(await saveLibraryItem(target, note, "# New", "r1")).toEqual({
      changed: true,
      message: "The note changed",
    });
  });

  test("read the new revision when the host does not say it", async () => {
    setMemoryClientForTests(
      memory({
        update: async () => ({
          ...target,
          source_id: note.sourceId,
          path: note.path,
          status: "updated",
          revision: null,
        }),
        read: async () => ({
          ...target,
          source_id: note.sourceId,
          path: note.path,
          content: "# New",
          revision: "r3",
          size: 5,
          modified_at: 11,
        }),
      }),
    );
    expect(await saveLibraryItem(target, note, "# New", "r1")).toEqual({
      base: "r3",
    });
  });
});
