import { expect, test } from "bun:test";
import { sceneOf } from "../testing/isles-scale/islesSceneFixture";
import { placeFigures } from "./islesActors";
import {
  islesMinimap,
  islesMinimapPoint,
  islesMinimapPose,
  islesMinimapView,
} from "./islesMinimapDrawing";
import { islesBeaches } from "./islesPlaces";
import { CALM_PINS, type IslesTarget, islesTargets } from "./islesTargets";
import type { IslesTruck } from "./islesYard";

/*
 * The desktop's minimap (islesMinimapDrawing.ts), as the prototype's: the shown
 * islands' coasts, names and bridges from above, a dot where each thing
 * that needs you stands, the yard's trucks, and a press that flies there.
 */

function mapOf(
  machines: Parameters<typeof sceneOf>[0],
  shown: (key: string) => boolean = () => true,
  trucks: IslesTruck[] = [],
  /** Pins World raises from state the fixture has none of (finished work to review). */
  pin: (target: IslesTarget) => IslesTarget = (target) => target,
) {
  const { scene, office, layout } = sceneOf(machines);
  const beaches = islesBeaches(layout, scene.bridges);
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const targets = islesTargets({
    layout,
    scene,
    office,
    beaches,
    figures: placeFigures(scene.agents, byKey, beaches, scene.plots),
    shown: (island) => shown(island.key),
  }).map(pin);
  const drawing = islesMinimap({
    layout,
    bridges: scene.bridges,
    shown: (island) => shown(island.key),
    targets,
    trucks,
  });
  return { drawing: drawing!, targets, layout };
}

const truck = (key: string, bay: IslesTruck["bay"], x: number): IslesTruck => ({
  key,
  ref: `example/repo#${key}`,
  repo: "example/repo",
  name: `#${key}`,
  bay,
  why: bay,
  unknown: false,
  color: null,
  lane: 0,
  slot: 0,
  x,
  z: 1,
});

test("each shown island's coast, name and bridge, the map's box holding them all", () => {
  const { drawing, layout } = mapOf([
    { name: "home", rooms: [["working"]] },
    { name: "atlas", rooms: [["working"], ["idle"]] },
    { name: "edge", rooms: [["idle"]] },
  ]);
  expect(drawing.islands.map((island) => island.key)).toEqual(
    layout.islands.map((island) => island.key),
  );
  const atlas = drawing.islands.find((island) => island.name === "Atlas")!;
  expect(atlas.path).toMatch(/^M[-\d.]+ [-\d.]+(L[-\d.]+ [-\d.]+){55}Z$/);
  // Every coast point inside the box.
  const { box } = drawing;
  for (const island of drawing.islands)
    for (const [, x, z] of island.path.matchAll(/[ML]([-\d.]+) ([-\d.]+)/g)) {
      expect(Number(x)).toBeGreaterThanOrEqual(box.x);
      expect(Number(x)).toBeLessThanOrEqual(box.x + box.w);
      expect(Number(z)).toBeGreaterThanOrEqual(box.z);
      expect(Number(z)).toBeLessThanOrEqual(box.z + box.d);
    }
  // No flatter, nor taller, than the card.
  expect(box.d / box.w).toBeGreaterThanOrEqual(0.5 - 1e-9);
  expect(box.d / box.w).toBeLessThanOrEqual(0.9 + 1e-9);
  // One bridge for each island off the home one, none down.
  expect(drawing.bridges).toHaveLength(layout.islands.length - 1);
  expect(drawing.bridges.every((bridge) => !bridge.down)).toBe(true);
  // A hidden island is not drawn; its road home is.
  const hidden = layout.islands.find((island) => !island.home)!;
  const filtered = mapOf(
    [
      { name: "home", rooms: [["working"]] },
      { name: "atlas", rooms: [["working"], ["idle"]] },
      { name: "edge", rooms: [["idle"]] },
    ],
    (key) => key !== hidden.key,
  ).drawing;
  expect(filtered.islands.map((island) => island.key)).not.toContain(
    hidden.key,
  );
});

test("a dot where each thing that needs you stands: asks, finished work, a machine down and a failing pull request", () => {
  const machines = [
    { name: "home", rooms: [["working", "blocked"]] },
    { name: "far", rooms: [["working"]], stale: true },
  ];
  let finished = false;
  const { drawing, targets } = mapOf(
    machines,
    () => true,
    [
      truck("1", "failing", 3),
      truck("2", "your_review", 4),
      truck("3", "waiting", 5),
    ],
    (target) => {
      if (finished || target.kind !== "agent" || target.mark) return target;
      finished = true;
      return { ...target, mark: "done" };
    },
  );
  const pinned = targets.filter(
    (target) =>
      target.kind === "agent" && target.mark && !CALM_PINS.has(target.mark),
  );
  expect(pinned.map((pin) => pin.mark).sort()).toEqual(["blocked", "done"]);
  // The stale machine's agent wears its calm pin, but the map draws no dot.
  const calm = targets.filter(
    (target) =>
      target.kind === "agent" && target.mark && CALM_PINS.has(target.mark),
  );
  expect(calm.map((pin) => pin.mark)).toEqual(["stale"]);
  for (const pin of calm)
    expect(drawing.dots.some((dot) => dot.key === pin.key)).toBe(false);
  for (const pin of pinned) {
    const dot = drawing.dots.find((one) => one.key === pin.key)!;
    expect([dot.x, dot.z]).toEqual([pin.x, pin.z]);
    expect(dot.tone).toBe(pin.mark === "done" ? "done" : "ask");
    // The prototype's sizes: what asks is larger than finished work.
    expect(dot.r).toBe(pin.mark === "done" ? 2.4 : 3);
  }
  // The stale machine's island: dashed, its bridge down, a red dot.
  const far = targets.find(
    (target) => target.kind === "island" && target.text === "far",
  )!;
  expect(drawing.islands.find((one) => one.key === far.island)!.down).toBe(
    true,
  );
  expect(
    drawing.bridges.find((bridge) => bridge.key === far.island)!.down,
  ).toBe(true);
  expect(
    drawing.dots.find((dot) => dot.key === `island:${far.island}`)!.tone,
  ).toBe("fail");
  // The yard: a failing truck needs you, one for your review is finished
  // work, the rest are grey trucks.
  expect(drawing.dots.find((dot) => dot.key === "truck:1")!.tone).toBe("fail");
  expect(drawing.dots.find((dot) => dot.key === "truck:2")!.tone).toBe("done");
  expect(drawing.trucks).toEqual([{ key: "3", x: 5, z: 1 }]);
});

test("a press flies to the point under it, keeping the turn and pitch, no farther than the prototype's glide", () => {
  const { drawing } = mapOf([{ name: "home", rooms: [["working"]] }]);
  const { box } = drawing;
  expect(islesMinimapPoint(drawing, 0, 0)).toEqual({ x: box.x, z: box.z });
  expect(islesMinimapPoint(drawing, 0.5, 1)).toEqual({
    x: box.x + box.w / 2,
    z: box.z + box.d,
  });
  const far = { x: 0, z: 0, distance: 90, azimuth: 0.4, elevation: 0.92, y: 3 };
  expect(islesMinimapPose(far, { x: 7, z: -2 })).toEqual({
    x: 7,
    z: -2,
    distance: 35,
    azimuth: 0.4,
    elevation: 0.92,
  });
  // Already closer: it stays as close.
  expect(
    islesMinimapPose({ ...far, distance: 12 }, { x: 1, z: 1 }).distance,
  ).toBe(12);
});

test("two agents side by side show two dots: the later one steps aside until both are clear", () => {
  const machines = [{ name: "home", rooms: [["blocked", "working"]] }];
  let first: IslesTarget | null = null;
  const { drawing } = mapOf(
    machines,
    () => true,
    [],
    (target) => {
      if (target.kind !== "agent") return target;
      // A review standing right beside a question, as Studio's did.
      if (!first) {
        first = target;
        return target;
      }
      return { ...target, mark: "done", x: first.x + 0.3, z: first.z };
    },
  );
  const [ask, done] = drawing.dots;
  expect(ask!.tone).toBe("ask");
  expect(done!.tone).toBe("done");
  expect(done!.z).toBe(ask!.z);
  expect(Math.hypot(done!.x - ask!.x, done!.z - ask!.z)).toBeGreaterThanOrEqual(
    (ask!.r + done!.r) * drawing.unit,
  );
});

test("every building stands on the map, those with an agent that needs you marked", () => {
  const { drawing, layout } = mapOf([
    { name: "home", rooms: [["working", "blocked"], ["working"]] },
  ]);
  const plots = layout.islands.flatMap((island) => island.plots);
  expect(drawing.buildings.map((one) => one.key)).toEqual(
    plots.map((plot) => plot.key),
  );
  const [island] = layout.islands;
  for (const [n, plot] of plots.entries()) {
    const { x, z, w, d } = drawing.buildings[n]!;
    // About its own spot, inside the map.
    expect(x + w / 2).toBeCloseTo(island!.x + plot.x, 6);
    expect(z + d / 2).toBeCloseTo(island!.z + plot.z, 6);
    expect(w * d).toBeGreaterThan(0);
  }
  // One room holds the agent that asks; finished work marks none.
  expect(drawing.buildings.filter((one) => one.ask)).toHaveLength(1);
  const done = mapOf(
    [{ name: "home", rooms: [["working"]] }],
    () => true,
    [],
    (target) =>
      target.kind === "agent" ? { ...target, mark: "done" } : target,
  ).drawing;
  expect(done.dots.length).toBeGreaterThan(0);
  expect(done.buildings.some((one) => one.ask)).toBe(false);
});

test("the camera's view is cut to the map: whole inside it, along its edge past it, nothing off it", () => {
  const drawing = { box: { x: 0, z: 0, w: 10, d: 8 } };
  const inside = [
    { x: 2, z: 2 },
    { x: 6, z: 2 },
    { x: 6, z: 5 },
    { x: 2, z: 5 },
  ];
  expect(islesMinimapView(inside, drawing, 0)).toEqual(inside);
  const wide = inside.map(({ x, z }) => ({
    x: (x - 4) * 10,
    z: (z - 3.5) * 10,
  }));
  const cut = islesMinimapView(wide, drawing, 1);
  expect(new Set(cut.map(({ x, z }) => `${x},${z}`))).toEqual(
    new Set(["1,1", "9,1", "9,7", "1,7"]),
  );
  const away = inside.map(({ x, z }) => ({ x: x + 20, z }));
  expect(islesMinimapView(away, drawing, 0)).toEqual([]);
});
