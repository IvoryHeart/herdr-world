import {
  ACESFilmicToneMapping,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from "three";
import { clock } from "../../clock";
import { detectShortcutPlatform } from "../../shortcutBindings";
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
import type { IslesCameraPose } from "./islesCamera";
import { IslesBloom } from "./islesBloom";
import { createIslesGlow } from "./islesGlow";
import { createIslesGrass } from "./islesGround";
import { createIslesRoofMaterial } from "./islesHouses";
import { IslesActors, islesDeskLights, placeFigures } from "./islesActors";
import { IslesBridgeMeshes } from "./islesBridges";
import type { IslandDress } from "./islesGeometry";
import { type IslesBusDrawing, IslesBusMeshes } from "./islesBusMeshes";
import { IslesLights } from "./islesLighting";
import { IslesDelivery, type IslesDeliveryDrawing } from "./islesDelivery";
import { hasRooms, IslesIslands } from "./islesIslands";
import {
  type IslesLensColors,
  type IslesLensDrawing,
  IslesLensMeshes,
} from "./islesLens";
import type { IslesScene } from "./islesModel";
import type { IslesInPlaceDrawing } from "./islesInPlaceMeshes";
import { islesBeaches, islesRoads } from "./islesPlaces";
import { islesGhostIds } from "./islesOpen";
import { ISLES_SELECTED, IslesHoverMark } from "./islesHoverMark";
import type { IslesShape } from "./islesTargets";
import { IslesStageCamera } from "./islesStageCamera";
import { IslesStageInput } from "./islesStageInput";
import { IslesStagePlace } from "./islesStagePlace";
import { type IslesSigns, IslesStageSigns } from "./islesStageSigns";
import { IslesStageRoom } from "./islesStageRoom";
import type { IslesCampusDrawing } from "./islesCampus";
import type { RoomOpening } from "../spatial/makeRoom";
import { setMakeRoom } from "../spatial/play/shownAt";
import { createIslesSea } from "./islesSea";
import { createIslesSky } from "./islesSky";
import {
  countIslesFrame,
  type IslesStats,
  islesStatsAtStart,
} from "./islesStats";
import { createIslesWeather } from "./islesWeather";
import { islesQuality, subscribeIslesQuality } from "./visualQuality";
import {
  IslesFrameWatch,
  islesFrameSample,
  ISLES_QUALITY_PROFILES,
  type IslesQualityProfile,
} from "./visualQualityWatch";
import {
  AMBIENT_AWAKE_MS,
  AMBIENT_FRAME_MS,
  LENS_DIM,
  RESTORE_MS,
  SKY_RADIUS,
} from "./islesStageTuning";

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

type AttachOptions = {
  phone: boolean;
  /** The context was lost and did not come back: the stage is gone. */
  onLost(): void;
};

export type { IslesStageHandle } from "./islesStageHandle";

/** The page's 3D stage; the view drives it through IslesStageHandle. */
export class IslesStage extends IslesStageCamera {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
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
  private readonly place = new IslesStagePlace(
    this.islandMaterial,
    this.glow.material,
  );
  /** The buildings open on one floor, and the room the town makes. */
  private readonly room = new IslesStageRoom(this.islandMaterial, this.glow);
  private roomPlaced = 0;
  /** What stands on the layout, to place again as the town moves. */
  private standing: {
    roads: Parameters<IslesBridgeMeshes["set"]>[0];
    lights: ReturnType<typeof islesDeskLights>;
    figures: ReturnType<typeof placeFigures>;
  } = { roads: [], lights: [], figures: [] };
  private lensArgs: [IslesLensDrawing, IslesLensColors] | null = null;
  private deliveryDrawn: IslesDeliveryDrawing | null = null;
  private busDrawn: IslesBusDrawing | null = null;
  private hovered: IslesShape | null = null;
  private ringed: IslesShape | null = null;
  private readonly hoverMark = new IslesHoverMark();
  private readonly signs = new IslesStageSigns();
  /** The buildings drawn see-through, or not at all, before the one meant. */
  private ghosts: readonly string[] = [];
  private readonly selectMark = new IslesHoverMark(ISLES_SELECTED);
  private shownArgs: Parameters<IslesStage["show"]> | null = null;
  private shownScene: IslesScene | null = null;
  /** The pose the last close-ups, roofs and bridges were judged for. */
  private judgedPose: IslesCameraPose | null = null;
  /**
   * The pose framing a layout with no rooms yet (startup, a reconnect),
   * while the camera has not moved from it: the first layout with rooms
   * frames again, as machines' islands take their slots once observed.
   */
  private emptyFrame: string | null = null;
  private bloom: IslesBloom | null = null;
  private profile: IslesQualityProfile = ISLES_QUALITY_PROFILES.high;
  private frames: WorldFrames | null = null;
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
  private readonly listening = new AbortController(); // gone with the stage
  /** Pans, turns, pinches, taps and hovers (islesStageInput.ts). */
  private readonly input = new IslesStageInput(
    this.canvas,
    (move) => this.moveBy(move),
    this.listening.signal,
    detectShortcutPlatform() === "mac",
  );
  /** The pose and size the labels last projected from. */
  private viewKey = "";
  private readonly viewListeners = new Set<() => void>();
  disposed = false;
  readonly stats: IslesStats = islesStatsAtStart();

  constructor() {
    super();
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
      this.place.meshes.group,
      this.room.campuses.group,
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
      this.signs.group,
      this.selectMark.group,
    );
    const on = { signal: this.listening.signal };
    const canvas = this.canvas;
    canvas.addEventListener("webglcontextlost", this.onLost, on);
    canvas.addEventListener("webglcontextrestored", this.onRestored, on);
    window.addEventListener("pagehide", this.onPageHide, on);
    const preferences = WORLD_OFFICE_PREFERENCES_CHANGED_EVENT;
    window.addEventListener(preferences, this.onPreferences, on);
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
    this.input.reset();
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
    this.place.meshes.harnesses = scene.harnesses;
    this.shownKey = key;
    this.shownScene = scene;
    const first = this.layout === null;
    const refill =
      this.emptyFrame !== null &&
      this.emptyFrame === JSON.stringify(this.pose) &&
      hasRooms(layout);
    this.layout = layout;
    const byKey = new Map(layout.islands.map((island) => [island.key, island]));
    // Beaches use the unfiltered bridges: the Hosts filter moves no gate.
    const beaches = islesBeaches(layout, scene.bridges);
    // The home island always shows, with its civic places; an island's
    // rooms, agents and lights show while the Hosts filter keeps its group.
    const roomsShown = (island: IslandLayout) =>
      island.group === null || visible.has(island.key);
    const islandShown = (island: IslandLayout) =>
      island.home || roomsShown(island);
    const keys = new Set<string>();
    const { cut } = this.place;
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
        cut: island.home ? cut : undefined,
        roofless: this.roofless,
      };
      this.islandMeshes.set(island, dress, islandShown(island));
    }
    this.islandMeshes.keepOnly(keys);
    const figures = scene.agents.filter((agent) => {
      const island = byKey.get(agent.island);
      return island ? roomsShown(island) : false;
    });
    this.actors.setWalks(scene.walks ?? []);
    this.standing = {
      roads: islesRoads(layout, scene.bridges, islandShown),
      lights: islesDeskLights(layout, scene, roomsShown, cut),
      figures: placeFigures(figures, byKey, beaches, scene.plots),
    };
    this.makeRules();
    this.stand();
    this.judgedPose = null;
    this.stats.figures = figures.length;
    if (moved) {
      const reach = layout.extent + 20;
      this.sea.resize(Math.max(600, reach * 8));
      this.sea.setShores(layout.islands, this.room.openings);
      this.stats.islands = layout.islands.length;
      this.stats.visibleIslands = layout.islands.filter((island) =>
        this.islandMeshes.shown(island.key),
      ).length;
      if (first || !this.pose || refill) {
        this.frameStart();
        this.emptyFrame = hasRooms(layout) ? null : JSON.stringify(this.pose);
      } else this.frameMore();
      this.wake();
    } else this.request("state");
  }

  /** Bridges, the desks' lights, figures and signs, where they are drawn now. */
  private stand() {
    const { roads, lights, figures } = this.standing;
    this.stats.bridges = this.bridges.set(roads);
    this.actors.setLights(this.room.lights(lights));
    this.actors.setFigures(this.room.figures(figures));
    if (this.layout) this.signs.lay(this.layout);
    this.hideNames();
  }

  /**
   * The campuses on screen (islesPlaceController.ts), opening, open or
   * closing; `shut`: every other the view knows, drawn while roofs are off.
   */
  setCampuses(
    drawings: readonly IslesCampusDrawing[],
    shut: readonly IslesCampusDrawing[] = [],
  ) {
    if (this.disposed) return;
    this.room.set(drawings, shut);
    this.makeRules();
    this.request("state");
  }

  /**
   * The town makes room (spatial/makeRoom.ts): how far each building stands
   * open now, and once the movement is over. What it moves is placed again
   * with the next frame.
   */
  makeRoom(openings: readonly RoomOpening[], settled = openings) {
    if (this.disposed || !this.room.move(openings, settled)) return;
    this.islandMeshes.makeRoom(this.room.openings);
    // An open Warehouse shows its own trucks, on its floor.
    this.delivery.showTrucks(
      !this.room.openings.some(({ key }) => key === "warehouse"),
    );
    this.makeRules();
    this.asked();
    this.wake();
  }

  private makeRules() {
    const { now, then } = this.room.rules(this.layout, this.standing.roads);
    setMakeRoom(now);
    // Closing, all goes back to where the layout has it.
    this.landed = then ?? (now && ((spot) => spot));
  }

  /** Places all that stands on the layout again, once a step of the room made. */
  private standAgain() {
    if (this.roomPlaced === this.room.version) return;
    this.roomPlaced = this.room.version;
    this.stand();
    this.sea.setShores(this.layout?.islands ?? [], this.room.openings);
    const now = clock.monotonic();
    if (this.deliveryDrawn)
      this.delivery.set(this.deliveryDrawn, now, this.still());
    if (this.busDrawn) this.bus.set(this.busDrawn);
    if (this.lensArgs) this.lens.set(...this.lensArgs);
    this.hoverMark.set(this.hovered);
    this.selectMark.set(this.ringed);
    this.place.meshes.set(this.place.meshes.open);
    this.judgedPose = null;
  }

  /** What depends on the camera, judged once per pose: roofs lift close up, long bridges show lanes, near figures turn close-ups, plots cut away. */
  private judge() {
    const pose = this.pose;
    if (!pose || pose === this.judgedPose) return;
    this.judgedPose = pose;
    const to = this.flight?.to ?? pose;
    if (this.place.judge(this.layout, to)) this.refresh();
    this.islandMeshes.showRoofs(!this.open);
    this.actors.openHouses(this.open);
    const height = this.canvas.clientHeight || 1;
    const width = this.canvas.clientWidth || 1;
    this.bridges.judge(this.camera, width, height);
    this.actors.frame(this.camera, height, this.camera.fov);
    this.stats.closeups = this.actors.closeupCount;
  }

  /**
   * Takes every building's roof and upper walls off, however far the camera
   * stands, or puts them back: the islands draw the insides of what a close-up
   * leaves shut (islesFloorplan.ts), and the places that open on one floor
   * stand in their walls as small as they fit.
   */
  setRoofless(off: boolean) {
    if (this.disposed || !this.takeRoofs(off)) return;
    this.room.roofless(off);
    this.judgedPose = null;
    this.refresh();
    this.wake();
  }

  /** Straight down, the desks' screens lie flat to be read. */
  override lookDown(on: boolean) {
    super.lookDown(on);
    this.actors.layScreens(on);
    this.judgedPose = null;
    this.request("state");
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
    return this.input.onTap(listener);
  }

  /** Calls `listener` as a mouse moves over the stage with no button down, in CSS pixels; null as it leaves. */
  onHover(listener: (at: { x: number; y: number } | null) => void) {
    return this.input.onHover(listener);
  }

  /** Calls `listener` for what the hands do on the stage (islesGesture.ts), in page pixels; `grab`: the figure a press could pick up. */
  onHands(...args: Parameters<IslesStageInput["onHands"]>) {
    return this.input.onHands(...args);
  }

  /** Takes a press on a label over the canvas as the canvas's own. */
  takePointer(event: PointerEvent) {
    this.input.take(event);
  }

  /** The phone's Select: one finger draws a box. */
  setSelecting(on: boolean) {
    this.input.setSelecting(on);
  }

  /** Escape: ends the box or carry under way. */
  cancelHands() {
    this.input.cancel();
  }

  /** The names on the roofs, the lights, the selection and a carry's answers (islesStageSigns.ts). */
  setSigns(signs: Partial<IslesSigns>) {
    if (!this.disposed && this.signs.set(signs, this.layout))
      this.request("state");
  }

  /** A roof cut away, see-through or opened in place carries no name. */
  private hideNames() {
    const open = this.room.openings.map(({ key }) => key);
    this.signs.hide(new Set([...this.place.cut, ...this.ghosts, ...open]));
  }

  /** Draws the buildings `keys` see-through, `gone` ones not (islesSight). */
  setGhosts(keys: readonly string[], gone?: ReadonlySet<string>) {
    this.ghosts = keys;
    this.hideNames();
    const ids = islesGhostIds(keys, gone);
    if (this.islandMeshes.ghost(ids)) this.request("state");
  }

  /** Outlines the hovered figure or desk (islesHoverMark.ts), or nothing. */
  setHoverMark(shape: IslesShape | null) {
    this.hovered = shape;
    if (!this.disposed && this.hoverMark.set(shape)) this.request("state");
  }

  /** Rings the selected figure, or nothing. */
  setSelectMark(shape: IslesShape | null) {
    this.ringed = shape;
    if (!this.disposed && this.selectMark.set(shape)) this.request("state");
  }

  /** Draws a lens (islesLens.ts): its pillars and beacons, and the land dimmed while it is on, so the lens's marks read. */
  setLens(drawing: IslesLensDrawing, colors: IslesLensColors) {
    this.lensArgs = [drawing, colors];
    if (this.disposed || !this.lens.set(drawing, colors)) return;
    this.islandMaterial.color.setScalar(drawing.dim ? LENS_DIM : 1);
    this.islandMeshes.tint(drawing.dim ? LENS_DIM : 1);
    this.request("state");
  }

  /** The Warehouse yard's trucks and the harbour (islesDelivery.ts): a truck drives only because its bay changed or it merged; at once under calm. */
  setDelivery(drawing: IslesDeliveryDrawing) {
    if (this.disposed) return;
    this.deliveryDrawn = drawing;
    this.delivery.set(drawing, clock.monotonic(), this.still());
    this.stats.trucks = this.delivery.truckCount;
    this.request("state");
  }

  /** The bin bus and its stops' riders (islesBusMeshes.ts): drawn each frame while it drives; under calm, set again each second. */
  setBus(drawing: IslesBusDrawing) {
    if (this.disposed) return;
    this.busDrawn = drawing;
    this.bus.set(drawing);
    this.request("state");
  }

  /** A place opened in place (islesPlaceController.ts), drawn instead of its massing. */
  setPlace(drawing: IslesInPlaceDrawing | null) {
    const changed = this.place.set(drawing);
    this.placeOpen = this.place.key !== null;
    this.delivery.walk(drawing?.pier ?? null);
    if (changed) this.refresh();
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
    this.place.motion = { open, rise };
    this.request("state");
  }

  /** Where a truck stands now, for its label. */
  truckAt(key: string) {
    return this.delivery.truckAt(key, clock.monotonic());
  }

  /** Releases the context and everything it holds; the stage is gone. */
  dispose() {
    if (this.disposed) return;
    this.detach();
    this.disposed = true;
    if (this.restoreTimer !== null) clock.clearTimeout(this.restoreTimer);
    this.stopQuality();
    this.skyClock.dispose();
    this.islandMeshes.dispose();
    this.lens.dispose();
    this.hoverMark.dispose();
    this.signs.dispose();
    this.selectMark.dispose();
    this.delivery.dispose();
    this.bus.dispose();
    this.place.dispose();
    this.room.dispose();
    setMakeRoom(null);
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
    this.listening.abort();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.stats.contexts = 0;
    this.stats.ready = false;
    if (stage === this) stage = null;
  }

  protected still() {
    return this.calm || this.frames?.motionAllowed === false;
  }

  protected request(kind: "state" | "motion") {
    this.frames?.request(kind);
  }

  /** Input or a moving sky asks for the next frame: note when, once. */
  protected asked() {
    this.requestedAt ??= clock.monotonic();
  }

  /** An interaction or a change: draw, and let ambient motion run a while. */
  protected wake() {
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
      place: this.place.motion.open,
    });
    this.sky.apply(look, this.ambientTime);
    this.bloom?.night(look.night);
    this.glow.night(look.night);
    this.sea.light(look);
    this.place.frame(look.night, this.pose?.azimuth ?? 0);
    this.sea.time = this.ambientTime;
    this.standAgain();
    const steering = this.steer(dt);
    this.weather.update(sky, this.pose, animated ? dt : 0);
    const bus = this.bus.frame();
    this.stats.riders = this.bus.waiting;
    const walking = this.actors.walk(clock.monotonic(), this.stats);
    const driving =
      this.delivery.frame(clock.monotonic(), this.ambientTime, animated) ||
      walking ||
      (bus && !this.still());
    this.aimCamera();
    this.judge();
    this.signs.frame(
      this.camera,
      this.size.height,
      !this.open,
      this.roofless,
      this.down ? (this.pose?.azimuth ?? 0) : null,
    );
    this.sky.mesh.position.copy(this.camera.position);
    this.renderer.info.reset();
    if (this.bloom?.shown) this.bloom.composer.render(dt);
    else this.renderer.render(this.scene, this.camera);
    countIslesFrame(this.stats, this.renderer.info);
    // The labels follow the camera, never the sea's motion.
    const pose = this.pose;
    const view = pose
      ? `${pose.x},${pose.y},${pose.z},${pose.distance},${pose.azimuth},${pose.elevation},${this.camera.aspect},${this.container.clientWidth},${this.room.version},${this.roofless}`
      : "";
    if (view !== this.viewKey) {
      this.viewKey = view;
      for (const listener of this.viewListeners) listener();
    }
    // What asks for the next frame: a sky easing toward a new time or
    // weather draws back to back; ambient motion every 33 ms while awake;
    // a sky that follows the clock looks again later.
    this.stopAmbient();
    if (steering || driving) {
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
