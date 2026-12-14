import { expect, test } from "bun:test";
import { shareMembers } from "./shareMembers";
import { accepted, offered, revoked } from "./shareGrant.fixture";

test("no one is named until a published share carries its member", () => {
  expect(shareMembers(undefined, "pair-box")).toEqual([]);
  expect(shareMembers([offered, accepted, revoked], "pair-box")).toEqual([]);
  expect(shareMembers([accepted], "another-box")).toEqual([]);
});
