import { expect, test } from "bun:test";
import type { AttachmentUpload } from "../attachmentUploads";
import {
  attachmentFailureGroups,
  attachmentFailureTitle,
} from "./attachmentFailures";

const upload = (
  name: string,
  status: AttachmentUpload["status"],
  error: string | null = null,
): AttachmentUpload => ({
  id: name,
  name,
  size: 10,
  loaded: 0,
  status,
  error,
});

test("files that failed for the same reason are one group in plain words", () => {
  const groups = attachmentFailureGroups([
    upload("a.png", "failed", "connection changed during upload"),
    upload("b.png", "done"),
    upload("c.png", "failed", "connection changed during upload"),
    upload("d.txt", "failed", "disk full"),
    upload("e.png", "uploading"),
    upload("f.jpg", "failed", "connection changed during upload"),
  ]);
  expect(
    groups.map((group) => [group.reason, group.uploads.map((u) => u.name)]),
  ).toEqual([
    ["The connection changed.", ["a.png", "c.png", "f.jpg"]],
    ["Disk full.", ["d.txt"]],
  ]);
  expect(attachmentFailureTitle(groups[0]!.uploads)).toBe(
    "3 images didn't upload.",
  );
  expect(attachmentFailureTitle(groups[1]!.uploads)).toBe(
    "d.txt didn't upload.",
  );
});

test("a mixed group counts files", () => {
  expect(
    attachmentFailureTitle([
      upload("a.png", "failed", "x"),
      upload("notes.md", "failed", "x"),
    ]),
  ).toBe("2 files didn't upload.");
});
