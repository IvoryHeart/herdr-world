import type {
  ArchipelagoLayout,
  IslandLayout,
  IslandPlot,
} from "../spatial/islands";
import { shownAt } from "../spatial/play/shownAt";
import { contrast } from "../town/townCloseup";
import type { IslesPlotLook, IslesScene } from "./islesModel";
import { ISLES_PALETTE } from "./islesPalette";
import {
  HOUSE_HEIGHT,
  ISLES_FLOOR,
  islesRoomSize,
  TOWER_STOREY,
} from "./islesPlaces";

/**
 * What the World view paints on each room's roof, so an island reads from
 * afar without a floating label: the room's name in an ink that reads on
 * the room's colour, and a bar of how many of its desks wait for you and how
 * many are at work. A light stands over a room where an agent needs you.
 * Pure: islesRoofSignMeshes.ts draws them.
 */

/** A flat rectangle on a roof: its middle, its tilt towards the street and its turn. */
type IslesRoofFace = {
  x: number;
  y: number;
  z: number;
  /** From lying flat (0), how far it leans up towards its reader. */
  tilt: number;
  /** 0 reads from the street (+z), π from behind. */
  turn: number;
  w: number;
  h: number;
};

export type IslesRoofSign = {
  /** The room's plot key. */
  key: string;
  island: string;
  text: string;
  /** The ink its name is painted in, on the room's colour. */
  ink: "#ffffff" | "#1d2430";
  /** Drawn desks whose agent waits for you, those at work, and all of them. */
  waiting: number;
  busy: number;
  desks: number;
  /** From the street and from behind: the camera sees one of them. */
  faces: readonly [IslesRoofFace, IslesRoofFace];
};

/** The light over a room that needs you, from its agents' marks. */
export type IslesRoomLight = {
  key: string;
  island: string;
  /** `blocked`: an agent stopped on you; `ask`: one asked you a question. */
  mark: "blocked" | "ask";
  /** The agents that need you there, blocked first. */
  agents: string[];
  /** Where the light stands, in world metres, the room's back wall and that wall's right end. */
  x: number;
  y: number;
  z: number;
  back: number;
  end: number;
  /** Close up its roof lifts; an office's stays on. */
  lifts: boolean;
};

/** How far a sign lies off its tiles, in metres. */
const OFF = 0.02;
/** The house roof as islesHouses.ts builds it, in metres. */
const EAVES = 0.19;
const RISE_MOST = 0.85;
const TILE = 0.08;

/** An office's (islesOffice.ts): its eaves' reach and its rise. */
const OFFICE = { eaves: 0.15, rise: 0.75 };

/** A room's gable: its walls, its height, and each slope's length and pitch. */
function gable(plot: IslandPlot) {
  const office = plot.kind === "tower";
  const { w, d } = islesRoomSize(plot);
  const rise = office ? OFFICE.rise : Math.min(RISE_MOST, d * 0.3);
  const half = d / 2 + (office ? OFFICE.eaves : EAVES);
  return {
    w,
    walls: ISLES_FLOOR + (office ? TOWER_STOREY : HOUSE_HEIGHT),
    rise,
    half,
    slope: Math.hypot(half, rise),
    pitch: Math.atan2(rise, half),
  };
}

/** The top of a room's roof, in metres above the sea. @internal */
export function islesRoofTop(plot: IslandPlot) {
  const { walls, rise } = gable(plot);
  return walls + rise + 0.06;
}

/** Where a room's name lies on its roof, from the street and from behind. */
function roofFaces(
  island: IslandLayout,
  plot: IslandPlot,
): [IslesRoofFace, IslesRoofFace] {
  const x = island.x + plot.x;
  const z = island.z + plot.z;
  const { w, walls, rise, half, slope, pitch } = gable(plot);
  const off = TILE / 2 + OFF;
  const side = (sign: 1 | -1, dx: number, width: number): IslesRoofFace => ({
    x: x + dx,
    y: walls + rise / 2 + TILE / 4 + Math.cos(pitch) * off,
    z: z + sign * (half / 2 + Math.sin(pitch) * off),
    tilt: pitch,
    turn: sign === 1 ? 0 : Math.PI,
    w: width,
    h: slope * 0.86,
  });
  // An office's chimneys stand along its ridge.
  if (plot.kind === "tower") return [side(1, 0, w * 0.9), side(-1, 0, w * 0.9)];
  // A house's stands through the back slope, right of the door.
  return [side(1, 0, w * 0.96), side(-1, -w * 0.14, w * 0.66)];
}

/** The ink that reads on `colour`, by WCAG contrast. */
function inkOn(colour: string): IslesRoofSign["ink"] {
  return contrast(colour, "#ffffff") >= contrast(colour, "#1d2430")
    ? "#ffffff"
    : "#1d2430";
}

const DEFAULT_ROOF = `#${ISLES_PALETTE.roof.toString(16).padStart(6, "0")}`;

/** A room's desks by what their windows say: waiting for you, or at work. */
function tally(look: IslesPlotLook | undefined) {
  const lights = look?.units.filter((unit) => !unit.grey) ?? [];
  return {
    waiting: lights.filter(
      ({ light }) => light === "blocked" || light === "ask",
    ).length,
    busy: lights.filter(({ light }) => light === "working").length,
    desks: look?.units.length ?? 0,
  };
}

/** Every shown room's plot with its island. */
function* rooms(
  layout: ArchipelagoLayout,
  shown: (island: IslandLayout) => boolean,
) {
  for (const island of layout.islands)
    if (shown(island))
      for (const plot of island.plots)
        if (plot.kind !== "civic") yield { island, plot };
}

/** The names on the roofs of the islands shown. */
export function islesRoofSigns(input: {
  layout: ArchipelagoLayout;
  scene: Pick<IslesScene, "plots">;
  /** A room's label by its key, as every view shows it. */
  label(roomKey: string): string;
  shown(island: IslandLayout): boolean;
}): IslesRoofSign[] {
  return [...rooms(input.layout, input.shown)].map(({ island, plot }) => {
    const look = input.scene.plots.get(plot.key);
    return {
      key: plot.key,
      island: island.key,
      text: input.label(plot.key),
      ink: inkOn(look?.colour ?? DEFAULT_ROOF),
      ...tally(look),
      faces: roofFaces(island, plot),
    };
  });
}

/** A light over each room shown where an agent needs you, in layout order. */
export function islesRoomLights(input: {
  layout: ArchipelagoLayout;
  scene: Pick<IslesScene, "agents">;
  shown(island: IslandLayout): boolean;
}): IslesRoomLight[] {
  const needing = new Map<string, { blocked: string[]; ask: string[] }>();
  for (const agent of input.scene.agents) {
    if (agent.grey || (agent.mark !== "blocked" && agent.mark !== "ask"))
      continue;
    const room = needing.get(agent.plot) ?? { blocked: [], ask: [] };
    room[agent.mark].push(agent.key);
    needing.set(agent.plot, room);
  }
  const lights: IslesRoomLight[] = [];
  for (const { island, plot } of rooms(input.layout, input.shown)) {
    const room = needing.get(plot.key);
    if (!room) continue;
    lights.push({
      key: plot.key,
      island: island.key,
      mark: room.blocked.length ? "blocked" : "ask",
      agents: [...room.blocked, ...room.ask],
      x: island.x + plot.x,
      y: islesRoofTop(plot),
      z: island.z + plot.z,
      lifts: plot.kind === "house",
      back: island.z + plot.z - islesRoomSize(plot).d / 2,
      end: island.x + plot.x + islesRoomSize(plot).w / 2,
    });
  }
  return lights;
}

/** Where a camera reads the roofs from. */
export type IslesRoofReader = {
  z: number;
  /** Its turn, while it looks straight down; null at the usual angle. */
  down: number | null;
};

/**
 * Which of a sign's faces a camera reads: the side it stands on. Straight
 * down it stands over some rooms and past others, so there it is the side
 * that is at the foot of the screen, where a name reads upright.
 */
export function islesRoofSide(sign: IslesRoofSign, camera: IslesRoofReader) {
  if (camera.down !== null) return Math.cos(camera.down) >= 0 ? 0 : 1;
  const [front, back] = sign.faces;
  return camera.z >= (shownAt(front).z + shownAt(back).z) / 2 ? 0 : 1;
}

/**
 * `text` on at most two lines of `width`, broken at words, its end cut with
 * an ellipsis; `measure` gives a string's width.
 */
export function islesSignLines(
  text: string,
  width: number,
  measure: (text: string) => number,
): string[] {
  const cut = (line: string) => {
    if (measure(line) <= width) return line;
    const letters = [...line];
    while (letters.length > 1 && measure(`${letters.join("")}…`) > width)
      letters.pop();
    return `${letters.join("").trimEnd()}…`;
  };
  if (measure(text) <= width) return [text];
  // A room is often named like a folder or a branch: break after its joints too.
  const words = text.match(/[^\s/_-]+[\s/_-]*/g) ?? [text];
  let first = "";
  let n = 0;
  while (n < words.length && measure((first + words[n]!).trimEnd()) <= width)
    first += words[n++]!;
  if (!n) return [cut(text)];
  return [first.trimEnd(), cut(words.slice(n).join(""))];
}
