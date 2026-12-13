/**
 * The bin bus and those waiting for it, drawn (world-view design D9, task
 * 5.3; the route is islesBus.ts). The bus drives the shared timeline
 * (spatial/busDrive.ts) fitted into World's published trip: parked at the
 * terminus in the Bus depot's bay until its trip, then out past every stop
 * where someone rides and back. One put in the bin walks from its room's
 * door to its island's stop (owner try 6, item 5) and waits there until
 * the bus halts for it; back at the depot the riders step off and walk
 * into Apartments (item 7).
 *
 * Four draw calls at most: the bus's body, its roof and windows, the
 * stops' signs (one merged mesh) and the riders (instanced).
 */

import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  type TownBusTimeline,
  townBusParked,
  townBusPose,
} from "../spatial/busDrive";
import type { ArchipelagoLayout } from "../spatial/islands";
import { fromBus, ISLES_BUS_PARKED_HEADING, toBus } from "./islesBus";
import { part } from "./islesParts";
import { clock } from "../../clock";
import { ISLES_GROUND } from "./islesPlaces";
import {
  type IslesWalk,
  type IslesWalkPoint,
  islesWalkLength,
  islesWalkPose,
} from "./islesWalk";

type Point = { x: number; z: number };

/** One of those waiting: where it stands and when it boards. */
type IslesRider = {
  /** Its bin entry's ID. */
  key: string;
  at: Point & { face: number };
  color: string;
  /** Seconds into the trip it boards (its stop's halt), or null: not on this trip. */
  boards: number | null;
  /** Its walk from its room's door to `at` (clock.monotonic()), or null: it stands there. */
  walk: Omit<IslesWalk, "key"> | null;
  /**
   * Back at the depot: its way from the bus to Apartments' door, the
   * seconds into the trip it steps off and how long its walk takes; null
   * while not riding this trip.
   */
  alight: {
    path: readonly (IslesWalkPoint & { y: number })[];
    off: number;
    seconds: number;
  } | null;
};

export type IslesBusDrawing = {
  layout: ArchipelagoLayout;
  /** Where the bus parks; null: no bus (no home island). */
  terminus: Point | null;
  timeline: TownBusTimeline | null;
  /** How far into its trip the bus is, in ms, or null while it is home. */
  elapsed(): number | null;
  /** The trip is out and not stopped: the bus is driving. */
  running: boolean;
  /**
   * The bus parked at Apartments' door is not drawn while Apartments stands
   * open in place, so it never stands before the lobby; out on a trip it is.
   */
  parkedHidden?: boolean;
  /** Each shown island's stop sign, as Town's stops stand at its crossings. */
  stops: readonly Point[];
  riders: readonly IslesRider[];
};

/** How quickly the bus eases onto a new schedule's way, and turns to face its way, in ms. */
const EASE_MS = 600;
const TURN_MS = 120;
/** The prototype's bus (4.4 by 1.5 metres) at half scale, its top 1.28 m up. */
const BUS = { length: 2.2, width: 0.75 } as const;
/** The bus's red, Town's bus and stop flag's (townBus.css). */
const BUS_RED = 0xd4252b;
const ROOF = 0xf4efe6;
const GLASS = 0x2e3d4a;
const BOARD = 0x1d1f22;
const LAMP = 0xfff8e6;
const TYRE = 0x24282d;
/** A stop's sign: a pole and a plate in the bus's red, as Town's flag. */
const SIGN = { pole: 1.25, plate: 0.34 } as const;
const POLE = 0x5b6470;

function signGeometry(stops: readonly Point[]) {
  const pieces = stops.flatMap((at) => [
    part(
      new CylinderGeometry(0.035, 0.035, SIGN.pole, 6),
      POLE,
      at.x,
      ISLES_GROUND + SIGN.pole / 2,
      at.z,
    ),
    part(
      new BoxGeometry(SIGN.plate, SIGN.plate, 0.04),
      BUS_RED,
      at.x,
      ISLES_GROUND + SIGN.pole - SIGN.plate / 2,
      at.z,
    ),
  ]);
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return geometry;
}

/** A bridge's deck, where the bus drives off the islands. */
const DECK_TOP = 0.68;

/**
 * The bus: the prototype's double-decker at half scale (owner try 5, item
 * 10), our own art, its front along +x: two red decks under a cream band,
 * a row of windows each side on both decks, the windscreen and the upper
 * front window, a destination board, headlamps and four wheels.
 */
function busGeometry() {
  const { length: L, width: W } = BUS;
  const side = W / 2 + 0.01;
  const front = L / 2 + 0.01;
  const pieces = [
    // The lower deck, then the upper, a little shorter at the back.
    part(new BoxGeometry(L, 0.575, W), BUS_RED, 0, 0.45, 0),
    part(new BoxGeometry(L - 0.05, 0.5, W), BUS_RED, -0.025, 1.025, 0),
    // The cream band between the decks.
    part(new BoxGeometry(L + 0.01, 0.04, W + 0.01), ROOF, 0, 0.75, 0),
    // Each deck's windows down both sides.
    ...[-1, 1].flatMap((s) =>
      [0.525, 1.06].map((y) =>
        part(new BoxGeometry(1.8, 0.225, 0.02), GLASS, -0.05, y, s * side),
      ),
    ),
    // The windscreen, the upper front window and the destination board.
    part(new BoxGeometry(0.02, 0.25, 0.6), GLASS, front, 0.575, 0),
    part(new BoxGeometry(0.02, 0.225, 0.6), GLASS, front - 0.025, 1.075, 0),
    part(new BoxGeometry(0.02, 0.1, 0.65), BOARD, front - 0.02, 1.24, 0),
    // Headlamps.
    ...[-1, 1].map((s) =>
      part(new BoxGeometry(0.02, 0.07, 0.1), LAMP, front, 0.275, s * 0.25),
    ),
    // Four wheels.
    ...[-1, 1].flatMap((x) =>
      [-1, 1].map((z) => {
        const wheel = new CylinderGeometry(0.12, 0.12, 0.09, 12);
        wheel.rotateX(Math.PI / 2);
        return part(wheel, TYRE, x * 0.7, 0.12, z * (W / 2 - 0.02));
      }),
    ),
  ];
  const geometry = mergeGeometries(pieces) ?? pieces[0]!;
  for (const piece of pieces) if (piece !== geometry) piece.dispose();
  return geometry;
}

export class IslesBusMeshes {
  readonly group = new Group();
  private readonly bus: Mesh;
  private riders: InstancedMesh;
  private signs: Mesh | null = null;
  private signsKey = "";
  private readonly material: Material;
  private drawing: IslesBusDrawing | null = null;
  /** Parked along the depot's front, the way it drives in. */
  private heading = ISLES_BUS_PARKED_HEADING;
  /** The timeline last drawn, and the offset still easing off from it. */
  private lastTimeline: TownBusTimeline | null = null;
  private ease = { x: 0, z: 0 };
  /** When the last frame was drawn (clock.monotonic()). */
  private lastAt: number | null = null;
  private last: Point | null = null;
  private readonly matrix = new Matrix4();
  private readonly rotation = new Quaternion();
  private readonly up = new Vector3(0, 1, 0);
  private readonly one = new Vector3(1, 1, 1);
  private readonly position = new Vector3();
  private readonly colour = new Color();
  /** Riders carry instance colours, not vertex colours. */
  private readonly riderMaterial = new MeshStandardMaterial({
    flatShading: true,
    roughness: 0.8,
    metalness: 0,
  });

  constructor(material: Material) {
    this.group.name = "isles-bus";
    this.material = material;
    this.bus = new Mesh(busGeometry(), material);
    this.bus.name = "isles-bus";
    this.bus.castShadow = true;
    this.bus.visible = false;
    this.riders = this.ridersMesh(8);
    this.group.add(this.bus, this.riders);
  }

  private ridersMesh(count: number) {
    const body = new CylinderGeometry(0.13, 0.17, 0.5, 6);
    body.translate(0, 0.25, 0);
    const head = new CylinderGeometry(0.11, 0.11, 0.18, 6);
    head.translate(0, 0.62, 0);
    const geometry = mergeGeometries([body, head]) ?? body;
    body.dispose();
    head.dispose();
    const mesh = new InstancedMesh(geometry, this.riderMaterial, count);
    mesh.name = "isles-bus-riders";
    mesh.count = 0;
    mesh.visible = false;
    // three.js keeps an instanced mesh's first bounding sphere (here, of no
    // riders); a stale one would cull riders standing on screen.
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    return mesh;
  }

  /** How many wait at the stops now. */
  get waiting() {
    return this.riders.count;
  }

  /** How many stop signs stand. */
  get signsShown() {
    return this.signsKey ? this.signsKey.split(";").length : 0;
  }

  set(drawing: IslesBusDrawing) {
    this.drawing = drawing;
    const key = drawing.stops
      .map((at) => `${at.x.toFixed(2)},${at.z.toFixed(2)}`)
      .join(";");
    if (key !== this.signsKey) {
      this.signsKey = key;
      this.dropSigns();
      const geometry = drawing.stops.length
        ? signGeometry(drawing.stops)
        : null;
      if (geometry) {
        this.signs = new Mesh(geometry, this.material);
        this.signs.name = "isles-bus-stops";
        this.signs.castShadow = true;
        this.group.add(this.signs);
      }
    }
    if (drawing.riders.length > this.riders.instanceMatrix.count) {
      this.group.remove(this.riders);
      this.riders.geometry.dispose();
      this.riders.dispose();
      this.riders = this.ridersMesh(
        Math.max(drawing.riders.length, this.riders.instanceMatrix.count * 2),
      );
      this.group.add(this.riders);
    }
  }

  /** The ground under `at`: an island's grass, or a bridge's deck. */
  private groundAt(at: Point) {
    for (const island of this.drawing?.layout.islands ?? [])
      if (Math.hypot(at.x - island.x, at.z - island.z) < island.radius - 1.2)
        return ISLES_GROUND;
    return DECK_TOP;
  }

  /**
   * Places the bus and those waiting for now; returns whether the bus is
   * driving or one walks (so the stage draws the next frame).
   */
  frame() {
    const drawing = this.drawing;
    if (!drawing?.terminus) {
      this.bus.visible = false;
      this.riders.count = 0;
      this.riders.visible = false;
      return false;
    }
    const terminus = toBus(drawing.terminus);
    const elapsed = drawing.elapsed();
    const pose =
      elapsed === null || !drawing.timeline
        ? townBusParked(terminus)
        : townBusPose(drawing.timeline, terminus, elapsed);
    const raw = fromBus(pose);
    const now = clock.monotonic();
    const dt = this.lastAt === null ? 0 : Math.max(0, now - this.lastAt);
    this.lastAt = now;
    // A new schedule (owner try 6, item 14): from where it is shown, the
    // bus eases onto its new way instead of jumping to it.
    const fade = Math.exp(-dt / EASE_MS);
    this.ease = { x: this.ease.x * fade, z: this.ease.z * fade };
    if (drawing.timeline !== this.lastTimeline && this.last)
      this.ease = { x: this.last.x - raw.x, z: this.last.z - raw.z };
    this.lastTimeline = drawing.timeline;
    const at = { x: raw.x + this.ease.x, z: raw.z + this.ease.z };
    // It faces the way it last moved, turning smoothly; parked, the way it
    // came in.
    if (this.last) {
      const dx = at.x - this.last.x;
      const dz = at.z - this.last.z;
      if (Math.hypot(dx, dz) > 1e-4) {
        const want = Math.atan2(dx, dz);
        const turn = Math.atan2(
          Math.sin(want - this.heading),
          Math.cos(want - this.heading),
        );
        this.heading += turn * (dt === 0 ? 1 : 1 - Math.exp(-dt / TURN_MS));
      }
    }
    this.last = at;
    this.rotation.setFromAxisAngle(this.up, this.heading - Math.PI / 2);
    this.bus.position.set(at.x, this.groundAt(at), at.z);
    this.bus.quaternion.copy(this.rotation);
    this.bus.visible = !(drawing.parkedHidden && elapsed === null);
    // Those waiting, until the bus halts at their stop for them; on their
    // way to it; and back at the depot, stepping off and walking in.
    const seconds = elapsed === null ? null : elapsed / 1000;
    let walking = false;
    let n = 0;
    for (const rider of drawing.riders) {
      let at: Point & { y: number; face: number } = {
        ...rider.at,
        y: ISLES_GROUND,
      };
      const alight = rider.alight;
      if (alight && seconds !== null && seconds >= alight.off) {
        const share = (seconds - alight.off) / alight.seconds;
        if (!(share < 1)) continue;
        at = islesWalkPose(alight.path, islesWalkLength(alight.path) * share);
        walking = true;
      } else if (
        rider.boards !== null &&
        seconds !== null &&
        seconds >= rider.boards
      )
        continue;
      else if (rider.walk && now < rider.walk.end) {
        const { path, begin, end } = rider.walk;
        const share = Math.max(0, now - begin) / (end - begin);
        at = islesWalkPose(path, islesWalkLength(path) * share);
        walking = true;
      }
      this.rotation.setFromAxisAngle(this.up, Math.PI / 2 - at.face);
      this.position.set(at.x, at.y, at.z);
      this.matrix.compose(this.position, this.rotation, this.one);
      this.riders.setMatrixAt(n, this.matrix);
      this.riders.setColorAt(n, this.colour.set(rider.color));
      n++;
    }
    this.riders.count = n;
    // Hidden while empty: three.js would still compile and bind its
    // program (and its shadow's) for an instanced mesh of no instances.
    this.riders.visible = n > 0;
    this.riders.instanceMatrix.needsUpdate = true;
    if (this.riders.instanceColor) this.riders.instanceColor.needsUpdate = true;
    return (drawing.running && elapsed !== null) || walking;
  }

  private dropSigns() {
    if (!this.signs) return;
    this.group.remove(this.signs);
    this.signs.geometry.dispose();
    this.signs = null;
  }

  dispose() {
    this.dropSigns();
    this.bus.geometry.dispose();
    this.riders.geometry.dispose();
    this.riders.dispose();
    this.riderMaterial.dispose();
  }
}
