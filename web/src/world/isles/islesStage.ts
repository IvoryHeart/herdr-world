import {
  ACESFilmicToneMapping,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { clock } from "../../clock";
import { worldRendererCountersEnabled } from "../devtools/renderer";
import { WORLD_OFFICE_PREFERENCES_CHANGED_EVENT } from "../officePreferences";
import {
  type ArchipelagoLayout,
  archipelagoKey,
  type IslandLayout,
} from "../spatial/islands";
import { createTownSky } from "../spatial/weather";
import { registerWorldFrames, type WorldFrames } from "../worldFrameScheduler";
import { islesCalmSetting } from "./islesCalm";
import {
  applyIslesPose,
  type IslesCameraPose,
  type IslesFrameBand,
  blendIslesPose,
  ISLES_FOV,
  islesFitInBand,
  islesFrame,
  islesHousePose,
  islesPoseInBand,
  islesIslandPose,
  islesFramedStill,
  islesLayoutBox,
  islesPlacePose,
  ISLES_PLACE_MIN,
  islesWorldPose,
  turnIslesPose,
  zoomIslesPose,
} from "./islesCamera";
import { islesNameSpans } from "./islesLabels";
import { IslesBloom } from "./islesBloom";
import { createIslesGlow } from "./islesGlow";
import { createIslesGrass } from "./islesGround";
import { createIslesRoofMaterial } from "./islesHouses";
import { IslesActors, islesDeskLights, placeFigures } from "./islesActors";
import { IslesBridgeMeshes } from "./islesBridges";
import type { IslandDress } from "./islesGeometry";
import { type IslesBusDrawing, IslesBusMeshes } from "./islesBusMeshes";
import { IslesLights } from "./islesLighting";
import { IslesCutaway } from "./islesCutaway";
import { IslesDelivery, type IslesDeliveryDrawing } from "./islesDelivery";
import { hasRooms, IslesIslands } from "./islesIslands";
import {
  type IslesLensColors,
  type IslesLensDrawing,
  IslesLensMeshes,
} from "./islesLens";
import type { IslesScene } from "./islesModel";
import type { IslesRect } from "./islesPlaceController";
import {
  type IslesInPlaceDrawing,
  IslesInPlaceMeshes,
} from "./islesInPlaceMeshes";
import { islesBeaches, islesRoads } from "./islesPlaces";
import {
  type IslesCameraMove,
  IslesGestures,
  movedIslesPose,
  pointerAt as at,
} from "./islesGesture";
import { islesGhostId } from "./islesOpen";
import { IslesHoverMark } from "./islesHoverMark";
import type { IslesShape } from "./islesTargets";
import { islesRayAt } from "./islesSight";
import { createIslesSea } from "./islesSea";
import { createIslesSky } from "./islesSky";
import { type IslesStats, islesStatsAtStart } from "./islesStats";
import { createIslesWeather } from "./islesWeather";
import {
  IslesFrameWatch,
  islesFrameSample,
  ISLES_QUALITY_PROFILES,
  type IslesQualityProfile,
  islesQuality,
  subscribeIslesQuality,
} from "./visualQuality";

/**
 * The World view's stage (world-view design D1, D2): one WebGL renderer,
 * its canvas, scene and camera, kept for the page's life so switching views
 * never rebuilds the context, shaders or geometry. The view attaches it to
 * its element when shown and detaches it when another view is in front;
 * while detached it draws nothing. It is disposed when its context is lost
 * and not restored within RESTORE_MS, and when the page is unloaded.
 *
 * Frames go through registerWorldFrames, as Town's do: hidden-tab and
 * off-screen pauses, reduced motion, quiet while typing in a terminal.
 * Ambient motion (the sea's swell, rain and snow) runs at most 30 frames a
 * second and sleeps AMBIENT_AWAKE_MS after the last interaction or change;
 * calm motion, reduced motion and Low quality hold it still.
 *
 * Its caches are bounded by the layout: one merged geometry per island
 * (rebuilt only when that island's plots change, freed when it leaves), one
 * shared island material, the sea, the sky and the weather.
 */

/** How long a lost context may take to come back before the stage gives up. */
const RESTORE_MS = 5000;
/** Ambient frames' spacing: 30 a second at most. */
const AMBIENT_FRAME_MS = 1000 / 30;
/** Ambient motion sleeps this long after the last interaction or change. */
const AMBIENT_AWAKE_MS = 30_000;
const SKY_RADIUS = 1500;
/** Closer than this roofs lift and houses open (D7; prototype `updateHouses`). */
const ROOF_LIFT = 25;

type AttachOptions = {
  phone: boolean;
  /** The context was lost and did not come back: the stage is gone. */
  onLost(): void;
};

/** How long the camera takes to fly to a target. */
const FLIGHT_MS = 420;
/** One press of zoom in or out, and one turn of Q or E. */
const ZOOM_STEP = 0.72;
const TURN_STEP = Math.PI / 8;
/** How dark the land turns while a lens is on. */
const LENS_DIM = 0.38;

export type { IslesStageHandle } from "./islesStageHandle";

/** The page's 3D stage; the view drives it through IslesStageHandle. */
export class IslesStage {
  readonly canvas = document.createElement("canvas");
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(ISLES_FOV, 1, 0.5, 4000);
  private readonly lights = new IslesLights();
  private readonly islandMaterial = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.92,
    metalness: 0,
  });
  private readonly sea = createIslesSea(600);
  private readonly sky = createIslesSky(SKY_RADIUS);
  private readonly weather = createIslesWeather();
  private readonly lampMaterial = new MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  private readonly glow = createIslesGlow();
  private readonly bridges = new IslesBridgeMeshes(
    this.islandMaterial,
    this.lampMaterial,
    this.glow.halos,
  );
  private readonly actors = new IslesActors(this.islandMaterial);
  private readonly grass = createIslesGrass();
  private readonly roofs = createIslesRoofMaterial();
  private readonly islandMeshes = new IslesIslands(
    this.scene,
    this.islandMaterial,
    this.glow.material,
    this.grass.material,
    this.roofs.material,
    this.glow.halos,
  );
  private readonly lens = new IslesLensMeshes();
  private readonly delivery = new IslesDelivery(
    this.islandMaterial,
    this.lampMaterial,
  );
  private readonly bus = new IslesBusMeshes(this.islandMaterial);
  private readonly place = new IslesInPlaceMeshes(
    this.islandMaterial,
    this.glow.material,
  );
  private readonly cutaway = new IslesCutaway();
  private placeMotion = { open: 0, rise: 0 };
  /** Where the camera was when a place opened, to settle back to. */
  private beforePlace: IslesCameraPose | null = null;
  private readonly hoverMark = new IslesHoverMark();
  private shift: [number, number, number] = [0, 0, 1];
  private shownArgs: Parameters<IslesStage["show"]> | null = null;
  private shownScene: IslesScene | null = null;
  /** The pose the last close-ups, roofs and bridges were judged for. */
  private judgedPose: IslesCameraPose | null = null;
  private layout: ArchipelagoLayout | null = null;
  private pose: IslesCameraPose | null = null;
  /**
   * The pose framing a layout with no rooms yet (startup, a reconnect),
   * while the camera has not moved from it: the first layout with rooms
   * frames again, since machines' islands take their group's slot once
   * their runtimes are observed.
   */
  private emptyFrame: string | null = null;
  private band: IslesFrameBand | null = null;
  private framed: string | null = null;
  private bloom: IslesBloom | null = null;
  private profile: IslesQualityProfile = ISLES_QUALITY_PROFILES.high;
  private frames: WorldFrames | null = null;
  private container: HTMLElement | null = null;
  private options: AttachOptions | null = null;
  private resize: ResizeObserver | null = null;
  private readonly watch = new IslesFrameWatch();
  private skyClock = createTownSky(() => this.request("state"));
  private stopQuality: () => void;
  private calm = islesCalmSetting();
  private ambientTimer: ReturnType<typeof clock.setTimeout> | null = null;
  private restoreTimer: ReturnType<typeof clock.setTimeout> | null = null;
  private lastDraw = 0;
  /** What show() last put on screen (archipelagoKey). */
  private shownKey: string | null = null;
  /** When the next frame was first asked for by input or a moving sky. */
  private requestedAt: number | null = null;
  private ambientTime = 0;
  private activeAt = 0;
  /** Pans, turns, pinches and taps (islesGesture.ts). */
  private gestures = new IslesGestures();
  /** The camera flying to a target, eased from `from` to `to`. */
  private flight: {
    from: IslesCameraPose;
    to: IslesCameraPose;
    start: number;
  } | null = null;
  /** The pose and size the labels last projected from. */
  private viewKey = "";
  private readonly viewListeners = new Set<() => void>();
  private readonly tapListeners = new Set<(x: number, y: number) => void>();
  private readonly hoverListeners = new Set<
    (at: { x: number; y: number } | null) => void
  >();
  private readonly projected = new Vector3();
  disposed = false;
  readonly stats: IslesStats = islesStatsAtStart();

  constructor() {
    this.canvas.className = "isles-canvas";
    this.renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    // One frame's calls across every pass, reset by draw().
    this.renderer.info.autoReset = false;
    this.scene.fog = this.lights.fog;
    this.scene.add(
      this.place.group,
      ...this.lights.objects,
      this.sea.mesh,
      this.sky.mesh,
      this.weather.points,
      this.bridges.structure,
      this.bridges.lamps,
      this.actors.group,
      this.delivery.group,
      this.bus.group,
      this.lens.group,
      this.hoverMark.group,
    );
    this.canvas.addEventListener("webglcontextlost", this.onLost);
    this.canvas.addEventListener("webglcontextrestored", this.onRestored);
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerup", this.onPointerUp);
    this.canvas.addEventListener("pointercancel", this.onPointerUp);
    this.canvas.addEventListener("pointerleave", this.onPointerLeave);
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false });
    this.canvas.addEventListener("contextmenu", preventDefault);
    window.addEventListener("pagehide", this.onPageHide);
    window.addEventListener(
      WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
      this.onPreferences,
    );
    this.stopQuality = subscribeIslesQuality(() => this.applyQuality());
    if (worldRendererCountersEnabled())
      window.__HERDR_WORLD_ISLES__ = this.stats;
  }

  attach(container: HTMLElement, options: AttachOptions) {
    if (this.disposed) return;
    this.container = container;
    this.options = options;
    container.append(this.canvas);
    this.stats.attached = true;
    this.frames = registerWorldFrames(
      container,
      (now) => this.draw(now),
      (paused) => {
        if (paused) this.watch.reset();
      },
    );
    this.resize = new ResizeObserver(() => this.fit());
    this.resize.observe(container);
    this.applyQuality();
    this.fit();
    this.wake();
  }

  detach() {
    this.frames?.dispose();
    this.frames = null;
    this.resize?.disconnect();
    this.resize = null;
    this.stopAmbient();
    this.watch.reset();
    this.canvas.remove();
    this.container = null;
    this.options = null;
    this.stats.attached = false;
    this.gestures = new IslesGestures();
  }

  /**
   * Shows a layout and what stands on it; `visible` holds the islands the
   * Hosts filter keeps. A new layout rebuilds what changed and wakes
   * ambient motion; a new scene on the same layout (an agent moved, a lamp
   * changed) draws one frame and leaves ambient motion's idle time alone,
   * so World updates never keep the sea moving (D2).
   */
  show(
    layout: ArchipelagoLayout,
    visible: ReadonlySet<string>,
    scene: IslesScene,
  ) {
    if (this.disposed) return;
    this.shownArgs = [layout, visible, scene];
    const key = archipelagoKey(layout, visible);
    const moved = key !== this.shownKey;
    if (!moved && scene === this.shownScene) return;
    this.place.harnesses = scene.harnesses;
    this.shownKey = key;
    this.shownScene = scene;
    const first = this.layout === null;
    const refill =
      this.emptyFrame !== null &&
      this.emptyFrame === JSON.stringify(this.pose) &&
      hasRooms(layout);
    this.layout = layout;
    const byKey = new Map(layout.islands.map((island) => [island.key, island]));
    // Beaches come from the unfiltered bridge tree: the filter never turns a
    // gate or moves a reception, queue or bench.
    const beaches = islesBeaches(layout, scene.bridges);
    // The home island always shows, with its civic places; an island's
    // rooms, agents and lights show while the Hosts filter keeps its group.
    const roomsShown = (island: IslandLayout) =>
      island.group === null || visible.has(island.key);
    const islandShown = (island: IslandLayout) =>
      island.home || roomsShown(island);
    const keys = new Set<string>();
    for (const island of layout.islands) {
      keys.add(island.key);
      const dress: IslandDress = {
        looks: scene.plots,
        beach: beaches.get(island.key)!,
        lounge: roomsShown(island)
          ? (scene.loungeSpots.get(island.key) ?? 0)
          : 0,
        grey: scene.greyIslands.has(island.key),
        rooms: roomsShown(island),
        open: island.home ? this.place.key : null,
        harnesses: island.home ? scene.harnesses : undefined,
        cut: island.home ? this.cutaway.keys : undefined,
      };
      this.islandMeshes.set(island, dress, islandShown(island));
    }
    this.islandMeshes.keepOnly(keys);
    this.stats.bridges = this.bridges.set(
      islesRoads(layout, scene.bridges, islandShown),
    );
    this.actors.setLights(islesDeskLights(layout, scene.plots, roomsShown));
    const figures = scene.agents.filter((agent) => {
      const island = byKey.get(agent.island);
      return island ? roomsShown(island) : false;
    });
    this.actors.setFigures(placeFigures(figures, byKey, beaches, scene.plots));
    this.judgedPose = null;
    this.stats.figures = figures.length;
    if (moved) {
      const reach = layout.extent + 20;
      this.sea.resize(Math.max(600, reach * 8));
      this.sea.setShores(layout.islands);
      this.stats.islands = layout.islands.length;
      this.stats.visibleIslands = layout.islands.filter((island) =>
        this.islandMeshes.shown(island.key),
      ).length;
      if (first || !this.pose || refill) {
        this.frameAll();
        this.emptyFrame = hasRooms(layout) ? null : JSON.stringify(this.pose);
      }
      this.wake();
    } else this.request("state");
  }

  /** What depends on the camera, judged once per pose: roofs lift close up, long bridges show lanes, near figures turn close-ups, plots cut away. */
  private judge() {
    const pose = this.pose;
    if (!pose || pose === this.judgedPose) return;
    this.judgedPose = pose;
    const to = this.flight?.to ?? pose;
    if (this.cutaway.judge(this.layout, this.place.open, to)) this.refresh();
    this.islandMeshes.showRoofs(pose.distance >= ROOF_LIFT);
    this.actors.openHouses(pose.distance < ROOF_LIFT);
    const height = this.canvas.clientHeight || 1;
    const width = this.canvas.clientWidth || 1;
    this.bridges.judge(this.camera, width, height);
    this.actors.frame(this.camera, height, this.camera.fov);
    this.stats.closeups = this.actors.closeupCount;
  }

  /** Frames every island in the band left free; `fly` eases the camera there. */
  frameAll(fly = false) {
    if (!this.layout) return;
    // The prototype's start: the archipelago's box at its pitch and turn.
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const box = islesLayoutBox(this.layout.islands);
    const names = islesNameSpans(this.layout.islands);
    const pose = islesFitInBand(box, w || 1, h || 1, this.band, names);
    this.framed = JSON.stringify(pose);
    if (fly) this.fly(pose);
    else this.frame(pose);
  }

  /** The screen's band left free (a phone's card and bar); a framing of all that wasn't moved frames again. */
  setFrameBand(band: IslesFrameBand | null) {
    if (JSON.stringify(band) === JSON.stringify(this.band)) return;
    this.band = band;
    const to = this.flight?.to;
    if (islesFramedStill(this.framed, this.pose, to)) this.frameAll(!!to);
  }

  /**
   * The prototype's free area (`freeArea`): the view's centre moved `x`, `y`
   * CSS pixels, so an open place stands clear of a panel and the dock.
   */
  shiftView(x: number, y: number, scale = 1) {
    if (this.shift[0] === x && this.shift[1] === y && this.shift[2] === scale)
      return;
    this.shift = [x, y, scale];
    this.request("state");
  }

  /** Puts the camera at `pose` at once (the preview scene's framings). */
  frame(pose: IslesCameraPose) {
    this.flight = null;
    this.pose = pose;
    this.wake();
  }

  /** Flies the camera to frame a circle of `radius` around (x, z). */
  focus(x: number, z: number, radius: number, azimuth?: number) {
    const turn = azimuth ?? this.pose?.azimuth ?? 0;
    this.flyClose(islesFrame(x, z, radius, this.camera.aspect, turn));
  }

  /** Closes in on one room's house, as the prototype's `focusOnHouse`. */
  focusHouse(x: number, z: number, tower: number) {
    const { aspect } = this.camera;
    this.flyClose(islesHousePose(x, z, tower, this.pose?.azimuth ?? 0, aspect));
  }

  /** Flies to a close-up, in a phone's free band (islesCamera.ts). */
  private flyClose(pose: IslesCameraPose) {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.fly(islesPoseInBand(pose, w || 1, h || 1, this.band));
  }

  /** Frames one island, by key; false when there is no such island. */
  frameIsland(key: string) {
    const island = this.layout?.islands.find((one) => one.key === key);
    if (!island) return false;
    const { aspect } = this.camera;
    const h = this.canvas.clientHeight;
    this.flyClose(islesIslandPose(island, aspect, this.pose?.azimuth, h));
    return true;
  }

  /** One step of zoom in (1) or out (-1). */
  zoomStep(direction: 1 | -1) {
    const pose = this.flight?.to ?? this.pose;
    if (!pose || !this.layout) return;
    this.fly(
      zoomIslesPose(
        pose,
        direction === 1 ? ZOOM_STEP : 1 / ZOOM_STEP,
        this.layout.extent,
        this.place.key ? ISLES_PLACE_MIN : undefined,
      ),
    );
  }

  /** One turn left (1) or right (-1). */
  turnStep(direction: 1 | -1) {
    const pose = this.flight?.to ?? this.pose;
    if (!pose) return;
    this.fly(turnIslesPose(pose, direction * TURN_STEP));
  }

  /** After each frame drawn from a new pose or size (not one that moved only the sea), so labels project again. Returns the unsubscribe. */
  onView(listener: () => void) {
    this.viewListeners.add(listener);
    // A new listener hears the next frame, though nothing moved: it may
    // have come after the first frame was drawn.
    this.viewKey = "";
    this.request("state");
    return () => void this.viewListeners.delete(listener);
  }

  /** Calls `listener` for a press that did not drag, in CSS pixels. */
  onTap(listener: (x: number, y: number) => void) {
    this.tapListeners.add(listener);
    return () => void this.tapListeners.delete(listener);
  }

  /** Calls `listener` as a mouse moves over the stage with no button down, in CSS pixels; null as it leaves. */
  onHover(listener: (at: { x: number; y: number } | null) => void) {
    this.hoverListeners.add(listener);
    return () => void this.hoverListeners.delete(listener);
  }

  /** The camera's ray through (x, y) on the stage, in CSS pixels. */
  rayAt(x: number, y: number) {
    const size = this.container;
    return islesRayAt(this.camera, x, y, size?.clientWidth, size?.clientHeight);
  }

  /** The houses stand open: the roofs lifted close up. */
  get open() {
    return this.distance < ROOF_LIFT;
  }

  /** Draws the buildings `keys` see-through (islesSight.ts). */
  setGhosts(keys: readonly string[]) {
    if (this.islandMeshes.ghost(keys.map(islesGhostId))) this.request("state");
  }

  /** Outlines the hovered figure or desk (islesHoverMark.ts), or nothing. */
  setHoverMark(shape: IslesShape | null) {
    if (!this.disposed && this.hoverMark.set(shape)) this.request("state");
  }

  /** Draws a lens (islesLens.ts): its pillars and beacons, and the land dimmed while it is on, so the lens's marks read. */
  setLens(drawing: IslesLensDrawing, colors: IslesLensColors) {
    if (this.disposed || !this.lens.set(drawing, colors)) return;
    this.islandMaterial.color.setScalar(drawing.dim ? LENS_DIM : 1);
    this.islandMeshes.tint(drawing.dim ? LENS_DIM : 1);
    this.request("state");
  }

  /** The camera is on one of its own flights. */
  get flying() {
    return this.flight !== null;
  }

  /** How far the camera stands from what it looks at, in metres. */
  get distance() {
    return this.pose?.distance ?? Number.POSITIVE_INFINITY;
  }

  /** The camera's pose: what it looks at, from how far, its turn and pitch. */
  get view() {
    return this.pose;
  }

  /** Where a world point falls on the stage, in CSS pixels from its top left, and whether it is in front of the camera. */
  project(x: number, y: number, z: number) {
    const point = this.projected.set(x, y, z).project(this.camera);
    const width = this.container?.clientWidth ?? 0;
    const height = this.container?.clientHeight ?? 0;
    return {
      x: ((point.x + 1) / 2) * width,
      y: ((1 - point.y) / 2) * height,
      front: point.z > -1 && point.z < 1,
    };
  }

  /** The stage's size in CSS pixels. */
  get size() {
    return {
      width: this.container?.clientWidth ?? 0,
      height: this.container?.clientHeight ?? 0,
    };
  }

  /** The Warehouse yard's trucks and the harbour (islesDelivery.ts): a truck drives only because its bay changed or it merged; at once under calm. */
  setDelivery(drawing: IslesDeliveryDrawing) {
    if (this.disposed) return;
    const still = this.calm || this.frames?.motionAllowed === false;
    this.delivery.set(drawing, clock.monotonic(), still);
    this.stats.trucks = this.delivery.truckCount;
    this.request("state");
  }

  /** The bin bus and its stops' riders (islesBusMeshes.ts): drawn each frame while it drives; under calm, set again each second. */
  setBus(drawing: IslesBusDrawing) {
    if (this.disposed) return;
    this.bus.set(drawing);
    this.request("state");
  }

  /** A place opened in place (islesPlaceController.ts), drawn instead of its massing. */
  setPlace(drawing: IslesInPlaceDrawing | null) {
    const was = this.place.key;
    this.place.set(drawing);
    this.delivery.showTrucks(this.place.key !== "warehouse");
    this.delivery.walk(drawing?.pier ?? null);
    if (this.place.key !== was) this.refresh();
    this.request("state");
  }

  /** Builds the islands again from the scene shown (an open place or cutaway changed). */
  private refresh() {
    if (!this.shownArgs) return;
    this.shownScene = null;
    this.show(...this.shownArgs);
  }

  /** The open place's motion: the front's fade and the dimming, the growth. */
  movePlace(open: number, rise: number) {
    this.placeMotion = { open, rise };
    this.request("state");
  }

  /**
   * Settle in front of an open level's rectangle; with null, back where the
   * camera was before, or (`stay`: the user's zoom stepped out) where it is.
   */
  settlePlace(rect: IslesRect | null, stay = false) {
    const pose = this.flight?.to ?? this.pose;
    if (!pose) return;
    if (rect) {
      this.beforePlace ??= pose;
      this.fly(islesPlacePose(rect, this.camera.aspect, rect.turn, rect.pitch));
      return;
    }
    const back = stay ? islesWorldPose(pose) : this.beforePlace;
    this.beforePlace = null;
    if (back) this.fly(back);
  }

  /** Where a truck stands now, for its label. */
  truckAt(key: string) {
    return this.delivery.truckAt(key, clock.monotonic());
  }

  /** Eases the camera to `to`; at once under calm or reduced motion. */
  fly(to: IslesCameraPose) {
    if (!this.pose || this.calm || this.frames?.motionAllowed === false) {
      this.flight = null;
      this.pose = to;
    } else this.flight = { from: this.pose, to, start: clock.monotonic() };
    this.asked();
    this.wake();
  }

  /** Releases the context and everything it holds; the stage is gone. */
  dispose() {
    if (this.disposed) return;
    this.detach();
    this.disposed = true;
    if (this.restoreTimer !== null) clock.clearTimeout(this.restoreTimer);
    this.stopQuality();
    this.skyClock.dispose();
    window.removeEventListener("pagehide", this.onPageHide);
    window.removeEventListener(
      WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
      this.onPreferences,
    );
    this.islandMeshes.dispose();
    this.lens.dispose();
    this.hoverMark.dispose();
    this.delivery.dispose();
    this.bus.dispose();
    this.place.dispose();
    this.bridges.dispose();
    this.actors.dispose();
    this.lampMaterial.dispose();
    this.glow.dispose();
    this.grass.dispose();
    this.roofs.dispose();
    this.islandMaterial.dispose();
    this.sea.dispose();
    this.sky.dispose();
    this.weather.dispose();
    this.lights.forgetShadow();
    this.bloom?.dispose();
    this.bloom = null;
    // Gone: its own forced context loss below must not reach onLost.
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
    this.canvas.removeEventListener("pointerleave", this.onPointerLeave);
    this.canvas.removeEventListener("wheel", this.onWheel);
    this.canvas.removeEventListener("contextmenu", preventDefault);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.stats.contexts = 0;
    this.stats.ready = false;
    if (stage === this) stage = null;
  }

  private request(kind: "state" | "motion") {
    this.frames?.request(kind);
  }

  /** Input or a moving sky asks for the next frame: note when, once. */
  private asked() {
    this.requestedAt ??= clock.monotonic();
  }

  /** An interaction or a change: draw, and let ambient motion run a while. */
  private wake() {
    this.activeAt = clock.monotonic();
    this.request("state");
  }

  private fit() {
    const container = this.container;
    if (!container) return;
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, this.profile.maxPixelRatio),
    );
    this.renderer.setSize(width, height, false);
    this.bloom?.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.bloom?.composer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.judgedPose = null;
    this.request("state");
  }

  private applyQuality() {
    const quality = islesQuality(this.options?.phone ?? false);
    const profile = ISLES_QUALITY_PROFILES[quality];
    this.stats.quality = quality;
    this.lights.shadows(profile.shadows);
    this.profile = profile;
    if (profile.bloom && !this.bloom)
      this.bloom = new IslesBloom(this.renderer, this.scene, this.camera);
    else if (!profile.bloom && this.bloom) {
      this.bloom.dispose();
      this.bloom = null;
    }
    this.fit();
    if (!profile.ambient) this.stopAmbient();
  }

  private stopAmbient() {
    if (this.ambientTimer !== null) clock.clearTimeout(this.ambientTimer);
    this.ambientTimer = null;
  }

  private draw(now: number) {
    if (this.disposed || this.stats.lost || !this.container) return;
    const elapsed = this.lastDraw ? now - this.lastDraw : 0;
    // Only a frame that was waiting on the last one measures rendering.
    const sample = islesFrameSample(
      this.lastDraw && this.requestedAt !== null
        ? this.requestedAt - this.lastDraw
        : null,
      elapsed,
    );
    if (sample !== null) this.watch.sample(now, sample);
    const dt = Math.min(0.1, elapsed / 1000);
    this.lastDraw = now;
    this.requestedAt = null;
    const frames = this.frames;
    const animated =
      !!frames?.motionAllowed && this.profile.ambient && !this.calm;
    const awake = clock.monotonic() - this.activeAt < AMBIENT_AWAKE_MS;
    if (animated) this.ambientTime += dt;
    const { sky, moving, recheck } = this.skyClock.frame(
      dt,
      this.ambientTime,
      animated,
    );
    const { look, moving: hourMoving } = this.lights.frame(dt, animated, sky, {
      renderer: this.renderer,
      target: this.pose ?? undefined,
      distance: this.pose?.distance ?? 200,
      place: this.placeMotion.open,
    });
    this.sky.apply(look, this.ambientTime);
    this.bloom?.night(look.night);
    this.glow.night(look.night);
    this.sea.light(look);
    const { open, rise } = this.placeMotion;
    this.place.frame(open, rise, look.night, this.pose?.azimuth ?? 0);
    this.sea.time = this.ambientTime;
    const flight = this.flight;
    if (flight) {
      const t = Math.min(1, (clock.monotonic() - flight.start) / FLIGHT_MS);
      this.pose = blendIslesPose(flight.from, flight.to, t);
      if (t >= 1) this.flight = null;
    }
    this.weather.update(sky, this.pose, animated ? dt : 0);
    const bus = this.bus.frame();
    this.stats.riders = this.bus.waiting;
    const driving =
      this.delivery.frame(clock.monotonic(), this.ambientTime, animated) ||
      (bus && !this.calm && this.frames?.motionAllowed !== false);
    if (this.pose)
      applyIslesPose(this.camera, this.pose, this.shift, this.size.height);
    this.camera.updateMatrixWorld();
    this.judge();
    this.sky.mesh.position.copy(this.camera.position);
    this.renderer.info.reset();
    if (this.bloom?.shown) this.bloom.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    this.count();
    // The labels follow the camera, never the sea's motion.
    const pose = this.pose;
    const view = pose
      ? `${pose.x},${pose.y},${pose.z},${pose.distance},${pose.azimuth},${pose.elevation},${this.camera.aspect},${this.container.clientWidth}`
      : "";
    if (view !== this.viewKey) {
      this.viewKey = view;
      for (const listener of this.viewListeners) listener();
    }
    // What asks for the next frame: a sky easing toward a new time or
    // weather draws back to back; ambient motion every 33 ms while awake;
    // a sky that follows the clock looks again later.
    this.stopAmbient();
    if (this.flight || driving) {
      this.asked();
      this.request("state");
    } else if (moving || hourMoving) {
      this.asked();
      this.request("state");
    } else if (animated && awake) {
      this.ambientTimer = clock.setTimeout(() => {
        this.ambientTimer = null;
        this.request("motion");
      }, AMBIENT_FRAME_MS);
    } else if (recheck !== null) {
      this.ambientTimer = clock.setTimeout(() => {
        this.ambientTimer = null;
        this.request("state");
      }, recheck * 1000);
    }
  }

  private count() {
    const info = this.renderer.info;
    const stats = this.stats;
    stats.frames++;
    stats.calls = info.render.calls;
    stats.triangles = info.render.triangles;
    stats.geometries = info.memory.geometries;
    stats.textures = info.memory.textures;
    stats.programs = info.programs?.length ?? 0;
    stats.ready = true;
  }

  private readonly onLost = (event: Event) => {
    // Ask for the context back; give up if it does not return in time.
    event.preventDefault();
    this.stats.lost = true;
    this.stats.contexts = 0;
    this.stopAmbient();
    this.restoreTimer = clock.setTimeout(() => {
      this.restoreTimer = null;
      const onLost = this.options?.onLost;
      this.dispose();
      onLost?.();
    }, RESTORE_MS);
  };

  private readonly onRestored = () => {
    if (this.restoreTimer !== null) clock.clearTimeout(this.restoreTimer);
    this.restoreTimer = null;
    this.stats.lost = false;
    this.stats.contexts = 1;
    // three.js rebuilds its programs and uploads; draw again.
    this.lights.forgetShadow();
    this.wake();
  };

  private readonly onPageHide = (event: PageTransitionEvent) => {
    if (!event.persisted) this.dispose();
  };

  private readonly onPreferences = () => {
    this.calm = islesCalmSetting();
    this.wake();
  };

  private readonly onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.button !== 2) return;
    this.canvas.setPointerCapture?.(event.pointerId);
    this.apply(
      this.gestures.down(event.pointerId, at(event), clock.monotonic(), {
        button: event.button,
        shift: event.shiftKey,
        primary: event.isPrimary,
        pointerType: event.pointerType,
      }),
    );
  };

  private readonly onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.buttons === 0) {
      const box = this.canvas.getBoundingClientRect();
      const point = { x: event.clientX - box.left, y: event.clientY - box.top };
      for (const listener of this.hoverListeners) listener(point);
    }
    this.apply(
      this.gestures.move(event.pointerId, at(event), clock.monotonic()),
    );
  };

  private readonly onPointerUp = (event: PointerEvent) => {
    this.apply(
      this.gestures.up(
        event.pointerId,
        event.type === "pointerup" ? at(event) : null,
        clock.monotonic(),
      ),
    );
  };

  private readonly onPointerLeave = () => {
    for (const listener of this.hoverListeners) listener(null);
  };

  /** Carries out the gestures' camera moves. */
  private apply(moves: readonly IslesCameraMove[]) {
    for (const move of moves) {
      if (move.type === "tap") {
        const box = this.canvas.getBoundingClientRect();
        for (const listener of this.tapListeners)
          listener(move.at.x - box.left, move.at.y - box.top);
        continue;
      }
      if (move.type === "stop") {
        this.flight = null;
        this.wake();
        continue;
      }
      if (!this.pose || !this.layout) continue;
      this.pose = movedIslesPose(this.pose, move, {
        extent: this.layout.extent,
        nearest: this.place.key ? ISLES_PLACE_MIN : undefined,
        height: this.canvas.clientHeight,
      });
      this.asked();
      this.wake();
    }
  }

  private readonly onWheel = (event: WheelEvent) => {
    if (!this.pose || !this.layout) return;
    event.preventDefault();
    this.flight = null;
    this.pose = zoomIslesPose(
      this.pose,
      Math.exp(event.deltaY * 0.0015),
      this.layout.extent,
      this.place.key ? ISLES_PLACE_MIN : undefined,
    );
    this.asked();
    this.wake();
  };
}

function preventDefault(event: Event) {
  event.preventDefault();
}

let stage: IslesStage | null = null;

/**
 * The page's stage, made on first use and again after one was disposed; or
 * null when no WebGL context can be made now, though the probe passed (the
 * GPU process crashed between them, or a context limit was hit). The view
 * then shows its fallback with Town and Retry (D15).
 */
export function islesStage(): IslesStage | null {
  if (stage) return stage;
  try {
    stage = new IslesStage();
  } catch {
    return null;
  }
  return stage;
}
