import { describe, expect, test } from "bun:test";
import type { FilePreview } from "../../types";
import {
  fileViewerReadSpace,
  fileViewerTitle,
  isMissingFileError,
  keepUnchangedPreview,
  type FileViewerSpace,
} from "./fileViewerRead";

const space = (
  connectionId: string,
  nativeId: string,
  extra: Partial<FileViewerSpace> = {},
): FileViewerSpace => ({
  connectionId,
  nativeId,
  generation: 3,
  label: `Room ${nativeId}`,
  ...extra,
});

describe("file viewer reads", () => {
  test("reads through the room's own published space", () => {
    const spaces = [space("local", "w0"), space("local", "w1")];
    expect(
      fileViewerReadSpace({ connectionId: "local", workspaceId: "w1" }, spaces),
    ).toBe(spaces[1]!);
  });

  test("a closed room reads through another room on the same connection only", () => {
    const spaces = [
      space("remote", "w1"),
      space("local", "w2", { stale: true }),
      space("local", "w3"),
    ];
    expect(
      fileViewerReadSpace({ connectionId: "local", workspaceId: "w1" }, spaces)
        ?.nativeId,
    ).toBe("w3");
    expect(
      fileViewerReadSpace({ connectionId: "other", workspaceId: "w1" }, spaces),
    ).toBeNull();
    expect(
      fileViewerReadSpace({ connectionId: "local", workspaceId: "w2" }, [
        space("local", "w2", { stale: true }),
      ]),
    ).toBeNull();
  });

  test("the title is the room's published name", () => {
    const spaces = [space("local", "w1", { label: "Docs" })];
    expect(
      fileViewerTitle({ connectionId: "local", workspaceId: "w1" }, spaces),
    ).toBe("Files · Docs");
    expect(
      fileViewerTitle({ connectionId: "local", workspaceId: "gone" }, spaces),
    ).toBe("Files");
  });

  test("knows a deleted file", () => {
    expect(isMissingFileError("File not found: /repo/a.md")).toBe(true);
    expect(isMissingFileError("ENOENT: no such file")).toBe(true);
    expect(isMissingFileError("Host offline")).toBe(false);
  });

  test("keeps the shown preview while the file is unchanged", () => {
    const preview = {
      path: "/repo/a.md",
      root: "/repo",
      size: 3,
      mtime_ms: 10,
      text: "abc",
    } as FilePreview;
    const same = { ...preview };
    const changed = { ...preview, mtime_ms: 11, text: "abd" };
    expect(keepUnchangedPreview(preview, same)).toBe(preview);
    expect(keepUnchangedPreview(preview, changed)).toBe(changed);
    expect(keepUnchangedPreview(null, same)).toBe(same);
  });
});
