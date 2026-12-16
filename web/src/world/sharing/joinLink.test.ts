import { expect, test } from "bun:test";
import { __loadJoinLinkForTests, hasJoinLink, takeJoinLink } from "./joinLink";
import { INVITE } from "./shareGrant.fixture";

test("a link that opened World is taken once, and only from the join parameter", () => {
  __loadJoinLinkForTests(
    `https://world.example.test/?join=${encodeURIComponent(INVITE)}&view=town`,
  );
  expect(hasJoinLink()).toBe(true);
  expect(takeJoinLink()).toBe(INVITE);
  expect(takeJoinLink()).toBeNull();
  expect(hasJoinLink()).toBe(false);
  __loadJoinLinkForTests("https://world.example.test/?view=town");
  expect(takeJoinLink()).toBeNull();
  __loadJoinLinkForTests("https://world.example.test/?join=");
  expect(takeJoinLink()).toBeNull();
});
