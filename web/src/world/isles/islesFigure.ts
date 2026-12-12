import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Group,
  type Object3D,
  SphereGeometry,
  TorusGeometry,
} from "three";
import type { TownLook } from "../spatial/look";
import { type IslesKit, lit } from "./islesKit";

/**
 * The prototype's close-up figure (`makeCloseup` and `sleeper` in
 * docs/design/world-view/prototype.html), ported line for line onto the
 * kit, in the prototype's units: a body about 1.5 tall standing on y = 0,
 * facing +z. Its look is the one World published for the agent
 * (spatial/look.ts: skin, hair, shirt, trousers, hair style, outfit and
 * accessory), never one the view makes up. Built into a place's merged
 * inside, so a figure adds no draw call.
 */

export type IslesFigurePose = "stand" | "sit" | "read" | "type" | "letter";

export type IslesFigureOptions = {
  /** A reader's book cover. */
  book?: string;
  /** A letter's envelope and seal. */
  envelope?: string;
  seal?: string;
  /** The figure's size (the prototype's `scale`). */
  scale?: number;
};

const DARK = "#23272d";
const shade = (hex: string, k: number) =>
  `#${new Color(hex).multiplyScalar(k).getHexString()}`;

/** The prototype's shared figure shapes (`CU`). */
const shapes = () => ({
  limb: new CapsuleGeometry(0.075, 0.32, 4, 8),
  arm: new CapsuleGeometry(0.06, 0.3, 4, 8),
  torso: new CapsuleGeometry(0.2, 0.3, 4, 12),
  head: new SphereGeometry(0.2, 16, 12),
  cap: new SphereGeometry(0.212, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52),
  eye: new SphereGeometry(0.03, 6, 6),
  glint: new SphereGeometry(0.011, 4, 4),
  shoe: new BoxGeometry(0.13, 0.07, 0.2),
  ring: new TorusGeometry(0.055, 0.01, 6, 12),
  hand: new SphereGeometry(0.05, 8, 6),
});

/**
 * A figure at (x, y, z) under `parent`, turned `ry`, in `pose`. Returns its
 * group, so a caller can lean or turn it.
 */
export function islesFigure(
  k: IslesKit,
  look: TownLook,
  pose: IslesFigurePose,
  at: { x: number; y: number; z: number; ry?: number; parent?: Object3D },
  opts: IslesFigureOptions = {},
): Group {
  const CU = shapes();
  const g = k.grp(at.x, at.y, at.z, at.parent, at.ry ?? 0);
  const body = k.grp(0, 0, 0, g);
  const skin = lit(look.skin);
  const shirt = lit(look.shirt);
  const shirtD = lit(shade(look.shirt, 0.78));
  const pants = lit(look.pants);
  const hair = lit(look.hair);
  const hairD = lit(shade(look.hair, 0.7));
  const dark = lit(DARK);
  const outfit = look.outfit ?? "shirt";
  const acc = look.accessory ?? "none";
  const seated = pose === "sit" || pose === "read" || pose === "type";
  const hip = seated ? 0.46 : 0.62;
  // Legs.
  for (const s of [-1, 1]) {
    const leg = k.grp(s * 0.1, hip, 0, body);
    const thigh = k.mesh(CU.limb, pants, 0, -0.2, 0, leg);
    const shoe = k.mesh(CU.shoe, dark, 0, -0.42, 0.04, leg);
    if (seated) {
      leg.rotation.x = (-Math.PI / 2) * 0.98;
      const shin = k.grp(0, -0.4, 0, leg);
      thigh.scale.y = 0.9;
      shin.rotation.x = Math.PI / 2;
      k.mesh(CU.limb, pants, 0, -0.18, 0, shin).scale.y = 0.85;
      leg.remove(shoe);
      shin.add(shoe);
      shoe.position.set(0, -0.36, 0.05);
      shoe.rotation.x = -Math.PI / 2;
    }
  }
  // Torso and outfit.
  k.mesh(CU.torso, shirt, 0, hip + 0.32, 0, body).scale.set(1, 1, 0.72);
  k.mesh(
    new CapsuleGeometry(0.2, 0.3, 3, 12),
    shirtD,
    0.012,
    hip + 0.32,
    -0.01,
    body,
  ).scale.set(1.02, 1, 0.7);
  if (outfit === "shirt") {
    k.mesh(
      new TorusGeometry(0.1, 0.03, 6, 12),
      lit("#f6f1e8"),
      0,
      hip + 0.6,
      0.02,
      body,
    ).rotation.x = Math.PI / 2;
    k.box(0.07, 0.07, 0.02, shirtD, 0.09, hip + 0.42, 0.15, body);
  }
  if (outfit === "hoodie") {
    k.mesh(
      new TorusGeometry(0.13, 0.06, 8, 12),
      shirt,
      0,
      hip + 0.64,
      -0.05,
      body,
    ).rotation.x = Math.PI / 2.4;
    for (const s of [-1, 1])
      k.cyl(
        0.008,
        0.008,
        0.16,
        4,
        lit("#f6f1e8"),
        s * 0.05,
        hip + 0.5,
        0.15,
        body,
      );
    k.box(0.22, 0.1, 0.03, shirtD, 0, hip + 0.22, 0.14, body);
  }
  if (outfit === "coat") {
    k.mesh(
      new CylinderGeometry(0.2, 0.25, 0.4, 12),
      shirt,
      0,
      hip - 0.05,
      0,
      body,
    ).scale.z = 0.75;
    for (let i = 0; i < 3; i++)
      k.sphere(0.018, dark, 0.03, hip + 0.48 - i * 0.12, 0.15, body);
    for (const s of [-1, 1])
      k.box(
        0.06,
        0.2,
        0.02,
        shirtD,
        s * 0.07,
        hip + 0.5,
        0.145,
        body,
      ).rotation.z = s * 0.4;
  }
  if (outfit === "dress") {
    k.mesh(
      new CylinderGeometry(0.18, 0.32, 0.42, 14),
      shirt,
      0,
      hip - 0.02,
      0,
      body,
    ).scale.z = 0.8;
    k.box(0.36, 0.04, 0.26, shirtD, 0, hip + 0.2, 0, body);
  }
  if (outfit === "captain") {
    const gold = lit("#d9b24a");
    for (let i = 0; i < 3; i++)
      for (const s of [-1, 1])
        k.sphere(0.018, gold, s * 0.07, hip + 0.5 - i * 0.11, 0.145, body);
    for (const s of [-1, 1])
      k.box(0.12, 0.03, 0.14, gold, s * 0.2, hip + 0.62, 0, body);
  }
  // Arms.
  for (const s of [-1, 1]) {
    const arm = k.grp(s * 0.25, hip + 0.55, 0, body);
    k.mesh(CU.arm, shirt, 0, -0.17, 0, arm);
    k.mesh(CU.hand, skin, 0, -0.36, 0, arm);
    arm.rotation.z = s * 0.12;
    if (seated || pose === "letter")
      arm.rotation.x = pose === "type" ? -1.15 : -1.0;
    if (pose === "letter" || pose === "read") arm.rotation.z = -s * 0.35;
  }
  // Head.
  const head = k.grp(0, hip + 0.9, 0, body);
  k.mesh(CU.head, skin, 0, 0, 0, head);
  for (const s of [-1, 1]) {
    k.sphere(0.045, skin, s * 0.195, -0.01, -0.01, head);
    k.mesh(CU.eye, dark, s * 0.07, 0.02, 0.175, head);
    k.mesh(CU.glint, lit("#ffffff"), s * 0.07 + 0.01, 0.035, 0.2, head);
    k.box(0.07, 0.016, 0.02, hairD, s * 0.07, 0.085, 0.178, head);
  }
  k.box(0.08, 0.014, 0.02, lit("#8a4a3c"), 0, -0.075, 0.186, head);
  k.sphere(0.022, lit(shade(look.skin, 0.9)), 0, -0.02, 0.198, head);
  // Hair: 0 short, 1 long, 2 cap, 3 bun, 4 shaved (spatial/look.ts).
  const cap = k.mesh(CU.cap, hair, 0, 0.02, -0.012, head);
  cap.rotation.x = -0.28;
  if (look.style === 1) {
    k.box(0.36, 0.34, 0.1, hair, 0, -0.12, -0.12, head);
    for (const s of [-1, 1])
      k.box(0.06, 0.28, 0.14, hairD, s * 0.18, -0.1, -0.02, head);
  }
  if (look.style === 3) k.sphere(0.09, hairD, 0, 0.18, -0.14, head);
  if (look.style === 4) cap.scale.set(0.98, 0.55, 0.98);
  if (look.style === 2) {
    k.mesh(
      new SphereGeometry(0.222, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.45),
      lit(shade(look.shirt, 0.9)),
      0,
      0.04,
      -0.01,
      head,
    );
    k.box(
      0.24,
      0.025,
      0.16,
      lit(shade(look.shirt, 0.8)),
      0,
      0.08,
      0.2,
      head,
    ).rotation.x = 0.15;
  }
  if (outfit === "captain") {
    const navy = lit("#1f2d48");
    k.cyl(0.21, 0.22, 0.1, 16, navy, 0, 0.17, 0, head);
    k.box(0.26, 0.025, 0.14, navy, 0, 0.13, 0.18, head);
    k.sphere(0.03, lit("#d9b24a"), 0, 0.19, 0.2, head);
  }
  // Accessories.
  if (acc === "glasses")
    for (const s of [-1, 1]) k.mesh(CU.ring, dark, s * 0.07, 0.02, 0.19, head);
  if (acc === "headset") {
    k.mesh(
      new TorusGeometry(0.22, 0.018, 6, 16, Math.PI),
      dark,
      0,
      0.02,
      0,
      head,
    );
    for (const s of [-1, 1])
      k.cyl(0.06, 0.06, 0.04, 12, dark, s * 0.21, -0.01, 0, head).rotation.z =
        Math.PI / 2;
    k.box(0.015, 0.015, 0.14, dark, -0.19, -0.08, 0.1, head);
  }
  if (acc === "scarf")
    k.mesh(
      new TorusGeometry(0.13, 0.05, 8, 12),
      lit("#c8573f"),
      0,
      hip + 0.66,
      0,
      body,
    ).rotation.x = Math.PI / 2;
  if (acc === "badge")
    k.box(0.07, 0.09, 0.02, lit("#f6f1e8"), -0.1, hip + 0.44, 0.15, body);
  if (acc === "pencil")
    k.cyl(
      0.012,
      0.012,
      0.2,
      6,
      lit("#e3b23c"),
      0.2,
      0.06,
      0.02,
      head,
    ).rotation.x = Math.PI / 2.2;
  // Props.
  if (pose === "read") {
    const book = k.grp(0, hip + 0.42, 0.3, body);
    const cover = lit(opts.book ?? "#7a3b2e");
    for (const s of [-1, 1]) {
      const half = k.grp(0, 0, 0, book, s * 0.35);
      k.box(0.17, 0.22, 0.015, cover, s * 0.085, 0, 0, half);
      k.box(0.16, 0.2, 0.02, lit("#f7f2e6"), s * 0.08, 0, 0.01, half);
    }
    book.rotation.x = -0.6;
    head.rotation.x = 0.3;
  }
  if (pose === "letter") {
    const letter = k.grp(0, hip + 0.5, 0.3, body);
    k.box(0.26, 0.17, 0.015, lit(opts.envelope ?? "#fbf8f1"), 0, 0, 0, letter);
    k.cyl(
      0.03,
      0.03,
      0.01,
      10,
      lit(opts.seal ?? "#c0392b"),
      0,
      0,
      0.012,
      letter,
    ).rotation.x = Math.PI / 2;
    letter.rotation.x = -0.15;
  }
  g.scale.setScalar(opts.scale ?? 1);
  return g;
}
