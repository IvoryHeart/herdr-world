import { expect, test } from "bun:test";
import { INVITE, LOGIN_KEY, SHARER_ENDPOINT } from "./shareGrant.fixture";
import {
  checkAccept,
  checkInvite,
  checkLoginKey,
  toggled,
} from "./shareGrantForm";

const box = {
  connection_id: "box",
  generation: 1,
  container_id: "c-1",
  label: "pair-box",
  network: "none" as const,
};
const good = { target: box, scopes: ["ask"] as const };

test("an invitation names a container and permissions, in World's order, and no person", () => {
  expect(checkInvite(good)).toEqual({ ok: true, target: box, scopes: ["ask"] });
});

test("each wrong field of an invitation is named, in plain words", () => {
  const check = checkInvite({ target: null, scopes: [] });
  if (check.ok) throw new Error("expected problems");
  expect(check.problems).toEqual({
    container: "Choose a container.",
    scopes: "Choose at least one permission.",
  });
});

test("joining takes the whole link, or its bare hw2 text, and reads what it names", () => {
  const check = checkAccept({ invite: `  ${INVITE}  ` });
  expect(check).toMatchObject({
    ok: true,
    invite: INVITE,
    read: { endpoint: SHARER_ENDPOINT, network: "none" },
  });
  const bare = INVITE.slice(INVITE.indexOf("hw2."));
  expect(checkAccept({ invite: bare }).ok).toBe(true);
  for (const invite of [" ", "hw1.x", `${INVITE}.extra`, "x".repeat(301)]) {
    const none = checkAccept({ invite });
    if (none.ok) throw new Error(`expected problems for ${invite}`);
    expect(none.problems.invite).toContain("whole invitation link");
  }
});

test("toggling a permission adds or removes only that one", () => {
  expect(toggled(["ask"], "join")).toEqual(["ask", "join"]);
  expect(toggled(["ask", "join"], "join")).toEqual(["ask"]);
});

test("permissions to drive need the one that opens the container, and go with it", () => {
  const check = checkInvite({ ...good, scopes: ["drive:prompt"] });
  if (check.ok) throw new Error("expected problems");
  expect(check.problems.scopes).toContain("needs the permission to open");
  expect(toggled(["ask"], "drive:prompt")).toEqual(["ask"]);
  expect(toggled(["join"], "drive:prompt")).toEqual(["join", "drive:prompt"]);
  expect(
    toggled(["ask", "join", "drive:prompt", "drive:approve"], "join"),
  ).toEqual(["ask"]);
});

test("a login key is one whole public line; a private key is refused in words", () => {
  expect(checkLoginKey(` ${LOGIN_KEY}\n`)).toEqual({
    ok: true,
    loginKey: LOGIN_KEY,
  });
  for (const loginKey of [
    "",
    "ssh-ed25519",
    `${LOGIN_KEY}\n${LOGIN_KEY}`,
    "-----BEGIN SOMETHING-----",
  ]) {
    const check = checkLoginKey(loginKey);
    if (check.ok) throw new Error("expected problems");
    expect(check.problem).toContain("Never paste a private key");
  }
});
