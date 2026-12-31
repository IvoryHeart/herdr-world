import type { ArchipelagoLayout, IslandLayout } from "../spatial/islands";
import {
  type RoomOpening,
  type RoomRect,
  roomShiftOf,
  roomShiftOn,
} from "../spatial/makeRoom";
import { shoreWobble } from "./islesPlaces";
import { islesStandings } from "./islesStreets";

type Spot = { x: number; z: number; plate?: boolean };

/** A bridge as the layout has it: its islands and its ends. */
type RoomBridge = {
  bridge: { from: string; island: string };
  start: Spot;
  end: Spot;
};

/** A spot this near a bridge's middle line is on it, in metres. */
const DECK = 1.5;

/** What hangs on a wall's outside, a window's pane, moves with the wall. */
const WALL = 0.1;

const inside = (at: Spot, rect: RoomRect) =>
  Math.abs(at.x - rect.x) <= rect.w / 2 + WALL &&
  Math.abs(at.z - rect.z) <= rect.d / 2 + WALL;

/**
 * Where a spot of the layout is drawn while buildings stand open: the rule
 * spatial/play/shownAt.ts asks. It finds what the spot stands on, as the
 * islands' own meshes are anchored (islesRoom.ts):
 *
 * - inside a building's walls, it moves as that building does, with the
 *   street before its door;
 * - in front of a building, between its walls and that street, it moves out
 *   as far as they do, so its path keeps its length;
 * - inside the opening building itself, it moves as `within` says (its
 *   contents unfold on its floor), or stretches with the ground;
 * - on a bridge, between how its two ends move, as the bridge is drawn;
 * - anywhere else, as the ground of its nearest island there.
 */
export function islesRoomRule(
  layout: ArchipelagoLayout,
  bridges: readonly RoomBridge[],
  openings: readonly RoomOpening[],
  within?: (key: string, spot: Spot, open: number) => Spot | null,
): (spot: Spot) => Spot {
  const towns = layout.islands.map((island) => {
    const shore = shoreWobble(island);
    const buildings = islesStandings(island).map(({ key, walls, moves }) => ({
      key,
      rect: {
        x: island.x + (walls.x0 + walls.x1) / 2,
        z: island.z + (walls.z0 + walls.z1) / 2,
        w: walls.x1 - walls.x0,
        d: walls.z1 - walls.z0,
      },
      moves: { x: island.x + moves.x, z: island.z + moves.z },
    }));
    return {
      island,
      buildings,
      /** How far outside its coast a spot lies; negative on land. */
      out: (spot: Spot) => {
        const dx = spot.x - island.x;
        const dz = spot.z - island.z;
        return Math.hypot(dx, dz) - island.radius - shore(Math.atan2(dz, dx));
      },
    };
  });
  const byKey = new Map(layout.islands.map((island) => [island.key, island]));
  const on = (island: IslandLayout, anchor: Spot) =>
    roomShiftOn(island, anchor, openings);
  // How each bridge's ends move, once for all that crosses it.
  const decks = bridges.flatMap(({ bridge, start, end }) => {
    const from = byKey.get(bridge.from);
    const to = byKey.get(bridge.island);
    if (!from || !to) return [];
    return [{ start, end, a: on(from, start), b: on(to, end) }];
  });
  const deckAt = (spot: Spot) => {
    for (const { start, end, a, b } of decks) {
      const dx = end.x - start.x;
      const dz = end.z - start.z;
      const length = dx * dx + dz * dz || 1;
      const t = ((spot.x - start.x) * dx + (spot.z - start.z) * dz) / length;
      if (t < 0 || t > 1) continue;
      if (
        Math.hypot(spot.x - start.x - dx * t, spot.z - start.z - dz * t) > DECK
      )
        continue;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    }
    return null;
  };
  const shiftOf = (spot: Spot): Spot => {
    let near = towns[0]!;
    let least = Infinity;
    for (const town of towns) {
      const out = town.out(spot);
      if (out < least) {
        least = out;
        near = town;
      }
    }
    if (least > 0) {
      const deck = deckAt(spot);
      if (deck) return deck;
    }
    const { island, buildings } = near;
    const building = buildings.find(({ rect }) => inside(spot, rect));
    if (!building) {
      const yard = buildings.find(
        ({ rect, moves }) =>
          Math.abs(spot.x - rect.x) <= rect.w / 2 &&
          spot.z > rect.z &&
          spot.z < moves.z,
      );
      return on(island, yard ? { x: spot.x, z: yard.moves.z } : spot);
    }
    const opening = openings.find(
      (one) => one.key === building.key && one.island.key === island.key,
    );
    if (!opening) return on(island, building.moves);
    // Whole with its campus, and across its own floor as that unfolds.
    const whole = roomShiftOf(opening, openings);
    const across =
      within?.(opening.key, spot, opening.open) ??
      roomShiftOn(island, spot, [opening]);
    return { x: whole.x + across.x, z: whole.z + across.z };
  };
  return (spot) => {
    const by = shiftOf(spot);
    return { x: spot.x + by.x, z: spot.z + by.z };
  };
}
