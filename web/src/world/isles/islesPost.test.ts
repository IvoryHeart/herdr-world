import { expect, test } from "bun:test";
import { townLookFor } from "../spatial/look";
import { campusBuilding, overlapping, underMap } from "./islesCampus.fixture";
import { type IslesPostFacts, islesPostPlace } from "./islesPost";

/*
 * The Post office opened on one floor: whoever waits stands at the first
 * counter, and a counter World reads nothing for says so.
 */

const NOW = Date.UTC(2026, 0, 8, 12);
const facts = (waiting: number): IslesPostFacts => ({
  letters: Array.from({ length: waiting }, (_, n) => ({
    key: `k${n}`,
    kind: n % 2 ? "needs" : "asks",
    name: `agent-${n}`,
    look: townLookFor(`agent-${n}`),
    at: NOW - n * 60_000,
    question: n % 2 ? null : "Which one?",
    options: [],
  })),
  outgoing: { waiting: 1, checks: 0 },
  now: NOW,
});
const place = (waiting: number, phone: boolean) =>
  islesPostPlace(
    facts(waiting),
    campusBuilding("post-office"),
    phone,
    () => {},
  );

test("whoever waits has a tag, the rest are counted, and the other counters say World reads none", () => {
  const ids = (waiting: number) =>
    place(waiting, false)
      .controls(1, null)
      .map((one) => one.id);
  expect(ids(0)).toEqual([]);
  expect(ids(2)).toEqual(["letter:k0", "letter:k1"]);
  expect(ids(9)).toHaveLength(7);
  expect(ids(9).at(-1)).toBe("more");
  const labels = (waiting: number) =>
    place(waiting, false).labels!(1, null).map((one) => one.id);
  expect(labels(2)).toEqual(
    expect.arrayContaining(["none:mail", "none:chats"]),
  );
  expect(labels(2)).not.toContain("none:agents");
  expect(labels(0)).toContain("none:agents");
});

test("no name or button lies over another as drawn, on any screen", () => {
  for (const phone of [false, true])
    for (const waiting of [0, 1, 4, 9])
      expect({
        phone,
        waiting,
        over: overlapping(place(waiting, phone), 1, phone),
      }).toEqual({ phone, waiting, over: [] });
});

test("a desktop's map card covers no letter at the Agents counter", () => {
  for (const waiting of [3, 4, 5])
    expect(underMap(place(waiting, false), "letter:")).toEqual([]);
  // Six fill the row: the corner of one, on the narrowest screen beside a card.
  expect(underMap(place(9, false), "letter:")).toEqual([
    "1236, card 424: letter:k3",
  ]);
});
