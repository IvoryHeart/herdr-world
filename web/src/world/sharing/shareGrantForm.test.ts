import { expect, test } from "bun:test";
import { checkAccept, checkInvite, toggled } from "./shareGrantForm";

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
    checkAccept({ invite: "  hw1.x  ", person: "Dev-A@example.com" }),
  ).toEqual({
    ok: true,
    invite: "hw1.x",
    person: "dev-a@example.com",
  });
  const none = checkAccept({ invite: " ", person: "" });
  if (none.ok) throw new Error("expected problems");
  expect(none.problems.invite).toContain("whole invitation");
  expect(none.problems.person).toContain("Tailscale login");
  expect(
    checkAccept({ invite: "x".repeat(201), person: "a@example.com" }).ok,
  ).toBe(false);
});

test("toggling a permission adds or removes only that one", () => {
  expect(toggled(["view"], "ask")).toEqual(["view", "ask"]);
  expect(toggled(["view", "ask"], "view")).toEqual(["ask"]);
});
