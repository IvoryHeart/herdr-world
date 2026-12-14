import { expect, test } from "bun:test";
import { LOGIN_KEY } from "./shareGrant.fixture";
import {
  checkAccept,
  checkInvite,
  checkLoginKey,
  toggled,
} from "./shareGrantForm";

const good = {
  connectionId: "box",
  person: " Dev-B@Example.com ",
  scopes: ["ask", "view"] as const,
};

test("an invitation names a container, a login and permissions, in World's order", () => {
  expect(checkInvite(good)).toEqual({
    ok: true,
    connectionId: "box",
    person: "dev-b@example.com",
    scopes: ["view", "ask"],
  });
});

test("each wrong field of an invitation is named, in plain words", () => {
  const check = checkInvite({ connectionId: "", person: "dev-b", scopes: [] });
  if (check.ok) throw new Error("expected problems");
  expect(check.problems.container).toBe("Choose a container.");
  expect(check.problems.person).toContain("name@example.com");
  expect(check.problems.scopes).toBe("Choose at least one permission.");
  expect(checkInvite({ ...good, person: "a b@example.com" }).ok).toBe(false);
});

test("accepting needs the whole invitation and who it is from", () => {
  expect(
    checkAccept({
      invite: "  hw1.x  ",
      person: "Dev-A@example.com",
      loginKey: " ",
    }),
  ).toEqual({
    ok: true,
    invite: "hw1.x",
    person: "dev-a@example.com",
    loginKey: null,
  });
  const none = checkAccept({ invite: " ", person: "", loginKey: "" });
  if (none.ok) throw new Error("expected problems");
  expect(none.problems.invite).toContain("whole invitation");
  expect(none.problems.person).toContain("Tailscale login");
  expect(
    checkAccept({
      invite: "x".repeat(201),
      person: "a@example.com",
      loginKey: "",
    }).ok,
  ).toBe(false);
});

test("toggling a permission adds or removes only that one", () => {
  expect(toggled(["view"], "ask")).toEqual(["view", "ask"]);
  expect(toggled(["view", "ask"], "view")).toEqual(["ask"]);
});

test("permissions to drive need the one that opens the container, and go with it", () => {
  const check = checkInvite({ ...good, scopes: ["view", "drive:prompt"] });
  if (check.ok) throw new Error("expected problems");
  expect(check.problems.scopes).toContain("needs the permission to open");
  expect(toggled(["view"], "drive:prompt")).toEqual(["view"]);
  expect(toggled(["view", "join"], "drive:prompt")).toEqual([
    "view",
    "join",
    "drive:prompt",
  ]);
  expect(
    toggled(["view", "join", "drive:prompt", "drive:approve"], "join"),
  ).toEqual(["view"]);
});

test("a login key is one whole public line; a private key is refused in words", () => {
  const draft = { invite: "hw1.x", person: "dev-a@example.com" };
  expect(checkAccept({ ...draft, loginKey: ` ${LOGIN_KEY}\n` })).toMatchObject({
    ok: true,
    loginKey: LOGIN_KEY,
  });
  for (const loginKey of [
    "ssh-ed25519",
    `${LOGIN_KEY}\n${LOGIN_KEY}`,
    "-----BEGIN SOMETHING-----",
  ]) {
    const check = checkAccept({ ...draft, loginKey });
    if (check.ok) throw new Error("expected problems");
    expect(check.problems.loginKey).toContain("Never paste a private key");
  }
  expect(checkLoginKey("").ok).toBe(false);
});
