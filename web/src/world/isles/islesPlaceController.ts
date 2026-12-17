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
import type { IslesInPlaceDrawing } from "./islesInPlaceMeshes";
import type { IslesStageHandle } from "./islesStage";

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

export class IslesInPlaceController implements InPlaceDriver {
  readonly state = new TownInPlaceState<IslesInPlacePlace>(
    (place) => place.hasUpper,
  );
  readonly motion = new TownInPlaceMotion(islesStill);
  /** The world part: the overlay over the stage. */
  stage: HTMLElement | null = null;
  chrome: HTMLElement | null = null;
  private readonly places = new Map<string, IslesInPlacePlace>();
  private handle: IslesStageHandle | null = null;
  /** The open level the camera last settled on. */
  private aimed = "";
  private frame: number | null = null;
  /** A place is drawn on the stage, open or fading. */
  private drawn = false;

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
  define(place: IslesInPlacePlace) {
    const before = this.places.get(place.key);
    this.places.set(place.key, place);
    if (before === place) return;
    if (this.state.shown?.key === place.key) {
      this.state.refresh();
      this.draw();
    }
    if (this.state.open?.place.key === place.key) this.settle();
    this.take();
  }

  forget(key: string) {
    this.places.delete(key);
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

  /** A phone's sheet covers the bottom: the World view frames as it is. */
  cover() {}

  /** After the open level changed: aim the motion and settle the camera. */
  private moved(stay = false) {
    this.motion.to(this.state.open?.level ?? 0, clock.monotonic());
    this.draw();
    if (stay) {
      this.aimed = this.aim();
      if (!this.state.open) this.handle?.settlePlace(null, true);
    } else this.settle();
    this.step();
  }

  /** The building drawn open, while a place shows. */
  private draw() {
    const shown = this.state.shown;
    const place = shown ? (this.places.get(shown.key) ?? shown) : null;
    if (!this.handle) return;
    this.drawn = place !== null;
    this.handle.setPlace(place ? place.drawing : null);
  }

  private aim() {
    const open = this.state.open;
    if (!open) return "";
    const place = this.places.get(open.place.key) ?? open.place;
    const rect = place.frame(open.level, open.target);
    // The screen's shape frames it too: a phone turned frames it again.
    const size = this.handle?.size;
    const aspect = size?.height
      ? Math.round((size.width / size.height) * 100)
      : 0;
    return JSON.stringify([open.place.key, open.level, rect, aspect]);
  }

  /** Settle the camera on the open level, or back when none is open. */
  private settle() {
    const handle = this.handle;
    const aim = this.aim();
    if (!handle || aim === this.aimed) return;
    this.aimed = aim;
    const open = this.state.open;
    if (!open) {
      handle.settlePlace(null);
      return;
    }
    const place = this.places.get(open.place.key) ?? open.place;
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
    const moving = this.motion.step(clock.monotonic());
    this.handle?.movePlace(this.motion.open, this.motion.rise);
    this.stage?.style.setProperty("--open", String(this.motion.open));
    if (moving) this.frame = clock.requestAnimationFrame(this.step);
    else if (!this.state.open) {
      this.state.closed();
      this.draw();
    }
  };
}
