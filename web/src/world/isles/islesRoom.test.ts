import { expect, test } from "bun:test";
import { BoxGeometry, MeshStandardMaterial } from "three";
import { officePlan, universityCampus } from "../spatial/campus";
import {
  islandBridges,
  islesTowerCells,
  layoutIslands,
} from "../spatial/islands";
import {
  type RoomOpening,
  roomGround,
  type RoomRect,
  roomShiftOn,
} from "../spatial/makeRoom";
import { roomOverlap } from "../testing/roomOverlap";
import { groups } from "./islesBus.fixture";
import { islesBeaches } from "./islesPlaces";
import {
  createIslesRoom,
  islesAnchored,
  islesAnchoredAlong,
  withAnchors,
} from "./islesRoom";
import { islesRoomRule } from "./islesRoomRule";
import {
  islesIslandRoads,
  islesNearestOnRoad,
  islesStandings,
} from "./islesStreets";

/** World's real layout for `count` groups: every footprint and street, in world metres. */
function town(count: number) {
  const layout = layoutIslands(groups(count));
  const beaches = islesBeaches(layout, islandBridges(layout));
  const buildings = layout.islands.flatMap((island) =>
    islesStandings(island).map(({ key, walls, moves }) => ({
      key,
      plot: island.plots.find((plot) => plot.key === key) ?? null,
      island,
      rect: {
        x: island.x + (walls.x0 + walls.x1) / 2,
        z: island.z + (walls.z0 + walls.z1) / 2,
        w: walls.x1 - walls.x0,
        d: walls.z1 - walls.z0,
        front: island.z + moves.z,
      },
    })),
  );
  const roads = layout.islands.flatMap((island) =>
    islesIslandRoads(island, island.plots, beaches.get(island.key)!).map(
      (road) => ({
        island,
        kind: road.kind,
        a: { x: island.x + road.ax, z: island.z + road.az },
        b: { x: island.x + road.bx, z: island.z + road.bz },
        // The points its ends move as, as islesAnchoredAlong writes them.
        as: [
          road.moves?.a ?? { x: road.ax, z: road.az },
          road.moves?.b ?? { x: road.bx, z: road.bz },
        ].map(({ x, z }) => ({ x: island.x + x, z: island.z + z })),
      }),
    ),
  );
  return { layout, buildings, roads };
}

/** The roads of `island` as drawn with `openings`. */
const drawn = (
  { roads }: ReturnType<typeof town>,
  island: Building["island"],
  openings: readonly RoomOpening[],
) =>
  roads
    .filter((road) => road.island === island)
    .map((road) => {
      const [a, b] = [road.a, road.b].map((end, n) => {
        const by = roomShiftOn(island, road.as[n]!, openings);
        return { x: end.x + by.x, z: end.z + by.z };
      });
      return {
        ax: a!.x,
        az: a!.z,
        bx: b!.x,
        bz: b!.z,
        width: 1,
        kind: road.kind,
      };
    });

type Building = ReturnType<typeof town>["buildings"][number];

const openingOf = (
  { key, plot, island, rect }: Building,
  phone: boolean,
  open: number,
): RoomOpening => {
  const desks = Math.max(1, plot?.desks ?? 1);
  const cells =
    plot?.cells ??
    islesTowerCells(
      Array.from({ length: desks }, (_, n) => n),
      [],
    ).cells;
  // A place that opens later in this change takes the University's room.
  const { w, d } =
    plot?.kind === "civic"
      ? universityCampus(
          Array.from({ length: 8 }, (_, n) => `h${n}`),
          9,
          phone,
        )
      : officePlan(cells);
  return { key, island, base: rect, grown: { w, d }, open };
};

/** Every building's ground with `openings`. */
const grounds = (
  buildings: readonly Building[],
  openings: readonly RoomOpening[],
) =>
  buildings.map(({ key, island, rect }): RoomRect => {
    const own = openings.find(
      (one) => one.key === key && one.island.key === island.key,
    );
    if (own) return roomGround(own, openings);
    const by = roomShiftOn(island, { x: rect.x, z: rect.front }, openings);
    return { x: rect.x + by.x, z: rect.z + by.z, w: rect.w, d: rect.d };
  });

const under = (point: { x: number; z: number }, ground: RoomRect) =>
  Math.abs(point.x - ground.x) < ground.w / 2 - 0.05 &&
  Math.abs(point.z - ground.z) < ground.d / 2 - 0.05;

for (const count of [1, 9, 30, 31])
  test(`the real town of ${count} groups makes room: no overlap, no street under an open building, exactly itself again after closing`, () => {
    const all = town(count);
    const { buildings } = all;
    const opens = buildings.filter(
      ({ plot }) => plot && plot.key !== "town-centre",
    );
    const every = Math.max(1, Math.floor(opens.length / 20));
    const before = grounds(buildings, []);
    let worst = 0;
    let buried = 0;
    for (let n = 0; n < opens.length; n += every)
      for (const phone of [false, true]) {
        const a = opens[n]!;
        const b = opens[(n + 7) % opens.length]!;
        const swap = (t: number) =>
          a === b
            ? [openingOf(a, phone, t)]
            : [openingOf(a, phone, 1 - t), openingOf(b, phone, t)];
        for (const openings of [
          [openingOf(a, phone, 0.5)],
          [openingOf(a, phone, 1)],
          swap(0.5),
          swap(1),
        ]) {
          const now = grounds(buildings, openings);
          for (let i = 0; i < now.length; i++)
            for (let j = i + 1; j < now.length; j++)
              if (buildings[i]!.island === buildings[j]!.island)
                worst = Math.max(worst, roomOverlap(now[i]!, now[j]!));
        }
        const open = [openingOf(a, phone, 1)];
        // No street under any building, the opened one's neighbours too.
        const near = grounds(
          buildings.filter(
            ({ island, key }) => island === a.island && key !== "town-centre",
          ),
          open,
        );
        for (const { ax, az, bx, bz } of drawn(all, a.island, open))
          for (let k = 0; k <= 60; k++) {
            const t = k / 60;
            const point = { x: ax + (bx - ax) * t, z: az + (bz - az) * t };
            if (near.some((ground) => under(point, ground))) buried++;
          }
        // A, then B, then closed: exactly the layout that was there.
        expect(grounds(buildings, [openingOf(b, phone, 0)])).toEqual(before);
      }
    expect(worst).toBeLessThan(1e-9);
    expect(buried).toBe(0);
  });

for (const count of [9, 30])
  test(`with a building open the streets of ${count} groups still join, and every door keeps its short path to them`, () => {
    const all = town(count);
    const opens = all.buildings.filter(
      ({ plot }) => plot && plot.key !== "town-centre",
    );
    const every = Math.max(1, Math.floor(opens.length / 24));
    const loose: string[] = [];
    let walks = 0;
    for (let n = 0; n < opens.length; n += every) {
      const a = opens[n]!;
      const b = opens[(n + 1) % opens.length]!;
      for (const openings of [
        [openingOf(a, false, 1)],
        // Halfway from one to the next, its neighbour in the row.
        [openingOf(a, false, 0.5), openingOf(b, false, 0.5)],
      ]) {
        const still = drawn(all, a.island, []);
        const now = drawn(all, a.island, openings);
        now.forEach((road, i) => {
          const was = still[i]!;
          if (road.kind === "walk") {
            walks++;
            const length = ({ az, bz }: typeof road) => bz - az;
            if (Math.abs(length(road) - length(was)) > 1e-6)
              loose.push(`${a.key}: a walk ${length(road)} long`);
          }
          // An end that stood on the other streets still stands on them.
          const off = (roads: typeof now, x: number, z: number) =>
            Math.min(
              ...roads
                .filter(
                  ({ kind }, j) =>
                    j !== i && (kind === "street" || kind === "ring"),
                )
                .map((other) => islesNearestOnRoad(other, x, z).distance),
            );
          for (const [end, before, after] of [
            ["start", off(still, was.ax, was.az), off(now, road.ax, road.az)],
            ["end", off(still, was.bx, was.bz), off(now, road.bx, road.bz)],
          ] as const)
            if (before < 0.7 && after > before + 0.05)
              loose.push(
                `${a.key}: a ${road.kind}'s ${end} ${before.toFixed(2)} off, now ${after.toFixed(2)}`,
              );
        });
        // Each door's walk still starts at its wall.
        const doors = grounds(
          all.buildings.filter(({ island }) => island === a.island),
          openings,
        );
        for (const { kind, ax, az } of now)
          if (
            kind === "walk" &&
            !doors.some(
              ({ x, z, d }) =>
                Math.abs(ax - x) < 1e-6 && Math.abs(az - z - d / 2) < 1e-6,
            )
          )
            loose.push(`${a.key}: a walk from no door`);
      }
    }
    expect(walks).toBeGreaterThan(0);
    expect([...new Set(loose)]).toEqual([]);
  });

test("with any building open, what drives or walks the home town's roads stays on them as drawn", () => {
  const all = town(9);
  const home = all.layout.islands.find((island) => island.home)!;
  const roads = all.roads.filter(({ island }) => island === home);
  let off = 0;
  let seen = 0;
  for (const building of all.buildings) {
    if (building.island !== home || !building.plot) continue;
    if (building.key === "town-centre") continue;
    const openings = [openingOf(building, false, 1)];
    const rule = islesRoomRule(all.layout, [], openings);
    drawn(all, home, openings).forEach((road, i) => {
      // A path to the beach is short, and the bridges' own.
      if (road.kind === "path") return;
      const { a, b } = roads[i]!;
      for (let k = 0; k <= 12; k++) {
        const at = rule({
          x: a.x + ((b.x - a.x) * k) / 12,
          z: a.z + ((b.z - a.z) * k) / 12,
        });
        off = Math.max(off, islesNearestOnRoad(road, at.x, at.z).distance);
        seen++;
      }
    });
  }
  expect(seen).toBeGreaterThan(1000);
  expect(off).toBeLessThan(0.01);
});

test("a building's parts share its anchor, a street's its nearer end, the ground its own points", () => {
  const box = () => new BoxGeometry(1, 1, 4).toNonIndexed();
  const anchors = (geometry: BoxGeometry | ReturnType<typeof box>) => {
    const values = geometry.getAttribute("isleAnchor");
    return Array.from({ length: values.count }, (_, i) => [
      values.getX(i),
      values.getY(i),
      values.getZ(i),
    ]);
  };
  const wall = box();
  islesAnchored([wall], 3, 5);
  // The first anchor given holds.
  withAnchors([wall]);
  expect(anchors(wall).every((at) => at.join() === "3,5,1")).toBe(true);
  const street = islesAnchoredAlong(box(), { ax: 0, az: -2, bx: 0, bz: 2 });
  const position = street.getAttribute("position");
  anchors(street as BoxGeometry).forEach((at, i) =>
    expect(at).toEqual([0, position.getZ(i) > 0 ? 2 : -2, 1]),
  );
  const ground = box();
  withAnchors([ground]);
  anchors(ground).forEach((at, i) =>
    expect(at).toEqual([
      ground.getAttribute("position").getX(i),
      ground.getAttribute("position").getZ(i),
      1,
    ]),
  );
});

test("one set of uniforms moves every material, and a frame is asked for only when something moved", () => {
  const room = createIslesRoom();
  const shaderOf = (material: MeshStandardMaterial) => {
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: "#include <begin_vertex>\n#include <project_vertex>",
      fragmentShader: "",
    };
    material.onBeforeCompile(shader as never, null as never);
    return shader;
  };
  const a = shaderOf(room.moving(new MeshStandardMaterial()));
  const b = shaderOf(room.moving(new MeshStandardMaterial(), true));
  expect(a.uniforms.uIslesRoomGrow).toBe(b.uniforms.uIslesRoomGrow!);
  expect(a.vertexShader).toContain("transformed.xz += islesRoom();");
  expect(a.vertexShader).not.toContain("vMapUv");
  expect(b.vertexShader).toContain("vMapUv +=");
  const open = (t: number): RoomOpening => ({
    key: "university",
    island: { key: "home", x: 0, z: 0 },
    base: { x: -10, z: -6, w: 8, d: 3 },
    grown: { w: 20, d: 17 },
    open: t,
  });
  expect(room.set([])).toBe(false);
  expect(room.set([open(0)])).toBe(false);
  expect(room.set([open(0.5)])).toBe(true);
  expect(room.set([open(0.5)])).toBe(false);
  expect(room.reach).toBeCloseTo(Math.hypot(3, 3.5), 9);
  expect(room.set([])).toBe(true);
  expect(room.reach).toBe(0);
  room.dispose();
});
