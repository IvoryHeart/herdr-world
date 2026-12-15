import { expect, test } from "bun:test";
import {
  namesFolder,
  parseWorldShares,
  shareSizeText,
  worldShareUrl,
  type WorldShare,
} from "./worldShares";

const share: WorldShare = {
  id: "share-0123456789abcdef0123",
  agent_id: "a-1",
  name: "shot.png",
  size: 2048,
  type: "image/png",
  kind: "image",
  caption: null,
  by: "agent",
  shared_at: 1,
  expires_at: 2,
  state: "shared",
};

test("the replica keeps only well-formed shares, and never a path", () => {
  expect(parseWorldShares(undefined)).toBeUndefined();
  expect(
    parseWorldShares([
      share,
      { ...share, id: "share-../../etc" },
      { ...share, kind: "script" },
      { ...share, by: "someone" },
      { ...share, caption: "" },
      // World says whether the copy is still served; a view never guesses.
      { ...share, state: undefined },
      { ...share, state: "gone" },
      { ...share, stored: "/tmp/x", source: "/work/x" },
    ]),
  ).toEqual([share, share]);
  expect(parseWorldShares([{ ...share, state: "expired" }])).toEqual([
    { ...share, state: "expired" },
  ]);
});

test("links stay on World's origin and sizes read plainly", () => {
  expect(worldShareUrl(share.id)).toBe(`/api/world/shares/${share.id}`);
  expect(worldShareUrl(share.id, true)).toBe(
    `/api/world/shares/${share.id}?download=1`,
  );
  expect(shareSizeText(12)).toBe("12 B");
  expect(shareSizeText(2048)).toBe("2.0 KB");
  expect(shareSizeText(25 * 1024 * 1024)).toBe("25 MB");
});

test("a path ending in `/`, `.` or `..` names a folder, never the file before it (#1837)", () => {
  for (const path of [
    "/w/abc.txt/",
    "/w/abc.txt/.",
    "/w/abc.txt/..",
    ".",
    "..",
    "abc.txt//",
  ])
    expect(namesFolder(path)).toBe(true);
  for (const path of [
    "/w/abc.txt",
    "/w/.env",
    "/w/..notes",
    "a/../b.txt",
    "abc.txt",
  ])
    expect(namesFolder(path)).toBe(false);
});
