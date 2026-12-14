import {
  type BufferGeometry,
  CapsuleGeometry,
  Color,
  DynamicDrawUsage,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  type MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";
import type { TownLook } from "../spatial/look";
import { ISLES_PALETTE } from "./islesPalette";

/**
 * The World view's agent far off (owner try 6, item 12: direction B,
 * "Bean"): a soft, round, toy-like figure, a two-tone bean of a body under
 * a big round head, with a cap of hair, two oval eyes and nub arms, in the
 * look World published for the agent (spatial/look.ts). Every island's
 * figures (at desks, in the lounge, on their walks) and the bin's riders
 * draw with it, each part instanced, so all of them draw in a few calls.
 * Close up, islesFigure.ts's bean of the same build takes over.
 *
 * In its own units, standing on y = 0 facing +z, about 1.16 tall. Seated,
 * its legs fold forward into a lap and its body drops onto the chair, so
 * its head stays under its desk's screen (port-54).
 */

/** A bean's units to metres: the prototype's, at our half scale. */
export const ISLES_BEAN_SCALE = 0.5;
/** A bean's height standing, its neck (where its head nods), and how far its body drops seated. */
export const ISLES_BEAN_HEIGHT = 1.16;
const ISLES_BEAN_NECK = 0.93;
// Little enough that its body shows over its desk from the office camera
// (port-74), enough that its head stays under its screen.
const SIT_DROP = 0.16;

const EYE = "#2a2622";
const GREY = new Color(ISLES_PALETTE.stale);

/** One of a bean's parts: its shape, where it sits, and its colour. */
type Part = {
  name: string;
  shape: () => BufferGeometry;
  /** Its places on the figure: one, or two (the arms, the eyes). */
  at: readonly [number, number, number][];
  /** Its tilt about x (the hair's cap). */
  tilt: number;
  /** On the head: it nods with the head. */
  head: boolean;
  /** Seated: how it moves (forward, up) and squashes (along y). */
  seated: { dy: number; dz: number; sy: number };
  colour: (look: TownLook) => string;
  /** It lies in the head's or body's shadow: it casts none. */
  shadowless?: boolean;
};

/** A softened colour: the bean's clothes are a little chalky, as a toy's paint. */
export function islesBeanSoft(hex: string, k = 0.12) {
  return `#${new Color(hex).lerp(new Color("#efe6d8"), k).getHexString()}`;
}

const scaled = (geometry: BufferGeometry, x: number, y: number, z: number) =>
  geometry.scale(x, y, z);

const UPPER = { dy: -SIT_DROP, dz: 0, sy: 1 };

const PARTS: readonly Part[] = [
  {
    name: "body",
    // Its top half, in its shirt.
    shape: () => scaled(new CapsuleGeometry(0.19, 0.14, 3, 12), 1, 1, 0.9),
    at: [[0, 0.54, 0]],
    tilt: 0,
    head: false,
    seated: UPPER,
    colour: (look) => islesBeanSoft(look.shirt),
  },
  {
    name: "legs",
    // Its round bottom half, in its trousers; seated, a lap.
    shape: () => scaled(new SphereGeometry(0.2, 12, 8), 1.05, 1.15, 0.95),
    at: [[0, 0.24, 0]],
    tilt: 0,
    head: false,
    seated: { dy: -0.08, dz: 0.1, sy: 0.7 },
    colour: (look) => islesBeanSoft(look.pants),
  },
  {
    name: "arms",
    shape: () => scaled(new SphereGeometry(0.065, 6, 5), 1, 1.6, 1),
    at: [
      [-0.2, 0.5, 0.02],
      [0.2, 0.5, 0.02],
    ],
    tilt: 0,
    head: false,
    seated: { ...UPPER, dz: 0.06 },
    colour: (look) => islesBeanSoft(look.shirt),
    shadowless: true,
  },
  {
    name: "head",
    shape: () => scaled(new SphereGeometry(0.225, 14, 10), 1, 0.95, 0.97),
    at: [[0, ISLES_BEAN_NECK, 0]],
    tilt: 0,
    head: true,
    seated: UPPER,
    colour: (look) => look.skin,
  },
  {
    name: "hair",
    shape: () =>
      new SphereGeometry(0.236, 14, 5, 0, Math.PI * 2, 0, Math.PI * 0.5),
    at: [[0, ISLES_BEAN_NECK + 0.02, -0.015]],
    tilt: -0.3,
    head: true,
    seated: UPPER,
    colour: (look) => look.hair,
    shadowless: true,
  },
  {
    name: "eyes",
    shape: () => scaled(new SphereGeometry(0.028, 5, 4), 0.8, 1.25, 0.6),
    at: [
      [-0.078, ISLES_BEAN_NECK + 0.005, 0.205],
      [0.078, ISLES_BEAN_NECK + 0.005, 0.205],
    ],
    tilt: 0,
    head: true,
    seated: UPPER,
    colour: () => EYE,
    shadowless: true,
  },
];

/**
 * A walking bean's waddle after `metres`: a little roll side to side, one
 * sway a step.
 */
export function islesBeanWaddle(metres: number) {
  return Math.sin(metres * 9) * 0.09;
}

/** An instanced mesh for figures, grown by its owner (`count` instances). */
export function islesInstanced(
  geometry: BufferGeometry,
  material: MeshStandardMaterial | MeshBasicMaterial,
  count: number,
  name: string,
  castShadow: boolean,
) {
  const mesh = new InstancedMesh(geometry, material, Math.max(1, count));
  mesh.name = name;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.count = 0;
  // three.js keeps an instanced mesh's first bounding sphere (of no
  // figures); a stale one would cull figures standing on screen.
  mesh.frustumCulled = false;
  mesh.castShadow = castShadow;
  return mesh;
}

/** How one bean stands: where, turned, how big, and how it holds itself. */
type IslesBeanPose = {
  x: number;
  y: number;
  z: number;
  /** Its turn about y. */
  turn: number;
  /** Its size: its units to metres; 0 draws nothing. */
  scale: number;
  seated: boolean;
  /** Its head's nod about its neck. */
  nod: number;
  /** Its waddle's roll (islesBeanWaddle). */
  roll: number;
  look: TownLook;
  grey: boolean;
};

/**
 * Beans, every part instanced under `group`: put `n` with `set`, then
 * `show(n)`. Its meshes are named `${prefix}-${part}`.
 */
export class IslesBeans {
  readonly group = new Group();
  private readonly material = new MeshStandardMaterial({
    roughness: 0.8,
    metalness: 0,
  });
  private meshes: InstancedMesh[];
  private readonly matrix = new Matrix4();
  private readonly local = new Matrix4();
  private readonly head = new Matrix4();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly tilt = new Quaternion();
  private readonly euler = new Euler();
  private readonly colour = new Color();

  constructor(
    private readonly prefix: string,
    capacity = 1,
  ) {
    this.group.name = prefix;
    this.meshes = PARTS.map((part) =>
      this.add(part, part.shape(), capacity * part.at.length),
    );
  }

  private add(part: Part, geometry: BufferGeometry, count: number) {
    const mesh = islesInstanced(
      geometry,
      this.material,
      count,
      `${this.prefix}-${part.name}`,
      !part.shadowless,
    );
    this.group.add(mesh);
    return mesh;
  }

  /** Room for `count` beans: each part's mesh grown by doubling. */
  size(count: number) {
    this.meshes = this.meshes.map((mesh, index) => {
      const part = PARTS[index]!;
      const needed = count * part.at.length;
      if (needed <= mesh.instanceMatrix.count) return mesh;
      let capacity = mesh.instanceMatrix.count;
      while (capacity < needed) capacity *= 2;
      this.group.remove(mesh);
      // The shape stays: the next mesh draws it.
      const next = this.add(part, mesh.geometry, capacity);
      next.visible = mesh.visible;
      mesh.dispose();
      return next;
    });
  }

  /** Bean `index` in `pose`. */
  set(index: number, pose: IslesBeanPose) {
    this.euler.set(0, pose.turn, pose.roll, "YXZ");
    this.rotation.setFromEuler(this.euler);
    this.position.set(pose.x, pose.y, pose.z);
    this.scale.setScalar(pose.scale);
    this.matrix.compose(this.position, this.rotation, this.scale);
    // Its head, nodded about its neck.
    const neck = ISLES_BEAN_NECK - (pose.seated ? SIT_DROP : 0);
    this.head
      .makeTranslation(0, neck, 0)
      .multiply(this.local.makeRotationX(pose.nod))
      .multiply(this.local.makeTranslation(0, -neck, 0))
      .premultiply(this.matrix);
    PARTS.forEach((part, p) => {
      const mesh = this.meshes[p]!;
      const sit = pose.seated ? part.seated : null;
      this.euler.set(part.tilt, 0, 0, "XYZ");
      this.tilt.setFromEuler(this.euler);
      this.colour.set(part.colour(pose.look));
      if (pose.grey) this.colour.lerp(GREY, 0.7);
      part.at.forEach(([x, y, z], n) => {
        this.position.set(x, y + (sit?.dy ?? 0), z + (sit?.dz ?? 0));
        this.scale.set(1, sit?.sy ?? 1, 1);
        this.local.compose(this.position, this.tilt, this.scale);
        this.local.premultiply(part.head ? this.head : this.matrix);
        const at = index * part.at.length + n;
        mesh.setMatrixAt(at, this.local);
        mesh.setColorAt(at, this.colour);
      });
    });
  }

  /** Draws the first `count` beans set; none hides every part's mesh. */
  show(count: number) {
    this.group.visible = count > 0;
    PARTS.forEach((part, p) => {
      const mesh = this.meshes[p]!;
      mesh.count = count * part.at.length;
      // Hidden while empty: three.js would still compile and bind its
      // program (and its shadow's) for an instanced mesh of none.
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  }

  dispose() {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.material.dispose();
  }
}
