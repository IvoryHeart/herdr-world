import { expect, test } from "bun:test";
import { SHARE_SCOPES } from "../../../../shared/shareGrants";
import { DEFAULT_SCOPES, scopeChoices, scopeLabel } from "./shareScopeWords";

test("every permission World knows has a name and one plain sentence, in World's order", () => {
  const choices = scopeChoices();
  expect(choices.map(({ scope }) => scope)).toEqual([...SHARE_SCOPES]);
  for (const { scope, words } of choices) {
    expect(words.label.length).toBeGreaterThan(2);
    expect(words.sentence).toMatch(/^[A-Z].*\.$/);
    expect(words.sentence.match(/\./g)?.length).toBe(1);
    expect(scopeLabel(scope)).toBe(words.label);
  }
});

test("each permission says what it does today, and no more", () => {
  const said = Object.fromEntries(
    scopeChoices().map(({ scope, words }) => [scope, words.sentence]),
  );
  expect(said.view).toContain("shows nothing inside the container");
  expect(said.join).toContain("full control");
  expect(said.join).toContain("services on your computer and network");
  for (const scope of ["drive:prompt", "drive:approve"])
    expect(said[scope]).toContain(`needs "${scopeLabel("join")}"`);
});

test("an invitation starts with seeing the share and answering, and nothing that types", () => {
  expect([...DEFAULT_SCOPES]).toEqual(["view", "ask"]);
  for (const scope of DEFAULT_SCOPES)
    expect(scope.startsWith("drive:")).toBe(false);
});
