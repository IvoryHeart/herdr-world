import {
  type Camera,
  CanvasTexture,
  Euler,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from "three";
import { AGENT_MARKS, agentMarkKind } from "../agentMarks";
import { AGENT_MARK_COLORS, TOWN_STATE_COLORS } from "../spatial/stateColors";
import type { IslesAgent } from "./islesModel";
import type { IslesSpot } from "./islesPlaces";

/*
 * Each desk's screen close up (owner try 4): its agent's World status as
 * Town shows it, the shared mark's glyph and word in Town's colours, and
 * the task it is on when it has one; a desk with no agent shows its
 * terminal's prompt. Nothing here decides a status: the face only reads
 * the scene's agent (World's published status and mark) and its task.
 */

/** A desk's screen: Town's glyph and word in its colour, and its task. */
export type IslesScreenFace = {
  glyph: string;
  word: string;
  colour: string;
  task: string | null;
};

/** A drawn desk's key among the scene's screens: its room's plot and its unit (a terminal's desk). */
export const islesScreenKey = (plot: string, desk: number) => `${plot}#${desk}`;

/** A desk no agent sits at in an offline room: the shared offline mark. */
export const ISLES_OFFLINE_FACE: IslesScreenFace = {
  glyph: AGENT_MARKS.offline.glyph,
  word: AGENT_MARKS.offline.word,
  colour: TOWN_STATE_COLORS.idle,
  task: null,
};

/**
 * A desk whose tab holds no terminal (an empty tab, or one whose terminal
 * ended): it says so, and a press on it says why (owner try 5).
 */
export const ISLES_ENDED_FACE: IslesScreenFace = {
  glyph: "∅",
  word: "No terminal",
  colour: TOWN_STATE_COLORS.unknown,
  task: null,
};

/** A desk no agent sits at: its terminal's prompt, as Town's shell monitors show. */
export const ISLES_TERMINAL_FACE: IslesScreenFace = {
  glyph: ">_",
  word: "Terminal",
  colour: TOWN_STATE_COLORS.idle,
  task: null,
};

const KIND_COLOURS: Record<ReturnType<typeof agentMarkKind>, string> = {
  working: TOWN_STATE_COLORS.working,
  needs: AGENT_MARK_COLORS.blocked,
  asks: AGENT_MARK_COLORS.ask,
  done: AGENT_MARK_COLORS.done,
  reviewed: TOWN_STATE_COLORS.idle,
  idle: TOWN_STATE_COLORS.idle,
  "no-signal": TOWN_STATE_COLORS.unknown,
  offline: TOWN_STATE_COLORS.idle,
};

/**
 * @internal Exported for its test.
 * An agent's screen: the shared mark for its World status (agentMarks.ts:
 * an offline host, then an open question, then its status; a finished
 * agent you checked reads reviewed), or Town's fuel can while it is out of
 * fuel; with its task, when World has one for it.
 */
export function islesScreenFace(
  agent: Pick<IslesAgent, "status" | "mark" | "grey">,
  task: string | null | undefined,
): IslesScreenFace {
  if (agent.mark === "fuel" && !agent.grey)
    return {
      glyph: "⛽︎",
      word: "Out of fuel",
      colour: AGENT_MARK_COLORS.fuel,
      task: task || null,
    };
  const kind = agentMarkKind(agent.status, {
    offline: agent.grey,
    asking: agent.mark === "ask",
    reviewed: agent.status === "done" && agent.mark !== "done",
  });
  return {
    glyph: AGENT_MARKS[kind].glyph,
    word: AGENT_MARKS[kind].word,
    colour: KIND_COLOURS[kind],
    task: task || null,
  };
}

/**
 * Every agent's desk's screen, keyed by desk: the first seated at a desk
 * shows on its screen. `taskOf` gives an agent's task, as its bubble reads
 * it (islesWork).
 */
export function islesScreenFaces(
  agents: readonly IslesAgent[],
  taskOf: (key: string) => string | undefined,
): ReadonlyMap<string, IslesScreenFace> {
  const faces = new Map<string, IslesScreenFace>();
  for (const agent of [...agents].sort((a, b) => a.seat - b.seat)) {
    const key = islesScreenKey(agent.plot, agent.unit);
    if (!faces.has(key))
      faces.set(key, islesScreenFace(agent, taskOf(agent.key)));
  }
  return faces;
}

/** A shown desk's screen: where its seat is, and what its screen shows. */
export type IslesScreenDesk = {
  seat: IslesSpot;
  face: IslesScreenFace;
  /** Its monitor's share of a whole one's width (a tower tab's panes, port-66). */
  monitor?: number;
  /** How much smaller its desk is drawn, in a closed office of many rows. */
  size?: number;
};

/** Screens drawn at once, nearest first: an 8 × 8 atlas of faces. */
const COLUMNS = 8;
const ISLES_SCREENS = COLUMNS * COLUMNS;
const SLOT = { w: 128, h: 64 };
/** On the monitor's face, just before its lit plate (islesActors.ts), in metres. */
const AHEAD = 0.415;
const UP = 0.69;
const SIZE = { w: 0.56, h: 0.28 };
/**
 * Where a screen lies for a camera straight above: flat over its desk, clear
 * of the monitor's top, in metres before its seat and over the floor.
 */
export const ISLES_SCREEN_LAID = { ahead: 0.43, up: 0.88 };
/** A face lies this far over its lit plate. */
const OVER_PLATE = 0.015;
/**
 * A screen reads only this close, in metres: every desk of a room's
 * close-up, a phone's set back for its band too (port-54).
 */
const NEAR = 36;

/**
 * The close-up screens: one instanced plane per near desk, each drawing
 * its face's slot of one canvas atlas, so every screen costs one draw.
 */
export class IslesScreens {
  readonly mesh: InstancedMesh;
  private readonly canvas: HTMLCanvasElement | null;
  private readonly texture: CanvasTexture | null;
  private readonly slots: InstancedBufferAttribute;
  /** What each slot of the atlas shows now. */
  private readonly drawn: (string | null)[] = Array(ISLES_SCREENS).fill(null);
  private desks: readonly IslesScreenDesk[] = [];
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3(SIZE.w, SIZE.h, 1);
  private readonly euler = new Euler();

  constructor() {
    this.canvas =
      typeof document === "undefined" ? null : document.createElement("canvas");
    if (this.canvas) {
      this.canvas.width = SLOT.w * COLUMNS;
      this.canvas.height = SLOT.h * COLUMNS;
    }
    this.texture = this.canvas?.getContext("2d")
      ? new CanvasTexture(this.canvas)
      : null;
    if (this.texture) this.texture.colorSpace = SRGBColorSpace;
    const material = new MeshBasicMaterial({
      map: this.texture,
      toneMapped: false,
    });
    // Each instance reads its own slot of the atlas.
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute vec2 screenSlot;",
        )
        .replace(
          "#include <uv_vertex>",
          `#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = uv / ${COLUMNS.toFixed(1)} + screenSlot;\n#endif`,
        );
    };
    const plane = new PlaneGeometry(1, 1);
    this.slots = new InstancedBufferAttribute(
      new Float32Array(ISLES_SCREENS * 2),
      2,
    );
    plane.setAttribute("screenSlot", this.slots);
    this.mesh = new InstancedMesh(plane, material, ISLES_SCREENS);
    this.mesh.name = "isles-screens";
    this.mesh.count = 0;
    // Hidden while no screen shows: no draw, no shader, no texture at rest.
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
  }

  /** Every shown desk's screen, as the scene publishes them. */
  set(desks: readonly IslesScreenDesk[]) {
    this.desks = desks;
  }

  /**
   * The nearest desks' screens for the camera, while the buildings are
   * open close up; none otherwise. `laid`: flat, for a camera straight
   * above. Returns how many are drawn.
   */
  frame(camera: Camera, open: boolean, laid = false) {
    const at = camera.position;
    const near = open
      ? this.desks
          .map((desk) => ({
            desk,
            distance: at.distanceTo(
              this.position.set(desk.seat.x, desk.seat.y, desk.seat.z),
            ),
          }))
          .filter(({ distance }) => distance < NEAR)
          .sort((a, b) => a.distance - b.distance)
          .slice(0, ISLES_SCREENS)
      : [];
    near.forEach(({ desk }, index) => {
      const { seat, face, monitor = 1, size = 1 } = desk;
      this.draw(index, face);
      this.scale.set(SIZE.w * monitor * size, SIZE.h * size, 1);
      const ahead = { x: Math.cos(seat.face), z: Math.sin(seat.face) };
      const far = (laid ? ISLES_SCREEN_LAID.ahead : AHEAD) * size;
      const up = laid ? ISLES_SCREEN_LAID.up + OVER_PLATE : UP;
      this.position.set(
        seat.x + ahead.x * far,
        seat.y + up * size,
        seat.z + ahead.z * far,
      );
      // Facing its seat, and the street behind it; laid, the sky.
      this.euler.set(
        laid ? -Math.PI / 2 : 0,
        -Math.PI / 2 - seat.face,
        0,
        "YXZ",
      );
      this.rotation.setFromEuler(this.euler);
      this.matrix.compose(this.position, this.rotation, this.scale);
      this.mesh.setMatrixAt(index, this.matrix);
      const column = index % COLUMNS;
      const row = Math.floor(index / COLUMNS);
      this.slots.setXY(index, column / COLUMNS, 1 - (row + 1) / COLUMNS);
    });
    this.mesh.count = near.length;
    this.mesh.visible = near.length > 0;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.slots.needsUpdate = true;
    return near.length;
  }

  /** Paints a face into its slot, once for each change. */
  private draw(index: number, face: IslesScreenFace) {
    const key = JSON.stringify(face);
    if (this.drawn[index] === key) return;
    this.drawn[index] = key;
    const context = this.canvas?.getContext("2d");
    if (!context || !this.texture) return;
    const x = (index % COLUMNS) * SLOT.w;
    const y = Math.floor(index / COLUMNS) * SLOT.h;
    context.save();
    context.translate(x, y);
    context.clearRect(0, 0, SLOT.w, SLOT.h);
    // The state in its colour across the top, its glyph and word in dark
    // ink, so it reads from the street; the task under it, close up.
    context.fillStyle = "#11161f";
    context.fillRect(0, 0, SLOT.w, SLOT.h);
    context.fillStyle = face.colour;
    // The status fills the screen's top, over a seated agent's head, its
    // word as large as reads from a desktop close-up (port-54).
    context.fillRect(0, 0, SLOT.w, face.task ? 42 : SLOT.h);
    context.fillStyle = "#11161f";
    context.textBaseline = "middle";
    const middle = face.task ? 21 : SLOT.h / 2;
    context.font = "bold 26px system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText(face.glyph, 17, middle + 1);
    context.textAlign = "left";
    context.font = "bold 24px system-ui, sans-serif";
    context.fillText(face.word, 34, middle + 1, SLOT.w - 37);
    if (face.task) {
      context.fillStyle = "#e8ecf4";
      context.font = "bold 13px system-ui, sans-serif";
      lines(context, face.task, SLOT.w - 10, 1).forEach((line) =>
        context.fillText(line, 5, 53),
      );
    }
    context.restore();
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
    this.texture?.dispose();
    this.mesh.dispose();
  }
}

/** A task's words in at most `count` lines of `width`, the last cut with an ellipsis. */
function lines(
  context: CanvasRenderingContext2D,
  text: string,
  width: number,
  count: number,
) {
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (context.measureText(next).width <= width || !line) line = next;
    else {
      out.push(line);
      line = word;
    }
  }
  if (line) out.push(line);
  if (out.length <= count) return out;
  const kept = out.slice(0, count);
  let last = `${kept[count - 1]}…`;
  while (last.length > 1 && context.measureText(last).width > width)
    last = `${last.slice(0, -2)}…`;
  kept[count - 1] = last;
  return kept;
}
