import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/*
 * The World view's detail panels as the prototype's light glass: an open
 * place's card and sheet and every peek take light tokens, so the shared
 * bodies inside them (a pull request card, an agent's peek) follow, and
 * Town's panels keep their own.
 */

const css = (name: string) => readFileSync(join(import.meta.dir, name), "utf8");

test("the World view's cards and peeks are light glass with dark ink, their shared bodies following", () => {
  const sheet = css("islesGlass.css");
  const at = sheet.indexOf(
    ".isles-view :is(.isles-in-place-card, .town-in-place-sheet, .town-peek) {",
  );
  expect(at).toBeGreaterThanOrEqual(0);
  const rule = sheet.slice(at, sheet.indexOf("}", at));
  expect(rule).toContain("background: rgb(251 250 247 / 0.86)");
  expect(rule).toContain("backdrop-filter: blur(22px) saturate(1.5)");
  expect(rule).toContain("color: #17202a");
  // The tokens the shared bodies read: World's theme, Town's glass and the
  // pull request card's ground.
  for (const token of [
    "--text: #17202a",
    "--muted: #5d6773",
    "--shell-panel:",
    "--town-glass: rgb(251 250 247 / 0.86)",
    "--town-glass-text: #17202a",
  ])
    expect(rule).toContain(token);
  // Every rule is the World view's.
  for (const [, selector] of sheet.matchAll(/^([^\s/*}][^{}]*)\{/gm))
    for (const part of selector!.split(/,(?![^(]*\))/))
      expect(part.trim().startsWith(".isles-view")).toBe(true);
});

test("the World view loads the glass", () => {
  expect(css("IslesView.tsx")).toContain('import "./islesGlass.css";');
});
