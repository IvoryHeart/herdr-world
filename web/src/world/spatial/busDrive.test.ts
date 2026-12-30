import { expect, test } from "bun:test";
import {
  townBusPath,
  townBusPathAt,
  townBusTimeline,
  townBusPose,
  townBusWay,
} from "./busDrive";

/*
 * The bus's drive on roads at any angle (the World view's bridges), as on
 * Town's streets: straight-line lengths, and a corner of any angle turned
 * smoothly, with no jump in where it is or the way it points.
 */

test("a corner at any angle is turned smoothly: no jump in place or heading", () => {
  for (const [x, y] of [
    [300, 300],
    [300, -150],
    [-200, 400],
    [100, 0],
  ] as const) {
    const path = townBusPath([
      { x: 0, y: 0 },
      { x: 400, y: 0 },
      { x: 400 + x, y },
    ]);
    // Roughly the two straight runs, a little shorter for the rounded corner.
    const straight = 400 + Math.hypot(x, y);
    expect(path.length).toBeLessThanOrEqual(straight + 1e-6);
    expect(path.length).toBeGreaterThan(straight - 30);
    let last = townBusPathAt(path, 0);
    for (let s = 1; s <= path.length; s += 1) {
      const at = townBusPathAt(path, s);
      expect(Math.hypot(at.x - last.x, at.y - last.y)).toBeLessThan(1.01);
      expect(Math.hypot(at.dx, at.dy)).toBeCloseTo(1, 6);
      expect(Math.hypot(at.dx - last.dx, at.dy - last.dy)).toBeLessThan(0.2);
      last = at;
    }
    const end = townBusPathAt(path, path.length);
    expect(end.x).toBeCloseTo(400 + x, 6);
    expect(end.y).toBeCloseTo(y, 6);
  }
});

test("a quarter turn on the axes is the turn Town has always drawn", () => {
  const path = townBusPath([
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
  ]);
  expect(path.length).toBe(86 + (Math.PI / 2) * 14 + 86);
  expect(townBusPathAt(path, 86)).toEqual({
    x: 86,
    y: 0,
    dx: 1,
    dy: 0,
    turning: false,
  });
  // Halfway round: exactly the 45° point of a 14-pixel quarter circle.
  const mid = townBusPathAt(path, 86 + (Math.PI / 4) * 14);
  expect(mid.turning).toBe(true);
  expect(mid.x).toBeCloseTo(86 + 14 * Math.sin(Math.PI / 4), 9);
  expect(mid.y).toBeCloseTo(14 * (1 - Math.cos(Math.PI / 4)), 9);
});

test("on a diagonal road the bus fits its trip and comes home", () => {
  const graph = {
    nodes: [
      { x: 0, y: 0 },
      { x: 300, y: 400 },
      { x: 700, y: 100 },
    ],
    next: [[1], [0, 2], [1]],
  };
  const timeline = townBusTimeline(
    graph,
    graph.nodes[0]!,
    [{ key: "far", at: graph.nodes[2]! }],
    1,
    2,
    60_000,
  );
  const halt = timeline.halts.get("far")!;
  expect(halt.point).toEqual(graph.nodes[2]!);
  const there = townBusPose(timeline, graph.nodes[0]!, (halt.at + 1) * 1000);
  expect(there.x).toBeCloseTo(700);
  expect(there.y).toBeCloseTo(100);
  expect(timeline.arrive.at).toBeLessThan(60);
  const home = townBusPose(
    timeline,
    graph.nodes[0]!,
    timeline.arrive.at * 1000 + 100,
  );
  expect(home.x).toBeCloseTo(0);
  expect(home.y).toBeCloseTo(0);
});

test("a round of many stops on a grid of equal ways keeps its order and roads", () => {
  // Many ways are equally short here: the first road and stop of equals win.
  const wide = 12;
  const nodes = Array.from({ length: wide * 9 }, (_, i) => ({
    x: (i % wide) * 10,
    y: Math.floor(i / wide) * 10,
  }));
  const next = nodes.map((a) =>
    nodes.flatMap((b, i) =>
      Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 10 ? [i] : [],
    ),
  );
  const halts = nodes
    .map((at, i) => ({ key: `${i}`, at }))
    .filter((_, i) => i % 7 === 3);
  const way = townBusWay({ nodes, next }, nodes[0]!, halts);
  expect(way.order.map(Number)).toEqual([
    24, 38, 52, 73, 87, 101, 66, 80, 94, 59, 45, 10, 31, 17, 3,
  ]);
  expect(way.length).toBe(540);
  const roads = way.legs.map((leg) => leg.map((point) => nodes.indexOf(point)));
  expect(roads).toEqual([
    [0, 12, 24],
    [24, 25, 26, 38],
    [38, 39, 40, 52],
    [52, 51, 50, 49, 61, 73],
    [73, 74, 75, 87],
    [87, 88, 89, 101],
    [101, 89, 77, 65, 66],
    [66, 67, 68, 80],
    [80, 81, 82, 94],
    [94, 82, 70, 58, 59],
    [59, 47, 46, 45],
    [45, 33, 21, 9, 10],
    [10, 9, 8, 7, 19, 31],
    [31, 19, 18, 17],
    [17, 5, 4, 3],
    [3, 2, 1, 0],
  ]);
});
