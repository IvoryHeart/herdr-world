import { PerspectiveCamera, Vector3 } from "three";
import { clock } from "../../clock";
import type { ArchipelagoLayout } from "../spatial/islands";
import { shownAt } from "../spatial/play/shownAt";
import type { SpatialWheel } from "../spatial/wheel";
import {
  applyIslesPose,
  blendIslesPose,
  ISLES_FOV,
  ISLES_PLACE_MIN,
  type IslesCameraPose,
  islesCampusPose,
  islesFitInBand,
  type IslesFrameBand,
  islesFrame,
  islesFramedStill,
  islesHousePose,
  islesIslandPose,
  islesLayoutBox,
  islesPlacePose,
  islesPoseInBand,
  islesReadableDistance,
  islesWorldPose,
  panIslesPose,
  turnIslesPose,
  zoomIslesPose,
} from "./islesCamera";
import { movedIslesPose } from "./islesGesture";
import { islesNameSpans } from "./islesLabels";
import { islesOpeningPose } from "./islesOpening";
import type { IslesRect } from "./islesPlaceController";
import { islesRayAt } from "./islesSight";
import type { IslesCameraLevel } from "./islesStageHandle";
import type { IslesStageMove } from "./islesStageInput";
import {
  FLIGHT_MS,
  ISLES_ROOM_MS,
  islesOpensWithin,
  ROOF_LIFT,
  TURN_STEP,
  ZOOM_STEP,
} from "./islesStageTuning";
import { type IslesPoseBounds, IslesWheelZoom } from "./islesWheelZoom";

/** What is shown stands this far inside the free screen, in pixels, its name with it. */
const IN_VIEW = 32;

/**
 * The stage's camera (world-view design D2, D7): its pose, its flights to a
 * target, an island or an open place and back, the wheel's and the
 * gestures' moves, and where a spot of the layout falls on screen. It draws
 * nothing; the stage (islesStage.ts) draws the frames it asks for. Spots
 * come in as the layout has them and are aimed at where they are drawn
 * (spatial/play/shownAt.ts).
 */
export abstract class IslesStageCamera {
  readonly canvas = document.createElement("canvas");
  protected readonly camera = new PerspectiveCamera(ISLES_FOV, 1, 0.5, 4000);
  protected container: HTMLElement | null = null;
  protected layout: ArchipelagoLayout | null = null;
  protected pose: IslesCameraPose | null = null;
  /** The camera flying to a target, eased from `from` to `to`. */
  protected flight: {
    from: IslesCameraPose;
    to: IslesCameraPose;
    start: number;
    ms: number;
  } | null = null;
  /** Closer than this the houses open: ROOF_LIFT, or a house close-up's. */
  protected lift = ROOF_LIFT;
  /** A place stands open: the camera may come closer. */
  protected placeOpen = false;
  /** Where the camera was when a place opened, to settle back to. */
  private beforePlace: IslesCameraPose | null = null;
  /** The framing of a building open on one floor, while the camera keeps it. */
  private ground: IslesCameraPose | null = null;
  /** Where spots will be drawn once a movement under way is over. */
  protected landed:
    | ((spot: { x: number; z: number }) => {
        x: number;
        z: number;
      })
    | null = null;
  private shift: [number, number, number] = [0, 0, 1];
  private band: IslesFrameBand | null = null;
  private framed: string | null = null;
  /** The framing that still stands is a lone island's opening one. */
  private opening = false;
  private readonly wheelZoom = new IslesWheelZoom();
  private readonly projected = new Vector3();

  /** Calm or reduced motion: the camera cuts instead of flying. */
  protected abstract still(): boolean;
  /** Asks for a frame. */
  protected abstract request(kind: "state" | "motion"): void;
  /** Input asked for the next frame. */
  protected abstract asked(): void;
  /** The camera moved: draw, and let ambient motion run a while. */
  protected abstract wake(): void;

  /** Where the view starts: near a lone island's rooms (islesOpening.ts), or over every island. */
  protected frameStart() {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const pose =
      this.layout && islesOpeningPose(this.layout, w || 1, h || 1, this.band);
    if (!pose) return this.frameAll();
    this.opening = true;
    this.framed = JSON.stringify(pose);
    this.frame(pose);
  }

  /** The layout changed: a start over one island that nobody moved from shows them all once there are more. */
  protected frameMore() {
    if (
      this.opening &&
      (this.layout?.islands.length ?? 0) > 1 &&
      islesFramedStill(this.framed, this.pose, this.flight?.to)
    )
      this.frameAll(true);
  }

  /**
   * Where `spot` of the layout comes to stand: a camera sent there while
   * the town still moves flies to where it will be, not to where it is.
   */
  private landing<T extends { x: number; z: number }>(spot: T): T {
    return this.landed ? { ...spot, ...this.landed(spot) } : shownAt(spot);
  }

  /** Frames every island in the band left free; `fly` eases the camera there. */
  frameAll(fly = false) {
    if (!this.layout) return;
    this.opening = false;
    // The prototype's start: the archipelago's box at its pitch and turn.
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const islands = this.layout.islands.map((one) => this.landing(one));
    const box = islesLayoutBox(islands);
    const names = islesNameSpans(islands);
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
    if (!islesFramedStill(this.framed, this.pose, to)) return;
    if (this.opening) this.frameStart();
    else this.frameAll(!!to);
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
    const at = this.landing({ x, z });
    this.flyClose(islesFrame(at.x, at.z, radius, this.camera.aspect, turn));
  }

  /** Closes in on one room's house, as the prototype's `focusOnHouse`. */
  focusHouse(x: number, z: number, tower: number) {
    const { aspect } = this.camera;
    const at = this.landing({ x, z });
    this.flyClose(
      islesHousePose(at.x, at.z, tower, this.pose?.azimuth ?? 0, aspect),
      true,
    );
  }

  /** Flies to a close-up, in a phone's free band (islesCamera.ts). */
  private flyClose(close: IslesCameraPose, house = false) {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    const pose = islesPoseInBand(close, w || 1, h || 1, this.band);
    this.lift = islesOpensWithin(pose, house);
    this.fly(pose);
  }

  /** Frames one island, by key; false when there is no such island. */
  frameIsland(key: string) {
    const island = this.layout?.islands.find((one) => one.key === key);
    if (!island) return false;
    const { aspect } = this.camera;
    const h = this.canvas.clientHeight;
    this.flyClose(
      islesIslandPose(this.landing(island), aspect, this.pose?.azimuth, h),
    );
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
        this.placeOpen ? ISLES_PLACE_MIN : undefined,
      ),
    );
  }

  /** One turn: 1 turns the scene clockwise on screen (Turn right), -1 back. */
  turnStep(direction: 1 | -1) {
    const pose = this.flight?.to ?? this.pose;
    if (!pose) return;
    this.fly(turnIslesPose(pose, direction * TURN_STEP));
  }

  /** The camera's ray through (x, y) on the stage, in CSS pixels: it runs through what is drawn (islesSight.ts judges it so). */
  rayAt(x: number, y: number) {
    const size = this.container;
    return islesRayAt(this.camera, x, y, size?.clientWidth, size?.clientHeight);
  }

  /** The houses stand open: the roofs lifted close up. */
  get open() {
    return this.distance < this.lift;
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

  /** Where a spot of the layout is drawn on the stage, in CSS pixels from its top left, and whether it is in front of the camera. */
  project(x: number, y: number, z: number) {
    const at = shownAt({ x, z });
    const point = this.projected.set(at.x, y, at.z).project(this.camera);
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

  /**
   * Settle in front of an open level's rectangle; with null, back where the
   * camera was before, or (`stay`: the user's zoom stepped out) where it is.
   */
  settlePlace(rect: IslesRect | null, stay = false) {
    const pose = this.flight?.to ?? this.pose;
    if (!pose) return;
    if (rect) {
      this.beforePlace ??= pose;
      const at = this.landing(rect);
      this.ground = null;
      this.fly(islesPlacePose(at, this.camera.aspect, at.turn, at.pitch));
      return;
    }
    const back = stay
      ? islesWorldPose(pose, this.camera.aspect)
      : this.beforePlace;
    const ms = this.ground ? ISLES_ROOM_MS : FLIGHT_MS;
    this.beforePlace = null;
    this.ground = null;
    if (back) this.fly(back, ms);
  }

  /**
   * Settles over a building opened on one floor, `ground` where it lies once
   * open, in the screen's free `band`. `keep`: only the band changed, so a
   * camera the user moved since stays.
   */
  settleGround(
    ground: { x: number; z: number; w: number; d: number },
    band: IslesFrameBand | null,
    keep = false,
  ) {
    const pose = this.flight?.to ?? this.pose;
    if (!pose || (keep && pose !== this.ground)) return;
    this.beforePlace ??= pose;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.ground = islesCampusPose(ground, { w: w || 1, h: h || 1 }, band);
    this.fly(this.ground, ISLES_ROOM_MS);
  }

  /**
   * Brings a spot of the layout in the open building into view. A camera
   * that shows it already stays; one the user moved off it frames the
   * building again, or the spot itself where the building is larger than
   * the screen.
   */
  seeOnGround(
    spot: { x: number; z: number },
    ground: { x: number; z: number; w: number; d: number },
    band: IslesFrameBand | null,
  ) {
    const pose = this.flight?.to ?? this.pose;
    const at = this.landing(spot);
    if (!pose || this.holds(pose, at, band)) return;
    this.settleGround(ground, band);
    const framed = this.ground!;
    if (this.holds(framed, at, band)) return;
    const { clientWidth: w, clientHeight: h } = this.canvas;
    this.ground = panIslesPose(
      { ...framed, x: at.x, z: at.z },
      ((band?.right ?? w) - w) / 2,
      ((band?.top ?? 0) + (band?.bottom ?? h) - h) / 2,
      h || 1,
    );
    this.fly(this.ground, ISLES_ROOM_MS);
  }

  /** Whether `pose` shows what stands at `at` in the free `band`, at most a zoom step smaller than a building opens. */
  private holds(
    pose: IslesCameraPose,
    at: { x: number; z: number },
    band: IslesFrameBand | null,
  ) {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (pose.distance > islesReadableDistance(h || 1) / ZOOM_STEP) return false;
    const scout = new PerspectiveCamera(ISLES_FOV, (w || 1) / (h || 1));
    applyIslesPose(scout, pose);
    scout.updateMatrixWorld();
    const point = new Vector3(at.x, 0, at.z).project(scout);
    const x = ((point.x + 1) / 2) * w;
    const y = ((1 - point.y) / 2) * h;
    return (
      Math.abs(point.z) < 1 &&
      x >= IN_VIEW &&
      x <= (band?.right ?? w) - IN_VIEW &&
      y >= (band?.top ?? 0) + IN_VIEW &&
      y <= (band?.bottom ?? h) - IN_VIEW
    );
  }

  /**
   * Where the camera stands or flies to, and its roofs' lift (Escape). From
   * an open building that is where it stood before: going elsewhere closes
   * the building.
   */
  level(): IslesCameraLevel | null {
    const pose = this.beforePlace ?? this.flight?.to ?? this.pose;
    return pose ? { pose, lift: this.lift } : null;
  }

  /** Flies back to a level `level()` gave, its roofs as they were. */
  back(level: IslesCameraLevel) {
    this.lift = level.lift;
    this.fly(level.pose);
  }

  /** Eases the camera to `to`; at once under calm or reduced motion. */
  fly(to: IslesCameraPose, ms = FLIGHT_MS) {
    if (!this.pose || this.still()) {
      this.flight = null;
      this.pose = to;
    } else this.flight = { from: this.pose, to, start: clock.monotonic(), ms };
    this.asked();
    this.wake();
  }

  /** A wheel or trackpad over the view and its overlays (islesWheelZoom.ts). */
  wheel(wheel: SpatialWheel, client: { x: number; y: number }) {
    if (!this.pose || !this.layout) return;
    this.flight = null;
    this.pose = this.wheelZoom.wheel(this.pose, wheel, client, this.canvas);
    this.asked();
    this.wake();
  }

  /** What a camera move may reach now. */
  private bounds(): IslesPoseBounds {
    return {
      extent: this.layout?.extent ?? 0,
      nearest: this.placeOpen ? ISLES_PLACE_MIN : undefined,
      height: this.canvas.clientHeight,
    };
  }

  /** Carries out one of the pointer's camera moves. */
  protected moveBy(move: IslesStageMove) {
    if (move.type === "stop") {
      this.flight = null;
      this.wake();
      return;
    }
    if (!this.pose || !this.layout) return;
    this.pose = movedIslesPose(this.pose, move, this.bounds());
    this.asked();
    this.wake();
  }

  /** One frame of the wheel's zoom and the flight, `dt` seconds on; whether the camera still moves. */
  protected steer(dt: number) {
    const zoomed = this.wheelZoom.frame(this.pose, dt || 1 / 60, this.bounds());
    if (zoomed) this.pose = zoomed;
    const flight = this.flight;
    if (flight) {
      const t = Math.min(1, (clock.monotonic() - flight.start) / flight.ms);
      this.pose = t < 1 ? blendIslesPose(flight.from, flight.to, t) : flight.to;
      if (t >= 1) this.flight = null;
    }
    return this.flight !== null || this.wheelZoom.active || zoomed !== null;
  }

  /** Puts the camera where its pose says, for the frame about to be drawn. */
  protected aimCamera() {
    if (this.pose)
      applyIslesPose(this.camera, this.pose, this.shift, this.size.height);
    this.camera.updateMatrixWorld();
  }
}
