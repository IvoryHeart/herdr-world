/**
 * The World view's robots, drawn (World 3D game UX, package 5a): the
 * deterministic programs' figures (spatial/machines.ts). Agents are soft
 * beans; a robot is metal and square, on wheels, with one lamp for an eye
 * and the same lamp on its mast, so its state reads from any side.
 *
 * - Three looks to choose from: a brass crate, a round tin and a tea
 *   trolley. Only one is drawn, unless the preview asks for all.
 * - A robot is one instance in its look's mesh, its lamps one in the lamps'.
 *   Cups and their flags are a mesh each. An empty mesh is hidden, so with
 *   checkers alone robots cost two draw calls and a shadow.
 * - A checker stands beside its truck and goes where it goes. A tick's
 *   robot drives only its trip (MachineTrips), never a patrol.
 */

import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  type InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";
import type { MachinePose } from "../spatial/machines";
import { shownAt } from "../spatial/play/shownAt";
import { islesInstanced } from "./islesBean";
import { merge, part } from "./islesParts";
import {
  type IslesWalkPoint,
  islesWalkLength,
  islesWalkPose,
} from "./islesWalk";

export const ISLES_ROBOT_LOOKS = ["crate", "tin", "trolley"] as const;
export type IslesRobotLook = (typeof ISLES_ROBOT_LOOKS)[number];
/** The look drawn until one is chosen. */
export const ISLES_ROBOT_LOOK: IslesRobotLook = "crate";

/** Its lamp: teal at rest, a check's result, or trouble. */
type IslesRobotLamp = "idle" | "pass" | "fail" | "pending" | "unknown";

const LAMPS: Record<IslesRobotLamp, number> = {
  idle: 0x4fd8c4,
  pass: 0x5fd17a,
  fail: 0xff3b30,
  pending: 0xffb020,
  unknown: 0x9aa0a8,
};

type RobotPath = readonly (IslesWalkPoint & { y: number })[];

export type IslesRobot = {
  key: string;
  look: IslesRobotLook;
  lamp: IslesRobotLamp;
  /** Beside this truck (its key), going where it goes. */
  truck?: string;
  /** A tick's way from its home to its handler, and its trip on it. */
  way?: { path: RobotPath; pose(now: number): MachinePose };
};

/** A robot's units to metres: a tick's, as tall as a bean; a checker's fits the lane between two trucks. */
const TICK_SCALE = 0.58;
const CHECKER_SCALE = 0.4;
/** How far a press reaches around a robot, in metres; every look fits in it. */
export type IslesRobotSize = { half: number; height: number };
export const ISLES_ROBOT_SIZES: Record<"tick" | "checker", IslesRobotSize> = {
  tick: { half: 0.32, height: 0.75 },
  checker: { half: 0.22, height: 0.52 },
};
/** A checker's place beside its truck: in the lane, level with the cab. */
export const CHECKER_BESIDE = { x: 0.25, z: 0.06 };
/** Short of its handler, so the cup stands between them. */
const SHORT = 0.35;
/** A cup's place on the robot's tray, and how far apart cups stand. */
const TRAY = { y: 0.56, z: 0.38 };
const CUP_APART = 0.23;
/** Left at the door a cup stands on its step, and bigger, to be seen from afar. */
const LEFT = { scale: 0.95, y: 0.1 };
/** Cups drawn for a trip of several runs; its label says the number. */
const CUPS = 3;

const BRASS = 0xc8993f;
const BRASS_DARK = 0x8f6a2a;
const TIN = 0xdfe6e4;
const TIN_BAND = 0x4e8f98;
const STEEL = 0x8b989c;
const DARK = 0x1c2a2f;
const TYRE = 0x2f353a;
const WOOD = 0x9a6b42;
const CUP = 0xfbf7ee;
const TEA = 0x9a5a2c;
const FLAG = 0xff8a1f;

const tube = (radius: number, height: number, sides = 12) =>
  new CylinderGeometry(radius, radius, height, sides);

/** A wheel standing on the ground, its axle across the robot. */
function wheel(radius: number, width: number, x: number, z: number) {
  const tyre = tube(radius, width, 14);
  tyre.rotateZ(Math.PI / 2);
  const hub = tube(radius * 0.45, width + 0.02, 8);
  hub.rotateZ(Math.PI / 2);
  return [part(tyre, TYRE, x, radius, z), part(hub, STEEL, x, radius, z)];
}

const box = (
  w: number,
  h: number,
  d: number,
  colour: number,
  x: number,
  y: number,
  z: number,
) => part(new BoxGeometry(w, h, d), colour, x, y, z);

const mast = (from: number, to: number, z = 0) =>
  part(tube(0.018, to - from, 6), STEEL, 0, (from + to) / 2, z);

/** The tray it holds out in front, on two arms. */
const tray = (colour: number, from: number) => [
  box(0.04, 0.04, 0.2, colour, -0.17, TRAY.y - 0.04, from),
  box(0.04, 0.04, 0.2, colour, 0.17, TRAY.y - 0.04, from),
  box(0.52, 0.03, 0.24, colour, 0, TRAY.y - 0.02, TRAY.z),
];

/** Each look: its body, and where its eye and its mast's lamp are. */
const LOOKS: Record<
  IslesRobotLook,
  {
    body: () => BufferGeometry[];
    eye: { y: number; z: number; r: number };
    top: number;
  }
> = {
  crate: {
    body: () => [
      ...wheel(0.14, 0.09, -0.27, 0),
      ...wheel(0.14, 0.09, 0.27, 0),
      box(0.44, 0.1, 0.36, BRASS_DARK, 0, 0.2, 0),
      box(0.5, 0.36, 0.42, BRASS, 0, 0.42, 0),
      // A door and its rivets' strip.
      box(0.3, 0.2, 0.02, BRASS_DARK, 0, 0.4, 0.215),
      box(0.16, 0.06, 0.16, STEEL, 0, 0.63, 0),
      box(0.42, 0.26, 0.34, TIN, 0, 0.78, 0),
      box(0.32, 0.17, 0.02, DARK, 0, 0.78, 0.175),
      box(0.05, 0.12, 0.12, STEEL, -0.235, 0.78, 0),
      box(0.05, 0.12, 0.12, STEEL, 0.235, 0.78, 0),
      mast(0.9, 1.06),
      ...tray(STEEL, 0.28),
    ],
    eye: { y: 0.78, z: 0.19, r: 0.062 },
    top: 1.09,
  },
  tin: {
    body: () => {
      const lid = new SphereGeometry(
        0.27,
        18,
        6,
        0,
        Math.PI * 2,
        0,
        Math.PI / 2,
      );
      return [
        ...wheel(0.13, 0.08, -0.26, 0),
        ...wheel(0.13, 0.08, 0.26, 0),
        part(tube(0.27, 0.46, 18), TIN, 0, 0.38, 0),
        part(tube(0.28, 0.09, 18), TIN_BAND, 0, 0.24, 0),
        part(tube(0.28, 0.05, 18), TIN_BAND, 0, 0.6, 0),
        part(lid, TIN, 0, 0.62, 0),
        box(0.26, 0.16, 0.06, DARK, 0, 0.7, 0.225),
        mast(0.86, 0.99),
        ...tray(TIN_BAND, 0.3),
      ];
    },
    eye: { y: 0.7, z: 0.262, r: 0.055 },
    top: 1.02,
  },
  trolley: {
    body: () => [
      ...wheel(0.1, 0.07, -0.25, -0.2),
      ...wheel(0.1, 0.07, 0.25, -0.2),
      ...wheel(0.1, 0.07, -0.25, 0.26),
      ...wheel(0.1, 0.07, 0.25, 0.26),
      box(0.5, 0.06, 0.66, WOOD, 0, 0.2, 0.04),
      box(0.5, 0.05, 0.4, WOOD, 0, TRAY.y - 0.03, TRAY.z - 0.1),
      ...[-0.22, 0.22].flatMap((x) => [
        box(0.04, 0.34, 0.04, STEEL, x, 0.38, 0.12),
        box(0.04, 0.34, 0.04, STEEL, x, 0.38, 0.44),
      ]),
      // Its mast, bent forward to a square lamp of a head.
      box(0.1, 0.62, 0.1, STEEL, 0, 0.5, -0.2),
      box(0.4, 0.24, 0.24, TIN, 0, 0.9, -0.12),
      box(0.32, 0.16, 0.02, DARK, 0, 0.9, 0.01),
      mast(1.0, 1.12, -0.12),
    ],
    eye: { y: 0.9, z: 0.025, r: 0.058 },
    top: 1.15,
  },
};

/** The trolley's mast stands back; the others' over their heads. */
const mastBack = (look: IslesRobotLook) => (look === "trolley" ? -0.12 : 0);

function lampShape(look: IslesRobotLook) {
  const { eye, top } = LOOKS[look];
  return merge([
    part(new SphereGeometry(eye.r, 12, 8), 0xffffff, 0, eye.y, eye.z),
    part(new SphereGeometry(0.09, 12, 8), 0xffffff, 0, top, mastBack(look)),
  ]);
}

function cupShape() {
  return merge([
    part(tube(0.115, 0.02, 14), CUP, 0, 0.01, 0),
    part(new CylinderGeometry(0.095, 0.07, 0.15, 14), CUP, 0, 0.095, 0),
    part(tube(0.062, 0.004, 12), TEA, 0, 0.172, 0),
  ]);
}

/** A pennant standing in the cup: found something. */
function flagShape() {
  const pennant = new ConeGeometry(0.15, 0.36, 3);
  pennant.rotateZ(-Math.PI / 2);
  pennant.scale(1, 1.15, 0.6);
  return merge([
    part(tube(0.016, 0.62, 6), STEEL, 0, 0.44, 0),
    part(pennant, FLAG, 0.18, 0.62, 0),
  ]);
}

/** Where a robot stands: three.js's turn about y, facing +z at 0. */
type Stand = { x: number; y: number; z: number; turn: number };

/** A robot's stand on its way at its share of it; coming back it faces home. */
export function islesRobotStand(path: RobotPath, pose: MachinePose): Stand {
  const length = Math.max(0, islesWalkLength(path) - SHORT);
  const at = islesWalkPose(path, pose.share * length);
  const turn = Math.PI / 2 - at.face;
  // At home it looks out over the street, as its door does.
  if (pose.share === 0) return { ...at, turn: 0 };
  return { ...at, turn: pose.heading === "back" ? turn + Math.PI : turn };
}

type Mesh = { mesh: InstancedMesh; used: number };

export class IslesRobots {
  readonly group = new Group();
  private readonly metal = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.45,
    metalness: 0.2,
  });
  private readonly glow = new MeshBasicMaterial({ toneMapped: false });
  /** By name, made the first time one is drawn. */
  private readonly meshes = new Map<string, Mesh>();
  private robots: readonly IslesRobot[] = [];
  private readonly stands = new Map<string, Stand>();
  private readonly matrix = new Matrix4();
  private readonly local = new Matrix4();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly up = new Vector3(0, 1, 0);
  private readonly colour = new Color();

  constructor() {
    this.group.name = "isles-robots";
  }

  set(robots: readonly IslesRobot[]) {
    this.robots = robots;
  }

  /** How many robots are drawn. */
  get count() {
    return this.stands.size;
  }

  /** Where a robot stands, as last drawn, for its label; null when it is not. */
  at(key: string): { x: number; y: number; z: number } | null {
    return this.stands.get(key) ?? null;
  }

  /**
   * Places every robot at `now`; `truckAt` is a truck's place and height, or
   * null while it is not drawn. Returns whether one is on its way.
   */
  frame(
    now: number,
    truckAt: (key: string) => { x: number; y: number; z: number } | null,
  ) {
    for (const each of this.meshes.values()) each.used = 0;
    this.stands.clear();
    let moving = false;
    for (const robot of this.robots) {
      const pose = robot.way?.pose(now) ?? null;
      const stand = pose
        ? islesRobotStand(robot.way!.path, pose)
        : this.beside(robot, truckAt);
      if (!stand) continue;
      this.stands.set(robot.key, stand);
      const scale = robot.truck === undefined ? TICK_SCALE : CHECKER_SCALE;
      const shown = shownAt(stand);
      this.position.set(shown.x, stand.y, shown.z);
      this.rotation.setFromAxisAngle(this.up, stand.turn);
      this.matrix.compose(
        this.position,
        this.rotation,
        this.scale.setScalar(scale),
      );
      this.put(`isles-robot-${robot.look}`, this.matrix);
      this.put(
        `isles-robot-lamp-${robot.look}`,
        this.matrix,
        LAMPS[pose?.stopped ? "fail" : robot.lamp],
      );
      if (!pose) continue;
      // Still at its handler counts: it is about to turn back.
      moving ||=
        pose.heading !== "still" || (pose.share === 1 && !pose.stopped);
      if (pose.carrying) this.cups(pose.carrying, this.matrix, TRAY.y, TRAY.z);
      if (pose.cup) {
        const end = shownAt(
          islesWalkPose(robot.way!.path, Number.POSITIVE_INFINITY),
        );
        this.position.set(end.x, end.y + LEFT.y, end.z);
        this.rotation.identity();
        this.scale.setScalar(LEFT.scale);
        this.local.compose(this.position, this.rotation, this.scale);
        this.cups(pose.cup, this.local, 0, 0);
      }
    }
    for (const { mesh, used } of this.meshes.values()) {
      mesh.count = used;
      // Hidden while empty, as the trucks are (islesDelivery.ts).
      mesh.visible = used > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return moving;
  }

  private beside(
    robot: IslesRobot,
    truckAt: (key: string) => { x: number; y: number; z: number } | null,
  ): Stand | null {
    const truck = robot.truck === undefined ? null : truckAt(robot.truck);
    return truck
      ? {
          x: truck.x + CHECKER_BESIDE.x,
          y: truck.y,
          z: truck.z + CHECKER_BESIDE.z,
          turn: 0,
        }
      : null;
  }

  /** A trip's cups in a row on `under`, the flag in the first. */
  private cups(
    { outcome, count }: NonNullable<MachinePose["cup"]>,
    under: Matrix4,
    y: number,
    z: number,
  ) {
    const under0 = under.clone();
    const shown = Math.min(count, CUPS);
    for (let n = 0; n < shown; n++) {
      const x = (n - (shown - 1) / 2) * CUP_APART;
      this.matrix.makeTranslation(x, y, z).premultiply(under0);
      this.put("isles-robot-cups", this.matrix);
      if (n === 0 && outcome === "found")
        this.put("isles-robot-flags", this.matrix);
    }
  }

  private put(name: string, matrix: Matrix4, colour?: number) {
    let each = this.meshes.get(name);
    if (!each) {
      each = { mesh: this.make(name, this.shape(name), 8), used: 0 };
      this.meshes.set(name, each);
    } else if (each.used >= each.mesh.instanceMatrix.count) {
      // Full: a bigger one takes over the shape and what is placed so far.
      const old = each.mesh;
      const next = this.make(name, old.geometry, old.instanceMatrix.count * 2);
      const placed = new Matrix4();
      for (let n = 0; n < each.used; n++) {
        old.getMatrixAt(n, placed);
        next.setMatrixAt(n, placed);
        if (!old.instanceColor) continue;
        old.getColorAt(n, this.colour);
        next.setColorAt(n, this.colour);
      }
      this.group.remove(old);
      old.dispose();
      each.mesh = next;
    }
    each.mesh.setMatrixAt(each.used, matrix);
    if (colour !== undefined)
      each.mesh.setColorAt(each.used, this.colour.set(colour));
    each.used++;
  }

  private shape(name: string) {
    if (name === "isles-robot-cups") return cupShape();
    if (name === "isles-robot-flags") return flagShape();
    const look = ISLES_ROBOT_LOOKS.find((one) => name.endsWith(one))!;
    return name.includes("lamp") ? lampShape(look) : merge(LOOKS[look].body());
  }

  private make(name: string, shape: BufferGeometry, count: number) {
    const lamp = name.includes("lamp");
    const mesh = islesInstanced(
      shape,
      lamp ? this.glow : this.metal,
      count,
      name,
      !lamp,
    );
    this.group.add(mesh);
    return mesh;
  }

  dispose() {
    for (const { mesh } of this.meshes.values()) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.metal.dispose();
    this.glow.dispose();
  }
}
