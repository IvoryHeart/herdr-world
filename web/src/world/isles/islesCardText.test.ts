import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/*
 * The World view's place cards read at the prototype's text size where they
 * have room: each card is a size container and its words grow with it, up
 * to the prototype's sizes, never below the earlier ones.
 */

const css = (name: string) => readFileSync(join(import.meta.dir, name), "utf8");

/** Every declaration in the rules whose selector names `selector`. */
function declarations(sheet: string, selector: string) {
  const out: string[] = [];
  const bare = sheet.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, head, body] of bare.matchAll(/([^{}]+)\{([^{}]*)\}/g))
    if (head!.split(/,(?![^(]*\))/).some((part) => part.trim() === selector))
      out.push(body!);
  return out.join("\n");
}

test("the place cards size their words to the card, between the old and the prototype's sizes", () => {
  const civic = css("islesCivicInside.css");
  const university = css("islesUniversity.css");
  for (const [sheet, card, name, small, large] of [
    [civic, ".isles-library-reader", ".isles-library-reader b", 10, 13],
    [civic, ".isles-apt-tag", ".isles-apt-tag b", 10.5, 13],
    [civic, ".isles-obs-tag", ".isles-obs-tag b", 10.5, 13],
    [university, ".isles-uni-tag", ".isles-uni-tag b", 10.5, 13],
  ] as const) {
    expect(declarations(sheet, card)).toContain("container-type: size");
    expect(declarations(sheet, name)).toMatch(
      new RegExp(`font-size: clamp\\(${small}px, [\\d.]+cqh, ${large}px\\)`),
    );
  }
});

test("a desktop's Library case headers are a size larger than a phone's", () => {
  const civic = css("islesCivicInside.css");
  const at = civic.indexOf("@media (min-width: 900px)");
  expect(at).toBeGreaterThanOrEqual(0);
  expect(civic.slice(at)).toMatch(
    /\[data-look="library-sign"\] b \{\s*font-size: 11px;/,
  );
});

test("a merged day's rows on the Warehouse's upper floor are paper labels, never bare words over the shelves", () => {
  const rows = declarations(
    css("islesCivicInside.css"),
    '.isles-view\n  .place-world\n  .town-warehouse-in.town-warehouse-in-row[data-state="merged"]',
  );
  expect(rows).toContain("background: #fffaf0");
  expect(rows).toContain("box-shadow:");
});

test("a Library shelf's plaque is the prototype's two lines: kind and count over the file's name, never shrunk below its case", () => {
  const plaque = declarations(
    css("islesCivicInside.css"),
    '.isles-in-place-label[data-look="library-shelf"] > span',
  );
  expect(plaque).toContain("display: grid");
  expect(plaque).toContain("flex: none");
  const name = declarations(
    css("islesCivicInside.css"),
    '.isles-in-place-label[data-look="library-shelf"] > span small',
  );
  expect(name).toContain("text-overflow: ellipsis");
});

test("a card's second line reads at its card's size, not the browser's smaller one, and the concierge's plate fits its width", () => {
  const civic = css("islesCivicInside.css");
  for (const line of [".isles-apt-tag small", ".isles-obs-tag small"])
    expect(declarations(civic, line)).toContain("font-size: inherit");
  // A harness's lines stay on one line each, as the prototype's.
  expect(declarations(civic, ".isles-obs-tag small")).toContain(
    "white-space: nowrap",
  );
  // "Concierge · Search everyone" by the plate's height and its width.
  expect(declarations(civic, ".isles-apt-desk")).toMatch(
    /font-size: clamp\(9px, min\([\d.]+cqh, [\d.]+cqw\), 13px\)/,
  );
  // A desktop's college plaques too; a phone's keep the smaller line.
  const university = css("islesUniversity.css");
  const wide = university.slice(
    university.indexOf("@media (min-width: 720px)"),
  );
  expect(wide).toMatch(/\.isles-uni-college small \{\s*font-size: inherit;/);
});

test("a college plaque's lines keep their full height: the flex column never shrinks a clipped title", () => {
  const university = css("islesUniversity.css");
  expect(declarations(university, ".isles-uni-college > *")).toContain(
    "flex-shrink: 0",
  );
  // Its title clips its overflow (an ellipsis), which would otherwise let
  // the column shrink it below its line and cut its capitals.
  expect(declarations(university, ".isles-uni-college b")).toContain(
    "overflow: hidden",
  );
});
