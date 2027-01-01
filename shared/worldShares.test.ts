import { expect, test } from "bun:test";
import {
  namesFolder,
  parseChatNativeSends,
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
  send: null,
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

test("a share names the native send it came from, or none; text and Markdown are kinds (#1983)", () => {
  const send = {
    artefact: "artefact-0123456789abcdef",
    made_at: "2026-12-31T10:00:00.000Z",
  };
  const before: Partial<typeof share> = { ...share };
  delete before.send;
  expect(
    parseWorldShares([
      before,
      { ...share, send },
      { ...share, kind: "markdown" },
      { ...share, kind: "text" },
      { ...share, send: { artefact: "artefact-1", made_at: send.made_at } },
      { ...share, send: { artefact: send.artefact, made_at: "" } },
      { ...share, send: "artefact-0123456789abcdef" },
    ]),
  ).toEqual([
    share,
    { ...share, send },
    { ...share, kind: "markdown" },
    { ...share, kind: "text" },
  ]);
});

test("the send setting reads only its two values (#1983)", () => {
  expect(parseChatNativeSends("chat")).toBe("chat");
  expect(parseChatNativeSends("wait")).toBe("wait");
  for (const value of [undefined, null, "", "Chat", true, 1])
    expect(parseChatNativeSends(value)).toBeNull();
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
