import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { clock } from "../../clock";
import { worldLocalStorage } from "../../browserStorage";
import { worldRendererCountersEnabled } from "../devtools/renderer";
import {
  readOfficePreferences,
  WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
} from "../officePreferences";
import type { TownSky } from "../spatial/daylight";
import {
  type ArchipelagoLayout,
  archipelagoKey,
  type IslandLayout,
} from "../spatial/islands";
import { createTownSky } from "../spatial/weather";
import { registerWorldFrames, type WorldFrames } from "../worldFrameScheduler";
import {
  applyIslesPose,
  type IslesCameraPose,
  blendIslesPose,
  ISLES_FOV,
  islesFrame,
  panIslesPose,
  turnIslesPose,
  zoomIslesPose,
} from "./islesCamera";
import { IslesActors, placeFigures } from "./islesActors";
import {
  bridgesGeometry,
  bridgesSignature,
  type DrawnBridge,
} from "./islesBridges";
import type { IslandDress } from "./islesGeometry";
import { IslesIslands } from "./islesIslands";
import {
  type IslesLensColors,
  type IslesLensDrawing,
  IslesLensMeshes,
} from "./islesLens";
import type { IslesScene } from "./islesModel";
import { deskSpot, islesBeaches, islesRoads } from "./islesPlaces";
import { ISLES_PALETTE } from "./islesPalette";
import { createIslesSea } from "./islesSea";
import { createIslesSky } from "./islesSky";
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
/** Roofs lift when the camera is closer than this, to show desks (D7). */
const ROOF_LIFT = 42;
/** A bridge longer than this on screen shows its runtime lanes (D4). */
const BRIDGE_CLOSE_PX = 240;

type IslesStats = {
  ready: boolean;
  frames: number;
  /** Draw calls in the last frame, every pass included. */
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  /** Live WebGL contexts the stage holds: 0 or 1. */
  contexts: number;
  islands: number;
  visibleIslands: number;
  bridges: number;
  figures: number;
  closeups: number;
  quality: "high" | "low";
  attached: boolean;
  lost: boolean;
};

declare global {
  interface Window {
    __HERDR_WORLD_ISLES__?: IslesStats;
  }
}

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
/** A press that moved less than this is a tap, not a drag. */
const TAP_SLOP = 5;
/** How dark the land turns while a lens is on. */
const LENS_DIM = 0.38;

/** What the World view's DOM drives on the stage. */
export type IslesStageHandle = Pick<
  IslesStage,
  | "project"
  | "size"
  | "distance"
  | "focus"
  | "frameIsland"
  | "frameAll"
  | "zoomStep"
  | "turnStep"
  | "onView"
  | "onTap"
  | "setLens"
>;

class IslesStage {
  readonly canvas = document.createElement("canvas");
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(ISLES_FOV, 1, 0.5, 4000);
  private readonly hemisphere = new HemisphereLight(
    ISLES_PALETTE.skyHorizon,
    ISLES_PALETTE.hemisphereGround,
    1.4,
  );
  private readonly sun = new DirectionalLight(ISLES_PALETTE.sun, 2.4);
  private readonly islandMaterial = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.92,
    metalness: 0,
  });
  private readonly sea = createIslesSea(600);
  private readonly sky = createIslesSky(SKY_RADIUS);
  private readonly weather = createIslesWeather();
  private readonly fog = new Fog(ISLES_PALETTE.skyHorizon, 200, 1200);
  private readonly lampMaterial = new MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  private readonly bridgeStructure = new Mesh(undefined, this.islandMaterial);
  private readonly bridgeLamps = new Mesh(undefined, this.lampMaterial);
  private readonly actors = new IslesActors();
  private readonly islandMeshes = new IslesIslands(
    this.scene,
    this.islandMaterial,
  );
  private readonly lens = new IslesLensMeshes();
  private shownScene: IslesScene | null = null;
  private drawnBridges: DrawnBridge[] = [];
  private bridgeKey = "";
  /** Bridges long enough on screen to show their lanes. */
  private closeBridges = new Set<string>();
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
  private composer: EffectComposer | null = null;
  private profile: IslesQualityProfile = ISLES_QUALITY_PROFILES.high;
  private frames: WorldFrames | null = null;
  private container: HTMLElement | null = null;
  private options: AttachOptions | null = null;
  private resize: ResizeObserver | null = null;
  private readonly watch = new IslesFrameWatch();
  private skyClock = createTownSky(() => this.request("state"));
  private stopQuality: () => void;
  private calm = calmPreference();
  private ambientTimer: ReturnType<typeof clock.setTimeout> | null = null;
  private restoreTimer: ReturnType<typeof clock.setTimeout> | null = null;
  private lastDraw = 0;
  /** What show() last put on screen (archipelagoKey). */
  private shownKey: string | null = null;
  /** When the next frame was first asked for by input or a moving sky. */
  private requestedAt: number | null = null;
  private ambientTime = 0;
  private activeAt = 0;
  private drag: {
    id: number;
    x: number;
    y: number;
    turn: boolean;
    /** How far it has moved, in CSS pixels: a short one is a tap. */
    travel: number;
  } | null = null;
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
  private readonly projected = new Vector3();
  disposed = false;
  readonly stats: IslesStats = {
    ready: false,
    frames: 0,
    calls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    programs: 0,
    contexts: 1,
    islands: 0,
    visibleIslands: 0,
    bridges: 0,
    figures: 0,
    closeups: 0,
    quality: "high",
    attached: false,
    lost: false,
  };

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
    this.renderer.shadowMap.type = PCFShadowMap;
    // One frame's calls across every pass, reset by draw().
    this.renderer.info.autoReset = false;
    this.scene.fog = this.fog;
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0005;
    this.scene.add(
      this.hemisphere,
      this.sun,
      this.sun.target,
      this.sea.mesh,
      this.sky.mesh,
      this.weather.points,
      this.bridgeStructure,
      this.bridgeLamps,
      this.actors.group,
      this.lens.group,
    );
    this.bridgeStructure.name = "isles-bridges";
    this.bridgeStructure.castShadow = true;
    this.bridgeStructure.receiveShadow = true;
    this.bridgeLamps.name = "isles-bridge-lamps";
    this.canvas.addEventListener("webglcontextlost", this.onLost);
    this.canvas.addEventListener("webglcontextrestored", this.onRestored);
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerup", this.onPointerUp);
    this.canvas.addEventListener("pointercancel", this.onPointerUp);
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
    this.drag = null;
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
    const key = archipelagoKey(layout, visible);
    const moved = key !== this.shownKey;
    if (!moved && scene === this.shownScene) return;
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
      };
      this.islandMeshes.set(island, dress, islandShown(island));
    }
    this.islandMeshes.keepOnly(keys);
    this.drawnBridges = islesRoads(layout, scene.bridges, islandShown).map(
      (road) => ({
        ...road,
        split:
          !road.causeway &&
          (road.bridge.disagree || this.closeBridges.has(road.bridge.island)),
      }),
    );
    this.buildBridges();
    const lights = [];
    for (const island of layout.islands) {
      if (!roomsShown(island)) continue;
      for (const plot of island.plots) {
        const look = scene.plots.get(plot.key);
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
    this.actors.setLights(lights);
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
      const shadow = this.sun.shadow.camera;
      shadow.left = shadow.bottom = -reach;
      shadow.right = shadow.top = reach;
      shadow.far = reach * 4 + 200;
      shadow.updateProjectionMatrix();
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

  private buildBridges() {
    const key = bridgesSignature(this.drawnBridges);
    if (key === this.bridgeKey) return;
    this.bridgeKey = key;
    const { structure, lamps } = bridgesGeometry(this.drawnBridges);
    this.bridgeStructure.geometry.dispose();
    this.bridgeLamps.geometry.dispose();
    if (structure) this.bridgeStructure.geometry = structure;
    if (lamps) this.bridgeLamps.geometry = lamps;
    this.bridgeStructure.visible = structure !== null;
    this.bridgeLamps.visible = lamps !== null;
    this.stats.bridges = this.drawnBridges.length;
  }

  /**
   * What depends on the camera: roofs lift when it is close, bridges long
   * on screen show their lanes, and near figures become close-ups. Judged
   * once per pose.
   */
  private judge() {
    const pose = this.pose;
    if (!pose || pose === this.judgedPose) return;
    this.judgedPose = pose;
    const roofs = pose.distance >= ROOF_LIFT;
    this.islandMeshes.showRoofs(roofs);
    const height = this.canvas.clientHeight || 1;
    const width = this.canvas.clientWidth || 1;
    const a = new Vector3();
    const b = new Vector3();
    const close = new Set<string>();
    for (const drawn of this.drawnBridges) {
      a.set(drawn.start.x, 0.6, drawn.start.z).project(this.camera);
      b.set(drawn.end.x, 0.6, drawn.end.z).project(this.camera);
      const px = Math.hypot(
        ((a.x - b.x) * width) / 2,
        ((a.y - b.y) * height) / 2,
      );
      if (px > BRIDGE_CLOSE_PX && a.z < 1 && b.z < 1)
        close.add(drawn.bridge.island);
    }
    if (
      close.size !== this.closeBridges.size ||
      [...close].some((key) => !this.closeBridges.has(key))
    ) {
      this.closeBridges = close;
      for (const drawn of this.drawnBridges)
        drawn.split =
          !drawn.causeway &&
          (drawn.bridge.disagree || close.has(drawn.bridge.island));
      this.buildBridges();
    }
    this.actors.frame(this.camera, height, this.camera.fov);
    this.stats.closeups = this.actors.closeupCount;
  }

  /** Frames the whole archipelago. */
  /** Frames every island; `fly` eases the camera there. */
  frameAll(fly = false) {
    if (!this.layout) return;
    const pose = islesFrame(
      0,
      0,
      this.layout.extent,
      this.camera.aspect,
      this.pose?.azimuth ?? 0,
    );
    if (fly) this.fly(pose);
    else {
      this.flight = null;
      this.pose = pose;
      this.wake();
    }
  }

  /** Flies the camera to frame a circle of `radius` around (x, z). */
  focus(x: number, z: number, radius: number) {
    this.fly(
      islesFrame(x, z, radius, this.camera.aspect, this.pose?.azimuth ?? 0),
    );
  }

  /** Frames one island, by key; false when there is no such island. */
  frameIsland(key: string) {
    const island = this.layout?.islands.find((one) => one.key === key);
    if (!island) return false;
    this.focus(island.x, island.z, island.radius * 1.15);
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
      ),
    );
  }

  /** One turn left (1) or right (-1). */
  turnStep(direction: 1 | -1) {
    const pose = this.flight?.to ?? this.pose;
    if (!pose) return;
    this.fly(turnIslesPose(pose, direction * TURN_STEP));
  }

  /**
   * Calls `listener` after each frame drawn from a new camera pose or stage
   * size, so the labels project again; never for frames that moved only
   * the sea. Returns the unsubscribe.
   */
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

  /**
   * Draws a lens (islesLens.ts): its pillars and beacons, and the land
   * dimmed while it is on, so the lens's marks read.
   */
  setLens(drawing: IslesLensDrawing, colors: IslesLensColors) {
    if (this.disposed || !this.lens.set(drawing, colors)) return;
    this.islandMaterial.color.setScalar(drawing.dim ? LENS_DIM : 1);
    this.request("state");
  }

  /** How far the camera stands from what it looks at, in metres. */
  get distance() {
    return this.pose?.distance ?? Number.POSITIVE_INFINITY;
  }

  /**
   * Where a world point falls on the stage, in CSS pixels from its top
   * left, and whether it is in front of the camera.
   */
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

  /** Eases the camera to `to`; at once under calm or reduced motion. */
  private fly(to: IslesCameraPose) {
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
    this.bridgeStructure.geometry.dispose();
    this.bridgeLamps.geometry.dispose();
    this.actors.dispose();
    this.lampMaterial.dispose();
    this.islandMaterial.dispose();
    this.sea.dispose();
    this.sky.dispose();
    this.weather.dispose();
    this.sun.shadow.map?.dispose();
    if (this.composer) {
      this.composer.dispose();
      for (const pass of this.composer.passes) pass.dispose();
    }
    this.composer = null;
    // Gone: its own forced context loss below must not reach onLost.
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    this.canvas.removeEventListener("webglcontextrestored", this.onRestored);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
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
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.judgedPose = null;
    this.request("state");
  }

  private applyQuality() {
    const quality = islesQuality(this.options?.phone ?? false);
    const profile = ISLES_QUALITY_PROFILES[quality];
    this.stats.quality = quality;
    if (profile.shadows !== this.sun.shadow.mapSize.x) {
      this.sun.shadow.mapSize.set(profile.shadows, profile.shadows);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.profile = profile;
    if (profile.bloom && !this.composer) {
      const composer = new EffectComposer(this.renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      composer.addPass(
        new UnrealBloomPass(new Vector2(256, 256), 0.35, 0.45, 0.86),
      );
      composer.addPass(new OutputPass());
      this.composer = composer;
    } else if (!profile.bloom && this.composer) {
      this.composer.dispose();
      for (const pass of this.composer.passes) pass.dispose();
      this.composer = null;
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
    this.light(sky);
    this.sea.time = this.ambientTime;
    const flight = this.flight;
    if (flight) {
      const t = Math.min(1, (clock.monotonic() - flight.start) / FLIGHT_MS);
      this.pose = blendIslesPose(flight.from, flight.to, t);
      if (t >= 1) this.flight = null;
    }
    this.weather.update(sky, this.pose, animated ? dt : 0);
    if (this.pose) applyIslesPose(this.camera, this.pose);
    this.camera.updateMatrixWorld();
    this.judge();
    this.sky.mesh.position.copy(this.camera.position);
    this.renderer.info.reset();
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    this.count();
    // The labels follow the camera, never the sea's motion.
    const pose = this.pose;
    const view = pose
      ? `${pose.x},${pose.z},${pose.distance},${pose.azimuth},${this.camera.aspect},${this.container.clientWidth}`
      : "";
    if (view !== this.viewKey) {
      this.viewKey = view;
      for (const listener of this.viewListeners) listener();
    }
    // What asks for the next frame: a sky easing toward a new time or
    // weather draws back to back; ambient motion every 33 ms while awake;
    // a sky that follows the clock looks again later.
    this.stopAmbient();
    if (this.flight) {
      this.asked();
      this.request("state");
    } else if (moving) {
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

  private light(sky: TownSky) {
    this.sky.apply(sky);
    this.fog.color.copy(this.sky.horizon);
    const reach = (this.layout?.extent ?? 100) + 40;
    const distance = this.pose?.distance ?? 200;
    const haze = 1 - 0.75 * sky.fog;
    this.fog.near = (distance * 0.9 + reach * 0.5) * haze;
    this.fog.far = (distance * 2.2 + reach * 2) * haze;
    this.hemisphere.color.copy(this.sky.horizon);
    this.hemisphere.intensity = 0.55 + 0.9 * (1 - sky.lights * 0.6);
    // The sun's arc from the hour, as Town's shadows fall (spatial/daylight.ts).
    const strength = Math.max(0.06, sky.sun);
    this.sun.intensity = 0.25 + 2.4 * strength * (1 - 0.6 * sky.fog);
    this.sun.color.set(sky.sun > 0.05 ? ISLES_PALETTE.sun : ISLES_PALETTE.moon);
    const angle = Math.atan2(sky.shadowY || 1, sky.shadowX || -1);
    const height = 40 + 160 * strength;
    const across = 160;
    this.sun.position.set(
      -Math.cos(angle) * across,
      height,
      -Math.sin(angle) * across,
    );
    this.sun.target.position.set(0, 0, 0);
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
    this.sun.shadow.map = null;
    this.wake();
  };

  private readonly onPageHide = (event: PageTransitionEvent) => {
    if (!event.persisted) this.dispose();
  };

  private readonly onPreferences = () => {
    this.calm = calmPreference();
    this.wake();
  };

  private readonly onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 && event.button !== 2) return;
    this.drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      turn: event.button === 2 || event.shiftKey,
      travel: event.button === 0 ? 0 : Number.POSITIVE_INFINITY,
    };
    this.flight = null;
    this.canvas.setPointerCapture?.(event.pointerId);
    this.wake();
  };

  private readonly onPointerMove = (event: PointerEvent) => {
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId || !this.pose) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    drag.travel += Math.hypot(dx, dy);
    this.pose = drag.turn
      ? turnIslesPose(this.pose, -dx * 0.006)
      : panIslesPose(this.pose, dx, dy, this.canvas.clientHeight);
    this.asked();
    this.wake();
  };

  private readonly onPointerUp = (event: PointerEvent) => {
    const drag = this.drag;
    if (drag?.id !== event.pointerId) return;
    this.drag = null;
    if (event.type === "pointerup" && drag.travel < TAP_SLOP) {
      const box = this.canvas.getBoundingClientRect();
      for (const listener of this.tapListeners)
        listener(event.clientX - box.left, event.clientY - box.top);
    }
  };

  private readonly onWheel = (event: WheelEvent) => {
    if (!this.pose || !this.layout) return;
    event.preventDefault();
    this.flight = null;
    this.pose = zoomIslesPose(
      this.pose,
      Math.exp(event.deltaY * 0.0015),
      this.layout.extent,
    );
    this.asked();
    this.wake();
  };
}

function preventDefault(event: Event) {
  event.preventDefault();
}

function calmPreference() {
  return readOfficePreferences(worldLocalStorage).townCalm;
}

let stage: IslesStage | null = null;

/** Whether any island has a room (a non-civic plot). */
const hasRooms = (layout: ArchipelagoLayout) =>
  layout.islands.some((island) =>
    island.plots.some((plot) => plot.kind !== "civic"),
  );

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
