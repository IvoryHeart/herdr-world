import {
  type Camera,
  CanvasTexture,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from "three";
import { shownAt } from "../spatial/play/shownAt";
import { AGENT_MARK_COLORS, TOWN_STATE_COLORS } from "../spatial/stateColors";
import {
  type IslesRoofSign,
  type IslesRoofReader,
  islesRoofSide,
  islesSignLines,
} from "./islesRoofSigns";

/** One sign's slot of a page, in pixels, and a page's slots. */
const SLOT = { w: 320, h: 128 };
const COLUMNS = 4;
const ROWS = 16;
const PER_PAGE = COLUMNS * ROWS;
/** The side of a sign that is not drawn. */
const NOT_DRAWN = 2;
const FONT = (size: number) => `800 ${size}px system-ui, sans-serif`;

/**
 * The names painted on the roofs: up to 64 rooms to a page, each page one
 * canvas and one draw. A sign is painted when what it says changes and is
 * laid again only when the camera passes to its roof's other side.
 */
class Page {
  readonly mesh: InstancedMesh;
  private readonly canvas = document.createElement("canvas");
  private readonly texture: CanvasTexture;
  private readonly painted: string[] = [];
  private signs: readonly IslesRoofSign[] = [];
  private sides: number[] = [];
  private hidden: ReadonlySet<string> = new Set();

  constructor() {
    this.canvas.width = SLOT.w * COLUMNS;
    this.canvas.height = SLOT.h * ROWS;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
    const material = new MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec2 signSlot;",
        )
        .replace(
          "#include <uv_vertex>",
          `#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = uv / vec2(${COLUMNS.toFixed(1)}, ${ROWS.toFixed(1)}) + signSlot;\n#endif`,
        );
    };
    material.customProgramCacheKey = () => "isles-roof-signs";
    const slots = new Float32Array(PER_PAGE * 2);
    for (let n = 0; n < PER_PAGE; n++) {
      slots[n * 2] = (n % COLUMNS) / COLUMNS;
      slots[n * 2 + 1] = 1 - (Math.floor(n / COLUMNS) + 1) / ROWS;
    }
    const plane = new PlaneGeometry(1, 1);
    plane.setAttribute("signSlot", new InstancedBufferAttribute(slots, 2));
    this.mesh = new InstancedMesh(plane, material, PER_PAGE);
    this.mesh.name = "isles-roof-signs";
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  set(signs: readonly IslesRoofSign[]) {
    this.signs = signs;
    this.sides = [];
    this.mesh.count = signs.length;
    signs.forEach((sign, slot) => this.paint(sign, slot));
  }

  /** Each sign is laid again at the next frame. */
  lay() {
    this.sides = [];
  }

  /** Signs whose roofs are not drawn whole now. */
  hide(keys: ReadonlySet<string>) {
    this.hidden = keys;
    this.sides = [];
  }

  face(camera: IslesRoofReader) {
    let changed = false;
    this.signs.forEach((sign, slot) => {
      const side = this.hidden.has(sign.key)
        ? NOT_DRAWN
        : islesRoofSide(sign, camera);
      if (this.sides[slot] === side) return;
      this.sides[slot] = side;
      this.mesh.setMatrixAt(
        slot,
        side === NOT_DRAWN ? NOWHERE : layOn(sign.faces[side]),
      );
      changed = true;
    });
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }

  private paint(sign: IslesRoofSign, slot: number) {
    const says = [sign.text, sign.ink, sign.waiting, sign.busy, sign.desks];
    const key = JSON.stringify(says);
    const context = this.canvas.getContext("2d");
    if (this.painted[slot] === key || !context) return;
    this.painted[slot] = key;
    context.save();
    context.translate(
      (slot % COLUMNS) * SLOT.w,
      Math.floor(slot / COLUMNS) * SLOT.h,
    );
    context.beginPath();
    context.rect(0, 0, SLOT.w, SLOT.h);
    context.clip();
    context.clearRect(0, 0, SLOT.w, SLOT.h);
    paintSign(context, sign);
    context.restore();
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
    this.texture.dispose();
    this.mesh.dispose();
  }
}

const matrix = new Matrix4();
const NOWHERE = new Matrix4().makeScale(0, 0, 0);
const position = new Vector3();
const rotation = new Quaternion();
const scale = new Vector3();
const euler = new Euler(0, 0, 0, "YXZ");

/** The matrix that lays a unit plane on a roof's face, its top uphill. */
function layOn(layout: IslesRoofSign["faces"][number]) {
  const face = shownAt(layout);
  position.set(face.x, face.y, face.z);
  rotation.setFromEuler(euler.set(face.tilt - Math.PI / 2, face.turn, 0));
  // Its slot's shape, as large as the face holds.
  const w = Math.min(face.w, (face.h * SLOT.w) / SLOT.h);
  return matrix.compose(
    position,
    rotation,
    scale.set(w, (w * SLOT.h) / SLOT.w, 1),
  );
}

/** A room's name, as large as it fits, over its bar. */
function paintSign(context: CanvasRenderingContext2D, sign: IslesRoofSign) {
  const room = SLOT.w - 20;
  const measure = (text: string) => context.measureText(text).width;
  let size = 60;
  context.font = FONT(size);
  while (size > 36 && measure(sign.text) > room)
    context.font = FONT((size -= 4));
  const lines = islesSignLines(sign.text, room, measure);
  const dark = sign.ink !== "#ffffff";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineJoin = "round";
  context.lineWidth = 6;
  // The tiles' joints would cut the letters: a soft edge of the other ink.
  context.strokeStyle = dark ? "rgba(255,255,255,.35)" : "rgba(20,26,36,.45)";
  context.fillStyle = sign.ink;
  lines.forEach((line, n) => {
    const y = lines.length === 1 ? 46 : 24 + n * 42;
    context.strokeText(line, SLOT.w / 2, y);
    context.fillText(line, SLOT.w / 2, y);
  });
  if (sign.desks) paintBar(context, sign);
}

/** The bar: who waits for you first, with its "!" and number, then who works. */
function paintBar(context: CanvasRenderingContext2D, sign: IslesRoofSign) {
  const bar = { x: 50, y: 98, w: SLOT.w - 100, h: 20 };
  context.beginPath();
  context.roundRect(bar.x - 3, bar.y - 3, bar.w + 6, bar.h + 6, 13);
  context.fillStyle = "rgba(20,26,36,.78)";
  context.fill();
  context.save();
  context.beginPath();
  context.roundRect(bar.x, bar.y, bar.w, bar.h, 10);
  context.clip();
  const each = bar.w / sign.desks;
  context.fillStyle = AGENT_MARK_COLORS.blocked;
  context.fillRect(bar.x, bar.y, each * sign.waiting, bar.h);
  context.fillStyle = TOWN_STATE_COLORS.working;
  context.fillRect(bar.x + each * sign.waiting, bar.y, each * sign.busy, bar.h);
  context.restore();
  if (!sign.waiting) return;
  context.font = FONT(24);
  context.textAlign = "left";
  context.lineWidth = 5;
  context.strokeStyle = "rgba(20,26,36,.9)";
  context.fillStyle = AGENT_MARK_COLORS.blocked;
  const count = `!${sign.waiting}`;
  context.strokeText(count, 6, bar.y + bar.h / 2 + 1);
  context.fillText(count, 6, bar.y + bar.h / 2 + 1);
}

export class IslesRoofSignMeshes {
  readonly group = new Group();
  private readonly pages: Page[] = [];
  private hidden: ReadonlySet<string> = new Set();

  constructor() {
    this.group.name = "isles-roof-signs";
  }

  set(signs: readonly IslesRoofSign[]) {
    if (typeof document === "undefined") return;
    const pages = Math.ceil(signs.length / PER_PAGE);
    while (this.pages.length < pages) {
      const page = new Page();
      page.hide(this.hidden);
      this.pages.push(page);
      this.group.add(page.mesh);
    }
    for (const page of this.pages.splice(pages)) {
      this.group.remove(page.mesh);
      page.dispose();
    }
    this.pages.forEach((page, n) =>
      page.set(signs.slice(n * PER_PAGE, (n + 1) * PER_PAGE)),
    );
  }

  /** The roofs may have moved: lays every sign again. */
  lay() {
    for (const page of this.pages) page.lay();
  }

  /** Draws no name on these rooms' roofs. */
  hide(keys: ReadonlySet<string>) {
    const same =
      keys.size === this.hidden.size &&
      [...keys].every((key) => this.hidden.has(key));
    if (same) return;
    this.hidden = keys;
    for (const page of this.pages) page.hide(keys);
  }

  /** Turns each sign to the camera's side; `roofs`: while the roofs are on; `down`: its turn, looking straight down. */
  frame(camera: Camera, roofs: boolean, down: number | null) {
    this.group.visible = roofs;
    const reader = { z: camera.position.z, down };
    if (roofs) for (const page of this.pages) page.face(reader);
  }

  dispose() {
    for (const page of this.pages) page.dispose();
    this.pages.length = 0;
  }
}
