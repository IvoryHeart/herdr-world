import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  type IslesStarGroup,
  type IslesStarsBy,
  islesSkyBoard,
  islesStarCluster,
  islesStarGroups,
} from "./islesSkyBoard";

/*
 * The sky chart's board, as the prototype's "Stars by" board: the four
 * layouts and three cards; gathered stars in two rows of constellations,
 * the heaviest seven and the rest as "N more". Synthetic groups only.
 */

const group = (
  n: number,
  tokens: number | null,
  runs = [`r${n}a`, `r${n}b`],
): IslesStarGroup => ({
  key: `g${n}`,
  label: `group-${n}`,
  runKeys: runs,
  runs: runs.length,
  tokens,
});

test("the heaviest seven groups show, the rest gathered as one", () => {
  const groups = Array.from({ length: 10 }, (_, n) => group(n, (n + 1) * 1000));
  const shown = islesStarGroups(groups);
  expect(shown.map((one) => one.label)).toEqual([
    "group-9",
    "group-8",
    "group-7",
    "group-6",
    "group-5",
    "group-4",
    "group-3",
    "3 more",
  ]);
  const more = shown[7]!;
  expect(more.tokens).toBe(1000 + 2000 + 3000);
  expect(more.runKeys).toEqual(["r2a", "r2b", "r1a", "r1b", "r0a", "r0b"]);
  // Eight or fewer all show; one read no tokens goes after those that did.
  expect(
    islesStarGroups([group(1, null), group(2, 5)]).map((one) => one.label),
  ).toEqual(["group-2", "group-1"]);
});

test("gathered, the constellations stand in two rows, the upper narrower, each run spiralling from its centre", () => {
  const groups = Array.from({ length: 6 }, (_, n) => group(n, 1000 - n));
  const shown = new Set(groups.flatMap((one) => one.runKeys));
  const { at, centres } = islesStarCluster(groups, shown);
  // Three over three: the upper row at the prototype's 6.9, 9.2 wide.
  expect(centres.map((c) => c.y)).toEqual([6.9, 6.9, 6.9, 3.3, 3.3, 3.3]);
  expect(centres[0]!.x).toBeCloseTo(-4.6, 9);
  expect(centres[2]!.x).toBeCloseTo(4.6, 9);
  expect(centres[3]!.x).toBeCloseTo(-7.7, 9);
  // Every shown run has a place near its group's centre, over the centre.
  for (const [n, one] of groups.entries())
    for (const key of one.runKeys) {
      const star = at.get(key)!;
      expect(Math.abs(star.x - centres[n]!.x)).toBeLessThan(1);
      expect(Math.abs(star.y - centres[n]!.y)).toBeLessThan(1);
      expect(centres[n]!.top).toBeGreaterThan(star.y);
    }
  // A run the chart does not show has no place.
  expect(islesStarCluster(groups, new Set(["r0a"])).at.size).toBe(1);
  // One group stands at the middle.
  expect(islesStarCluster([group(0, 1)], shown).centres[0]!.x).toBe(0);
});

const board = (by: IslesStarsBy, chose: IslesStarsBy[] = [], phone = false) =>
  islesSkyBoard({
    by,
    choose: (next) => chose.push(next),
    gathered: { groups: [group(1, 2_400_000)], centres: [{ x: 1, top: 5 }] },
    runs: [
      { key: "a", harness: "claude", role: "worker", tokens: 3000 },
      { key: "b", harness: "claude", role: "worker", tokens: 1000 },
      { key: "c", harness: "codex", role: "reviewer", tokens: null },
    ],
    harnesses: ["claude", "elsewhere"],
    table: { title: "This week", body: <p>runs</p> },
    phone,
    top: 20,
    up: 10,
    at: (x, y, w, h) => ({ x, y, z: 0, w, h }),
  });

test("the board: Stars by Day, Agent, Project and Room, the chosen pressed; then Table, By role and What World can read", () => {
  const chose: IslesStarsBy[] = [];
  const { controls, labels } = board("agent", chose);
  expect(controls.map((control) => [control.id, control.text])).toEqual([
    ["stars:day", "Day"],
    ["stars:agent", "Agent"],
    ["stars:project", "Project"],
    ["stars:room", "Room"],
    ["runs", "Table"],
    ["role", "By role"],
    ["read", "What World can read"],
  ]);
  expect(controls.filter((c) => c.pressed).map((c) => c.id)).toEqual([
    "stars:agent",
  ]);
  controls.find((c) => c.id === "stars:room")!.run!();
  expect(chose).toEqual(["room"]);
  // The layouts in one row, the cards in the row under it, on the board.
  const y = (id: string) => controls.find((c) => c.id === id)!.rect.y;
  expect(y("stars:day")).toBe(y("stars:room"));
  expect(y("runs")).toBeLessThan(y("stars:day"));
  const back = labels.find((label) => label.id === "stars-board")!;
  expect(back.look).toBe("library-bar-back");
  for (const control of controls) {
    expect(control.rect.y).toBeLessThan(back.rect.y + back.rect.h / 2);
    expect(control.rect.y).toBeGreaterThan(back.rect.y - back.rect.h / 2);
  }
  // Each shown constellation is named with its tokens over it.
  const named = labels.find((label) => label.id === "group:g1")!;
  expect(renderToStaticMarkup(<>{named.content}</>)).toContain(
    "group-1 · 2.4M",
  );
  expect(named.rect).toMatchObject({ x: 1, y: 15 });
});

test("By role adds each role's runs and tokens; What World can read follows the usage reader", () => {
  const { controls } = board("day");
  const role = renderToStaticMarkup(
    <>{controls.find((c) => c.id === "role")!.card!.body}</>,
  );
  // Worker: two runs, 4k tokens, the typical run 1k; reviewer: unread.
  expect(role).toMatch(/Worker<\/td><td>2<\/td><td>4k<\/td><td>1k<\/td>/);
  // A role with no runs this week shows none, not "not read".
  expect(role).toMatch(/Fixer<\/td><td>0<\/td><td>–<\/td><td>–<\/td>/);
  expect(role).toMatch(/Reviewer<\/td><td>1<\/td><td>not read<\/td>/);
  const read = renderToStaticMarkup(
    <>{controls.find((c) => c.id === "read")!.card!.body}</>,
  );
  expect(read).toContain("status line");
  // A harness World reads no log of: its own time only.
  expect(read).toContain("not read: World&#x27;s own time only");
  expect(read).toContain("none (covered gauge)");
});
