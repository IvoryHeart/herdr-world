import {
  ACESFilmicToneMapping,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector2,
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
import { type ArchipelagoLayout, archipelagoKey } from "../spatial/islands";
import { createTownSky } from "../spatial/weather";
import { registerWorldFrames, type WorldFrames } from "../worldFrameScheduler";
import {
  applyIslesPose,
  type IslesCameraPose,
  ISLES_FOV,
  islesFrame,
  panIslesPose,
  turnIslesPose,
  zoomIslesPose,
} from "./islesCamera";
import { islandGeometry, islandSignature } from "./islesGeometry";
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
  private readonly islands = new Map<
    string,
    { mesh: Mesh; signature: string }
  >();
  private layout: ArchipelagoLayout | null = null;
  private pose: IslesCameraPose | null = null;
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
  } | null = null;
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
    );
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

  /** Shows a layout; `visible` holds the islands the Hosts filter keeps. */
  show(layout: ArchipelagoLayout, visible: ReadonlySet<string>) {
    if (this.disposed) return;
    // Nothing on screen changed: no rebuild, no frame, no waking (D2).
    const key = archipelagoKey(layout, visible);
    if (key === this.shownKey) return;
    this.shownKey = key;
    const first = this.layout === null;
    this.layout = layout;
    const keys = new Set<string>();
    for (const island of layout.islands) {
      keys.add(island.key);
      const signature = islandSignature(island);
      let entry = this.islands.get(island.key);
      if (!entry) {
        const mesh = new Mesh(islandGeometry(island), this.islandMaterial);
        mesh.name = `isles-island:${island.key}`;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        entry = { mesh, signature };
        this.islands.set(island.key, entry);
        this.scene.add(mesh);
      } else if (entry.signature !== signature) {
        entry.mesh.geometry.dispose();
        entry.mesh.geometry = islandGeometry(island);
        entry.signature = signature;
      }
      entry.mesh.position.set(island.x, 0, island.z);
      entry.mesh.visible = island.group === null || visible.has(island.key);
    }
    for (const [key, entry] of this.islands)
      if (!keys.has(key)) {
        this.scene.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        this.islands.delete(key);
      }
    const reach = layout.extent + 20;
    this.sea.resize(Math.max(600, reach * 8));
    const shadow = this.sun.shadow.camera;
    shadow.left = shadow.bottom = -reach;
    shadow.right = shadow.top = reach;
    shadow.far = reach * 4 + 200;
    shadow.updateProjectionMatrix();
    this.stats.islands = layout.islands.length;
    this.stats.visibleIslands = layout.islands.filter(
      (island) => this.islands.get(island.key)?.mesh.visible,
    ).length;
    if (first || !this.pose) this.frameAll();
    this.wake();
  }

  /** Frames the whole archipelago. */
  frameAll() {
    if (!this.layout) return;
    this.pose = islesFrame(
      0,
      0,
      this.layout.extent,
      this.camera.aspect,
      this.pose?.azimuth ?? 0,
    );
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
    for (const entry of this.islands.values()) entry.mesh.geometry.dispose();
    this.islands.clear();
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
    this.weather.update(sky, this.pose, animated ? dt : 0);
    if (this.pose) applyIslesPose(this.camera, this.pose);
    this.sky.mesh.position.copy(this.camera.position);
    this.renderer.info.reset();
    if (this.composer) this.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    this.count();
    // What asks for the next frame: a sky easing toward a new time or
    // weather draws back to back; ambient motion every 33 ms while awake;
    // a sky that follows the clock looks again later.
    this.stopAmbient();
    if (moving) {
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
    };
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
    this.pose = drag.turn
      ? turnIslesPose(this.pose, -dx * 0.006)
      : panIslesPose(this.pose, dx, dy, this.canvas.clientHeight);
    this.asked();
    this.wake();
  };

  private readonly onPointerUp = (event: PointerEvent) => {
    if (this.drag?.id === event.pointerId) this.drag = null;
  };

  private readonly onWheel = (event: WheelEvent) => {
    if (!this.pose || !this.layout) return;
    event.preventDefault();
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
