import { expect, test } from "bun:test";
import { BoxGeometry, MeshStandardMaterial } from "three";
import { officePlan, universityCampus } from "../spatial/campus";
import {
  islandBridges,
  type IslandPlot,
  islesTowerCells,
  ISLES_BUS_DEPOT,
  ISLES_TOWN_HALL,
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
import { islesFootprint, islesIslandRoads } from "./islesStreets";

/** World's real layout for `count` groups: every footprint and street, in world metres. */
function town(count: number) {
  const layout = layoutIslands(groups(count));
  const beaches = islesBeaches(layout, islandBridges(layout));
  const buildings = layout.islands.flatMap((island) => {
    const at = (key: string, plot: IslandPlot | null, rect: RoomRect) => ({
      key,
      plot,
      island,
      rect: { ...rect, x: island.x + rect.x, z: island.z + rect.z },
    });
    return [
      ...island.plots.map((plot) => {
        const wall = islesFootprint(plot);
        return at(plot.key, plot, {
          x: plot.x,
          z: plot.z,
          w: wall.x1 - wall.x0,
          d: wall.z1 - wall.z0,
        });
      }),
      ...(island.home
        ? [
            at("town-hall", null, ISLES_TOWN_HALL),
            at("bus-depot", null, ISLES_BUS_DEPOT),
          ]
        : []),
    ];
  });
  const roads = layout.islands.flatMap((island) =>
    islesIslandRoads(island, island.plots, beaches.get(island.key)!).map(
      (road) => ({
        island,
        a: { x: island.x + road.ax, z: island.z + road.az },
        b: { x: island.x + road.bx, z: island.z + road.bz },
      }),
    ),
  );
  return { buildings, roads };
}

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
    const by = roomShiftOn(island, rect, openings);
    return { ...rect, x: rect.x + by.x, z: rect.z + by.z };
  });

const under = (point: { x: number; z: number }, ground: RoomRect) =>
  Math.abs(point.x - ground.x) < ground.w / 2 - 0.05 &&
  Math.abs(point.z - ground.z) < ground.d / 2 - 0.05;

for (const count of [1, 9, 30, 31])
  test(`the real town of ${count} groups makes room: no overlap, no street under an open building, exactly itself again after closing`, () => {
    const { buildings, roads } = town(count);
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
        const ground = roomGround(open[0]!, open);
        for (const road of roads) {
          if (road.island !== a.island) continue;
          const [from, to] = [road.a, road.b].map((end) => {
            const by = roomShiftOn(road.island, end, open);
            return { x: end.x + by.x, z: end.z + by.z };
          });
          for (let k = 0; k <= 60; k++) {
            const t = k / 60;
            const point = {
              x: from!.x + (to!.x - from!.x) * t,
              z: from!.z + (to!.z - from!.z) * t,
            };
            if (under(point, ground)) buried++;
          }
        }
        // A, then B, then closed: exactly the layout that was there.
        expect(grounds(buildings, [openingOf(b, phone, 0)])).toEqual(before);
      }
    expect(worst).toBeLessThan(1e-9);
    expect(buried).toBe(0);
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
