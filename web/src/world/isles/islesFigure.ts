import {
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  type Group,
  type Object3D,
  SphereGeometry,
  TorusGeometry,
} from "three";
import type { TownLook } from "../spatial/look";
import { islesBeanSoft } from "./islesBean";
import { type IslesKit, lit } from "./islesKit";

/**
 * The World view's agent close up (owner try 6, item 12: direction B,
 * "Bean"): a soft, round, toy-like figure, the far bean's build
 * (islesBean.ts) with a face, hands and feet, its look the one World
 * published for the agent (spatial/look.ts: skin, hair, shirt, trousers,
 * hair style, outfit and accessory), never one the view makes up. In the
 * prototype's units: about 1.45 tall standing on y = 0, facing +z; seated,
 * its bottom on a chair 0.44 up and its head under its desk's screen.
 * Built into a place's merged inside, so a figure adds no draw call.
 */

export type IslesFigurePose = "stand" | "sit" | "read" | "type" | "letter";

export type IslesFigureOptions = {
  /** A reader's book cover. */
  book?: string;
  /** A letter's envelope and seal. */
  envelope?: string;
  seal?: string;
  /** The figure's size. */
  scale?: number;
};

const DARK = "#2a2622";
const shade = (hex: string, k: number) =>
  `#${new Color(hex).multiplyScalar(k).getHexString()}`;
const mix = (a: string, b: string, k: number) =>
  `#${new Color(a).lerp(new Color(b), k).getHexString()}`;

/** A bean's head's radius, in its units. */
const HEAD = 0.29;

/**
 * A bean's head in `head` (its middle at the group's origin, facing +z):
 * round, with two oval eyes (closed while it sleeps), a blush and a small
 * smile, and its hair in its style. Apartments' sleepers wear it too.
 */
export function islesBeanHead(
  k: IslesKit,
  look: TownLook,
  head: Object3D,
  { asleep = false, captain = false } = {},
) {
  const skin = lit(look.skin);
  const hair = lit(look.hair);
  const dark = lit(DARK);
  k.mesh(new SphereGeometry(HEAD, 24, 16), skin, 0, 0, 0, head).scale.set(
    1,
    0.94,
    0.96,
  );
  const eye = new SphereGeometry(0.036, 10, 8);
  const closed = new TorusGeometry(0.034, 0.009, 4, 8, Math.PI);
  const blush = new SphereGeometry(0.045, 10, 6);
  for (const s of [-1, 1]) {
    if (asleep)
      k.mesh(closed, dark, s * 0.1, 0.01, 0.262, head).rotation.z = Math.PI;
    else {
      k.mesh(eye, dark, s * 0.1, 0, 0.258, head).scale.set(0.8, 1.25, 0.6);
      k.sphere(0.011, lit("#ffffff"), s * 0.1 + 0.012, 0.022, 0.278, head);
    }
    k.mesh(
      blush,
      lit(mix(look.skin, "#e8857a", 0.35)),
      s * 0.17,
      -0.07,
      0.232,
      head,
    ).scale.set(1.2, 0.6, 0.4);
  }
  k.mesh(
    new TorusGeometry(0.04, 0.009, 4, 10, Math.PI),
    lit("#8a4a3c"),
    0,
    -0.085,
    0.268,
    head,
  ).rotation.z = Math.PI;
  // Hair: 0 short, 1 long, 2 cap, 3 bun, 4 shaved (spatial/look.ts).
  const cap = k.mesh(
    new SphereGeometry(
      HEAD + 0.012,
      24,
      12,
      0,
      Math.PI * 2,
      0,
      Math.PI * (look.style === 4 ? 0.32 : 0.52),
    ),
    hair,
    0,
    0.025,
    -0.02,
    head,
  );
  cap.rotation.x = -0.3;
  if (look.style === 1)
    k.mesh(
      new SphereGeometry(HEAD - 0.01, 20, 12),
      hair,
      0,
      -0.08,
      -0.1,
      head,
    ).scale.set(1.05, 1.05, 0.75);
  if (look.style === 3) k.sphere(0.1, hair, 0, 0.26, -0.13, head);
  if (look.style === 2) {
    k.mesh(
      new SphereGeometry(HEAD + 0.02, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.42),
      lit(shade(look.shirt, 0.9)),
      0,
      0.05,
      -0.01,
      head,
    );
    k.box(
      0.3,
      0.03,
      0.2,
      lit(shade(look.shirt, 0.8)),
      0,
      0.12,
      0.27,
      head,
    ).rotation.x = 0.15;
  }
  if (captain) {
    const navy = lit("#1f2d48");
    k.cyl(0.28, 0.29, 0.12, 16, navy, 0, 0.23, 0, head);
    k.box(0.34, 0.03, 0.18, navy, 0, 0.18, 0.25, head);
    k.sphere(0.035, lit("#d9b24a"), 0, 0.25, 0.28, head);
  }
}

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
  const g = k.grp(at.x, at.y, at.z, at.parent, at.ry ?? 0);
  const body = k.grp(0, 0, 0, g);
  const skin = lit(look.skin);
  const shirtHex = islesBeanSoft(look.shirt);
  const shirt = lit(shirtHex);
  const shirtD = lit(shade(shirtHex, 0.8));
  const pants = lit(islesBeanSoft(look.pants));
  const shoe = lit(shade(look.pants, 0.55));
  const dark = lit(DARK);
  const white = lit("#f6f1e8");
  const outfit = look.outfit ?? "shirt";
  const acc = look.accessory ?? "none";
  const seated = pose === "sit" || pose === "read" || pose === "type";
  const hip = seated ? 0.44 : 0.3;
  // Legs: short round stubs on pebble feet; seated, a lap forward.
  const leg = new CapsuleGeometry(0.085, 0.12, 4, 10);
  const foot = new SphereGeometry(0.095, 12, 8);
  for (const s of [-1, 1]) {
    if (seated) {
      k.mesh(leg, pants, s * 0.11, hip + 0.02, 0.14, body).rotation.x =
        Math.PI / 2;
      k.mesh(foot, shoe, s * 0.11, hip - 0.1, 0.3, body).scale.set(
        1,
        0.65,
        1.2,
      );
    } else {
      k.mesh(leg, pants, s * 0.1, hip - 0.14, 0, body);
      k.mesh(foot, shoe, s * 0.1, 0.055, 0.04, body).scale.set(1, 0.6, 1.35);
    }
  }
  // Body: one soft bean, its bottom in trousers, its top in its shirt.
  k.mesh(
    new SphereGeometry(0.25, 20, 14),
    pants,
    0,
    hip + 0.1,
    0,
    body,
  ).scale.set(1, 0.8, 0.9);
  k.mesh(
    new CapsuleGeometry(0.245, 0.16, 6, 20),
    shirt,
    0,
    hip + 0.34,
    0,
    body,
  ).scale.z = 0.9;
  const front = 0.215;
  if (outfit === "shirt") {
    k.mesh(
      new TorusGeometry(0.12, 0.03, 6, 14),
      white,
      0,
      hip + 0.63,
      0.02,
      body,
    ).rotation.x = Math.PI / 2;
    k.box(0.08, 0.08, 0.02, shirtD, 0.1, hip + 0.42, front, body);
  }
  if (outfit === "hoodie") {
    k.mesh(
      new TorusGeometry(0.15, 0.07, 8, 14),
      shirt,
      0,
      hip + 0.66,
      -0.06,
      body,
    ).rotation.x = Math.PI / 2.4;
    for (const s of [-1, 1])
      k.cyl(0.009, 0.009, 0.16, 4, white, s * 0.05, hip + 0.5, front, body);
    k.box(0.24, 0.1, 0.03, shirtD, 0, hip + 0.24, front, body);
  }
  if (outfit === "coat") {
    k.mesh(
      new CylinderGeometry(0.24, 0.29, 0.42, 16),
      shirt,
      0,
      hip + 0.05,
      0,
      body,
    ).scale.z = 0.85;
    for (let i = 0; i < 3; i++)
      k.sphere(0.02, dark, 0.03, hip + 0.5 - i * 0.13, front + 0.01, body);
  }
  if (outfit === "dress")
    k.mesh(
      new CylinderGeometry(0.22, 0.34, 0.4, 16),
      shirt,
      0,
      hip + 0.02,
      0,
      body,
    ).scale.z = 0.85;
  if (outfit === "captain") {
    const gold = lit("#d9b24a");
    for (let i = 0; i < 3; i++)
      for (const s of [-1, 1])
        k.sphere(0.02, gold, s * 0.08, hip + 0.52 - i * 0.12, front, body);
    for (const s of [-1, 1])
      k.box(0.13, 0.03, 0.15, gold, s * 0.22, hip + 0.6, 0, body);
  }
  // Nub arms with round hands.
  const arm = new CapsuleGeometry(0.07, 0.16, 4, 10);
  const hand = new SphereGeometry(0.065, 10, 8);
  for (const s of [-1, 1]) {
    const shoulder = k.grp(s * 0.25, hip + 0.52, 0, body);
    k.mesh(arm, shirt, 0, -0.14, 0, shoulder);
    k.mesh(hand, skin, 0, -0.27, 0, shoulder);
    shoulder.rotation.z = s * 0.22;
    if (seated || pose === "letter")
      shoulder.rotation.x = pose === "type" ? -1.15 : -1.0;
    if (pose === "letter" || pose === "read") shoulder.rotation.z = -s * 0.35;
  }
  // Head.
  const head = k.grp(0, hip + 0.84, 0, body);
  islesBeanHead(k, look, head, { captain: outfit === "captain" });
  // Accessories.
  if (acc === "glasses")
    for (const s of [-1, 1])
      k.mesh(
        new TorusGeometry(0.06, 0.011, 6, 14),
        dark,
        s * 0.1,
        0.005,
        0.275,
        head,
      );
  if (acc === "headset") {
    k.mesh(
      new TorusGeometry(HEAD + 0.02, 0.02, 6, 18, Math.PI),
      dark,
      0,
      0.02,
      0,
      head,
    );
    for (const s of [-1, 1])
      k.cyl(0.07, 0.07, 0.05, 12, dark, s * 0.29, -0.01, 0, head).rotation.z =
        Math.PI / 2;
    k.box(0.018, 0.018, 0.18, dark, -0.26, -0.1, 0.13, head);
  }
  if (acc === "scarf")
    k.mesh(
      new TorusGeometry(0.15, 0.06, 8, 14),
      lit("#c8573f"),
      0,
      hip + 0.64,
      0,
      body,
    ).rotation.x = Math.PI / 2;
  if (acc === "badge")
    k.box(0.08, 0.1, 0.02, white, -0.11, hip + 0.44, front + 0.005, body);
  if (acc === "pencil")
    k.cyl(
      0.013,
      0.013,
      0.22,
      6,
      lit("#e3b23c"),
      0.27,
      0.08,
      0.02,
      head,
    ).rotation.x = Math.PI / 2.2;
  // Props.
  if (pose === "read") {
    const book = k.grp(0, hip + 0.42, 0.36, body);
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
    const letter = k.grp(0, hip + 0.5, 0.36, body);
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
