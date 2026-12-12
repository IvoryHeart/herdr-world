import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { type IslesLibraryFacts, islesLibraryPlace } from "./islesLibrary";

/*
 * The Library's bar, as the prototype's: a wooden board named Library over
 * the reading room, All shelves first, then Past readers and Made by agents,
 * each opening its card. Synthetic facts: no catalog, nothing seated.
 */

const facts = (madeList: IslesLibraryFacts["madeList"]): IslesLibraryFacts => ({
  host: "studio",
  catalog: null,
  seats: [],
  cases: [],
  past: 1284,
  made: madeList?.length ?? 0,
  madeList,
  note: null,
});

const place = (read: IslesLibraryFacts) =>
  islesLibraryPlace(read, { x: 0, y: 0, z: 0 }, { w: 8, h: 4, d: 6 }, 0, false);

test("the reading room's bar: a board named Library holding All shelves, Past readers and Made by agents", () => {
  const library = place(
    facts([
      { id: "a1", title: "release-report.md", kind: "report" },
      { id: "a2", title: "docs.example.com/guide", kind: "page" },
    ]),
  );
  const labels = library.labels!(1, null);
  const bar = labels.find((label) => label.id === "bar");
  expect(bar?.look).toBe("library-bar-back");
  expect(renderToStaticMarkup(<>{bar!.content}</>)).toContain("Library");
  const controls = library.controls(1, null);
  const ids = controls
    .filter((control) => control.look?.startsWith("library-bar"))
    .map((control) => [control.id, control.look, control.text]);
  expect(ids).toEqual([
    ["shelves", "library-bar", "▲ All shelves"],
    ["made-list", "library-bar-sec", "Made by agents · 2"],
    ["past", "library-bar-sec", "Past readers · 1,284"],
  ]);
  // The buttons stand on the board, left to right as the prototype's.
  const x = (id: string) => controls.find((control) => control.id === id)!.rect;
  expect(x("shelves").x).toBeLessThan(x("past").x);
  expect(x("past").x).toBeLessThan(x("made-list").x);
  // Made by agents opens the newest things agents made here.
  const made = controls.find((control) => control.id === "made-list")!;
  expect(made.card?.title).toBe("Made by agents");
  const list = renderToStaticMarkup(<>{made.card!.body}</>);
  expect(list).toContain("release-report.md");
  expect(list).toContain("docs.example.com/guide");
  expect(list.indexOf("release-report.md")).toBeLessThan(
    list.indexOf("docs.example.com/guide"),
  );
});

test("with nothing made here, the card says so", () => {
  const made = place(facts([]))
    .controls(1, null)
    .find((control) => control.id === "made-list")!;
  expect(made.text).toBe("Made by agents · 0");
  expect(renderToStaticMarkup(<>{made.card!.body}</>)).toContain(
    "Nothing agents made here yet.",
  );
});

test("on a phone the bar is two rows: All shelves over Past readers and Made by agents", () => {
  const controls = islesLibraryPlace(
    facts([]),
    { x: 0, y: 0, z: 0 },
    { w: 8, h: 4, d: 6 },
    0,
    true,
  ).controls(1, null);
  const at = (id: string) =>
    controls.find((control) => control.id === id)!.rect;
  expect(at("shelves").y).toBeGreaterThan(at("past").y);
  expect(at("past").y).toBe(at("made-list").y);
  expect(at("past").x).toBeLessThan(at("made-list").x);
});

test("the Library's search field stands in its bar on a desktop, with the prototype's words, and under the path on a phone", () => {
  const desktop = place(facts(undefined));
  expect(desktop.search).toEqual({
    placeholder: "Search memory and what agents made",
    inPlace: true,
  });
  const labels = desktop.labels!(1, null);
  const field = labels.find((label) => label.id === "search");
  const bar = labels.find((label) => label.id === "bar")!;
  expect(field?.search).toBe(true);
  // Inside the bar, between its name and its buttons.
  expect(field!.rect.x - field!.rect.w / 2).toBeGreaterThan(
    bar.rect.x - bar.rect.w / 2,
  );
  expect(field!.rect.x + field!.rect.w / 2).toBeLessThan(
    bar.rect.x + bar.rect.w / 2,
  );
  for (const control of desktop
    .controls(1, null)
    .filter((one) => one.look?.startsWith("library-bar")))
    expect(control.rect.x - control.rect.w / 2).toBeGreaterThanOrEqual(
      field!.rect.x + field!.rect.w / 2,
    );
  const phone = islesLibraryPlace(
    facts(undefined),
    { x: 0, y: 0, z: 0 },
    { w: 8, h: 4, d: 6 },
    0,
    true,
  );
  expect(phone.search?.inPlace).toBe(false);
  expect(phone.labels!(1, null).some((label) => label.id === "search")).toBe(
    false,
  );
});
