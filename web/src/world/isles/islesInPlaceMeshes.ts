/**
 * A place opened in place, drawn (world-view design D7; the shared rules are
 * spatial/inPlace.ts, the controller islesPlaceController.ts). Its building stands
 * in place of its massing: the floor, back and side walls stay (but a wall
 * facing the camera comes down while open), the front
 * wall and roof fade with `open` to show the first level inside, and the
 * second level grows upward from the roof with `rise` and folds back. A
 * warm light comes on inside, stronger at night.
 *
 * Four draw calls while open: the shell, the front, the inside and the
 * second level (its walls and contents merged); none while closed.
 */

import {
  BoxGeometry,
  type BufferGeometry,
  Color,
  Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  PointLight,
} from "three";
import { shownAt } from "../spatial/play/shownAt";
import { islesCivicArt, type IslesCivicPart } from "./islesCivicArt";
import { civicBuilding } from "./islesGeometry";
import { IslesKit } from "./islesKit";
import { merge, part } from "./islesParts";
import { ISLES_GROUND } from "./islesPlaces";

/** A box inside a place: its centre's foot and size, in place metres. */
export type IslesPiece = {
  /** Across the front, from the building's centre. */
  x: number;
  /** Up from its level's floor. */
  y: number;
  /** Toward the front (+) from the building's centre. */
  z: number;
  w: number;
  h: number;
  d: number;
  color: number | string;
  /** Its own turn about its centre, from the place's (radians). */
  turn?: number;
};

export type IslesInPlaceDrawing = {
  /** The plot whose massing this replaces. */
  key: string;
  /** Its floor's centre, in world metres. */
  at: { x: number; y: number; z: number };
  size: { w: number; h: number; d: number };
  /** Its turn about the vertical (a camera azimuth: 0 faces +z). */
  turn?: number;
  /** No building: no walls, front or roof (the harbour). */
  bare?: boolean;
  /**
   * A walked pier (its repository): the harbour draws it alone, as the
   * prototype's walked pier stands, its neighbours and their boats gone.
   */
  pier?: string;
  /**
   * Its building is the civic place's prototype art (islesCivicArt.ts):
   * the base stands and the shell fades as it opens, in place of plain walls.
   */
  civic?: boolean;
  /** The second level's height; 0: none. */
  rise: number;
  /**
   * The second level's width where it is wider than the floor (the
   * Observatory's dome), so the cutaway keeps all of it in sight.
   */
  upperWidth?: number;
  walls: number | string;
  /** Everything the pieces depend on: they are built again when it changes. */
  facts: string;
  inside: readonly IslesPiece[];
  upper: readonly IslesPiece[];
  /**
   * The prototype's art for the inside and the second level, drawn with
   * the kit (islesKit.ts) in the prototype's units, beside the pieces: the
   * inside from the plot's centre on the ground, the second level from the
   * top of the walls. Built again only when `facts` change.
   */
  art?: {
    inside?(kit: IslesKit): void;
    upper?(kit: IslesKit): void;
  };
};

const WALL = 0.06;
/** Window glass inside an open place, which has no glow material. */
const GLASS = new Color("#8fa9b8");

function recolour(geometry: BufferGeometry, colour: Color) {
  const colours = geometry.getAttribute("color");
  for (let i = 0; i < colours.count; i++)
    colours.setXYZ(i, colour.r, colour.g, colour.b);
}
const WARM = 0xffc98a;

const piece = (p: IslesPiece) =>
  part(
    new BoxGeometry(p.w, p.h, p.d),
    p.color,
    p.x,
    p.y + p.h / 2,
    p.z,
    false,
    p.turn ?? 0,
  );

/** The floor, back and side walls of a box `w` × `h` × `d`. */
/** A wall of the shell: the back (-z), left (-x) or right (+x). */
type Side = "back" | "left" | "right";

/**
 * The shell's walls that face a camera at `azimuth` (0: looking from +z),
 * for a place turned `turn`: they come down while the place is open, so
 * turning the camera never puts the place's own wall over its floor.
 *
 * @internal exported for islesInPlaceMeshes.test.ts.
 */
export function islesFacingWalls(azimuth: number, turn = 0): Side[] {
  const a = azimuth - turn;
  const x = Math.sin(a);
  const z = Math.cos(a);
  const sides: Side[] = [];
  if (z < -0.3) sides.push("back");
  if (x < -0.3) sides.push("left");
  if (x > 0.3) sides.push("right");
  return sides;
}

function shell(
  w: number,
  h: number,
  d: number,
  color: number | string,
  down: readonly Side[] = [],
) {
  return [
    piece({ x: 0, y: -WALL, z: 0, w, h: WALL, d, color }),
    ...(down.includes("back")
      ? []
      : [piece({ x: 0, y: 0, z: -d / 2 + WALL / 2, w, h, d: WALL, color })]),
    ...(down.includes("left")
      ? []
      : [piece({ x: -w / 2 + WALL / 2, y: 0, z: 0, w: WALL, h, d, color })]),
    ...(down.includes("right")
      ? []
      : [piece({ x: w / 2 - WALL / 2, y: 0, z: 0, w: WALL, h, d, color })]),
  ];
}

const build = (parts: BufferGeometry[]) => (parts.length ? merge(parts) : null);

export class IslesInPlaceMeshes {
  readonly group = new Group();
  private readonly shell: Mesh;
  private readonly front: Mesh;
  private readonly inside: Mesh;
  private readonly upper: Mesh;
  /**
   * The inside's lamps and the kept building's windows (the art's glow
   * parts): glass by day, glowing at night, as the island's windows do.
   */
  private readonly glow: Mesh;
  /** The upper level's flat parts (the sky chart's stars), rising with it. */
  private readonly upperGlow: Mesh;
  private readonly frontMaterial = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.9,
    metalness: 0,
    transparent: true,
  });
  private readonly light = new PointLight(WARM, 0, 7, 1.6);
  private drawing: IslesInPlaceDrawing | null = null;
  /** The Apartments' blocks, for its building (World's published harnesses). */
  harnesses: readonly string[] = [];
  private built = "";
  /** The walls down because they face the camera (islesFacingWalls). */
  private down: Side[] = [];

  /**
   * @param glowMaterial the islands' glow material (islesGlow.ts), already
   * compiled at rest and following the night, so an open place's lamps
   * compile no shader of their own.
   */
  constructor(
    material: Material,
    private readonly glowMaterial: Material,
  ) {
    this.group.name = "isles-in-place";
    const mesh = (name: string, with_: Material) => {
      const one = new Mesh(undefined, with_);
      one.name = name;
      one.visible = false;
      return one;
    };
    this.shell = mesh("isles-in-place-shell", material);
    this.front = mesh("isles-in-place-front", this.frontMaterial);
    this.inside = mesh("isles-in-place-inside", material);
    this.upper = mesh("isles-in-place-upper", material);
    this.glow = mesh("isles-in-place-glow", this.glowMaterial);
    this.upperGlow = mesh("isles-in-place-upper-glow", this.glowMaterial);
    this.upper.add(this.upperGlow);
    this.shell.receiveShadow = this.inside.receiveShadow = true;
    // The light stays in the scene, dark while closed: a light that came
    // and went would change every lit shader's light count, compiling them
    // all again the first time a place opened.
    this.group.add(
      this.shell,
      this.front,
      this.inside,
      this.upper,
      this.glow,
      this.light,
    );
  }

  /** The open place's drawing, or null. */
  get open() {
    return this.drawing;
  }

  /** The plot whose massing the open place replaces, or null. */
  get key() {
    return this.drawing?.key ?? null;
  }

  set(drawing: IslesInPlaceDrawing | null) {
    this.drawing = drawing;
    const key = drawing
      ? JSON.stringify([
          drawing.key,
          drawing.at,
          drawing.size,
          drawing.rise,
          drawing.walls,
          drawing.turn ?? 0,
          drawing.bare ?? false,
          drawing.facts,
          drawing.civic ? this.harnesses : [],
          this.down,
        ])
      : "";
    if (drawing) {
      const at = shownAt(drawing.at);
      this.group.position.set(at.x, at.y, at.z);
    }
    if (key === this.built) return;
    this.built = key;
    for (const mesh of [
      this.shell,
      this.front,
      this.inside,
      this.upper,
      this.glow,
      this.upperGlow,
    ]) {
      mesh.geometry.dispose();
      mesh.geometry = new BoxGeometry(0, 0, 0);
      mesh.visible = false;
    }
    this.light.intensity = 0;
    if (!drawing) return;
    const { size, at, walls } = drawing;
    this.group.rotation.y = drawing.turn ?? 0;
    const bare = drawing.bare ?? false;
    const geometry = (parts: BufferGeometry[], mesh: Mesh) => {
      const built = build(parts);
      if (built) {
        mesh.geometry.dispose();
        mesh.geometry = built;
      }
    };
    // The plot's centre on the ground, in the group's own metres.
    const origin = {
      x: 0,
      y: ISLES_GROUND - at.y,
      z: drawing.civic ? -civicBuilding(drawing.key).dz : 0,
    };
    // The inside's and the kept building's glow parts, drawn apart.
    const glows: BufferGeometry[] = [];
    const upperGlows: BufferGeometry[] = [];
    const kitArt = (
      draw: ((kit: IslesKit) => void) | undefined,
      y: number,
      glowing = false,
    ) => {
      if (!draw) return [];
      const kit = new IslesKit();
      draw(kit);
      const out = kit.bake({ lit: [], glow: [] }, { ...origin, y });
      if (!glowing) return [...out.lit, ...out.glow];
      glows.push(...out.glow);
      return out.lit;
    };
    if (drawing.civic) {
      // The building as the island draws it, centred on its plot.
      const art = (part: IslesCivicPart) => {
        const out = islesCivicArt(
          { key: drawing.key, kind: "civic", floors: 1, x: 0, z: 0 },
          { lit: [], glow: [] },
          { harnesses: this.harnesses, parts: [part], origin },
        );
        // The kept building's windows glow at night; the fading shell's
        // glass reads as glass.
        if (part === "base") {
          glows.push(...out.glow);
          return out.lit;
        }
        for (const pane of out.glow) recolour(pane, GLASS);
        return [...out.lit, ...out.glow];
      };
      geometry(art("base"), this.shell);
      geometry(art("shell"), this.front);
    }
    if (!bare && !drawing.civic)
      geometry(shell(size.w, size.h, size.d, walls, this.down), this.shell);
    if (!bare && !drawing.civic)
      geometry(
        [
          piece({
            x: 0,
            y: 0,
            z: size.d / 2 - WALL / 2,
            w: size.w,
            h: size.h,
            d: WALL,
            color: walls,
          }),
          piece({
            x: 0,
            y: size.h,
            z: 0,
            w: size.w + 0.1,
            h: 0.12,
            d: size.d + 0.1,
            color: walls,
          }),
        ],
        this.front,
      );
    geometry(
      [
        ...drawing.inside.map(piece),
        ...kitArt(drawing.art?.inside, origin.y, true),
      ],
      this.inside,
    );
    geometry(glows, this.glow);
    if (drawing.rise > 0) {
      geometry(
        [
          ...(bare || drawing.art?.upper
            ? []
            : shell(size.w, drawing.rise, size.d, walls, this.down)),
          ...drawing.upper.map(piece),
          ...kitArt(drawing.art?.upper, 0).filter((part) => {
            // A flat part (stored negated, islesKit.ts) shows in the glow.
            if (part.getAttribute("color")!.array[0]! >= 0) return true;
            upperGlows.push(part);
            return false;
          }),
        ],
        this.upper,
      );
      geometry(upperGlows, this.upperGlow);
      this.upperGlow.visible = upperGlows.length > 0;
      this.upper.position.y = size.h;
    }
    this.light.position.set(0, bare ? 1.4 : size.h * 0.7, size.d * 0.2);
  }

  /**
   * The motion now: `open` fades the front and lights the inside, `rise`
   * grows the second level; `night` (0–1) strengthens the light. The walls
   * facing a camera at `azimuth` come down while it is open.
   */
  frame(open: number, rise: number, night: number, azimuth = 0) {
    const down = this.drawing
      ? islesFacingWalls(azimuth, this.drawing.turn).filter(() => open > 0)
      : [];
    if (down.join() !== this.down.join()) {
      this.down = down;
      this.set(this.drawing);
    }
    const drawing = this.drawing;
    const shown = drawing !== null && open > 0;
    // The building stands whole while the place shows; its inside, once open.
    this.shell.visible = drawing !== null && !drawing.bare;
    // A place with no building (the harbour) shows one level at a time.
    this.inside.visible = shown && !(drawing.bare && rise > 0.5);
    this.frontMaterial.opacity = 1 - open;
    this.front.visible = drawing !== null && !drawing.bare && open < 0.99;
    this.upper.visible = shown && drawing.rise > 0 && rise > 0;
    // Shown with the inside; dimmed to glass by day, full at night.
    this.glow.visible =
      shown &&
      !(drawing.bare && rise > 0.5) &&
      (this.glow.geometry.getAttribute("position")?.count ?? 0) > 0;
    this.upper.scale.y = Math.max(0.001, rise);
    this.light.intensity = shown ? open * (1.2 + 2.4 * night) : 0;
  }

  dispose() {
    for (const mesh of [
      this.shell,
      this.front,
      this.inside,
      this.upper,
      this.glow,
      this.upperGlow,
    ])
      mesh.geometry.dispose();
    this.frontMaterial.dispose();
  }
}
