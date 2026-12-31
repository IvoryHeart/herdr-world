/**
 * The World view's delivery, drawn (world-view design D6, D7, D10; tasks
 * 5.1 and 5.2): the Warehouse yard's lanes and trucks, and the harbour's
 * quay, piers, lighthouses, ships and slipway hulls.
 *
 * - The yard and harbour are one merged mesh, their lamps a second and
 *   failing lamps a third; trucks are two instanced meshes. Five draw calls
 *   at most, whatever the number of pull requests or projects.
 * - A truck moves only when its published bay changes (to its new slot) or
 *   when the Shipyard lists it as merged (by the alleys to its pier, where
 *   it becomes a plank). A pull request that closes fades. Under calm or
 *   reduced motion trucks arrive and leave at once.
 * - A failing lighthouse flashes while ambient motion runs, and stays
 *   steady red under calm.
 * - The robots (islesRobots.ts) are drawn with it: a checker stands beside
 *   its truck, so it goes where the truck goes.
 */

import {
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { ShipyardBeacon } from "../shipyard/shipyardModel";
import { WAREHOUSE_BAY_COLORS } from "../places/warehouse/model";
import type { ArchipelagoLayout } from "../spatial/islands";
import { shownAt } from "../spatial/play/shownAt";
import { gableGeo } from "./islesKit";
import { part } from "./islesParts";
import {
  type IslesHarbour,
  type IslesPier,
  ISLES_PIER_LENGTH,
  islesTruckRoute,
} from "./islesHarbour";
import { ISLES_PALETTE } from "./islesPalette";
import { type IslesRobot, IslesRobots } from "./islesRobots";
import { type IslesTruck, type IslesYard, ISLES_YARD_TOP } from "./islesYard";

/** What the stage is given: the yard, the harbour and the layout they stand on. */
export type IslesDeliveryDrawing = {
  layout: ArchipelagoLayout;
  yard: IslesYard;
  harbour: IslesHarbour | null;
  /** The checkers beside the trucks and the ticks' robots (useIslesRobots.ts). */
  robots?: readonly IslesRobot[];
};

type Point = { x: number; z: number };

const TRUCK = { w: 0.3, h: 0.2, l: 0.4 } as const;
const CAB = { w: 0.28, h: 0.14, l: 0.12 } as const;
/** Metres a second, and the shortest drive. */
const DRIVE_SPEED = 3;
const DRIVE_MIN_MS = 600;
const FADE_MS = 600;
/** A failing lamp's half period while ambient motion runs. */
const FLASH_S = 0.5;

const DECK_Y = 0.55;
const SEA_FLOOR = -0.6;
const DECK = 0xb89b77;
/** A pier's second board tone, the gaps between its boards, and a board's width. */
const DECK_TONE = 0xa98a66;
const DECK_GAP = 0x6d5437;
const PIER_BOARD = 0.17;
/** The harbour master's hut: along the quay from its root, and to its side. */
const HUT_ALONG = 0.9;
const HUT_ASIDE = 1.55;
const HUT_WALL = 0xd9c8a3;
const HUT_ROOF = 0xa2402f;
const HUT_DOOR = 0x6b4a2f;
const HUT_WINDOW = 0xffd98a;
const HUT_PILE = 0x5a4632;
const HULL = 0x3c4656;
const PLANK = 0xc9a06a;
const TOWER = 0xf3efe6;
const LIGHTHOUSE_RED = 0xc8413a;
const SAIL = 0xf6f1e4;
const YARD = 0x6f6a63;

const LAMP_COLOURS: Record<ShipyardBeacon, number> = {
  pass: 0x5fd17a,
  fail: 0xff4a3d,
  pending: 0xf2b640,
  unknown: 0x9aa0a8,
};

type Move = {
  points: Point[];
  lengths: number[];
  total: number;
  t0: number;
  ms: number;
  /** A merged truck becomes a plank at the end of its drive. */
  vanish: boolean;
};

type TruckState = {
  key: string;
  ref: string;
  color: Color;
  at: Point;
  face: number;
  move: Move | null;
  fadeFrom: number | null;
};

function moveAlong(points: Point[], now: number, vanish: boolean): Move {
  const lengths = points
    .slice(1)
    .map((point, n) =>
      Math.hypot(point.x - points[n]!.x, point.z - points[n]!.z),
    );
  const total = lengths.reduce((sum, length) => sum + length, 0);
  return {
    points,
    lengths,
    total,
    t0: now,
    ms: Math.max(DRIVE_MIN_MS, (total / DRIVE_SPEED) * 1000),
    vanish,
  };
}

/** Where a move is at `now`, and the way it faces. */
function moveAt(move: Move, now: number) {
  const k = Math.min(1, (now - move.t0) / move.ms);
  let left = k * move.total;
  for (let n = 0; n < move.lengths.length; n++) {
    const length = move.lengths[n]!;
    if (left <= length || n === move.lengths.length - 1) {
      const a = move.points[n]!;
      const b = move.points[n + 1]!;
      const t = length ? Math.min(1, left / length) : 1;
      return {
        at: { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t },
        face: Math.atan2(b.x - a.x, b.z - a.z),
        done: k >= 1,
      };
    }
    left -= length;
  }
  const last = move.points.at(-1)!;
  return { at: last, face: 0, done: true };
}

/** A parked truck faces the building's loading dock (-z). */
const PARKED_FACE = Math.PI;

function staticParts(drawing: IslesDeliveryDrawing, walked: string | null) {
  const parts: BufferGeometry[] = [];
  const lamps: BufferGeometry[] = [];
  const flash: BufferGeometry[] = [];
  const { yard, harbour } = drawing;
  if (yard.lanes.length && yard.status === "open") {
    const xs = yard.lanes.map((lane) => lane.x);
    const pitch = xs.length > 1 ? xs[1]! - xs[0]! : 0.5;
    const z0 = yard.lanes[0]!.z;
    const cx = (xs[0]! + xs.at(-1)!) / 2;
    const width = xs.at(-1)! - xs[0]! + pitch;
    parts.push(
      part(
        new BoxGeometry(width, 0.02, 1.42),
        YARD,
        cx,
        ISLES_YARD_TOP,
        z0 + 0.71,
      ),
    );
    // Each bay's lane: a stripe in its bay's colour at the loading dock.
    for (const lane of yard.lanes)
      parts.push(
        part(
          new BoxGeometry(pitch - 0.08, 0.025, 0.08),
          WAREHOUSE_BAY_COLORS[lane.bay],
          lane.x,
          ISLES_YARD_TOP + 0.01,
          lane.z + 0.06,
        ),
      );
  }
  if (harbour) {
    const length = Math.hypot(
      harbour.end.x - harbour.root.x,
      harbour.end.z - harbour.root.z,
    );
    const turn = -harbour.angle;
    parts.push(
      part(
        new BoxGeometry(length, 0.16, 0.9),
        DECK,
        (harbour.root.x + harbour.end.x) / 2,
        DECK_Y,
        (harbour.root.z + harbour.end.z) / 2,
        false,
        turn,
      ),
    );
    parts.push(...harbourMasterHut(harbour));
    for (const pier of harbour.piers) {
      // A walked pier stands alone, as the prototype's does.
      if (walked !== null && pier.repo !== walked) continue;
      parts.push(...pierParts(pier));
      const lamp = new CylinderGeometry(0.13, 0.13, 0.22, 8);
      (pier.beacon === "fail" ? flash : lamps).push(
        part(
          lamp,
          LAMP_COLOURS[pier.beacon],
          pier.head.x,
          DECK_Y + 1.5,
          pier.head.z,
        ),
      );
    }
  }
  return { parts, lamps, flash };
}

/**
 * The harbour master's hut, as the prototype's yard keeps it: a plank cabin
 * with a red gable roof, its door and lit window facing the quay, on a
 * platform on piles beside the quay's root, on the side away from the
 * piers. The Shipyard's label stands over the quay's root beside it.
 */
function harbourMasterHut(harbour: IslesHarbour) {
  const turn = -harbour.angle;
  const dir = { x: Math.cos(harbour.angle), z: Math.sin(harbour.angle) };
  // Local z runs toward the piers (three.js turns local x onto `dir`).
  const side = { x: -dir.z, z: dir.x };
  const at = (u: number, v: number) => ({
    x: harbour.root.x + dir.x * u + side.x * v,
    z: harbour.root.z + dir.z * u + side.z * v,
  });
  const u = HUT_ALONG;
  const v = -HUT_ASIDE;
  const floor = DECK_Y + 0.06;
  const box = (
    w: number,
    h: number,
    d: number,
    colour: number,
    du: number,
    y: number,
    dv: number,
  ) => {
    const p = at(u + du, v + dv);
    return part(new BoxGeometry(w, h, d), colour, p.x, y, p.z, false, turn);
  };
  const parts = [
    box(1.6, 0.12, 1.4, DECK, 0, DECK_Y, 0),
    box(1.1, 0.7, 0.85, HUT_WALL, 0, floor + 0.35, 0),
    // Door and window on the wall facing the quay.
    box(0.3, 0.46, 0.03, HUT_DOOR, -0.22, floor + 0.23, 0.43),
    box(0.26, 0.2, 0.03, HUT_WINDOW, 0.26, floor + 0.42, 0.43),
  ];
  const roof = at(u, v);
  parts.push(
    part(
      gableGeo(1.3, 1.05, 0.38),
      HUT_ROOF,
      roof.x,
      floor + 0.7,
      roof.z,
      false,
      turn,
    ),
  );
  for (const [du, dv] of [
    [-0.7, -0.6],
    [0.7, -0.6],
    [-0.7, 0.6],
    [0.7, 0.6],
  ] as const) {
    const pile = at(u + du, v + dv);
    parts.push(
      part(
        new CylinderGeometry(0.06, 0.06, 0.9, 6),
        HUT_PILE,
        pile.x,
        DECK_Y - 0.45,
        pile.z,
      ),
    );
  }
  return parts;
}

function pierParts(pier: IslesPier) {
  const parts: BufferGeometry[] = [];
  const mid = {
    x: (pier.root.x + pier.head.x) / 2,
    z: (pier.root.z + pier.head.z) / 2,
  };
  const turn = -pier.angle;
  const dir = { x: Math.cos(pier.angle), z: Math.sin(pier.angle) };
  // Across the pier: berths on one side, the slipway on the other.
  const across = { x: -dir.z, z: dir.x };
  const at = (along: number, side = 0) => ({
    x: pier.root.x + dir.x * along + across.x * side,
    z: pier.root.z + dir.z * along + across.z * side,
  });
  // As the prototype's: a long, narrow plank deck on piles, a wider head
  // for the lighthouse, and a rope rail along the berths' side.
  parts.push(
    part(
      new BoxGeometry(ISLES_PIER_LENGTH, 0.09, 0.4),
      DECK_GAP,
      mid.x,
      DECK_Y,
      mid.z,
      false,
      turn,
    ),
    part(
      new BoxGeometry(0.75, 0.1, 0.75),
      DECK,
      pier.head.x,
      DECK_Y + 0.005,
      pier.head.z,
      false,
      turn,
    ),
  );
  // Its boards, laid across it in two tones over the dark gaps, as the
  // prototype's plank texture (islesKit.ts `planks`, at half scale).
  const boards = Math.round(ISLES_PIER_LENGTH / PIER_BOARD);
  const board = ISLES_PIER_LENGTH / boards;
  for (let i = 0; i < boards; i++) {
    const p = at(board * (i + 0.5));
    parts.push(
      part(
        new BoxGeometry(board - 0.02, 0.012, 0.39),
        i % 2 ? DECK : DECK_TONE,
        p.x,
        DECK_Y + 0.046,
        p.z,
        false,
        turn,
      ),
    );
  }
  for (let along = 0.4; along < ISLES_PIER_LENGTH - 0.3; along += 0.6)
    for (const side of [-0.18, 0.18]) {
      const pile = at(along, side);
      parts.push(
        part(
          new CylinderGeometry(0.045, 0.045, DECK_Y - SEA_FLOOR, 6),
          0x7c6248,
          pile.x,
          (DECK_Y + SEA_FLOOR) / 2,
          pile.z,
        ),
      );
    }
  // The lighthouse at its head: white, two red bands, a dark lamp room
  // (its lamp, main's checks, is lit separately) and a band in the
  // project's colour at its foot.
  const lighthouse = (
    radius: number,
    height: number,
    y: number,
    color: number | string,
  ) =>
    part(
      new CylinderGeometry(radius * 0.88, radius, height, 10),
      color,
      pier.head.x,
      y + height / 2,
      pier.head.z,
    );
  parts.push(
    lighthouse(0.24, 0.12, DECK_Y + 0.05, pier.color),
    lighthouse(0.21, 1.15, DECK_Y + 0.17, TOWER),
    lighthouse(0.23, 0.2, DECK_Y + 0.42, LIGHTHOUSE_RED),
    lighthouse(0.215, 0.2, DECK_Y + 0.82, LIGHTHOUSE_RED),
    lighthouse(0.25, 0.06, DECK_Y + 1.32, 0x3b3b44),
    lighthouse(0.12, 0.22, DECK_Y + 1.62, 0x3b3b44),
  );
  // The slipway hull at the root, on the far side; a plank per merged change.
  const hull = {
    x: pier.root.x + dir.x * 0.75 - across.x * 0.62,
    z: pier.root.z + dir.z * 0.75 - across.z * 0.62,
  };
  parts.push(
    part(
      new BoxGeometry(1.0, 0.18, 0.42),
      HULL,
      hull.x,
      DECK_Y - 0.02,
      hull.z,
      false,
      turn,
    ),
  );
  for (let plank = 0; plank < pier.planks; plank++)
    parts.push(
      part(
        new BoxGeometry(0.1, 0.05, 0.4),
        PLANK,
        hull.x + dir.x * (plank - (pier.planks - 1) / 2) * 0.11,
        DECK_Y + 0.1,
        hull.z + dir.z * (plank - (pier.planks - 1) / 2) * 0.11,
        false,
        turn,
      ),
    );
  // A sailing boat at a berth for each release, newest nearest the head:
  // a hull in the project's colour, a mast and a white sail.
  pier.ships.forEach((_, n) => {
    const berth = at(ISLES_PIER_LENGTH - 0.45 - n * 0.6, 0.6);
    const sail = new ConeGeometry(0.2, 0.62, 3);
    sail.scale(1, 1, 0.25);
    parts.push(
      part(
        new BoxGeometry(0.52, 0.14, 0.26),
        pier.color,
        berth.x,
        0.16,
        berth.z,
        false,
        turn,
      ),
      part(
        new BoxGeometry(0.4, 0.04, 0.2),
        DECK,
        berth.x,
        0.245,
        berth.z,
        false,
        turn,
      ),
      part(
        new CylinderGeometry(0.018, 0.018, 0.78, 5),
        0x5b4632,
        berth.x,
        0.64,
        berth.z,
      ),
      part(
        sail,
        SAIL,
        berth.x + dir.x * 0.08,
        0.66,
        berth.z + dir.z * 0.08,
        false,
        turn,
      ),
    );
  });
  return parts;
}

const merge = (parts: BufferGeometry[]) => {
  if (!parts.length) return new BufferGeometry();
  const geometry = mergeGeometries(parts) ?? new BufferGeometry();
  for (const piece of parts) piece.dispose();
  return geometry;
};

/** The yard and the harbour where they are drawn (spatial/play/shownAt.ts). */
function shownStatic(drawing: IslesDeliveryDrawing): IslesDeliveryDrawing {
  const { yard, harbour } = drawing;
  return {
    ...drawing,
    yard: { ...yard, lanes: yard.lanes.map(shownAt) },
    harbour: harbour && {
      ...harbour,
      root: shownAt(harbour.root),
      end: shownAt(harbour.end),
      piers: harbour.piers.map((pier) => ({
        ...pier,
        root: shownAt(pier.root),
        head: shownAt(pier.head),
      })),
    },
  };
}

/** A stable key for the static meshes: the yard's lanes and the harbour. */
function staticKey(drawing: IslesDeliveryDrawing) {
  return JSON.stringify([
    drawing.yard.status,
    drawing.yard.lanes.map((lane) => [lane.bay, lane.x, lane.z]),
    drawing.harbour && [
      drawing.harbour.root,
      drawing.harbour.end,
      drawing.harbour.piers.map((pier) => [
        pier.repo,
        pier.color,
        pier.root,
        pier.head,
        pier.beacon,
        pier.ships.length,
        pier.planks,
      ]),
    ],
  ]);
}

export class IslesDelivery {
  readonly group = new Group();
  private readonly structure: Mesh;
  private readonly lamps: Mesh;
  private readonly flash: Mesh;
  private readonly flashMaterial = new MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  private readonly robots = new IslesRobots();
  private readonly truckMaterial = new MeshStandardMaterial({
    flatShading: true,
    roughness: 0.8,
    metalness: 0,
  });
  private bodies: InstancedMesh;
  private cabs: InstancedMesh;
  private key = "";
  private drawing: IslesDeliveryDrawing | null = null;
  /** The pier walked in place (its repository), drawn alone; null: all. */
  private walked: string | null = null;
  private trucks = new Map<string, TruckState>();
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly up = new Vector3(0, 1, 0);
  private readonly scale = new Vector3();
  private readonly position = new Vector3();
  private readonly grey = new Color(ISLES_PALETTE.stale);

  constructor(structure: Material, lamps: Material) {
    this.group.name = "isles-delivery";
    this.structure = new Mesh(undefined, structure);
    this.structure.name = "isles-delivery";
    this.structure.castShadow = true;
    this.structure.receiveShadow = true;
    this.lamps = new Mesh(undefined, lamps);
    this.lamps.name = "isles-delivery-lamps";
    this.flash = new Mesh(undefined, this.flashMaterial);
    this.flash.name = "isles-delivery-flash";
    this.bodies = this.instanced(16, "isles-trucks");
    this.cabs = this.instanced(16, "isles-truck-cabs");
    this.group.add(
      this.structure,
      this.lamps,
      this.flash,
      this.bodies,
      this.cabs,
      this.robots.group,
    );
  }

  private instanced(count: number, name: string) {
    const mesh = new InstancedMesh(
      name === "isles-trucks"
        ? new BoxGeometry(TRUCK.w, TRUCK.h, TRUCK.l)
        : new BoxGeometry(CAB.w, CAB.h, CAB.l),
      this.truckMaterial,
      count,
    );
    mesh.name = name;
    mesh.count = 0;
    mesh.visible = false;
    // three.js keeps an instanced mesh's first bounding sphere; trucks move
    // and come and go, so a stale one would cull them on screen.
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    return mesh;
  }

  /** How many trucks are drawn. */
  get truckCount() {
    return this.bodies.count;
  }

  /**
   * Shows `drawing` at `now`. A truck whose bay changed drives to its new
   * slot; one gone from the yard drives to its pier when the Shipyard lists
   * it as waiting, or else fades, as does one folded into its lane's "+N".
   * `calm` moves nothing.
   */
  set(drawing: IslesDeliveryDrawing, now: number, calm: boolean) {
    this.drawing = drawing;
    this.robots.set(drawing.robots ?? []);
    this.build();
    const shown = drawing.yard.trucks.filter((truck) => truck.slot !== null);
    const listed = new Set(drawing.yard.trucks.map((truck) => truck.key));
    const next = new Map<string, TruckState>();
    for (const truck of shown) {
      const was = this.trucks.get(truck.key);
      const color = this.colorOf(truck);
      if (!was) {
        next.set(truck.key, this.parked(truck, color));
        continue;
      }
      const here = this.where(was, now);
      // Where it is going (or stands): a new slot means its bay changed.
      const bound = was.move ? was.move.points.at(-1)! : was.at;
      const slot = { x: truck.x, z: truck.z };
      const moved = Math.hypot(bound.x - slot.x, bound.z - slot.z) > 1e-6;
      if (!moved) {
        next.set(truck.key, { ...was, color, fadeFrom: null });
        continue;
      }
      next.set(
        truck.key,
        calm
          ? { ...this.parked(truck, color), key: was.key }
          : {
              ...was,
              color,
              at: here.at,
              face: here.face,
              fadeFrom: null,
              move: moveAlong([here.at, slot], now, false),
            },
      );
    }
    const piers = new Map<string, IslesPier>();
    for (const pier of drawing.harbour?.piers ?? [])
      for (const ref of pier.waiting) piers.set(ref, pier);
    for (const [key, was] of this.trucks) {
      if (next.has(key) || calm) continue;
      if (was.move?.vanish || was.fadeFrom !== null) {
        next.set(key, was);
        continue;
      }
      // Still listed: folded into "+N", so it fades where it stands.
      const pier = listed.has(key) ? undefined : piers.get(was.ref);
      const here = this.where(was, now);
      next.set(
        key,
        pier && drawing.harbour
          ? {
              ...was,
              at: here.at,
              move: moveAlong(
                islesTruckRoute(drawing.layout, drawing.harbour, here.at, pier),
                now,
                true,
              ),
            }
          : { ...was, at: here.at, move: null, fadeFrom: now },
      );
    }
    this.trucks = next;
    this.frame(now, 0, !calm);
  }

  /** The road's height under `at`: the yard and alleys, or the quay's deck past the grass. */
  private groundAt(at: Point) {
    const home = this.drawing?.layout.islands.find((island) => island.home);
    if (!home) return ISLES_YARD_TOP;
    const r = Math.hypot(at.x - home.x, at.z - home.z);
    return r < home.radius - 1 ? ISLES_YARD_TOP + 0.02 : DECK_Y + 0.08;
  }

  private colorOf(truck: IslesTruck) {
    return truck.color === null ? this.grey.clone() : new Color(truck.color);
  }

  private parked(truck: IslesTruck, color: Color): TruckState {
    return {
      key: truck.key,
      ref: truck.ref,
      color,
      at: { x: truck.x, z: truck.z },
      face: PARKED_FACE,
      move: null,
      fadeFrom: null,
    };
  }

  private where(state: TruckState, now: number) {
    if (!state.move) return { at: state.at, face: state.face, done: true };
    return moveAt(state.move, now);
  }

  /**
   * Places every truck for `now` and sets the lamps' flash; returns whether
   * anything is still moving (a truck driving or fading).
   */
  frame(now: number, ambient: number, animated: boolean) {
    this.flash.visible =
      this.flash.geometry.getAttribute("position") !== undefined &&
      (!animated || Math.floor(ambient / FLASH_S) % 2 === 0);
    let moving = false;
    const states = [...this.trucks.values()];
    this.ensure(states.length);
    let n = 0;
    for (const state of states) {
      const here = this.where(state, now);
      let size = 1;
      if (state.move && here.done) {
        if (state.move.vanish) {
          this.trucks.delete(state.key);
          continue;
        }
        state.at = here.at;
        state.face = PARKED_FACE;
        state.move = null;
      } else if (state.move) moving = true;
      if (state.fadeFrom !== null) {
        const k = (now - state.fadeFrom) / FADE_MS;
        if (k >= 1) {
          this.trucks.delete(state.key);
          continue;
        }
        size = 1 - k;
        moving = true;
      }
      const face = state.move ? here.face : state.face;
      this.rotation.setFromAxisAngle(this.up, face);
      this.scale.setScalar(size);
      const shown = shownAt(here.at);
      this.position.set(
        shown.x,
        this.groundAt(here.at) + (TRUCK.h / 2) * size,
        shown.z,
      );
      this.matrix.compose(this.position, this.rotation, this.scale);
      this.bodies.setMatrixAt(n, this.matrix);
      this.bodies.setColorAt(n, state.color);
      // The cab at the front, a little lower.
      const front = (TRUCK.l / 2 - CAB.l / 2) * size;
      this.position.x += Math.sin(face) * front;
      this.position.z += Math.cos(face) * front;
      this.position.y += (TRUCK.h / 2 + CAB.h / 2 - 0.02) * size;
      this.matrix.compose(this.position, this.rotation, this.scale);
      this.cabs.setMatrixAt(n, this.matrix);
      this.cabs.setColorAt(n, state.color);
      n++;
    }
    for (const mesh of [this.bodies, this.cabs]) {
      mesh.count = n;
      // Hidden while empty: three.js would still compile and bind its
      // program (and its shadow's) for an instanced mesh of no instances.
      mesh.visible = n > 0 && this.trucksShown;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return this.robots.frame(now, (key) => this.standing(key, now)) || moving;
  }

  /** Where a drawn truck stands, on its road; null while none is drawn. */
  private standing(key: string, now: number) {
    const state = this.trucksShown ? this.trucks.get(key) : undefined;
    if (!state) return null;
    const { at } = this.where(state, now);
    return { ...at, y: this.groundAt(at) };
  }

  /** How many robots are drawn. */
  get robotCount() {
    return this.robots.count;
  }

  /** Where a robot stands, for its label and a press; null when not drawn. */
  robotAt(key: string) {
    return this.robots.at(key);
  }

  /** False while the Warehouse stands open: its yard would lie on its floor. */
  private trucksShown = true;

  /**
   * The pier walked in place, or null: the harbour is built again with that
   * pier alone, or with every pier again.
   */
  walk(repo: string | null) {
    if (repo === this.walked) return;
    this.walked = repo;
    this.build();
  }

  /** The quay, piers, lamps and yard lanes, built again when they change. */
  private build() {
    if (!this.drawing) return;
    const drawing = shownStatic(this.drawing);
    const shown = this.trucksShown;
    const key = JSON.stringify([staticKey(drawing), this.walked, shown]);
    if (key === this.key) return;
    this.key = key;
    const { parts, lamps, flash } = staticParts(
      shown ? drawing : { ...drawing, yard: { ...drawing.yard, lanes: [] } },
      this.walked,
    );
    for (const [mesh, list] of [
      [this.structure, parts],
      [this.lamps, lamps],
      [this.flash, flash],
    ] as const) {
      mesh.geometry.dispose();
      mesh.geometry = merge(list);
      mesh.visible = list.length > 0;
    }
  }

  /** The yard whole: its lanes, its trucks and the checkers beside them. */
  showTrucks(shown: boolean) {
    if (shown === this.trucksShown) return;
    this.trucksShown = shown;
    this.build();
    for (const mesh of [this.bodies, this.cabs])
      mesh.visible = shown && mesh.count > 0;
  }

  /** Room for `count` trucks: the instanced meshes double when they must. */
  private ensure(count: number) {
    if (count <= this.bodies.instanceMatrix.count) return;
    const size = Math.max(count, this.bodies.instanceMatrix.count * 2);
    for (const [name, old] of [
      ["isles-trucks", this.bodies],
      ["isles-truck-cabs", this.cabs],
    ] as const) {
      this.group.remove(old);
      old.geometry.dispose();
      old.dispose();
      const mesh = this.instanced(size, name);
      this.group.add(mesh);
      if (name === "isles-trucks") this.bodies = mesh;
      else this.cabs = mesh;
    }
  }

  /** Where a truck stands now, for its label; null when it is gone. */
  truckAt(key: string, now: number) {
    const state = this.trucks.get(key);
    return state ? this.where(state, now).at : null;
  }

  dispose() {
    for (const mesh of [this.structure, this.lamps, this.flash])
      mesh.geometry.dispose();
    for (const mesh of [this.bodies, this.cabs]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.robots.dispose();
    this.flashMaterial.dispose();
    this.truckMaterial.dispose();
  }
}
