import {
  BoxGeometry,
  CanvasTexture,
  Color,
  type Camera,
  DynamicDrawUsage,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NearestFilter,
  OctahedronGeometry,
  Quaternion,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";
import {
  type ArchipelagoLayout,
  type IslandLayout,
  ISLES_TOWN_HALL,
} from "../spatial/islands";
import type { TownLook } from "../spatial/look";
import { AGENT_MARK_COLORS, TOWN_STATE_COLORS } from "../spatial/stateColors";
import {
  createTownFrameCache,
  townCloseupFrame,
  townCloseupKey,
  type TownCloseupPose,
} from "../town/townCloseup";
import type {
  IslesAgent,
  IslesMark,
  IslesPlotLook,
  IslesWindow,
} from "./islesModel";
import { ISLES_PALETTE } from "./islesPalette";
import {
  deskSpot,
  ISLES_GROUND,
  type IslesBeach,
  type IslesSpot,
  loungeSpot,
  queueSpot,
} from "./islesPlaces";

/**
 * The World view's agents and desk lights (world-view design D3, D8):
 * low-detail figures in each agent's look, instanced so every figure on
 * every island draws in a few calls (legs, body, head, hair, marks), and
 * every desk's screen and window in one more. A figure whose on-screen
 * height reaches 48 px becomes its close-up character, Town's close-up art
 * from the same look (town/townCloseup.ts, the avatar art every view
 * shares), and turns back below 40 px. Close-ups are bounded: the nearest
 * ISLES_CLOSEUPS figures only, their textures in a bounded cache.
 */

/** The switch to a close-up, and back (D8). */
const CLOSEUP_IN_PX = 48;
const CLOSEUP_OUT_PX = 40;
/** Close-up characters on screen at once. */
const ISLES_CLOSEUPS = 48;
/** Close-up textures kept. */
const CLOSEUP_TEXTURES = 96;

/** A standing figure's height, in metres. */
const FIGURE_HEIGHT = 0.9;
const SEATED_HEIGHT = 0.68;

export type PlacedFigure = {
  agent: IslesAgent;
  spot: IslesSpot;
  seated: boolean;
  /**
   * Inside a tower's storey: seen only through its lit window, so it never
   * becomes a close-up until tower floors draw apart.
   */
  enclosed: boolean;
};

const MARK_COLOURS: Record<Exclude<IslesMark, null>, string> = {
  ...AGENT_MARK_COLORS,
  unknown: TOWN_STATE_COLORS.unknown,
  quiet: TOWN_STATE_COLORS.working,
};

/**
 * The head of the Town hall's steps, on its portico's floor (islesCivicArt.ts
 * `townHall`, half scale), where the Town master stands, from the home
 * island's middle.
 */
const ISLES_HALL_STEP: IslesSpot = {
  x: ISLES_TOWN_HALL.x,
  y: ISLES_GROUND + 0.35,
  // In front of its columns (1.75 m out), at the porch's edge (2 m).
  z: ISLES_TOWN_HALL.z - 0.15 + 1.95,
  face: Math.PI / 2,
};

/** Where each agent is, in world metres, from its place (pure). */
export function placeFigures(
  agents: readonly IslesAgent[],
  islands: ReadonlyMap<string, IslandLayout>,
  beaches: ReadonlyMap<string, IslesBeach>,
  plots: ReadonlyMap<string, IslesPlotLook>,
): PlacedFigure[] {
  const placed: PlacedFigure[] = [];
  for (const agent of agents) {
    const island = islands.get(agent.island);
    if (!island) continue;
    const beach = beaches.get(island.key);
    let spot: IslesSpot;
    let seated = true;
    let enclosed = false;
    if (agent.place.kind === "hall") {
      // The Town master on the Town hall's top step, facing the plaza.
      const home = [...islands.values()].find((one) => one.home);
      if (!home) continue;
      placed.push({
        agent,
        spot: {
          ...ISLES_HALL_STEP,
          x: home.x + ISLES_HALL_STEP.x,
          z: home.z + ISLES_HALL_STEP.z,
        },
        seated: false,
        enclosed: false,
      });
      continue;
    }
    if (agent.place.kind === "queue") {
      if (!beach) continue;
      spot = queueSpot(beach, agent.place.slot);
      seated = false;
    } else if (agent.place.kind === "lounge") {
      if (!beach) continue;
      spot = loungeSpot(beach, agent.place.spot);
    } else {
      const plot = island.plots.find(({ key }) => key === agent.plot);
      if (!plot) continue;
      const desks = plots.get(plot.key)?.windows.length ?? 1;
      enclosed = plot.kind === "tower";
      spot = deskSpot(plot, agent.desk, desks).seat;
      // A second agent at a desk sits beside the first.
      spot = { ...spot, x: spot.x + agent.seat * 0.28 };
    }
    placed.push({
      agent,
      spot: { ...spot, x: spot.x + island.x, z: spot.z + island.z },
      seated,
      enclosed,
    });
  }
  return placed;
}

/** The mark over a figure: its own, or its desk cue. */
function figureMark(agent: IslesAgent): string | null {
  if (agent.mark) return MARK_COLOURS[agent.mark];
  if (agent.place.kind === "desk" && agent.place.cue === "idle")
    return TOWN_STATE_COLORS.idle;
  return null;
}

function closeupPose(figure: PlacedFigure): TownCloseupPose {
  if (!figure.seated) return "stand";
  if (figure.agent.mark === "fuel") return "slump";
  if (figure.agent.mark === "unknown") return "scratch";
  return "sit";
}

const GREY = new Color(ISLES_PALETTE.stale);
const WINDOW_COLOURS: Record<Exclude<IslesWindow, null>, string> = {
  ...AGENT_MARK_COLORS,
  working: TOWN_STATE_COLORS.working,
};

type Part = {
  mesh: InstancedMesh;
  /** Its size, and its lift above the feet, standing and seated. */
  size: [number, number, number];
  stand: number;
  sit: number;
  colour: (look: TownLook) => string;
};

export class IslesActors {
  readonly group = new Group();
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly octahedron = new OctahedronGeometry(0.5, 0);
  private readonly figureMaterial = new MeshStandardMaterial({
    roughness: 0.85,
    metalness: 0,
  });
  private readonly glowMaterial = new MeshBasicMaterial({ toneMapped: false });
  private parts: Part[] = [];
  private marks: InstancedMesh;
  private lights: InstancedMesh;
  private lastLights: readonly IslesDeskLight[] = [];
  /** The houses are open close up: their window panes are down. */
  private housesOpen = false;
  private figures: PlacedFigure[] = [];
  private readonly closeups = new Map<string, Sprite>();
  private readonly near = new Set<string>();
  private readonly textures = createTownFrameCache<SpriteMaterial>({
    limit: CLOSEUP_TEXTURES,
    evict: (material) => {
      material.map?.dispose();
      material.dispose();
    },
  });
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly euler = new Euler();
  private readonly colour = new Color();

  constructor() {
    const parts: Omit<Part, "mesh">[] = [
      {
        size: [0.24, 0.36, 0.16],
        stand: 0.18,
        sit: 0.2,
        colour: (look) => look.pants,
      },
      {
        size: [0.32, 0.34, 0.2],
        stand: 0.53,
        sit: 0.38,
        colour: (look) => look.shirt,
      },
      {
        size: [0.24, 0.24, 0.24],
        stand: 0.82,
        sit: 0.67,
        colour: (look) => look.skin,
      },
      {
        size: [0.27, 0.08, 0.27],
        stand: 0.96,
        sit: 0.81,
        colour: (look) => look.hair,
      },
    ];
    this.parts = parts.map((part) => ({
      ...part,
      mesh: this.instanced(this.box, this.figureMaterial, 1),
    }));
    this.marks = this.instanced(this.octahedron, this.glowMaterial, 1);
    this.lights = this.instanced(this.box, this.glowMaterial, 1);
    this.group.name = "isles-actors";
  }

  private instanced(
    geometry: BoxGeometry | OctahedronGeometry,
    material: MeshStandardMaterial | MeshBasicMaterial,
    count: number,
  ) {
    const mesh = new InstancedMesh(geometry, material, Math.max(1, count));
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = material === this.figureMaterial;
    this.group.add(mesh);
    return mesh;
  }

  /** A mesh with room for `count` instances: grown by doubling. */
  private sized(mesh: InstancedMesh, count: number) {
    if (count <= mesh.instanceMatrix.count) return mesh;
    let capacity = mesh.instanceMatrix.count;
    while (capacity < count) capacity *= 2;
    const next = this.instanced(
      mesh.geometry as BoxGeometry,
      mesh.material as MeshStandardMaterial,
      capacity,
    );
    this.group.remove(mesh);
    mesh.dispose();
    return next;
  }

  /** Puts every figure in place; close-ups follow at the next frame. */
  setFigures(figures: PlacedFigure[]) {
    this.figures = figures;
    this.parts = this.parts.map((part) => ({
      ...part,
      mesh: this.sized(part.mesh, figures.length),
    }));
    this.marks = this.sized(this.marks, figures.length);
    this.writeFigures();
  }

  private writeFigures() {
    const count = this.figures.length;
    for (const part of this.parts) part.mesh.count = count;
    this.marks.count = count;
    this.figures.forEach((figure, index) => {
      const { spot, seated, agent } = figure;
      const hidden = this.closeups.has(agent.key);
      this.euler.set(0, Math.PI / 2 - spot.face, 0);
      this.rotation.setFromEuler(this.euler);
      for (const part of this.parts) {
        const [w, h, d] = part.size;
        const legs = part === this.parts[0];
        // Seated legs run forward, as a lap.
        if (hidden) this.scale.set(0, 0, 0);
        else if (seated && legs) this.scale.set(w, 0.12, 0.34);
        else this.scale.set(w, h, d);
        this.position.set(
          spot.x,
          spot.y + (seated ? part.sit : part.stand),
          spot.z,
        );
        if (seated && legs) {
          this.position.x += Math.cos(spot.face) * 0.1;
          this.position.z += Math.sin(spot.face) * 0.1;
        }
        this.matrix.compose(this.position, this.rotation, this.scale);
        part.mesh.setMatrixAt(index, this.matrix);
        this.colour.set(part.colour(agent.look));
        if (agent.grey) this.colour.lerp(GREY, 0.7);
        part.mesh.setColorAt(index, this.colour);
      }
      const mark = figureMark(agent);
      this.position.set(
        spot.x,
        spot.y + (seated ? SEATED_HEIGHT : FIGURE_HEIGHT) + 0.32,
        spot.z,
      );
      this.scale.setScalar(mark && !agent.grey ? 0.2 : 0);
      this.matrix.compose(this.position, this.rotation, this.scale);
      this.marks.setMatrixAt(index, this.matrix);
      this.colour.set(mark ?? TOWN_STATE_COLORS.idle);
      this.marks.setColorAt(index, this.colour);
    });
    for (const part of this.parts) {
      part.mesh.instanceMatrix.needsUpdate = true;
      if (part.mesh.instanceColor) part.mesh.instanceColor.needsUpdate = true;
    }
    this.marks.instanceMatrix.needsUpdate = true;
    if (this.marks.instanceColor) this.marks.instanceColor.needsUpdate = true;
  }

  /** Opens or closes the houses' window panes with their walls. */
  openHouses(open: boolean) {
    if (open === this.housesOpen) return;
    this.housesOpen = open;
    this.setLights(this.lastLights);
  }

  /**
   * Every desk's screen and window: a lit screen while its agent works, and
   * its window in its most urgent agent's mark colour, else dark glass.
   */
  setLights(lights: readonly IslesDeskLight[]) {
    this.lastLights = lights;
    this.lights = this.sized(this.lights, lights.length * 2);
    this.lights.count = lights.length * 2;
    this.rotation.identity();
    lights.forEach(({ window, seat, light, grey }, index) => {
      const lit = light && !grey ? WINDOW_COLOURS[light] : null;
      // The window pane, flat against its wall.
      this.euler.set(0, Math.PI / 2 - window.face, 0);
      this.rotation.setFromEuler(this.euler);
      this.position.set(window.x, window.y, window.z);
      // An open house's walls are down: its panes go with them (islesOpen.ts).
      if (this.housesOpen) this.scale.set(0, 0, 0);
      else this.scale.set(0.42, 0.4, 0.03);
      this.matrix.compose(this.position, this.rotation, this.scale);
      this.lights.setMatrixAt(index * 2, this.matrix);
      this.colour.set(lit ?? ISLES_PALETTE.glass);
      this.lights.setColorAt(index * 2, this.colour);
      // The screen on the desk, facing its seat.
      this.euler.set(0, Math.PI / 2 - seat.face, 0);
      this.rotation.setFromEuler(this.euler);
      this.position.set(seat.x, seat.y + 0.56, seat.z + 0.42);
      this.scale.set(0.32, 0.2, 0.03);
      this.matrix.compose(this.position, this.rotation, this.scale);
      this.lights.setMatrixAt(index * 2 + 1, this.matrix);
      this.colour.set(
        light === "working" && !grey
          ? WINDOW_COLOURS.working
          : ISLES_PALETTE.glass,
      );
      this.lights.setColorAt(index * 2 + 1, this.colour);
    });
    this.lights.instanceMatrix.needsUpdate = true;
    if (this.lights.instanceColor) this.lights.instanceColor.needsUpdate = true;
  }

  /**
   * Switches figures to close-ups and back for the camera (D8): at most
   * ISLES_CLOSEUPS, nearest first. Returns whether anything changed.
   */
  frame(camera: Camera, viewHeight: number, fov: number) {
    const perMetre = viewHeight / (2 * Math.tan((fov * Math.PI) / 360));
    const camPos = camera.position;
    const candidates: { figure: PlacedFigure; px: number; distance: number }[] =
      [];
    for (const figure of this.figures) {
      const { spot, seated } = figure;
      if (figure.enclosed) continue;
      const distance = camPos.distanceTo(
        this.position.set(spot.x, spot.y, spot.z),
      );
      const px =
        ((seated ? SEATED_HEIGHT : FIGURE_HEIGHT) * perMetre) /
        Math.max(0.01, distance);
      const was = this.near.has(figure.agent.key);
      if (px >= CLOSEUP_IN_PX || (was && px >= CLOSEUP_OUT_PX))
        candidates.push({ figure, px, distance });
    }
    candidates.sort((a, b) => a.distance - b.distance);
    const next = new Set(
      candidates.slice(0, ISLES_CLOSEUPS).map(({ figure }) => figure.agent.key),
    );
    let changed = next.size !== this.near.size;
    for (const key of next) if (!this.near.has(key)) changed = true;
    this.near.clear();
    for (const key of next) this.near.add(key);
    for (const [key, sprite] of this.closeups)
      if (!next.has(key)) {
        this.group.remove(sprite);
        this.closeups.delete(key);
      }
    for (const { figure } of candidates.slice(0, ISLES_CLOSEUPS)) {
      const material = this.closeupMaterial(figure);
      let sprite = this.closeups.get(figure.agent.key);
      if (!sprite) {
        sprite = new Sprite(material);
        sprite.center.set(0.5, 0.06);
        sprite.name = `isles-closeup:${figure.agent.key}`;
        this.closeups.set(figure.agent.key, sprite);
        this.group.add(sprite);
      } else sprite.material = material;
      const height = figure.seated ? 0.95 : 1.15;
      sprite.scale.set(height * (56 / 80), height, 1);
      sprite.position.set(figure.spot.x, figure.spot.y, figure.spot.z);
    }
    this.textures.tick();
    if (changed) this.writeFigures();
    return changed;
  }

  private closeupMaterial(figure: PlacedFigure) {
    const look = figure.agent.look;
    const pose = closeupPose(figure);
    const key = townCloseupKey(look, "down", 0, pose, false, { size: 2 });
    return this.textures.get(`${key}|${figure.agent.grey ? 1 : 0}`, () => {
      const texture = new CanvasTexture(
        townCloseupFrame(look, "down", 0, pose, false, { size: 2 }),
      );
      texture.colorSpace = SRGBColorSpace;
      texture.magFilter = NearestFilter;
      return new SpriteMaterial({
        map: texture,
        color: figure.agent.grey ? 0x9a9c9f : 0xffffff,
        transparent: true,
      });
    });
  }

  /** Close-up characters on screen now. */
  get closeupCount() {
    return this.closeups.size;
  }

  dispose() {
    for (const part of this.parts) part.mesh.dispose();
    this.marks.dispose();
    this.lights.dispose();
    this.box.dispose();
    this.octahedron.dispose();
    this.figureMaterial.dispose();
    this.glowMaterial.dispose();
    this.textures.clear();
    this.closeups.clear();
  }
}

/** A desk's lights: its window pane and its screen. */
type IslesDeskLight = {
  window: IslesSpot;
  seat: IslesSpot;
  light: IslesWindow;
  grey: boolean;
};

/** Every shown room's desks: its screen and its window, in world metres. */
export function islesDeskLights(
  layout: ArchipelagoLayout,
  plots: ReadonlyMap<string, IslesPlotLook>,
  roomsShown: (island: IslandLayout) => boolean,
) {
  const lights = [];
  for (const island of layout.islands) {
    if (!roomsShown(island)) continue;
    for (const plot of island.plots) {
      const look = plots.get(plot.key);
      if (!look) continue;
      const desks = look.windows.length;
      for (let desk = 0; desk < desks; desk++) {
        const spot = deskSpot(plot, desk, desks);
        lights.push({
          window: {
            ...spot.window,
            x: spot.window.x + island.x,
            z: spot.window.z + island.z,
          },
          seat: {
            ...spot.seat,
            x: spot.seat.x + island.x,
            z: spot.seat.z + island.z,
          },
          light: look.windows[desk]!,
          grey: look.grey || Boolean(look.greyDesks[desk]),
        });
      }
    }
  }
  return lights;
}
