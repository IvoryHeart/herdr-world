import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  Float32BufferAttribute,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { AGENT_MARK_COLORS } from "../spatial/stateColors";
import type { IslesBridge, IslesGateState, IslesLamp } from "./islesModel";
import { ISLES_PALETTE } from "./islesPalette";

/**
 * The bridges' geometry (world-view design D4, Option A). Every bridge is
 * merged into two meshes: the structure (decks, rails, piers, gate posts and
 * bars) lit by the scene, and the lamps, unlit so they glow. A bridge whose
 * runtimes are all ready and that is far away is one plain lane; one whose
 * runtimes disagree, or that is close, shows a lane per runtime, up to
 * three, and one more for "+N runtimes". A lane's lamp follows its
 * runtime's state; a down lane is dark with a mark. The gate at the island
 * end shows its state by its bar (up, half, across, none) and a lamp.
 * Text (runtime names, the gate's state) comes with labels and the gate's
 * card. A causeway (a hidden island's bridge on a shown island's road
 * home) is a grey deck on its piers, with no lanes, rails, lamps or gate.
 */

/** Lanes a close bridge shows before folding the rest into "+N". */
const ISLES_LANES_SHOWN = 3;

export type DrawnBridge = {
  bridge: IslesBridge;
  start: { x: number; z: number };
  end: { x: number; z: number };
  /** Show the runtime lanes (they disagree, or the bridge is close). */
  split: boolean;
  /** A hidden island's bridge on a shown island's road home. */
  causeway: boolean;
};

const DECK_Y = 0.62;
const LANE = 0.75;
const LANE_GAP = 0.1;
const PLAIN = 1.3;

const LAMP_COLOURS: Record<IslesLamp, number> = {
  lit: ISLES_PALETTE.lampLit,
  dim: ISLES_PALETTE.lampDim,
  dark: ISLES_PALETTE.lampDark,
};

/**
 * The gate's lamps, in the lane lamps' palette so a gate never reads as an
 * agent's mark: open lit, half dim, closed dark, empty or unknown grey.
 */
const GATE_COLOURS: Record<IslesGateState, number> = {
  open: ISLES_PALETTE.lampLit,
  half: ISLES_PALETTE.lampDim,
  closed: ISLES_PALETTE.lampDark,
  empty: ISLES_PALETTE.stale,
  unknown: ISLES_PALETTE.stale,
};

type Piece = { geometry: BufferGeometry; colour: Color };

function piece(
  w: number,
  h: number,
  d: number,
  colour: number | string,
  x: number,
  y: number,
  z: number,
  tilt = 0,
): Piece {
  const geometry = new BoxGeometry(w, h, d);
  if (tilt) geometry.rotateX(tilt);
  geometry.translate(x, y, z);
  return { geometry, colour: new Color(colour) };
}

/** Lanes as drawn: each runtime's, then "+N" folded into one. */
function drawnLanes(bridge: IslesBridge, split: boolean) {
  if (!split || bridge.lanes.length <= 1)
    return [
      {
        lamp: bridge.lanes.length
          ? bridge.lanes.every((lane) => lane.lamp === "lit")
            ? ("lit" as const)
            : bridge.lanes.some((lane) => lane.lamp === "dark")
              ? ("dark" as const)
              : ("dim" as const)
          : ("dark" as const),
        folded: 0,
      },
    ];
  const shown = bridge.lanes.slice(0, ISLES_LANES_SHOWN).map((lane) => ({
    lamp: lane.lamp,
    folded: 0,
  }));
  const rest = bridge.lanes.length - shown.length;
  if (rest > 0) shown.push({ lamp: "dim", folded: rest });
  return shown;
}

/** Every piece turned to the road's direction and moved to its start. */
function placed(
  pieces: { structure: Piece[]; lamps: Piece[] },
  start: DrawnBridge["start"],
  end: DrawnBridge["end"],
) {
  // Along +x from the start, turned to the bridge's direction.
  const turn = -Math.atan2(end.z - start.z, end.x - start.x);
  for (const each of [...pieces.structure, ...pieces.lamps]) {
    each.geometry.rotateY(turn);
    each.geometry.translate(start.x, 0, start.z);
  }
  return pieces;
}

function causewayPieces(length: number) {
  const structure = [
    piece(length, 0.12, PLAIN, ISLES_PALETTE.stale, length / 2, DECK_Y, 0),
  ];
  for (let at = 2.5; at < length - 1.5; at += 5)
    structure.push(
      piece(
        0.3,
        1.6,
        PLAIN + 0.2,
        ISLES_PALETTE.bridgePier,
        at,
        DECK_Y - 0.85,
        0,
      ),
    );
  return { structure, lamps: [] };
}

function bridgePieces({ bridge, start, end, split, causeway }: DrawnBridge) {
  const length = Math.hypot(end.x - start.x, end.z - start.z);
  if (causeway) return placed(causewayPieces(length), start, end);
  const structure: Piece[] = [];
  const lamps: Piece[] = [];
  const lanes = drawnLanes(bridge, split);
  const plain = lanes.length === 1;
  const width = plain
    ? PLAIN
    : lanes.length * LANE + (lanes.length - 1) * LANE_GAP;
  // Lanes side by side across the deck (z), from one rail to the other.
  lanes.forEach((lane, index) => {
    const w = plain ? PLAIN : LANE;
    const z = plain ? 0 : -width / 2 + w / 2 + index * (LANE + LANE_GAP);
    const down = lane.lamp === "dark" && bridge.lanes.length > 0;
    structure.push(
      piece(
        length,
        0.12,
        w,
        lane.folded
          ? ISLES_PALETTE.bridgeRail
          : down
            ? ISLES_PALETTE.bridgeDown
            : ISLES_PALETTE.bridgeDeck,
        length / 2,
        DECK_Y,
        z,
      ),
    );
    // A lamp near each end and one in the middle of every lane.
    for (const at of [1.2, length / 2, length - 1.8])
      lamps.push(
        piece(0.16, 0.12, 0.16, LAMP_COLOURS[lane.lamp], at, DECK_Y + 0.12, z),
      );
    // A down runtime's lane carries a mark at the gate.
    if (down)
      lamps.push(
        piece(
          0.3,
          0.3,
          0.3,
          AGENT_MARK_COLORS.fuel,
          length - 1.4,
          DECK_Y + 0.3,
          z,
        ),
      );
  });
  for (const side of [-1, 1])
    structure.push(
      piece(
        length,
        0.22,
        0.06,
        ISLES_PALETTE.bridgeRail,
        length / 2,
        DECK_Y + 0.17,
        side * (width / 2 + 0.03),
      ),
    );
  for (let at = 2.5; at < length - 1.5; at += 5)
    structure.push(
      piece(
        0.3,
        1.6,
        width + 0.2,
        ISLES_PALETTE.bridgePier,
        at,
        DECK_Y - 0.85,
        0,
      ),
    );
  // The gate at the island end: two posts, a bar and a lamp on each post.
  const gx = length - 0.9;
  const half = width / 2 + 0.16;
  for (const side of [-1, 1]) {
    structure.push(
      piece(
        0.22,
        1.5,
        0.22,
        ISLES_PALETTE.gatePost,
        gx,
        DECK_Y + 0.75,
        side * half,
      ),
    );
    lamps.push(
      piece(
        0.24,
        0.2,
        0.24,
        GATE_COLOURS[bridge.gate],
        gx,
        DECK_Y + 1.6,
        side * half,
      ),
    );
  }
  const span = half * 2;
  if (bridge.gate === "closed")
    structure.push(
      piece(0.1, 0.12, span, ISLES_PALETTE.gateBar, gx, DECK_Y + 0.9, 0),
    );
  else if (bridge.gate === "half")
    structure.push(
      piece(
        0.1,
        0.12,
        span * 0.75,
        ISLES_PALETTE.gateBar,
        gx,
        DECK_Y + 0.9 + span * 0.26,
        -half + span * 0.26,
        -Math.PI / 4,
      ),
    );
  else if (bridge.gate === "open")
    structure.push(
      piece(
        0.1,
        0.12,
        span * 0.7,
        ISLES_PALETTE.gateBar,
        gx,
        DECK_Y + 0.9 + span * 0.35,
        -half,
        -Math.PI / 2,
      ),
    );
  return placed({ structure, lamps }, start, end);
}

function merged(pieces: Piece[]): BufferGeometry | null {
  if (!pieces.length) return null;
  const parts = pieces.map(({ geometry, colour }) => {
    const flat = geometry.toNonIndexed();
    geometry.dispose();
    flat.deleteAttribute("uv");
    const colours = new Float32Array(flat.getAttribute("position").count * 3);
    for (let i = 0; i < colours.length; i += 3) {
      colours[i] = colour.r;
      colours[i + 1] = colour.g;
      colours[i + 2] = colour.b;
    }
    flat.setAttribute("color", new Float32BufferAttribute(colours, 3));
    return flat;
  });
  const geometry = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Every bridge's structure and lamps, each merged into one geometry. */
export function bridgesGeometry(bridges: readonly DrawnBridge[]) {
  const structure: Piece[] = [];
  const lamps: Piece[] = [];
  for (const bridge of bridges) {
    const pieces = bridgePieces(bridge);
    structure.push(...pieces.structure);
    lamps.push(...pieces.lamps);
  }
  return { structure: merged(structure), lamps: merged(lamps) };
}

/** What the bridges' geometry depends on. */
export function bridgesSignature(bridges: readonly DrawnBridge[]) {
  return JSON.stringify(
    bridges.map(({ bridge, start, end, split, causeway }) =>
      causeway
        ? [bridge.island, start, end]
        : [bridge.island, start, end, bridge.gate, drawnLanes(bridge, split)],
    ),
  );
}
