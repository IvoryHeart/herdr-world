import type { ArchipelagoLayout, IslandLayout } from "../spatial/islands";
import {
  ISLES_FOV,
  type IslesCameraPose,
  type IslesFrameBand,
  islesFitInBand,
} from "./islesCamera";
import { houseSize } from "./islesPlaces";

/**
 * Where the World view opens. Over several islands it frames them all; with
 * one, it starts over that island's rooms, close enough to read the names on
 * their roofs, and never so close that the roofs lift. Pure.
 */

/** Screen pixels a metre covers for a roof's name to read, and at most. */
const READS = 27;
const NEAREST = 52;
/** Ground kept round the rooms, in metres: their light and the street before them. */
const ROOM_PAD = 1.6;

const distanceFor = (perMetre: number, height: number) =>
  height / (2 * perMetre * Math.tan((ISLES_FOV * Math.PI) / 360));

/** The rooms of `island` as one box of ground, in world metres; null with none. */
function roomsBox(island: IslandLayout) {
  const rooms = island.plots.filter((plot) => plot.kind !== "civic");
  if (!rooms.length) return null;
  const sides = rooms.map((plot) => {
    const { w, d } = houseSize(plot);
    return {
      x0: island.x + plot.x - w / 2,
      x1: island.x + plot.x + w / 2,
      z0: island.z + plot.z - d / 2,
      z1: island.z + plot.z + d / 2,
    };
  });
  return {
    x0: Math.min(...sides.map(({ x0 }) => x0)) - ROOM_PAD,
    x1: Math.max(...sides.map(({ x1 }) => x1)) + ROOM_PAD,
    z0: Math.min(...sides.map(({ z0 }) => z0)) - ROOM_PAD,
    z1: Math.max(...sides.map(({ z1 }) => z1)) + ROOM_PAD,
  };
}

/** The pose to open at over a single island with rooms; null: frame all. */
export function islesOpeningPose(
  layout: Pick<ArchipelagoLayout, "islands">,
  width: number,
  height: number,
  band: IslesFrameBand | null,
): IslesCameraPose | null {
  const [island, ...others] = layout.islands;
  const box = island && !others.length ? roomsBox(island) : null;
  if (!box) return null;
  const pose = islesFitInBand(box, width, height, band);
  return {
    ...pose,
    // More rooms than fit at a readable size: start over their middle.
    distance: Math.min(
      distanceFor(READS, height),
      Math.max(distanceFor(NEAREST, height), pose.distance),
    ),
  };
}
