import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  type Material,
  Mesh,
  type MeshBasicMaterial,
  MeshDepthMaterial,
  type MeshStandardMaterial,
  RGBADepthPacking,
  Vector3,
} from "three";
import {
  ROOM_OPENINGS,
  type RoomOpening,
  type RoomRect,
  roomShiftOf,
} from "../spatial/makeRoom";
import type { createIslesGlow } from "./islesGlow";
import { IslesKit } from "./islesKit";
import { merge, part } from "./islesParts";
import { ISLES_FLOOR, ISLES_GROUND } from "./islesPlaces";
import { islesFootprint, islesFront } from "./islesStreets";
import type { IslandLayout, IslandPlot } from "../spatial/islands";

/**
 * Buildings open on one floor, drawn (world-view design D7): while a plan
 * of spatial/campus.ts takes its place, a building's massing folds into the
 * ground (islesRoom.ts) and its campus unfolds out of the same footprint.
 * Everything on it carries the point it stands at, so it slides out exactly
 * as the ground, the desks' agents and the town around it do, whole and
 * unstretched, while it rises. Two at once, one closing as another opens.
 *
 * Two draw calls a campus: what the scene lights, and its lamps and glass.
 */

/** What a campus is drawn with: the town's own light, day and night. */
export type IslesLitMaterial = MeshStandardMaterial | MeshBasicMaterial;
export type IslesCampusGlow = Pick<
  ReturnType<typeof createIslesGlow>,
  "another"
>;

export type IslesCampusParts = {
  lit: BufferGeometry[];
  glow: BufferGeometry[];
};

export type IslesCampusDrawing = {
  /** The room it makes: its closed footprint and its plan's ground. */
  opening: RoomOpening;
  /** Everything it draws depends on: built again when it changes. */
  facts: string;
  /**
   * How far a spot of the layout inside its closed walls has moved from it,
   * the building's own movement aside, where its contents do not simply
   * stretch out with its floor (a house's desks take Town's rows). A
   * `plate` belongs to the floor, never to a desk near it.
   */
  within?(
    spot: { x: number; z: number; plate?: boolean },
    open: number,
  ): {
    x: number;
    z: number;
  } | null;
  /** Its parts, in metres from its middle, y up from the island's ground. */
  draw(): IslesCampusParts;
};

const UNFOLD = "isleUnfold";

/** Low garden ground, its paths and its floors, over the grass, in metres. */
const GARDEN = 0.03;
const PATH = 0.05;
const FLOOR = 0.14;
/** Knee-high walls, and the taller back one its name stands on. */
const KNEE = 0.32;
const BACK = 0.85;
const WALL = 0.09;
/** How wide a gate is. */
const GATE = 1.3;

const GARDEN_GREEN = 0xb4cf90;
const PAVING = 0xe2d3b4;
const PLASTER = 0xf1e8d8;
const TRUNK = 0x7d6a55;
const LEAVES = [0x5f8f58, 0x6f9d5c, 0x7fae66];

/** @internal Marks `geometry` to move as (x, z), or, null, as its own points. */
export function islesUnfolds(
  geometry: BufferGeometry,
  at: { x: number; z: number } | null,
) {
  const position = geometry.getAttribute("position");
  const values = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    values[i * 2] = at ? at.x : position.getX(i);
    values[i * 2 + 1] = at ? at.z : position.getZ(i);
  }
  geometry.setAttribute(UNFOLD, new Float32BufferAttribute(values, 2));
  return geometry;
}

/** Builds a campus's parts in metres from its middle. */
export class IslesCampusBuilder {
  readonly parts: IslesCampusParts = { lit: [], glow: [] };
  /** What the parts made now stand with; null: they stretch, as ground. */
  private anchor: { x: number; z: number } | null = null;

  constructor(private readonly grey = false) {}

  /** Parts made by `draw` move whole, as (x, z) does. */
  standing(x: number, z: number, draw: () => void) {
    const was = this.anchor;
    this.anchor = { x, z };
    draw();
    this.anchor = was;
  }

  add(
    geometry: BufferGeometry,
    colour: number | string,
    x: number,
    y: number,
    z: number,
    { glow = false, turn = 0 } = {},
  ) {
    const made = part(geometry, colour, x, y, z, this.grey, turn);
    this.parts[glow ? "glow" : "lit"].push(islesUnfolds(made, this.anchor));
  }

  /** A box standing on `y`. */
  box(
    w: number,
    h: number,
    d: number,
    colour: number | string,
    x: number,
    y: number,
    z: number,
    options?: { glow?: boolean; turn?: number },
  ) {
    this.add(new BoxGeometry(w, h, d), colour, x, y + h / 2, z, options);
  }

  /**
   * The prototype's art (islesKit.ts, in its units), standing at (x, z) on
   * `y`: it moves whole.
   */
  kit(x: number, y: number, z: number, draw: (kit: IslesKit) => void) {
    const kit = new IslesKit();
    draw(kit);
    const baked = kit.bake(
      { lit: [], glow: [] },
      { x, y, z },
      {
        grey: this.grey,
      },
    );
    for (const list of ["lit", "glow"] as const)
      for (const geometry of baked[list])
        this.parts[list].push(islesUnfolds(geometry, { x, z }));
  }

  /** The campus's ground: a garden over the grass, `w` by `d`. */
  garden(w: number, d: number) {
    this.box(w, GARDEN, d, GARDEN_GREEN, 0, 0, 0);
  }

  /** A paved path between two points along an axis. */
  path(x0: number, z0: number, x1: number, z1: number, width = GATE) {
    const across = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    this.box(
      across ? Math.abs(x1 - x0) : width,
      PATH,
      across ? width : Math.abs(z1 - z0),
      PAVING,
      (x0 + x1) / 2,
      0,
      (z0 + z1) / 2,
    );
  }

  /**
   * A walk before each row of a campus's zones with a path to every gate,
   * joined to the campus's own; through the middle where nothing stands.
   */
  walks({
    zones,
    d,
  }: {
    zones: readonly { x: number; z: number; w: number; d: number }[];
    d: number;
  }) {
    const fronts = new Map<number, { x: number; w: number }[]>();
    for (const zone of zones) {
      const front = Math.round((zone.z + zone.d / 2) * 100) / 100;
      fronts.set(front, [...(fronts.get(front) ?? []), zone]);
    }
    const walks = [...fronts].sort(([a], [b]) => a - b);
    walks.forEach(([front, row], n) => {
      const walk = front + 0.65;
      const next = walks[n + 1];
      const left = Math.min(0, ...row.map((zone) => zone.x - zone.w / 2));
      const right = Math.max(0, ...row.map((zone) => zone.x + zone.w / 2));
      this.path(left, walk, right, walk, 0.8);
      for (const zone of row) this.path(zone.x, walk - 0.4, zone.x, front);
      if (!next) this.path(0, walk, 0, d / 2);
      else if (!next[1].some((zone) => Math.abs(zone.x) < zone.w / 2 + 0.6))
        this.path(0, walk, 0, next[0] + 0.65);
    });
  }

  tree(x: number, z: number, n: number) {
    const size = 0.3 + (n % 3) * 0.05;
    this.standing(x, z, () => {
      this.add(new CylinderGeometry(0.05, 0.06, 0.4, 6), TRUNK, x, 0.2, z);
      this.add(
        new IcosahedronGeometry(size, 0),
        LEAVES[n % LEAVES.length]!,
        x,
        0.4 + size * 0.75,
        z,
        { turn: n },
      );
    });
  }

  /** Trees round the campus's edge, none before its gate. */
  hedge(w: number, d: number) {
    const x = w / 2 - 0.7;
    const z = d / 2 - 0.7;
    let n = 0;
    const row = (length: number) => Math.max(2, Math.round(length / 2.4));
    const side = row(d);
    for (let k = 0; k <= side; k++)
      for (const sign of [-1, 1])
        this.tree(sign * x, -z + (k / side) * 2 * z, n++);
    const across = row(w);
    for (let k = 1; k < across; k++) {
      const at = -x + (k / across) * 2 * x;
      this.tree(at, -z, n++);
      if (Math.abs(at) > GATE * 1.2) this.tree(at, z, n++);
    }
  }

  /**
   * A room of the campus: its floor, knee-high walls open at its gate, and
   * one taller wall at the back, capped in `colour`, for its name. The walls
   * keep their thickness and stretch along their length.
   */
  room(
    at: { x: number; z: number; w: number; d: number },
    floor: number | string,
    colour: number | string,
    gate = GATE,
  ) {
    const { x, z, w, d } = at;
    this.box(w, FLOOR, d, floor, x, 0, z);
    this.box(w + WALL, FLOOR + BACK, WALL, PLASTER, x, 0, z - d / 2);
    this.box(
      w + WALL * 1.6,
      0.1,
      WALL * 1.8,
      colour,
      x,
      FLOOR + BACK,
      z - d / 2,
    );
    for (const side of [-1, 1]) {
      this.box(WALL, FLOOR + KNEE, d, PLASTER, x + (side * w) / 2, 0, z);
      const front = (w - gate) / 2;
      if (front > 0.05)
        this.box(
          front,
          FLOOR + KNEE,
          WALL,
          PLASTER,
          x + side * (gate / 2 + front / 2),
          0,
          z + d / 2,
        );
    }
  }
}

/** The building an opening starts from: its island, its closed walls and its street. */
export function islesCampusBase(island: IslandLayout, plot: IslandPlot) {
  const wall = islesFootprint(plot);
  return {
    key: plot.key,
    island,
    base: {
      x: island.x + plot.x,
      z: island.z + plot.z,
      w: wall.x1 - wall.x0,
      d: wall.z1 - wall.z0,
      front: island.z + islesFront(island, plot.key, plot.z),
    },
  };
}

/**
 * Where a spot `x`, `z` metres from the middle of an opened campus lies in
 * the layout: inside its closed footprint, which opening stretches out to it
 * (spatial/play/shownAt.ts). What stands on a campus (a plate, a press, an
 * agent) is placed there, like everything else.
 */
export function islesCampusSpot({ base, grown }: RoomOpening) {
  return (x: number, z: number) => ({
    x: base.x + x * Math.min(1, base.w / grown.w),
    z: base.z + z * Math.min(1, base.d / grown.d),
  });
}

/** A campus's opening from `building`, and plates that stand on it. */
export function islesCampusPlates(
  building: Pick<RoomOpening, "key" | "island" | "base">,
  plan: { w: number; d: number },
) {
  const opening: RoomOpening = {
    ...building,
    grown: { w: plan.w, d: plan.d },
    open: 1,
  };
  const spot = islesCampusSpot(opening);
  /** A plate at (x, z) on the campus, `y` over its floors, facing the camera. */
  const plate = (x: number, y: number, z: number, w: number, h: number) => ({
    ...spot(x, z),
    y: ISLES_GROUND + FLOOR + y,
    w,
    h,
    facing: true as const,
  });
  return { opening, plate };
}

/** A campus's floors stand this high over the island's ground. */
export const ISLES_CAMPUS_FLOOR = FLOOR;
/** The top of a campus room's back wall, over the island's ground. */
export const ISLES_CAMPUS_WALL = FLOOR + BACK + 0.1;

/** The walls' own thickness and a little floor round a shut campus, in metres. */
const INSIDE = 0.25;

type Unfolding = {
  uIslesUnfold: { value: Vector3 };
};

/** Unfolds `material`'s geometry; chained after its own hooks. */
function unfolding<T extends Material>(material: T, uniforms: Unfolding): T {
  const before = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    // xy: how far in each axis its points stand from their places, a share
    // of the way from its middle; z: how far it has risen.
    shader.vertexShader = `attribute vec2 ${UNFOLD};
uniform vec3 uIslesUnfold;
${shader.vertexShader.replace(
  "#include <project_vertex>",
  `transformed.xz -= ${UNFOLD} * uIslesUnfold.xy;
transformed.y *= uIslesUnfold.z;
#include <project_vertex>`,
)}`;
  };
  material.customProgramCacheKey = () => `${key()}|isles-unfold`;
  return material;
}

/**
 * A campus's copy of the town's lit material. It shares the colour itself,
 * so a lens that dims the town dims the campus too.
 */
function litLike(town: IslesLitMaterial) {
  const own = town.clone();
  own.color = town.color;
  return own;
}

/** One campus's meshes. */
class CampusSlot {
  readonly group = new Group();
  readonly uniforms: Unfolding = {
    uIslesUnfold: { value: new Vector3(0, 0, 1) },
  };
  private readonly lit: Mesh;
  private readonly glow: Mesh;
  private built = "";
  drawing: IslesCampusDrawing | null = null;
  /** Its building's walls, which it stands in shut; null: shown only open. */
  private walls: RoomRect | null = null;

  constructor(lit: IslesLitMaterial, glow: IslesCampusGlow) {
    this.lit = new Mesh(undefined, unfolding(litLike(lit), this.uniforms));
    this.glow = new Mesh(undefined, unfolding(glow.another(), this.uniforms));
    this.lit.name = "isles-campus";
    this.glow.name = "isles-campus-glow";
    this.lit.castShadow = this.lit.receiveShadow = true;
    this.lit.customDepthMaterial = unfolding(
      new MeshDepthMaterial({ depthPacking: RGBADepthPacking }),
      this.uniforms,
    );
    this.group.add(this.lit, this.glow);
    this.group.visible = false;
  }

  /** Builds `drawing`, when it draws anything else than it did. */
  set(drawing: IslesCampusDrawing | null, walls: RoomRect | null = null) {
    this.drawing = drawing;
    this.walls = walls;
    this.group.visible = drawing !== null;
    if (!drawing) return;
    const built = `${drawing.opening.key} ${drawing.facts}`;
    if (built === this.built) return;
    this.built = built;
    const parts = drawing.draw();
    for (const [mesh, list] of [
      [this.lit, parts.lit],
      [this.glow, parts.glow],
    ] as const) {
      mesh.geometry.dispose();
      mesh.visible = list.length > 0;
      if (list.length) mesh.geometry = merge(list);
    }
  }

  frame(openings: readonly RoomOpening[]) {
    if (!this.drawing) return;
    const { key, island } = this.drawing.opening;
    const opening = openings.find(
      (one) => one.key === key && one.island.key === island.key,
    );
    if (this.walls)
      return this.shrunk(this.walls, opening?.open ?? 0, openings);
    this.group.scale.setScalar(1);
    this.group.visible = Boolean(opening && opening.open > 0);
    if (!opening) return;
    const { base, grown, open } = opening;
    const by = roomShiftOf(opening, openings);
    this.group.position.set(base.x + by.x, ISLES_GROUND, base.z + by.z);
    this.uniforms.uIslesUnfold.value.set(
      (1 - Math.min(1, base.w / grown.w)) * (1 - open),
      (1 - Math.min(1, base.d / grown.d)) * (1 - open),
      Math.max(0.001, open),
    );
  }

  /**
   * Shut with its building's roof off: the whole campus as small as its walls
   * hold it, growing out of them to its own size as it opens.
   */
  private shrunk(
    walls: RoomRect,
    open: number,
    openings: readonly RoomOpening[],
  ) {
    const { base, grown } = this.drawing!.opening;
    const small = Math.min(
      (walls.w - INSIDE) / grown.w,
      (walls.d - INSIDE) / grown.d,
    );
    const by = roomShiftOf(this.drawing!.opening, openings);
    const shut = 1 - open;
    this.group.visible = true;
    this.group.scale.setScalar(small + (1 - small) * open);
    this.group.position.set(
      base.x + by.x + (walls.x - base.x) * shut,
      ISLES_GROUND + (ISLES_FLOOR + 0.02 - ISLES_GROUND) * shut,
      base.z + by.z + (walls.z - base.z) * shut,
    );
    this.uniforms.uIslesUnfold.value.set(0, 0, 1);
  }

  dispose() {
    this.lit.geometry.dispose();
    this.glow.geometry.dispose();
    (this.lit.material as Material).dispose();
    (this.glow.material as Material).dispose();
    this.lit.customDepthMaterial!.dispose();
  }
}

export class IslesCampusMeshes {
  readonly group = new Group();
  private readonly slots: CampusSlot[];

  constructor(
    private readonly lit: IslesLitMaterial,
    private readonly glow: IslesCampusGlow,
  ) {
    this.group.name = "isles-campuses";
    this.slots = [];
    this.room(ROOM_OPENINGS);
  }

  /** At least `count` slots. */
  private room(count: number) {
    while (this.slots.length < count) {
      const slot = new CampusSlot(this.lit, this.glow);
      this.slots.push(slot);
      this.group.add(slot.group);
    }
  }

  /**
   * The campuses on screen; each keeps its meshes while another comes or
   * goes. `shut`: those standing small in their building's walls, its roof
   * off.
   */
  set(
    drawings: readonly IslesCampusDrawing[],
    shut: readonly { drawing: IslesCampusDrawing; walls: RoomRect }[] = [],
  ) {
    const open = drawings.slice(0, ROOM_OPENINGS);
    const is = (a: IslesCampusDrawing, b: IslesCampusDrawing) =>
      a.opening.key === b.opening.key &&
      a.opening.island.key === b.opening.island.key;
    const wallsOf = (one: IslesCampusDrawing) =>
      shut.find(({ drawing }) => is(drawing, one))?.walls ?? null;
    const wanted = [
      ...open,
      ...shut
        .map(({ drawing }) => drawing)
        .filter((one) => !open.some((each) => is(each, one))),
    ];
    this.room(wanted.length);
    const holds = (slot: CampusSlot, one: IslesCampusDrawing) =>
      slot.drawing !== null && is(slot.drawing, one);
    const taken = new Set<CampusSlot>();
    const fresh: IslesCampusDrawing[] = [];
    for (const one of wanted) {
      const slot = this.slots.find((each) => holds(each, one));
      if (!slot) fresh.push(one);
      else {
        taken.add(slot);
        slot.set(one, wallsOf(one));
      }
    }
    for (const slot of this.slots)
      if (!taken.has(slot)) {
        const next = fresh.shift() ?? null;
        slot.set(next, next && wallsOf(next));
      }
  }

  /** The movement now: each campus where its opening has it. */
  frame(openings: readonly RoomOpening[]) {
    for (const slot of this.slots) slot.frame(openings);
  }

  dispose() {
    for (const slot of this.slots) slot.dispose();
  }
}
