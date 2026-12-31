import {
  AdditiveBlending,
  type Camera,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from "three";
import { shownAt } from "../spatial/play/shownAt";
import { AGENT_MARK_COLORS } from "../spatial/stateColors";
import { ISLES_FOV } from "./islesCamera";
import { ISLES_FLOOR } from "./islesPlaces";
import type { IslesRoomLight } from "./islesRoofSigns";

/** The beam over the roof, in metres. */
const BEAM = { height: 2.6, top: 0.95, foot: 0.4 };
/** The lamp's size on screen, in CSS pixels, however far the room is. */
const LAMP_PX = 30;
/** How far above the roof the lamp hangs, in metres, and over an open room. */
const LAMP_UP = 1.1;
const OPEN_UP = -0.35;
/** And over the floor of a town without roofs. */
const LOW_UP = 0.5;

/**
 * Where a room's lamp hangs: over its roof, or while that is off close up
 * (`open`) at its back wall, clear of the desks; with every roof off
 * (`none`), at that wall's end, clear of the room's name.
 */
export const islesLampAt = (
  {
    x,
    y,
    z,
    back,
    end,
    lifts,
  }: Pick<IslesRoomLight, "x" | "y" | "z" | "back" | "end" | "lifts">,
  open: boolean,
  none = false,
) =>
  none
    ? { x: end, y: ISLES_FLOOR + LOW_UP, z: back }
    : open && lifts
      ? { x, y: y + OPEN_UP, z: back }
      : { x, y: y + LAMP_UP, z };

const GLYPH = { blocked: "!", ask: "?" } as const;
type Mark = IslesRoomLight["mark"];

function lampTexture(mark: Mark) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 96;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.beginPath();
  context.arc(48, 48, 40, 0, Math.PI * 2);
  context.fillStyle = AGENT_MARK_COLORS[mark];
  context.fill();
  context.lineWidth = 7;
  context.strokeStyle = "#fffdf4";
  context.stroke();
  context.fillStyle = mark === "blocked" ? "#1d2430" : "#ffffff";
  context.font = "900 60px system-ui, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(GLYPH[mark], 48, 52);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** A beam that fades out upward: white, coloured by its instance. */
function beamGeometry() {
  const beam = new CylinderGeometry(
    BEAM.top,
    BEAM.foot,
    BEAM.height,
    20,
    1,
    true,
  );
  beam.translate(0, BEAM.height / 2, 0);
  const at = beam.getAttribute("position");
  const fade = new Float32Array(at.count * 3);
  for (let n = 0; n < at.count; n++)
    fade.fill(at.getY(n) > BEAM.height / 2 ? 0 : 1, n * 3, n * 3 + 3);
  beam.setAttribute("color", new Float32BufferAttribute(fade, 3));
  return beam;
}

/**
 * The lights over the rooms where an agent needs you: a soft beam from the
 * roof and a lamp with the mark's sign, as large on screen from afar as
 * near, so it is found from any distance. Three draws at most, still.
 */
export class IslesRoomLightMeshes {
  readonly group = new Group();
  private lights: readonly IslesRoomLight[] = [];
  private beams: InstancedMesh | null = null;
  private readonly lamps = new Map<Mark, InstancedMesh>();
  private readonly beam = beamGeometry();
  private readonly plane = new PlaneGeometry(1, 1);
  private readonly beamMaterial = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.55,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
  });
  private readonly lampMaterials = new Map<Mark, MeshBasicMaterial>();
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly turn = new Quaternion();
  private readonly size = new Vector3();

  constructor() {
    this.group.name = "isles-room-lights";
  }

  set(lights: readonly IslesRoomLight[]) {
    this.lights = lights;
    this.clear();
    if (!lights.length) return;
    this.beams = new InstancedMesh(this.beam, this.beamMaterial, lights.length);
    this.beams.name = "isles-room-beams";
    this.beams.frustumCulled = false;
    this.beams.renderOrder = 2;
    lights.forEach((light, n) => {
      const at = shownAt(light);
      this.beams!.setMatrixAt(
        n,
        this.matrix.makeTranslation(at.x, light.y, at.z),
      );
      this.beams!.setColorAt(n, new Color(AGENT_MARK_COLORS[light.mark]));
    });
    this.group.add(this.beams);
    for (const mark of ["blocked", "ask"] as const) {
      const count = lights.filter((light) => light.mark === mark).length;
      if (!count) continue;
      const lamp = new InstancedMesh(
        this.plane,
        this.lampMaterial(mark),
        count,
      );
      lamp.name = `isles-room-lamps:${mark}`;
      lamp.frustumCulled = false;
      lamp.renderOrder = 4;
      this.lamps.set(mark, lamp);
      this.group.add(lamp);
    }
  }

  /** Turns the lamps to the camera, at their size on a stage `height` tall; `open`: the roofs near it are off, `none`: every one is. */
  frame(camera: Camera, height: number, open: boolean, none = false) {
    if (this.beams) this.beams.visible = !open;
    const metres =
      (2 * Math.tan((ISLES_FOV * Math.PI) / 360) * LAMP_PX) / (height || 1);
    this.turn.setFromRotationMatrix(camera.matrixWorld);
    for (const [mark, lamp] of this.lamps) {
      let n = 0;
      for (const light of this.lights) {
        if (light.mark !== mark) continue;
        const at = shownAt(islesLampAt(light, open, none));
        this.position.set(at.x, at.y, at.z);
        const size = metres * camera.position.distanceTo(this.position);
        this.matrix.compose(
          this.position,
          this.turn,
          this.size.setScalar(size),
        );
        lamp.setMatrixAt(n++, this.matrix);
      }
      lamp.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    this.clear();
    this.beam.dispose();
    this.plane.dispose();
    this.beamMaterial.dispose();
    for (const material of this.lampMaterials.values()) {
      material.map?.dispose();
      material.dispose();
    }
  }

  private lampMaterial(mark: Mark) {
    let material = this.lampMaterials.get(mark);
    if (!material) {
      material = new MeshBasicMaterial({
        map: lampTexture(mark),
        transparent: true,
        // Seen over whatever stands before the room: it calls you there.
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      this.lampMaterials.set(mark, material);
    }
    return material;
  }

  private clear() {
    for (const mesh of [this.beams, ...this.lamps.values()])
      if (mesh) {
        this.group.remove(mesh);
        mesh.dispose();
      }
    this.beams = null;
    this.lamps.clear();
  }
}
