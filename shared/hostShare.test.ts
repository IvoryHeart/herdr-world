import { expect, test } from "bun:test";
import { parseHostShare, shareDetail, shareMarkText } from "./hostShare";

const share = {
  shareId: "demo",
  role: "owner",
  access: "shared-account",
  engine: "docker",
} as const;

test("a share parses back, and each field is checked on its own", () => {
  expect(parseHostShare(share)).toEqual(share);
  expect(parseHostShare({ ...share, role: "recipient" })).toMatchObject({
    role: "recipient",
  });
  for (const bad of [
    null,
    "owner",
    [],
    { ...share, role: "admin" },
    { ...share, access: "everyone" },
    { ...share, engine: "lxc" },
    { ...share, shareId: "Not A Slug" },
    { ...share, shareId: 4 },
    { role: "owner" },
  ])
    expect(parseHostShare(bad)).toBeNull();
});

test("the mark names the access mode and a shared account warns of trust", () => {
  expect(shareMarkText(share)).toBe("Shared · shared account");
  expect(shareDetail(share)).toContain("trusted teammates only");
  expect(shareMarkText({ ...share, access: "per-person" })).toBe(
    "Shared · per person",
  );
  expect(shareDetail({ ...share, access: "per-person" })).not.toContain(
    "trusted teammates only",
  );
});
