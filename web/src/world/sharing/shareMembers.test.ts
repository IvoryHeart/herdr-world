import { expect, test } from "bun:test";
import { me, other } from "./shareDrive.fixture";
import { accepted, offered, received, revoked } from "./shareGrant.fixture";
import { recipientsOf, shareMembers } from "./shareMembers";

const here = { connection_id: "box", member: other };

test("a live share names its member; an offered, revoked or unnamed one does not", () => {
  expect(shareMembers(undefined, "box")).toEqual([]);
  expect(shareMembers([{ ...accepted, ...here }], "box")).toEqual([other]);
  for (const share of [offered, revoked])
    expect(shareMembers([{ ...share, ...here }], "box")).toEqual([]);
  const unnamed = { ...accepted, member: undefined, connection_id: "box" };
  expect(shareMembers([unnamed], "box")).toEqual([]);
});

test("two containers of one name keep their own people", () => {
  const another = { world: "c1b2c3d4e5f60718", name: "Dev C" };
  const shares = [
    { ...accepted, ...here },
    { ...received, connection_id: "shared-box", member: another },
  ];
  expect(shares[0]?.share_id).toBe(shares[1]?.share_id);
  expect(shareMembers(shares, "box")).toEqual([other]);
  expect(shareMembers(shares, "shared-box")).toEqual([another]);
});

test("recipients are everyone named, once, without this World's person", () => {
  expect(recipientsOf([me, other], [other, me], me)).toEqual([other]);
  expect(recipientsOf([], [other], me)).toEqual([other]);
});
