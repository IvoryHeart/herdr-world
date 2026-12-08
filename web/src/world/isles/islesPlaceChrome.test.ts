import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/*
 * An open place's location path in the World view, as the prototype's
 * breadcrumb (docs/design/world-view/prototype.html `#crumbs`), styled for
 * the World view only: Town's shared path keeps its own look.
 */

const css = (name: string) => readFileSync(join(import.meta.dir, name), "utf8");
const rule = (sheet: string, selector: string) => {
  // The rule for this selector alone, not a list it ends.
  const lines = sheet.split("\n");
  const line = lines.findIndex(
    (text, n) => text === `${selector} {` && !lines[n - 1]?.endsWith(","),
  );
  expect(line).toBeGreaterThanOrEqual(0);
  const at = lines.slice(0, line).join("\n").length;
  return sheet.slice(at, sheet.indexOf("}", at));
};

test("the World view's path is the prototype's wooden pill: cream steps, the current in gold, a round back with its return arrow", () => {
  const sheet = css("islesPlaceChrome.css");
  const pill = rule(sheet, ".isles-view .town-in-place-path");
  expect(pill).toContain("background: #3a2a20");
  expect(pill).toContain("color: #fbf4e3");
  expect(pill).toContain("border-radius: 999px");
  expect(pill).toContain("border: 2px solid rgb(20 12 6 / 0.55)");
  expect(
    rule(sheet, '.isles-view .town-in-place-path [aria-current="location"]'),
  ).toContain("color: #d8a94c");
  const back = rule(
    sheet,
    ".isles-view .town-in-place-path .town-in-place-back",
  );
  expect(back).toContain("background: #4a3628");
  expect(back).toContain("width: 32px");
  // The prototype's back icon: its return arrow, not the shared "‹".
  expect(
    rule(sheet, ".isles-view .town-in-place-path .town-in-place-back::before"),
  ).toContain("M9 14 4 9l5-5");
  // A place's action on the path is a gold pill, as Resume agents.
  expect(
    rule(sheet, ".isles-view .town-in-place-path .apartments-resume-button"),
  ).toContain("background: #f0c35a");
  // The Shipyard's Another repository is a brown pill with its plus.
  expect(
    rule(
      sheet,
      '.isles-view .isles-in-place-control[data-look="another"] .town-pier-in',
    ),
  ).toContain("background: #4a3628");
  expect(sheet).toContain('content: "+ "');
  // The Shipyard's cards are the prototype's sans lettering, not pixels.
  const pier = rule(sheet, ".isles-view .place-world .town-pier-in");
  expect(pier).toContain("system-ui");
  expect(pier).not.toContain("Pixelify");
  expect(pier).toContain("border-left: 3px solid var(--pier-tone, #b8743a)");
  expect(
    rule(sheet, '.isles-view [data-control="harbour"] .isles-in-place-tag'),
  ).toContain("background: #4a3628");
  // The Warehouse's filter board is wood with gold labels.
  expect(
    rule(sheet, ".isles-view .town-warehouse-board .town-warehouse-filter"),
  ).toContain("background: #3a2a20");
  // While the path holds the top left, the Town Master's figure steps aside.
  expect(
    rule(sheet, ".isles-view:has(.town-in-place-path) > .town-master-figure"),
  ).toContain("display: none");
  // Every rule is the World view's: Town's path is left as it was.
  for (const [, selector] of sheet.matchAll(/^([^\s/*}][^{}]*)\{/gm))
    for (const part of selector!.split(/,(?![^(]*\))/))
      expect(part.trim().startsWith(".isles-view")).toBe(true);
  const town = rule(css("../spatial/inPlaceChrome.css"), ".town-in-place-path");
  expect(town).toContain("background: var(--panel, #1b1f29)");
});

test("the World view loads the path's look", () => {
  expect(css("IslesView.tsx")).toContain('import "./islesPlaceChrome.css";');
});
