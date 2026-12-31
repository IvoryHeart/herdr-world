import {
  BoxGeometry,
  BufferGeometry,
  type Camera,
  Color,
  ConeGeometry,
  Float32BufferAttribute,
  type Material,
  Mesh,
  type Points,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { shownAt } from "../spatial/play/shownAt";
import { AGENT_MARK_COLORS } from "../spatial/stateColors";
import { islesFlagGeometry } from "./islesFlag";
import type { IslesBridge, IslesGateState, IslesLamp } from "./islesModel";
import {
  BRIDGE_HALO,
  type IslesHalo,
  type IslesHaloMaterial,
  islesHaloGeometry,
} from "./islesHalos";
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

/** A rail's lamp posts apart, in metres: the prototype's 4.5 at half scale. */
const LAMP_EVERY = 2.25;
/** The posts' iron. */
const POST = 0x2b2f36;

const LAMP_COLOURS: Record<IslesLamp, number> = {
  lit: ISLES_PALETTE.laneLit,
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

type Piece = {
  geometry: BufferGeometry;
  colour: Color;
  /** A lamp's pool of light in this colour (islesHalos.ts). */
  halo?: number;
};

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

/** The gatehouse's slate roofs and iron. */
const GATE_SLATE = 0x4b5563;
/** The gatehouse towers' height over the deck, as the prototype's arch. */
const GATE_H = 2.3;

/**
 * The stretches of a bridge's deck that stand (owner try 4): all of it;
 * broken, both ends with a gap in the middle; being built, its ends with
 * planks laid across its middle third.
 */
function standing(span: IslesBridge["span"], length: number) {
  if (span === "whole") return { runs: [[0, length]] as const, gap: null };
  if (span === "broken") {
    const gap = Math.min(2.4, Math.max(1.2, length * 0.3));
    const a = length / 2 - gap / 2;
    const b = length / 2 + gap / 2;
    return {
      runs: [
        [0, a],
        [b, length],
      ] as const,
      gap: [a, b] as const,
    };
  }
  return {
    runs: [
      [0, length / 3],
      [(2 * length) / 3, length],
    ] as const,
    gap: [length / 3, (2 * length) / 3] as const,
  };
}

function bridgePieces({ bridge, start, end, split, causeway }: DrawnBridge) {
  const length = Math.hypot(end.x - start.x, end.z - start.z);
  const { runs, gap } = standing(bridge.span, length);
  if (causeway) {
    if (bridge.span !== "broken")
      return placed(causewayPieces(length), start, end);
    // A broken causeway: its two ends, with the gap between.
    const at = (t: number) => ({
      x: start.x + ((end.x - start.x) * t) / length,
      z: start.z + ((end.z - start.z) * t) / length,
    });
    const halves = runs.map(([from, to]) =>
      placed(causewayPieces(to - from), at(from), at(to)),
    );
    return {
      structure: halves.flatMap((half) => half.structure),
      lamps: halves.flatMap((half) => half.lamps),
    };
  }
  const structure: Piece[] = [];
  const lamps: Piece[] = [];
  const inGap = (at: number) => gap !== null && at > gap[0] && at < gap[1];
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
    for (const [from, to] of runs)
      structure.push(
        piece(
          to - from,
          0.12,
          w,
          lane.folded
            ? ISLES_PALETTE.bridgeRail
            : down
              ? ISLES_PALETTE.bridgeDown
              : ISLES_PALETTE.bridgeDeck,
          (from + to) / 2,
          DECK_Y,
          z,
        ),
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
    for (const [from, to] of runs)
      structure.push(
        piece(
          to - from,
          0.22,
          0.06,
          ISLES_PALETTE.bridgeRail,
          (from + to) / 2,
          DECK_Y + 0.17,
          side * (width / 2 + 0.03),
        ),
      );
  if (gap && bridge.span === "building")
    // Planks laid across its middle, the rails not yet up.
    for (let at = gap[0] + 0.25; at < gap[1] - 0.1; at += 0.4)
      structure.push(
        piece(0.2, 0.06, width, ISLES_PALETTE.bridgeRail, at, DECK_Y, 0),
      );
  if (gap && bridge.span === "broken")
    // Splintered ends hanging into the gap.
    for (const [edge, out] of [
      [gap[0], 1],
      [gap[1], -1],
    ] as const)
      for (const z of [-width / 3, width / 4])
        structure.push(
          piece(
            0.5,
            0.06,
            0.18,
            ISLES_PALETTE.bridgeRail,
            edge + out * 0.18,
            DECK_Y - 0.12,
            z,
            out * 0.5,
          ),
        );
  // The prototype's lamp posts along both rails, its outer lanes' lamps
  // (one every LAMP_EVERY, short of the gate), lit as their runtime is.
  const posts = Math.max(2, Math.round((length - 3) / LAMP_EVERY));
  for (const [side, lane] of [
    [-1, lanes[0]!],
    [1, lanes[lanes.length - 1]!],
  ] as const)
    for (let i = 0; i <= posts; i++) {
      const at = 0.8 + ((length - 3) * i) / posts;
      if (inGap(at)) continue;
      const z = side * (width / 2 + 0.05);
      structure.push(piece(0.05, 0.62, 0.05, POST, at, DECK_Y + 0.37, z));
      // A lit runtime's lamps cast their pool of light, as the prototype's.
      lamps.push({
        ...piece(
          0.12,
          0.12,
          0.12,
          LAMP_COLOURS[lane.lamp],
          at,
          DECK_Y + 0.74,
          z,
        ),
        ...(lane.lamp === "lit" ? { halo: LAMP_COLOURS.lit } : {}),
      });
    }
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
  // The gate at the island end, as the prototype's gatehouse: two stone
  // towers under slate roofs either side of the deck, a lintel across with
  // the connection's light, and a flag on each roof in the gate's colour.
  // As large as the prototype's: it reads as the island's front door.
  const gx = length - 0.9;
  const half = width / 2 + 0.16;
  const tower = half + 0.42;
  const roof = (z: number): Piece => {
    const geometry = new ConeGeometry(0.64, 0.75, 4);
    geometry.rotateY(Math.PI / 4);
    geometry.translate(gx, DECK_Y + GATE_H + 0.37, z);
    return { geometry, colour: new Color(GATE_SLATE) };
  };
  for (const side of [-1, 1]) {
    structure.push(
      piece(
        0.82,
        GATE_H,
        0.82,
        ISLES_PALETTE.gatePost,
        gx,
        DECK_Y + GATE_H / 2,
        side * tower,
      ),
      roof(side * tower),
      piece(
        0.04,
        1.1,
        0.04,
        GATE_SLATE,
        gx,
        DECK_Y + GATE_H + 1.15,
        side * tower,
      ),
    );
    const flag = islesFlagGeometry(0.76, 0.44, 0.04);
    // Away from the deck, clear of who waits there.
    flag.rotateY((-side * Math.PI) / 2);
    flag.translate(gx, DECK_Y + GATE_H + 1.46, side * tower);
    lamps.push({
      geometry: flag,
      colour: new Color(GATE_COLOURS[bridge.gate]),
    });
  }
  structure.push(
    piece(
      0.6,
      0.36,
      tower * 2,
      ISLES_PALETTE.gatePost,
      gx,
      DECK_Y + GATE_H - 0.2,
      0,
    ),
    piece(
      0.04,
      0.24,
      tower * 1.2,
      GATE_SLATE,
      gx + 0.31,
      DECK_Y + GATE_H - 0.2,
      0,
    ),
  );
  lamps.push(
    piece(
      0.16,
      0.16,
      0.16,
      GATE_COLOURS[bridge.gate],
      gx + 0.35,
      DECK_Y + GATE_H + 0.1,
      0,
    ),
  );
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

/** Where each lit lamp's pool of light stands, once its piece is placed. */
function halosOf(lamps: readonly Piece[]): IslesHalo[] {
  const centre = new Vector3();
  return lamps.flatMap(({ geometry, halo }) => {
    if (halo === undefined) return [];
    geometry.computeBoundingBox();
    geometry.boundingBox!.getCenter(centre);
    return [{ ...BRIDGE_HALO, colour: halo, ...centre }];
  });
}

/** Every bridge's structure and lamps, each merged into one geometry. */
function bridgesGeometry(bridges: readonly DrawnBridge[]) {
  const structure: Piece[] = [];
  const lamps: Piece[] = [];
  for (const bridge of bridges) {
    const pieces = bridgePieces(bridge);
    structure.push(...pieces.structure);
    lamps.push(...pieces.lamps);
  }
  const halos = islesHaloGeometry(halosOf(lamps));
  return { structure: merged(structure), lamps: merged(lamps), halos };
}

/** What the bridges' geometry depends on. */
function bridgesSignature(bridges: readonly DrawnBridge[]) {
  return JSON.stringify(
    bridges.map(({ bridge, start, end, split, causeway }) =>
      causeway
        ? [bridge.island, start, end, bridge.span]
        : [
            bridge.island,
            start,
            end,
            bridge.gate,
            bridge.span,
            drawnLanes(bridge, split),
          ],
    ),
  );
}

/** How long a bridge must be on screen, in pixels, to show its lanes. */
const BRIDGE_CLOSE_PX = 240;

/**
 * The bridges' two meshes (structure and lamps), rebuilt only when what
 * they show changes: the published roads, and which bridges are close
 * enough on screen to split into their runtime lanes.
 */
export class IslesBridgeMeshes {
  readonly structure: Mesh;
  readonly lamps: Mesh;
  /** The lit lamps' pools of light (islesHalos.ts). */
  readonly halos: Points;
  private drawn: DrawnBridge[] = [];
  private key = "";
  private close = new Set<string>();

  constructor(structure: Material, lamps: Material, halos: IslesHaloMaterial) {
    // Under the lamps, so they come and go with them.
    this.halos = halos.points(null, "isles-bridge-halos");
    this.structure = new Mesh(undefined, structure);
    this.lamps = new Mesh(undefined, lamps);
    this.structure.name = "isles-bridges";
    this.structure.castShadow = true;
    this.structure.receiveShadow = true;
    this.lamps.name = "isles-bridge-lamps";
    this.lamps.add(this.halos);
  }

  /** The bridges drawn; returns how many. */
  set(roads: readonly Omit<DrawnBridge, "split">[]) {
    this.drawn = roads.map((road) => ({
      ...road,
      // Straight between where its ends are drawn.
      start: shownAt(road.start),
      end: shownAt(road.end),
      split:
        !road.causeway &&
        (road.bridge.disagree || this.close.has(road.bridge.island)),
    }));
    this.build();
    return this.drawn.length;
  }

  /** Bridges long on screen split into their lanes; judged once per pose. */
  judge(camera: Camera, width: number, height: number) {
    const a = new Vector3();
    const b = new Vector3();
    const close = new Set<string>();
    for (const drawn of this.drawn) {
      a.set(drawn.start.x, 0.6, drawn.start.z).project(camera);
      b.set(drawn.end.x, 0.6, drawn.end.z).project(camera);
      const px = Math.hypot(
        ((a.x - b.x) * width) / 2,
        ((a.y - b.y) * height) / 2,
      );
      if (px > BRIDGE_CLOSE_PX && a.z < 1 && b.z < 1)
        close.add(drawn.bridge.island);
    }
    if (
      close.size === this.close.size &&
      [...close].every((key) => this.close.has(key))
    )
      return;
    this.close = close;
    for (const drawn of this.drawn)
      drawn.split =
        !drawn.causeway &&
        (drawn.bridge.disagree || close.has(drawn.bridge.island));
    this.build();
  }

  private build() {
    const key = bridgesSignature(this.drawn);
    if (key === this.key) return;
    this.key = key;
    const { structure, lamps, halos } = bridgesGeometry(this.drawn);
    this.structure.geometry.dispose();
    this.lamps.geometry.dispose();
    this.halos.geometry.dispose();
    this.halos.geometry = halos ?? new BufferGeometry();
    this.halos.frustumCulled = halos !== null;
    this.halos.visible = halos !== null;
    if (structure) this.structure.geometry = structure;
    if (lamps) this.lamps.geometry = lamps;
    this.structure.visible = structure !== null;
    this.lamps.visible = lamps !== null;
  }

  dispose() {
    this.structure.geometry.dispose();
    this.lamps.geometry.dispose();
    this.halos.geometry.dispose();
  }
}
