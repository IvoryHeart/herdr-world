import { expect, test } from "bun:test";
import type { InPlaceControl, TownInPlaceLevel } from "./inPlace";
import { inPlaceControlHits } from "./InPlaceSearch";

/*
 * A place's search field (InPlaceSearch.tsx) without a `find` of its own
 * finds the place's own controls, on its first level and the one shown,
 * and going to one presses it from its level.
 */

const card = (title: string) => ({ title, body: null });

const first: InPlaceControl[] = [
  { id: "profile:a", label: "Reviewer, Codex · high", card: card("Reviewer") },
  {
    id: "profile:b",
    label: "Builder, Claude Code · sonnet",
    card: card("Builder"),
  },
  { id: "colleges", label: "Up to the colleges", up: { target: null } },
  {
    id: "board:gadgets",
    label: "example-org/gadgets: 3 waiting. Walk the pier",
    up: { target: "gadgets" },
  },
  // Words over the art, not things to go to.
  { id: "note", label: "Codex is signed out" },
];
const second: InPlaceControl[] = [
  { id: "down", label: "Back to the hall", down: true },
  {
    id: "college:codex",
    label: "College of Codex: signed out",
    card: card("College of Codex"),
    up: { target: "codex" },
  },
];

function fixture(level: TownInPlaceLevel = 1, target: string | null = null) {
  const did: string[] = [];
  const state = { open: { level, target } };
  const driver = {
    state,
    stepTo(next: 0 | TownInPlaceLevel, to?: string | null) {
      did.push(`step ${next} ${to ?? ""}`.trim());
      if (next) state.open = { level: next, target: to ?? null };
    },
    showCard(id: string | null) {
      did.push(`card ${id}`);
    },
  };
  const place = {
    controls: (at: TownInPlaceLevel) => (at === 2 ? second : first),
  };
  return { place, driver, did };
}

test("it finds the place's controls by every word, titled by their cards or their names", () => {
  const { place, driver } = fixture();
  const found = inPlaceControlHits(place, driver, "codex");
  expect(found.map((hit) => [hit.id, hit.title, hit.detail])).toEqual([
    ["profile:a", "Reviewer", "Codex · high"],
  ]);
  // Every word, any case; a name without a card is titled to its colon.
  expect(
    inPlaceControlHits(place, driver, "GADGETS walk").map((hit) => [
      hit.title,
      hit.detail,
    ]),
  ).toEqual([["example-org/gadgets", "3 waiting. Walk the pier"]]);
  // Words over the art and steps back are not finds.
  expect(inPlaceControlHits(place, driver, "signed out")).toEqual([]);
});

test("it finds the level shown too, never a step back, and goes there as a press does", () => {
  const up = fixture(2, "codex");
  const found = inPlaceControlHits(up.place, up.driver, "codex");
  expect(found.map((hit) => hit.id)).toEqual(["profile:a", "college:codex"]);
  expect(inPlaceControlHits(up.place, up.driver, "back")).toEqual([]);
  // A first-level find steps down first, then opens its card.
  found[0]!.go();
  expect(up.did).toEqual(["step 1", "card profile:a"]);
  // A plaque frames its own part and opens its card.
  const again = fixture(2, null);
  inPlaceControlHits(again.place, again.driver, "college")
    .find((hit) => hit.id === "college:codex")!
    .go();
  expect(again.did).toEqual(["step 2 codex", "card college:codex"]);
  // One without a card goes where pressing it goes.
  const hall = fixture();
  inPlaceControlHits(hall.place, hall.driver, "gadgets")[0]!.go();
  expect(hall.did).toEqual(["step 2 gadgets"]);
});
