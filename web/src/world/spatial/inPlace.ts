/**
 * Places that open in place (Town spec "Places that open in place";
 * agent-university design D1, D10 and D13), built once for every place and
 * every spatial view (world-view design D6): Town and the World view share
 * this state machine, motion, path and entry rules, and each draws the place
 * its own way (Town: townInPlaceBox.ts and TownInPlaceLayer.tsx). The camera
 * settles on the place, its front wall fades to show the first level without
 * the building growing, a second level grows it upward and folds back when
 * left, and the rest of the world stays visible and dimmed. Back, Escape and
 * the location path step out one level at a time.
 *
 * The open level, the camera and the open card are per-browser presentation:
 * nothing here is stored or a World fact. The view on screen shares its open
 * place with the next view to show (openPlace.ts).
 */

import type { ReactNode } from "react";
import { openPlace } from "./openPlace";

/** A card a control opens beside its object (a bottom sheet on a phone). */
export type InPlaceCard = {
  title: string;
  body: ReactNode;
  /** A line under the title: where it is ("Warehouse · Ready"). */
  sub?: string;
  /** A tile left of the title, in `tone`: what kind of thing it is. */
  icon?: ReactNode;
  tone?: string;
  /**
   * The World view docks it at the stage's right, full height and compact,
   * beside its object framed in the room left (a college's panel). Town
   * keeps every card beside its object.
   */
  dock?: "right";
};

/**
 * A focusable control on the open level, the same in every view: each view
 * pins it over its own drawing of the object (Town: a box in world pixels;
 * the World view: a front-facing rectangle in 3D).
 */
export type InPlaceControl = {
  id: string;
  /** Its accessible name. */
  label: string;
  /** A visible tag, if the object has one. */
  text?: ReactNode;
  /** What the control shows over its object, filling it (a list row). */
  content?: ReactNode;
  /** A place's own look for it (`data-look`), for its stylesheet. */
  look?: string;
  /** Pressing it opens this card beside its object (a sheet on a phone). */
  card?: InPlaceCard;
  /**
   * Pressing it goes up to the second level, opened on `target`. With a
   * card too (the World view's college plaques), pressing frames `target`
   * and opens the card there.
   */
  up?: { target: string | null };
  /** Pressing it goes back down to the first level. */
  down?: true;
  /** Pressing it does this. */
  run?: () => void;
  /** A toggle's state, for its accessible name's pressed state. */
  pressed?: boolean;
  /**
   * False: pressed by pointer only, out of the tab order, for objects too
   * many to tab through whose facts a card lists in full (a chart's points).
   */
  tab?: false;
  /**
   * A second way to the same thing for the pointer (a crate whose list row
   * is the control): out of the tab order and hidden from assistive tech.
   */
  pointerOnly?: boolean;
  /**
   * No button of its own: only its card, pinned to its object, opened by
   * the place (showCard), such as a found item with no object on screen.
   */
  pinned?: true;
};

/**
 * A place's search field (spatial/InPlaceSearch.tsx): what it says, and what
 * it finds. Without `find` it finds the place's own controls by their names
 * and cards' titles, on its first level and the one shown.
 */
type InPlaceSearchSpec = {
  placeholder: string;
  find?(query: string): readonly InPlaceSearchHit[];
  /**
   * The view shows the field in the place itself (the Library's bar, as
   * the prototype's), not under the location path.
   */
  inPlace?: boolean;
};

/** One thing a place's search found, and how to go to it. */
export type InPlaceSearchHit = {
  id: string;
  title: string;
  detail?: string;
  go(): void;
};

/** What a place says in the location path, the same in every view. */
export type InPlaceNav = {
  /** Its name in the location path. */
  name: string;
  /** The location path after the place's name. */
  steps(
    level: TownInPlaceLevel,
    target: string | null,
  ): readonly TownInPlaceStep[];
  /** A control in the location path, such as a host picker. */
  slot?: ReactNode;
  /** A search field under the path that finds this place's own contents. */
  search?: InPlaceSearchSpec;
  /** The open level's controls, in tab order. */
  controls(
    level: TownInPlaceLevel,
    target: string | null,
  ): readonly InPlaceControl[];
  /**
   * A hall: the open place on screen, over the dimmed view, in place of
   * the location path (Town's Library reading hall). It brings its own
   * header and Close; it stays open until closed, and no press around it
   * closes it (#1665).
   */
  hall?: ReactNode;
};

/**
 * What the location path and the cards drive in a view (Town's or the World
 * view's controller): the shared state, stepping and cards.
 */
export type InPlaceDriver = {
  readonly state: Pick<
    TownInPlaceState<{ key: string }>,
    "open" | "shown" | "grown" | "subscribe" | "snapshot"
  >;
  /** A place's latest description; null when it is not in the view. */
  place(key: string): InPlaceNav | null;
  stepTo(level: 0 | TownInPlaceLevel, target?: string | null): void;
  showCard(id: string | null): void;
  /** The world part: presses inside it do not close the open layers. */
  stage: HTMLElement | null;
  /**
   * What closing takes away: focus in it goes back to what opened the place,
   * focus elsewhere stays. The world part by default.
   */
  inside?(): Element | null;
  /** The location path and the phone's sheet. */
  chrome: HTMLElement | null;
  /** A phone's sheet now covers `below` screen pixels: frame above it. */
  cover(below: number): void;
  /**
   * Put the open place's Close on its building (Town: townInPlaceCloseOn.ts)
   * after the screen part renders; without it, Close waits at the screen's
   * top right (inPlaceChrome.css).
   */
  placeClose?(): void;
};

/** 1: the first level (the wall faded); 2: the second (grown upward). */
export type TownInPlaceLevel = 1 | 2;

/** What a place opened from: Town's own entry points, or another view. */
type TownInPlaceFrom = "building" | "sign" | "ring" | "view";

export type TownInPlaceEntry = {
  from: TownInPlaceFrom;
  /** Open straight at the second level; the first by default. */
  level?: TownInPlaceLevel;
  /**
   * What the entry level opens on, in the place's own keys: a floor at the
   * second level, a host and reader or a docked pull request at the first.
   */
  target?: string | null;
  /** A control whose card opens with the place. */
  card?: string | null;
  /**
   * The host whose section a per-host building opens on (towns-per-host
   * D2); an id the building has no section for counts as none named.
   */
  host?: string | null;
};

/**
 * One step of the location path after the view and the place: a label, the
 * level it opens and what it opens on (null: the level itself; left out:
 * what that level last opened on).
 */
export type TownInPlaceStep = {
  label: string;
  level: TownInPlaceLevel;
  target?: string | null;
};

/**
 * The location path at `level`: the view (`root`: "Town" or "World"), the
 * place, then the place's own steps (the last is where the user is).
 */
export function townInPlacePath(
  name: string,
  steps: readonly TownInPlaceStep[],
  root = "Town",
): readonly (Omit<TownInPlaceStep, "level"> & {
  level: 0 | TownInPlaceLevel;
})[] {
  return [{ label: root, level: 0 }, { label: name, level: 1 }, ...steps];
}

/** How long the wall takes to fade (and the dimming to come). @internal */
export const TOWN_IN_PLACE_FADE_MS = 260;
/** How long the second level takes to grow or fold. @internal */
export const TOWN_IN_PLACE_GROW_MS = 420;

const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * The place's motion: `open` (the wall faded and the rest of Town dimmed)
 * and `rise` (the second level grown), each from 0 to 1. Under reduced
 * motion both reach their target at once, on the canvas as in CSS.
 */
export class TownInPlaceMotion {
  private openAt = 0;
  private riseAt = 0;
  private aim = { open: 0, rise: 0 };
  private last: number | null = null;

  constructor(private readonly reduced: () => boolean) {}

  /** Aim at `level` (0: closed). */
  to(level: 0 | TownInPlaceLevel, now: number) {
    this.aim = { open: level >= 1 ? 1 : 0, rise: level === 2 ? 1 : 0 };
    if (this.reduced()) {
      this.openAt = this.aim.open;
      this.riseAt = this.aim.rise;
    }
    this.last = now;
  }

  /** Advance to `now`; returns whether it is still moving. */
  step(now: number) {
    const dt = this.last === null ? 0 : Math.max(0, now - this.last);
    this.last = now;
    if (this.reduced()) {
      this.openAt = this.aim.open;
      this.riseAt = this.aim.rise;
    }
    const toward = (at: number, aim: number, ms: number) =>
      aim > at ? Math.min(aim, at + dt / ms) : Math.max(aim, at - dt / ms);
    // Folding finishes before the wall comes back; growing waits for the wall.
    const rising = this.aim.rise > this.riseAt;
    if (!rising || this.openAt >= 1)
      this.riseAt = toward(this.riseAt, this.aim.rise, TOWN_IN_PLACE_GROW_MS);
    if (this.aim.open > this.openAt || this.riseAt <= 0)
      this.openAt = toward(this.openAt, this.aim.open, TOWN_IN_PLACE_FADE_MS);
    return this.moving;
  }

  get moving() {
    return this.openAt !== this.aim.open || this.riseAt !== this.aim.rise;
  }

  /** The wall's fade and the dimming, eased. */
  get open() {
    return ease(this.openAt);
  }

  /** The second level's growth, eased. */
  get rise() {
    return ease(this.riseAt);
  }
}

/** The open place, per browser. */
export type TownInPlaceOpen<P> = {
  place: P;
  level: TownInPlaceLevel;
  /** What the open level opens on (TownInPlaceEntry.target). */
  target: string | null;
  /** What the first level opens on, kept while the second is open. */
  first: string | null;
  /** The control whose card is open, if any. */
  card: string | null;
  from: TownInPlaceFrom;
  /** The host whose section is chosen (TownInPlaceEntry.host), if any. */
  host: string | null;
};

/**
 * Which place is open, at which level and with which card; one at a time.
 * `shown` is the place still on screen while it folds and fades out.
 */
export class TownInPlaceState<P extends { key: string }> {
  open: TownInPlaceOpen<P> | null = null;
  /** The place on screen: the open one, or the one still closing. */
  shown: P | null = null;
  /**
   * What the second level last opened on: kept while it folds, so it folds
   * back where it grew.
   */
  grown: string | null = null;
  private version = 0;
  private readonly listeners = new Set<() => void>();

  constructor(
    /** Whether a place has a second level. */
    private readonly hasUpper: (place: P) => boolean,
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  snapshot = () => this.version;

  private changed() {
    this.version += 1;
    if (this.sharing) {
      const open = this.open;
      openPlace.set(
        open && {
          key: open.place.key,
          level: open.level,
          target: open.target,
          first: open.first,
          card: open.card,
          ...(open.host ? { host: open.host } : {}),
        },
      );
    }
    for (const listener of this.listeners) listener();
  }

  /** Whether this view is on screen and keeps the shared open place. */
  private sharing = false;
  /** Whether the view has just shown and may still resume the shared place. */
  private resuming = false;

  /**
   * Share the open place while this view shows. Stop before a closing view
   * folds its places, so the next view still opens the one left open.
   * Showing opens the window to resume it, until `settle`.
   */
  share(on: boolean) {
    this.sharing = on;
    this.resuming = on;
  }

  /**
   * The view has shown with every place it had at the switch: a place left
   * open elsewhere that it did not resume has gone, and is forgotten, so it
   * never opens on its own later.
   */
  settle() {
    if (!this.resuming) return;
    this.resuming = false;
    if (!this.open) openPlace.set(null);
  }

  /**
   * Open `place` as the view shown before left it (openPlace.ts), when
   * nothing is open here yet and the view is still showing (`settle`). A
   * second level on a place without one opens at the first, on what the
   * first opened on.
   */
  resume(place: P) {
    const was = openPlace.get();
    if (!this.resuming || this.open || was?.key !== place.key) return false;
    this.resuming = false;
    const level =
      was.level === 2 && this.hasUpper(place) ? 2 : (1 as TownInPlaceLevel);
    const kept = level === was.level;
    this.open = {
      place,
      level,
      target: kept ? was.target : was.first,
      first: was.first,
      card: kept ? was.card : null,
      from: "view",
      host: was.host ?? null,
    };
    this.grown = level === 2 ? this.open.target : null;
    this.shown = place;
    this.changed();
    return true;
  }

  enter(place: P, entry: TownInPlaceEntry) {
    const level =
      entry.level === 2 && this.hasUpper(place) ? 2 : (1 as TownInPlaceLevel);
    // A second level's target means nothing on a place without one.
    const target = (entry.level ?? 1) === level ? (entry.target ?? null) : null;
    this.open = {
      place,
      level,
      target,
      first: level === 1 ? target : null,
      card: entry.card ?? null,
      from: entry.from,
      host: entry.host ?? null,
    };
    this.grown = level === 2 ? target : null;
    this.shown = place;
    this.changed();
  }

  /**
   * Go to `level` of the open place; 0 leaves it. `target` is what that level
   * opens on: undefined keeps what it opened on last (the first level's
   * target comes back when the second folds).
   */
  stepTo(level: 0 | TownInPlaceLevel, target?: string | null) {
    const open = this.open;
    if (!open) return;
    if (level === 0) this.open = null;
    else if (level === 2 && !this.hasUpper(open.place)) return;
    else {
      const kept =
        level === 1 ? open.first : open.level === 2 ? open.target : null;
      const next = target === undefined ? kept : target;
      this.open = {
        ...open,
        level,
        target: next,
        first: level === 1 ? next : open.first,
        card: null,
      };
      if (level === 2) this.grown = next;
    }
    this.changed();
  }

  showCard(id: string | null) {
    if (!this.open || this.open.card === id) return;
    this.open = { ...this.open, card: id };
    this.changed();
  }

  /**
   * Show another host's section: the building stays open at its level, and
   * a card, which shows one host's facts, closes.
   */
  showHost(host: string) {
    if (!this.open || this.open.host === host) return;
    this.open = { ...this.open, host, card: null };
    this.changed();
  }

  /** The place on screen has a new description: show it. */
  refresh() {
    if (this.shown) this.changed();
  }

  /** The closing place has folded and faded: nothing is shown. */
  closed() {
    if (this.open || !this.shown) return;
    this.shown = null;
    this.changed();
  }
}

/** The scroll bar's thumb at least this share of its track, to grab. */
const TOWN_SCROLL_THUMB_MIN = 0.12;

/**
 * How far a desktop card is lifted (in its parent's pixels) so the whole
 * card stays inside the window: it stands at its object's top, and when its
 * bottom would pass the window's bottom it rises by that much, never above
 * `top` (below the location path). `card` is its screen box as drawn with
 * `lifted` already applied; `scale` is screen pixels per parent pixel.
 */
export function townInPlaceCardLift(
  card: { top: number; bottom: number },
  window: { top: number; bottom: number },
  scale: number,
  lifted: number,
): number {
  if (!(scale > 0)) return lifted;
  const top = card.top + lifted * scale;
  const bottom = card.bottom + lifted * scale;
  const over = Math.min(bottom - window.bottom, top - window.top);
  return Math.max(0, over) / scale;
}

/**
 * Where a place's scroll bar thumb lies (InPlaceScroll.tsx), as shares
 * of its track; null when the content fits and there is nothing to scroll.
 */
export function townInPlaceScrollThumb(
  scrollTop: number,
  clientHeight: number,
  scrollHeight: number,
): { start: number; size: number } | null {
  const range = scrollHeight - clientHeight;
  if (clientHeight <= 0 || range < 1) return null;
  const size = Math.max(TOWN_SCROLL_THUMB_MIN, clientHeight / scrollHeight);
  const at = Math.min(1, Math.max(0, scrollTop / range));
  return { start: at * (1 - size), size };
}

/**
 * The scroll position a dragged thumb asks for: `moved` track pixels from
 * where it was pressed at `from`, on a track `track` pixels tall.
 */
export function townInPlaceScrollDrag(
  from: number,
  moved: number,
  track: number,
  clientHeight: number,
  scrollHeight: number,
) {
  const thumb = townInPlaceScrollThumb(0, clientHeight, scrollHeight);
  const range = scrollHeight - clientHeight;
  if (!thumb || track <= 0) return from;
  const free = track * (1 - thumb.size);
  const to = from + (free > 0 ? (moved / free) * range : 0);
  return Math.min(range, Math.max(0, to));
}
