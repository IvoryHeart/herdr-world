import type { ReactNode } from "react";
import { clock } from "../../clock";
import {
  type InPlaceControl,
  type InPlaceDriver,
  type InPlaceNav,
  type TownInPlaceEntry,
  type TownInPlaceLevel,
  TownInPlaceMotion,
  TownInPlaceState,
} from "../spatial/inPlace";
import { openPlace } from "../spatial/openPlace";
import { islesStill } from "./islesCalm";
import { ROOM_OPENINGS, type RoomRect } from "../spatial/makeRoom";
import type { IslesCampusDrawing } from "./islesCampus";
import type { IslesInPlaceDrawing } from "./islesInPlaceMeshes";
import type { IslesStageHandle } from "./islesStage";
import { ISLES_ROOM_MS } from "./islesStageTuning";
import type { IslesFrameBand } from "./islesCamera";

/**
 * Places that open in place in the World view (world-view design D7, task
 * 6.1), on the mechanism every spatial view shares (spatial/inPlace.ts: the
 * state, motion, path and entry rules, and the open place kept across a
 * view switch). Pressing a place settles the camera in front of it, its
 * front wall and roof fade to show the first level while the rest of the
 * world dims under closer fog, and a second level grows upward and folds
 * back. Back, Escape and the path step out one level at a time and Close
 * leaves at once; an open place stays open until the user closes it, so
 * zooming, panning or turning the camera never closes it (#1665).
 *
 * A building on one floor opens as a campus instead (IslesCampusPlace): the
 * town slides apart for it in ISLES_ROOM_MS. Opening another closes it in
 * the same movement, from wherever it had got to, and one step out still
 * returns to the world; calm or reduced motion goes straight to the end.
 *
 * The open level, the camera and the open card are per-browser presentation:
 * nothing here is stored or a World fact.
 */

/** A front-facing rectangle in world metres (the camera at azimuth 0 sees it square). */
export type IslesRect = {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  /**
   * It turns to the camera, drawn at its own size however steeply the camera
   * looks down: a plate over a building opened on one floor.
   */
  facing?: true;
  /** The way it faces, as the camera azimuth that sees it square (0: +z). */
  turn?: number;
  /**
   * The camera's pitch over it, in radians, for a place whose floor lies
   * before it (the harbour's piers); otherwise a place's own.
   */
  pitch?: number;
  /**
   * The stage's share of the window's height: the prototype frames a place
   * for its whole window, and World's frame takes the rest
   * (islesCamera.ts `islesPlacePose`).
   */
  fill?: number;
};

/** A control pinned over its object's rectangle. */
export type IslesInPlaceControl = InPlaceControl & { rect: IslesRect };

/** Text or a board over its object: only its own controls take the pointer. */
export type IslesInPlaceLabel = {
  id: string;
  look?: string;
  rect: IslesRect;
  content: ReactNode;
  /**
   * Docked on the screen instead of standing at `rect`: the top left, under
   * the location path, as the prototype keeps the Warehouse's filter board.
   */
  dock?: "top-left";
  /** The place's search field stands here (its `search.inPlace`). */
  search?: true;
};

/** What a place that opens in place supplies in the World view. */
export type IslesInPlacePlace = Omit<InPlaceNav, "controls"> & {
  key: string;
  hasUpper: boolean;
  controls(
    level: TownInPlaceLevel,
    target: string | null,
  ): readonly IslesInPlaceControl[];
  /** Text and boards over the open level, if it has any. */
  labels?(
    level: TownInPlaceLevel,
    target: string | null,
  ): readonly IslesInPlaceLabel[];
  /** Its building, drawn open. */
  drawing: IslesInPlaceDrawing;
  /** What the camera frames at `level`. */
  frame(level: TownInPlaceLevel, target: string | null): IslesRect;
};

/**
 * A building that opens on one floor: the town makes room for its campus
 * (islesCampus.ts) and the camera keeps its angle. Its second level is a
 * part of the same ground, seen closer.
 */
export type IslesCampusPlace = Omit<IslesInPlacePlace, "drawing" | "frame"> & {
  campus: IslesCampusDrawing;
  /** The ground the camera frames at `level`, from the campus's middle. */
  ground(level: TownInPlaceLevel, target: string | null): RoomRect;
};

export type IslesAnyPlace = IslesInPlacePlace | IslesCampusPlace;

/** Between what an aim frames and where that lies. */
const GROUND = " at ";

const ease = (t: number) => t * t * (3 - 2 * t);

/** A campus on screen: how far it is open, and where it is going. */
type CampusMotion = { key: string; at: number; aim: 0 | 1 };

export class IslesInPlaceController implements InPlaceDriver {
  readonly state = new TownInPlaceState<IslesAnyPlace>(
    (place) => place.hasUpper,
  );
  readonly motion = new TownInPlaceMotion(islesStill);
  /** The world part: the overlay over the stage. */
  stage: HTMLElement | null = null;
  chrome: HTMLElement | null = null;
  /**
   * The world part here is the whole map, whose list stays beside an open
   * room: the keyboard keeps its place there when the room closes.
   */
  inside() {
    return this.stage?.querySelector(".isles-in-place") ?? null;
  }
  private readonly places = new Map<string, IslesAnyPlace>();
  /** The campuses on screen; opening one closes the others as it opens. */
  private campuses: CampusMotion[] = [];
  private stepped: number | null = null;
  private handle: IslesStageHandle | null = null;
  /** The open level the camera last settled on. */
  private aimed = "";
  /** The screen's part left free over an open campus (IslesInPlace.tsx). */
  private band: IslesFrameBand | null = null;
  private frame: number | null = null;
  /** A place is drawn on the stage, open or fading. */
  private drawn = false;
  /** The room the town makes for open buildings, as of its last rest. */
  stands = "";

  /** The stage it draws on; returns the undo. */
  use(handle: IslesStageHandle | null) {
    this.handle = handle;
    this.aimed = "";
    if (!handle) return () => undefined;
    this.draw();
    this.settle();
    const stop = handle.onView(this.viewed);
    return () => {
      stop();
      if (this.handle === handle) this.handle = null;
      // The stage is kept for the view's next show: it goes back to the
      // world, with no place drawn, none open and the camera where it stood
      // before the place opened, whatever the next view does with it.
      if (!this.drawn) return;
      this.drawn = false;
      this.campuses = [];
      this.stands = "";
      handle.setCampuses([]);
      handle.makeRoom([]);
      handle.setPlace(null);
      handle.movePlace(0, 0);
      handle.settlePlace(null);
    };
  }

  /** Share the open place while the World view shows; returns the undo. */
  attach() {
    this.state.share(true);
    this.take();
    return () => {
      this.state.share(false);
      if (this.frame !== null) clock.cancelAnimationFrame(this.frame);
      this.frame = null;
    };
  }

  /** The view has shown with its places: a kept place not there has gone. */
  settledPlaces() {
    this.state.settle();
  }

  place(key: string) {
    return this.places.get(key) ?? null;
  }

  /** A place's latest description; the place on screen shows it at once. */
  define(place: IslesAnyPlace) {
    const before = this.places.get(place.key);
    this.places.set(place.key, place);
    if (before === place) return;
    if (this.state.shown?.key === place.key) this.state.refresh();
    if (this.state.shown?.key === place.key || "campus" in place) this.draw();
    if (this.state.open?.place.key === place.key) this.settle();
    this.rested();
    this.take();
  }

  forget(key: string) {
    this.places.delete(key);
    this.draw();
    if (this.state.open?.place.key === key) this.stepTo(0);
  }

  /** Opens the place the view shown before left open. */
  private take() {
    const place = this.places.get(openPlace.get()?.key ?? "");
    if (place && this.state.resume(place)) this.moved();
  }

  enter(key: string, entry: TownInPlaceEntry) {
    const place = this.places.get(key);
    if (!place) return false;
    this.state.enter(place, entry);
    this.moved();
    return true;
  }

  stepTo(level: 0 | TownInPlaceLevel, target?: string | null) {
    this.state.stepTo(level, target);
    this.moved();
  }

  showCard(id: string | null) {
    this.state.showCard(id);
  }

  /** The part of the screen a campus is framed in changed. */
  frameIn(band: IslesFrameBand) {
    if (JSON.stringify(band) === JSON.stringify(this.band)) return;
    this.band = band;
    const open = this.state.open;
    const place = open && this.latest(open.place);
    if (place && "campus" in place)
      this.handle?.settleGround(
        this.ground(place, open.level, open.target),
        band,
        true,
      );
  }

  /** Brings a spot of the layout in the open campus into view. */
  show(spot: { x: number; z: number }) {
    const open = this.state.open;
    const place = open && this.latest(open.place);
    if (place && "campus" in place)
      this.handle?.seeOnGround(
        spot,
        this.ground(place, open.level, open.target),
        this.band,
      );
  }

  /** A phone's sheet covers the bottom: the World view frames as it is. */
  cover() {}

  /** After the open level changed: aim the motion and settle the camera. */
  private moved(stay = false) {
    const open = this.state.open;
    const campus = open && "campus" in this.latest(open.place);
    this.motion.to(open && !campus ? open.level : 0, clock.monotonic());
    this.aimCampuses(campus ? open.place.key : null);
    this.draw();
    if (stay) {
      this.aimed = this.aim();
      if (!this.state.open) this.handle?.settlePlace(null, true);
    } else this.settle();
    this.step();
  }

  private latest(place: IslesAnyPlace) {
    return this.places.get(place.key) ?? place;
  }

  /** Opens the campus `key` (null: none) and closes every other as it does. */
  private aimCampuses(key: string | null) {
    if (key && !this.campuses.some((one) => one.key === key)) {
      // Room for as many as the stage moves: the most closed one goes.
      if (this.campuses.length === ROOM_OPENINGS)
        this.campuses = [...this.campuses]
          .sort((a, b) => b.at - a.at)
          .slice(0, ROOM_OPENINGS - 1);
      this.campuses.push({ key, at: 0, aim: 1 });
    }
    for (const one of this.campuses) one.aim = one.key === key ? 1 : 0;
    this.stepped = clock.monotonic();
  }

  /** Advances the campuses to `now`; whether any still moves. */
  private stepCampuses(now: number) {
    const dt = this.stepped === null ? 0 : Math.max(0, now - this.stepped);
    this.stepped = now;
    if (!this.campuses.length) return false;
    const by = islesStill() ? 1 : dt / ISLES_ROOM_MS;
    for (const one of this.campuses)
      one.at =
        one.aim > one.at
          ? Math.min(one.aim, one.at + by)
          : Math.max(one.aim, one.at - by);
    const left = this.campuses.filter((one) => one.at > 0 || one.aim > 0);
    const gone = left.length !== this.campuses.length;
    this.campuses = left;
    this.room();
    if (gone) this.draw();
    return left.some((one) => one.at !== one.aim);
  }

  /** The campuses' drawings, and how far each stands open, eased. */
  private rooms() {
    return this.campuses.flatMap((one) => {
      const place = this.places.get(one.key);
      return place && "campus" in place
        ? [{ drawing: place.campus, open: ease(one.at), aim: one.aim }]
        : [];
    });
  }

  /** Every place that opens as a campus, open or shut. */
  private known() {
    return [...this.places.values()].flatMap((place) =>
      "campus" in place ? [place.campus] : [],
    );
  }

  private room() {
    const rooms = this.rooms();
    this.handle?.makeRoom(
      rooms.map(({ drawing, open }) => ({ ...drawing.opening, open })),
      rooms.map(({ drawing, aim }) => ({ ...drawing.opening, open: aim })),
    );
  }

  /** Tells the view once what stands on the town stays where it is drawn. */
  private rested() {
    if (this.campuses.some((one) => one.at !== one.aim)) return;
    const stands = JSON.stringify(
      this.rooms().map(({ drawing }) => drawing.opening),
    );
    if (stands === this.stands) return;
    this.stands = stands;
    this.state.refresh();
  }

  /** The building drawn open, while a place shows. */
  private draw() {
    const shown = this.state.shown;
    const place = shown ? this.latest(shown) : null;
    if (!this.handle) return;
    this.drawn = place !== null || this.campuses.length > 0;
    this.handle.setPlace(place && "drawing" in place ? place.drawing : null);
    this.handle.setCampuses(
      this.rooms().map(({ drawing }) => drawing),
      this.known(),
    );
    this.room();
  }

  private aim() {
    const open = this.state.open;
    if (!open) return "";
    const place = this.latest(open.place);
    const rect =
      "campus" in place
        ? this.ground(place, open.level, open.target)
        : place.frame(open.level, open.target);
    // The screen's shape frames it too: a phone turned frames it again.
    const size = this.handle?.size;
    const aspect = size?.height
      ? Math.round((size.width / size.height) * 100)
      : 0;
    return `${JSON.stringify([open.place.key, open.level, open.target, aspect])}${GROUND}${JSON.stringify(rect)}`;
  }

  /** What the camera frames of a campus, where it lies once open. */
  private ground(
    place: IslesCampusPlace,
    level: TownInPlaceLevel,
    target: string | null,
  ) {
    const { base } = place.campus.opening;
    const at = place.ground(level, target);
    return { ...at, x: base.x + at.x, z: base.z + at.z };
  }

  /** Settle the camera on the open level, or back when none is open. */
  private settle() {
    const handle = this.handle;
    const aim = this.aim();
    if (!handle || aim === this.aimed) return;
    const was = this.aimed;
    this.aimed = aim;
    const open = this.state.open;
    if (!open) {
      handle.settlePlace(null);
      return;
    }
    const place = this.latest(open.place);
    if ("campus" in place) {
      handle.settleGround(
        this.ground(place, open.level, open.target),
        this.band,
        // The same part of it grew or shrank: a camera the user moved stays.
        aim.split(GROUND)[0] === was.split(GROUND)[0],
      );
      return;
    }
    const fill = handle.size.height / (globalThis.innerHeight || 1);
    handle.settlePlace({ ...place.frame(open.level, open.target), fill });
  }

  /**
   * Each view change: a screen that changed shape (a phone turned) frames
   * the open level again; the user's own zoom, pan and turn leave the place
   * open (#1665).
   */
  private readonly viewed = () => {
    const handle = this.handle;
    const open = this.state.open;
    if (!handle || !open || handle.flying) return;
    // The screen changed shape (a phone turned): frame the level again.
    if (this.aim() !== this.aimed) this.settle();
  };

  /** Advance the motion to now and show it; on until it rests. */
  private readonly step = () => {
    if (this.frame !== null) clock.cancelAnimationFrame(this.frame);
    this.frame = null;
    const now = clock.monotonic();
    const making = this.stepCampuses(now);
    const moving = this.motion.step(now) || making;
    this.handle?.movePlace(this.motion.open, this.motion.rise);
    const open = Math.max(
      this.motion.open,
      ...this.campuses.map((one) => (one.aim ? ease(one.at) : 0)),
    );
    this.stage?.style.setProperty("--open", String(open));
    this.rested();
    if (moving) this.frame = clock.requestAnimationFrame(this.step);
    else if (!this.state.open) {
      this.state.closed();
      this.draw();
    }
  };
}
