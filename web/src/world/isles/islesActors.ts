import {
  BoxGeometry,
  type BufferGeometry,
  type Camera,
  Color,
  Euler,
  Group,
  type InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";
import {
  ISLES_ENDED_FACE,
  ISLES_OFFLINE_FACE,
  ISLES_SCREEN_LAID,
  ISLES_TERMINAL_FACE,
  type IslesScreenFace,
  IslesScreens,
  islesScreenKey,
} from "./islesScreens";
import { type ArchipelagoLayout, type IslandLayout } from "../spatial/islands";
import { shownAt } from "../spatial/play/shownAt";
import { AGENT_MARK_COLORS, TOWN_STATE_COLORS } from "../spatial/stateColors";
import { createTownFrameCache } from "../town/townCloseup";
import { type IslesFigurePose, islesFigure } from "./islesFigure";
import { IslesKit, type IslesKitParts } from "./islesKit";
import {
  ISLES_BEAN_HEIGHT,
  IslesBeans,
  islesBeanWaddle,
  islesInstanced,
} from "./islesBean";
import type {
  IslesAgent,
  IslesMark,
  IslesPlotLook,
  IslesScene,
  IslesWindow,
} from "./islesModel";
import { ISLES_PALETTE } from "./islesPalette";
import { type IslesWalk, islesWalkLength, islesWalkPose } from "./islesWalk";
import { clock } from "../../clock";
import { islesLoungeSeat } from "./islesLounge";
import { merge } from "./islesParts";
import {
  deskSpot,
  type IslesBeach,
  ISLES_DESK_HALF,
  type IslesSpot,
  queueSpot,
} from "./islesPlaces";

/**
 * The World view's agents and desk lights (world-view design D3, D8): each
 * agent a bean (islesBean.ts, owner try 6, item 12) in its look's colours,
 * instanced so every figure on every island draws in a few calls, with a
 * lantern over its head in its mark's colour, and every desk's screen and
 * window in one more. A figure whose on-screen height reaches 48 px
 * becomes the close-up bean (islesFigure.ts, as a place's figures are) in
 * its look, typing while it works, and turns back below 40 px. Close-ups
 * are bounded: the nearest ISLES_CLOSEUPS figures only, each look and pose
 * baked once into one mesh, in a bounded cache.
 */

/** The switch to a close-up, and back (D8). */
const CLOSEUP_IN_PX = 48;
const CLOSEUP_OUT_PX = 40;
/** Close-up characters on screen at once. */
const ISLES_CLOSEUPS = 48;
/** Close-up figures kept built. */
const CLOSEUP_SHAPES = 96;

/** The prototype's units at our half scale. */
const S = 0.5;
/** A bean's height, in metres. */
const FIGURE_HEIGHT = ISLES_BEAN_HEIGHT * S;
/** A seated figure sits on its chair (its top 0.3 up, islesHouses.ts). */
const SEAT_LIFT = 0.26 * S;
/**
 * The lantern over a bean's head: clear of its hair, as big as reads at
 * island zoom (port-72 judge: status readable at a glance).
 */
const LANTERN_Y = (ISLES_BEAN_HEIGHT + 0.3) * S;
const LANTERN_SIZE = 0.09;
/** The prototype's close-up at a desk: its scale, and its lean to the desk. */
const CLOSEUP_SCALE = 0.78 * S;
const CLOSEUP_TO_DESK = 0.12 * S;
/**
 * A desk's screen on its monitor's face (islesHouses.ts: the monitor 0.6
 * by 0.31 m, its middle 0.69 m over the floor and 0.465 m in front of the
 * seat), in metres: how far in front of the seat, how high, and its size
 * inside the monitor's rim.
 */
const SCREEN_AHEAD = 0.43;
const SCREEN_UP = 0.69;
const SCREEN_SIZE = { w: 0.57, h: 0.28 };

export type PlacedFigure = {
  agent: IslesAgent;
  spot: IslesSpot;
  seated: boolean;
  /**
   * Inside a tower's storey: seen only through its lit window while the
   * tower's front is on, so it becomes a close-up only once the front comes
   * off close up, with the houses' walls (islesOpen.ts).
   */
  enclosed: boolean;
  /**
   * At a desk it shares (a tab with several agents), the stretch of the desk
   * along x, in world metres, that is this agent's to press.
   */
  span?: { x0: number; x1: number };
  /** On its walk from the University (setWalks): never a close-up. */
  walking?: boolean;
  /** How far it has walked, in metres: its waddle. */
  stride?: number;
  /** How much smaller it is drawn, in a closed office of many rows (islesPlaces.ts `deskSpot`). */
  size?: number;
};

/** How far apart agents sharing a desk sit, in metres. */
const SEAT_GAP = 0.28;

const MARK_COLOURS: Record<Exclude<IslesMark, null>, string> = {
  ...AGENT_MARK_COLORS,
  unknown: TOWN_STATE_COLORS.unknown,
  quiet: TOWN_STATE_COLORS.working,
};

/** Where each agent is, in world metres, from its place (pure). */
export function placeFigures(
  agents: readonly IslesAgent[],
  islands: ReadonlyMap<string, IslandLayout>,
  beaches: ReadonlyMap<string, IslesBeach>,
  plots: ReadonlyMap<string, IslesPlotLook>,
): PlacedFigure[] {
  const placed: PlacedFigure[] = [];
  // The agents at each drawn desk (its terminal's), in roster order: more
  // than one sit side by side about its chair, each with its own stretch
  // of the desk to press.
  const deskOf = (agent: IslesAgent) => `${agent.plot}\n${agent.unit}`;
  const sharing = new Map<string, number>();
  for (const agent of agents)
    if (agent.place.kind === "desk")
      sharing.set(deskOf(agent), (sharing.get(deskOf(agent)) ?? 0) + 1);
  const sat = new Map<string, number>();
  for (const agent of agents) {
    const island = islands.get(agent.island);
    if (!island) continue;
    const beach = beaches.get(island.key);
    let spot: IslesSpot;
    let seated = true;
    let enclosed = false;
    let mine: number | null = null;
    let size: number | undefined;
    if (agent.place.kind === "queue") {
      if (!beach) continue;
      spot = queueSpot(beach, agent.place.slot);
      seated = false;
    } else if (agent.place.kind === "lounge") {
      // In the island's centre (owner try 6, item 1).
      const lounge = islesLoungeSeat(island, agent.place.spot);
      spot = lounge.spot;
      seated = lounge.seated;
    } else {
      const plot = island.plots.find(({ key }) => key === agent.plot);
      if (!plot) continue;
      const units = plots.get(plot.key)?.units;
      enclosed = plot.kind === "tower";
      const at = deskSpot(
        plot,
        agent.unit,
        units ? units.map((unit) => unit.desk) : 1,
      );
      spot = at.seat;
      // A tower tab's pane: its own stretch of the desk it shares, its
      // monitor's (port-66).
      size = at.size;
      if (at.desk) mine = at.desk.share / 2;
      const count = sharing.get(deskOf(agent)) ?? 1;
      const seat = sat.get(deskOf(agent)) ?? 0;
      sat.set(deskOf(agent), seat + 1);
      if (count > 1) {
        const centre = spot.x + island.x;
        const edge = (k: number) =>
          k <= 0
            ? centre - ISLES_DESK_HALF
            : k >= count
              ? centre + ISLES_DESK_HALF
              : centre + (k - count / 2) * SEAT_GAP;
        placed.push({
          agent,
          spot: {
            ...spot,
            x: centre + (seat - (count - 1) / 2) * SEAT_GAP,
            z: spot.z + island.z,
          },
          seated,
          enclosed,
          ...(size ? { size } : {}),
          span: { x0: edge(seat), x1: edge(seat + 1) },
        });
        continue;
      }
    }
    const x = spot.x + island.x;
    placed.push({
      agent,
      spot: { ...spot, x, z: spot.z + island.z },
      seated,
      enclosed,
      ...(size ? { size } : {}),
      ...(mine !== null ? { span: { x0: x - mine, x1: x + mine } } : {}),
    });
  }
  return placed;
}

/** The mark over a figure: its own, or its desk cue. */
function figureMark(agent: IslesAgent): string | null {
  // A mark its pin carries (needs you, asks, fuel, done) has no lantern too:
  // one badge, at its desk (port-55).
  if (agent.mark && agent.mark !== "unknown" && agent.mark !== "quiet")
    return null;
  if (agent.mark) return MARK_COLOURS[agent.mark];
  if (agent.place.kind === "desk" && agent.place.cue === "idle")
    return TOWN_STATE_COLORS.idle;
  return null;
}

/** The prototype's close-up pose: typing while it works, else sitting or standing. */
function closeupPose(figure: PlacedFigure): IslesFigurePose {
  if (!figure.seated) return "stand";
  return figure.agent.status === "working" && !figure.agent.grey
    ? "type"
    : "sit";
}

const WINDOW_COLOURS: Record<Exclude<IslesWindow, null>, string> = {
  ...AGENT_MARK_COLORS,
  working: TOWN_STATE_COLORS.working,
};

/**
 * The prototype's head pose for a figure's state (`stepAgent`, held still):
 * a stale figure bows, a tired one droops, a working one looks down at its
 * work, one waiting on you or done looks up, the Town master surveys.
 *
 * @internal exported for islesActors.test.ts.
 */
export function islesHeadPose(agent: IslesAgent) {
  if (agent.grey) return 0.3;
  if (agent.mark === "fuel") return 0.55;
  if (agent.mark === "blocked" || agent.mark === "ask") return -0.12;
  if (agent.mark === "done") return -0.1;
  if (agent.status === "working") return 0.12;
  return 0;
}

export class IslesActors {
  readonly group = new Group();
  private readonly lantern = new SphereGeometry(0.5, 12, 8);
  private readonly glowMaterial = new MeshBasicMaterial({ toneMapped: false });
  private readonly box = new BoxGeometry(1, 1, 1);
  /** Every far figure, a bean (islesBean.ts). */
  private readonly beans = new IslesBeans("isles-figure");
  private marks: InstancedMesh;
  private lights: InstancedMesh;
  private lastLights: readonly IslesDeskLight[] = [];
  /** Each near desk's screen close up: its agent's status and task. */
  private readonly screens = new IslesScreens();
  /** The houses are open close up: their window panes are down. */
  private housesOpen = false;
  /** The screens lie flat, for a camera straight above. */
  private laid = false;
  /** The figures where they are drawn now (spatial/play/shownAt.ts). */
  private figures: PlacedFigure[] = [];
  /** The figures as placed, before any walk moves one (setFigures). */
  private placed: PlacedFigure[] = [];
  /** New agents on their way to their offices, by agent key (setWalks). */
  private walks = new Map<string, IslesWalk>();
  private readonly closeups = new Map<string, Mesh>();
  private readonly near = new Set<string>();
  private readonly shapes = createTownFrameCache<BufferGeometry>({
    limit: CLOSEUP_SHAPES,
    evict: (geometry) => geometry.dispose(),
  });
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly scale = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly euler = new Euler();
  private readonly colour = new Color();

  /**
   * @param closeupMaterial the islands' vertex-coloured material, which a
   * close-up figure's baked shape draws with, as a place's figures do.
   */
  constructor(private readonly closeupMaterial: Material) {
    this.group.add(this.beans.group);
    this.marks = this.instanced(this.lantern, 1, "isles-figure-lantern");
    this.lights = this.instanced(this.box, 1, "isles-desk-lights");
    this.group.name = "isles-actors";
    this.group.add(this.screens.mesh);
  }

  private instanced(geometry: BufferGeometry, count: number, name: string) {
    const mesh = islesInstanced(
      geometry,
      this.glowMaterial,
      count,
      name,
      false,
    );
    this.group.add(mesh);
    return mesh;
  }

  /** A mesh with room for `count` instances: grown by doubling. */
  private sized(mesh: InstancedMesh, count: number) {
    if (count <= mesh.instanceMatrix.count) return mesh;
    let capacity = mesh.instanceMatrix.count;
    while (capacity < count) capacity *= 2;
    const next = this.instanced(mesh.geometry, capacity, mesh.name);
    this.group.remove(mesh);
    // The shape stays: the next mesh draws it.
    mesh.dispose();
    return next;
  }

  /** The new agents walking from the University (owner try 5, item 7). */
  setWalks(walks: readonly IslesWalk[]) {
    this.walks = new Map(walks.map((walk) => [walk.key, walk]));
  }

  /**
   * Moves each walking figure along its way at `now`: before it sets off
   * it waits at the University's door, then walks, then sits at its desk
   * as placed. Returns whether one is still on its way (draw again);
   * `stats` gets how many walk now.
   */
  walk(now: number, stats?: { walkers: number }) {
    if (!this.walks.size) {
      if (stats) stats.walkers = 0;
      return false;
    }
    this.figures = this.walked(now);
    this.writeFigures();
    const going = [...this.walks.values()].some((walk) => now < walk.end);
    if (!going) this.walks.clear();
    if (stats) stats.walkers = this.walkers;
    return going;
  }

  /** The figures at `now`, a walking one where its walk has it. */
  private walked(now: number): PlacedFigure[] {
    return this.placed.map((figure) => {
      const walk = this.walks.get(figure.agent.key);
      if (!walk || now >= walk.end)
        return { ...figure, spot: shownAt(figure.spot) };
      const length = islesWalkLength(walk.path);
      const share = Math.max(0, now - walk.begin) / (walk.end - walk.begin);
      const at = islesWalkPose(walk.path, length * Math.min(1, share));
      return {
        ...figure,
        spot: shownAt({ ...figure.spot, ...at }),
        seated: false,
        enclosed: false,
        walking: true,
        size: 1,
        stride: length * Math.min(1, share),
      };
    });
  }

  /** Puts every figure in place; close-ups follow at the next frame. */
  setFigures(figures: PlacedFigure[]) {
    this.placed = figures;
    this.figures = this.walked(clock.monotonic());
    this.beans.size(figures.length);
    this.marks = this.sized(this.marks, figures.length);
    this.writeFigures();
  }

  private writeFigures() {
    this.marks.count = this.figures.length;
    this.figures.forEach((figure, index) => {
      const { spot, seated, agent, size = 1 } = figure;
      const hidden = this.closeups.has(agent.key);
      const lift = seated ? SEAT_LIFT * size : 0;
      // The figure's own frame: at its spot, turned to face, its units at
      // our scale (or nothing, behind its close-up); its head nodded about
      // its neck for its state, and waddling on its way.
      this.beans.set(index, {
        x: spot.x,
        y: spot.y + lift,
        z: spot.z,
        turn: Math.PI / 2 - spot.face,
        scale: hidden ? 0 : S * size,
        seated,
        nod: islesHeadPose(agent),
        roll: figure.walking ? islesBeanWaddle(figure.stride ?? 0) : 0,
        look: agent.look,
        grey: agent.grey,
      });
      // A lantern over its head, in its mark's colour.
      const mark = figureMark(agent);
      this.position.set(spot.x, spot.y + lift + LANTERN_Y * size, spot.z);
      this.scale.setScalar(mark && !agent.grey ? LANTERN_SIZE * 2 * size : 0);
      this.rotation.identity();
      this.matrix.compose(this.position, this.rotation, this.scale);
      this.marks.setMatrixAt(index, this.matrix);
      this.colour.set(mark ?? TOWN_STATE_COLORS.idle);
      this.marks.setColorAt(index, this.colour);
    });
    this.beans.show(this.figures.length);
    this.marks.instanceMatrix.needsUpdate = true;
    if (this.marks.instanceColor) this.marks.instanceColor.needsUpdate = true;
  }

  /**
   * Lays every desk's screen flat over its desk, its top to the north, so it
   * is read from straight above; or stands them up again.
   */
  layScreens(laid: boolean) {
    if (laid === this.laid) return;
    this.laid = laid;
    this.setLights(this.lastLights);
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
  setLights(desks: readonly IslesDeskLight[]) {
    this.lastLights = desks;
    const lights = desks.map((desk) => ({
      ...desk,
      window: shownAt(desk.window),
      seat: shownAt(desk.seat),
    }));
    // An offline desk's screen says so (port-54).
    this.screens.set(
      lights.flatMap(({ seat, face, monitor, size }) =>
        face
          ? [
              {
                seat,
                face,
                ...(monitor ? { monitor } : {}),
                ...(size ? { size } : {}),
              },
            ]
          : [],
      ),
    );
    this.lights = this.sized(this.lights, lights.length * 2);
    this.lights.count = lights.length * 2;
    this.rotation.identity();
    lights.forEach(
      ({ window, seat, light, grey, monitor = 1, size = 1 }, index) => {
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
        // The screen on the desk, facing its seat (and the street behind it).
        const { ahead, up, tilt } = this.laid
          ? { ...ISLES_SCREEN_LAID, tilt: Math.PI / 2 }
          : { ahead: SCREEN_AHEAD, up: SCREEN_UP, tilt: 0 };
        this.euler.set(tilt, Math.PI / 2 - seat.face, 0, "YXZ");
        this.rotation.setFromEuler(this.euler);
        this.euler.order = "XYZ";
        this.position.set(
          seat.x + Math.cos(seat.face) * ahead * size,
          seat.y + up * size,
          seat.z + Math.sin(seat.face) * ahead * size,
        );
        this.scale.set(
          SCREEN_SIZE.w * monitor * size,
          SCREEN_SIZE.h * size,
          0.02,
        );
        this.matrix.compose(this.position, this.rotation, this.scale);
        this.lights.setMatrixAt(index * 2 + 1, this.matrix);
        // Lit in its agent's mark's colour (working, or what it needs).
        this.colour.set(lit ?? ISLES_PALETTE.glass);
        this.lights.setColorAt(index * 2 + 1, this.colour);
      },
    );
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
    const candidates: { figure: PlacedFigure; distance: number }[] = [];
    for (const figure of this.figures) {
      const { spot } = figure;
      if (figure.enclosed && !this.housesOpen) continue;
      if (figure.walking) continue;
      const distance = camPos.distanceTo(
        this.position.set(spot.x, spot.y, spot.z),
      );
      const px = (FIGURE_HEIGHT * perMetre) / Math.max(0.01, distance);
      const was = this.near.has(figure.agent.key);
      if (px >= CLOSEUP_IN_PX || (was && px >= CLOSEUP_OUT_PX))
        candidates.push({ figure, distance });
    }
    candidates.sort((a, b) => a.distance - b.distance);
    const shown = candidates.slice(0, ISLES_CLOSEUPS);
    const next = new Set(shown.map(({ figure }) => figure.agent.key));
    let changed = next.size !== this.near.size;
    for (const key of next) if (!this.near.has(key)) changed = true;
    this.near.clear();
    for (const key of next) this.near.add(key);
    for (const [key, mesh] of this.closeups)
      if (!next.has(key)) {
        this.group.remove(mesh);
        this.closeups.delete(key);
      }
    for (const { figure } of shown) {
      const shape = this.closeupShape(figure);
      let mesh = this.closeups.get(figure.agent.key);
      if (!mesh) {
        mesh = new Mesh(shape, this.closeupMaterial);
        mesh.name = `isles-closeup:${figure.agent.key}`;
        mesh.castShadow = true;
        this.closeups.set(figure.agent.key, mesh);
        this.group.add(mesh);
      } else mesh.geometry = shape;
      // The prototype's close-up: a little into its chair, leaning to its desk.
      const { spot, seated, size = 1 } = figure;
      const lean = seated ? CLOSEUP_TO_DESK * size : 0;
      mesh.scale.setScalar(size);
      mesh.position.set(
        spot.x + Math.cos(spot.face) * lean,
        spot.y - (seated ? 0.02 * S * size : 0),
        spot.z + Math.sin(spot.face) * lean,
      );
      mesh.rotation.y = Math.PI / 2 - spot.face;
    }
    this.shapes.tick();
    this.screens.frame(camera, this.housesOpen, this.laid);
    if (changed) this.writeFigures();
    return changed;
  }

  /** A close-up's shape: the prototype's figure in its look and pose, baked once. */
  private closeupShape(figure: PlacedFigure) {
    const { look, grey } = figure.agent;
    const pose = closeupPose(figure);
    return this.shapes.get(`${JSON.stringify(look)}|${pose}|${grey}`, () => {
      const kit = new IslesKit();
      islesFigure(kit, look, pose, { x: 0, y: 0, z: 0 });
      const out: IslesKitParts = { lit: [], glow: [] };
      kit.bake(out, { x: 0, y: 0, z: 0 }, { scale: CLOSEUP_SCALE, grey });
      return merge([...out.lit, ...out.glow]);
    });
  }

  /** Close-up characters on screen now. */
  /** Figures on their walk from the University now. */
  get walkers() {
    return this.figures.filter((figure) => figure.walking).length;
  }

  get closeupCount() {
    return this.closeups.size;
  }

  dispose() {
    this.beans.dispose();
    this.marks.dispose();
    this.lights.dispose();
    this.screens.dispose();
    this.box.dispose();
    this.lantern.dispose();
    this.glowMaterial.dispose();
    this.shapes.clear();
    this.closeups.clear();
  }
}

/** A desk's lights: its window pane and its screen, and its screen's face close up. */
type IslesDeskLight = {
  window: IslesSpot;
  seat: IslesSpot;
  /** Its monitor's share of a whole one's width: a tower tab's panes share its desk (port-66). */
  monitor?: number;
  /** How much smaller its desk is drawn, in a closed office of many rows. */
  size?: number;
  light: IslesWindow;
  grey: boolean;
  face?: IslesScreenFace;
};

/**
 * Every shown room's drawn desks (one a terminal): its screen and its
 * window, in world metres. A room the cutaway cut (`cut`, islesCutaway.ts)
 * shows none: it stands before the open place, and its screens would
 * draw over it (port-70, X28).
 */
export function islesDeskLights(
  layout: ArchipelagoLayout,
  { plots, screens }: Pick<IslesScene, "plots" | "screens">,
  roomsShown: (island: IslandLayout) => boolean,
  cut: readonly string[] = [],
) {
  const lights = [];
  for (const island of layout.islands) {
    if (!roomsShown(island)) continue;
    for (const plot of island.plots) {
      const look = plots.get(plot.key);
      if (!look || (island.home && cut.includes(plot.key))) continue;
      const desks = look.units.length;
      const tabs = look.units.map((unit) => unit.desk);
      for (let desk = 0; desk < desks; desk++) {
        const spot = deskSpot(plot, desk, tabs);
        const unit = look.units[desk]!;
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
          ...(spot.monitor ? { monitor: spot.monitor } : {}),
          ...(spot.size ? { size: spot.size } : {}),
          light: unit.light,
          grey: look.grey || unit.grey,
          // A desk no agent sits at shows its terminal's prompt, that it is
          // offline, or that its tab holds no terminal.
          ...(screens
            ? {
                face:
                  screens.get(islesScreenKey(plot.key, desk)) ??
                  (look.grey || unit.grey
                    ? ISLES_OFFLINE_FACE
                    : unit.ended
                      ? ISLES_ENDED_FACE
                      : ISLES_TERMINAL_FACE),
              }
            : {}),
        });
      }
    }
  }
  return lights;
}
