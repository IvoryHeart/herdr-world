import { expect, test } from "bun:test";
import { LOGIN_KEY } from "./shareGrant.fixture";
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
const good = {
  target: box,
  person: " Dev-B@Example.com ",
  scopes: ["ask"] as const,
};

test("an invitation names a container, a login and permissions, in World's order", () => {
  expect(checkInvite(good)).toEqual({
    ok: true,
    target: box,
    person: "dev-b@example.com",
    scopes: ["ask"],
  });
});

test("each wrong field of an invitation is named, in plain words", () => {
  const check = checkInvite({ target: null, person: "dev-b", scopes: [] });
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
