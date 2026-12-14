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

test("an invitation starts with looking and answering, and nothing that types", () => {
  expect([...DEFAULT_SCOPES]).toEqual(["view", "ask"]);
  for (const scope of DEFAULT_SCOPES)
    expect(scope.startsWith("drive:")).toBe(false);
});
