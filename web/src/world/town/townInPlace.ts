/**
 * Places that open in place (Town spec "Places that open in place";
 * agent-university design D1, D10 and D13), built once for every place: a
 * place opens inside Town instead of in the place window. Town's camera
 * settles on its building, its front wall fades to show the first level
 * without the building growing, a second level grows the building upward and
 * folds back when left, and the rest of Town stays visible and dimmed except
 * an area the place keeps undimmed. Back, Escape and the location path step
 * out one level at a time.
 *
 * Every difference between places is a parameter here (TownInPlaceShape and
 * TownInPlacePlace), never a special case for one building. The open level,
 * the camera and the open card are per-browser presentation: nothing here is
 * stored or a World fact.
 *
 * Pure: the state, the motion and the geometry; TownInPlaceLayer.tsx shows
 * them.
 */

import type { TownPoint } from "./townLayout";
import type { TownPlaceKey } from "./townPlaces";

/** A rectangle in world pixels (x1, y1 exclusive). */
export type TownBox = { x0: number; y0: number; x1: number; y1: number };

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

/** Art pixels per Town pixel in a place's inside layers (style guide). */
export const TOWN_IN_PLACE_DENSITY = 4;

/** Where a place stands and how it opens: what each place supplies. */
export type TownInPlaceShape = {
  /** The building at its first level. */
  box: TownBox;
  /** The front wall that fades; null for a place with no wall (the harbour). */
  wall: TownBox | null;
  /** An area kept undimmed as part of the place (the harbour's sea), or null. */
  keep: TownBox | null;
  /** How far the second level grows the building upward; 0: no second level. */
  rise: number;
  /**
   * How far the second level reaches past each side of the building, over
   * the lots beside it (the observatory's planetarium); 0 by default.
   */
  spread?: number;
  /**
   * How far the second level reaches down over the building from its top,
   * covering what it stands in front of (the observatory's tower); 0 by
   * default.
   */
  overlap?: number;
  /**
   * The building's outline where the second level overlaps it, kept
   * undimmed at the first level; the whole box by default.
   */
  outline?: readonly TownBox[];
  /** One art pixel of its inside, in Town pixels at zoom 1. */
  artPixel: number;
  /** Where an agent leaving the place steps out to walk to its desk. */
  door: TownPoint;
  /**
   * Room the camera keeps above and right of the building for the place's
   * boards and docked card, in Town pixels; framed, never part of the place.
   */
  room?: { top?: number; right?: number };
  /**
   * What the first level frames, if not the whole building: a phone's
   * harbour, too tall for its boards to read whole, frames its top at its
   * full width and the rest is panned to.
   */
  first?: TownBox;
  /**
   * On a phone, its card's bottom sheet covers the building's foot instead
   * of shrinking it: the camera keeps the zoom it frames without the sheet,
   * the building's top in view (the warehouse, whose text fits its boxes
   * only near that zoom: #1918).
   */
  sheetOver?: boolean;
  /**
   * Where the second level stands when it opens on `target`, if not on the
   * whole building: it grows upward from this box's top edge, as wide as
   * the box (a harbour's walked pier, from its lane's lowest berth row).
   */
  part?(target: string | null): TownBox;
  /**
   * What the second level frames when it opens on `target`, if only part
   * of it (one college's floor): null frames the whole growth.
   */
  focus?(target: string | null): TownBox | null;
};

/**
 * One step of the location path after Town: a label, the level it opens and
 * what it opens on (null: the level itself; left out: what that level last
 * opened on).
 */
export type TownInPlaceStep = {
  label: string;
  level: TownInPlaceLevel;
  target?: string | null;
};

/**
 * The second level's box when it opens on `target`: above the building (or
 * the part it grows from, down to its overlap), as tall as its rise, reaching
 * `spread` past each side.
 */
export function townInPlaceUpper(
  shape: TownInPlaceShape,
  target: string | null = null,
): TownBox | null {
  if (shape.rise <= 0) return null;
  const base = shape.part?.(target) ?? shape.box;
  const spread = Math.max(0, shape.spread ?? 0);
  const y1 = base.y0 + Math.max(0, shape.overlap ?? 0);
  return {
    x0: base.x0 - spread,
    y0: y1 - shape.rise,
    x1: base.x1 + spread,
    y1,
  };
}

/**
 * The open building at `level` as it is drawn, in world pixels: its box, and
 * at the second level the part it grew from with its growth, with the boards
 * kept above it (`room.top`). Not the rest of what the camera frames: neither
 * the room kept right of it for cards, nor a first level's or a focused
 * floor's crop (the University's college with its docked card, #1802).
 * Close stands at its top-right corner.
 */
export function townInPlaceBuilding(
  shape: TownInPlaceShape,
  level: TownInPlaceLevel,
  target: string | null = null,
): TownBox {
  const upper = level === 2 ? townInPlaceUpper(shape, target) : null;
  const base = (upper && shape.part?.(target)) || shape.box;
  const top = shape.room?.top ?? 0;
  if (!upper) return { ...base, y0: base.y0 - top };
  return {
    x0: Math.min(base.x0, upper.x0),
    y0: Math.min(base.y0, upper.y0) - top,
    x1: Math.max(base.x1, upper.x1),
    y1: base.y1,
  };
}

/**
 * What the camera frames at `level`: the building, and grown when at 2 (on
 * `target`: only the part it grows from and its growth, for a place with
 * parts, or only what it focuses on, for a place with a focus).
 */
export function townInPlaceFrame(
  shape: TownInPlaceShape,
  level: TownInPlaceLevel,
  target: string | null = null,
): TownBox {
  const upper = level === 2 ? townInPlaceUpper(shape, target) : null;
  const { room } = shape;
  const focus = upper && shape.focus?.(target);
  if (focus)
    return {
      ...focus,
      y0: focus.y0 - (room?.top ?? 0),
      x1: focus.x1 + (room?.right ?? 0),
    };
  const box =
    (upper && shape.part?.(target)) ||
    (level === 1 && shape.first) ||
    shape.box;
  return {
    x0: upper ? Math.min(box.x0, upper.x0) : box.x0,
    y0: (upper?.y0 ?? box.y0) - (room?.top ?? 0),
    x1: (upper ? Math.max(box.x1, upper.x1) : box.x1) + (room?.right ?? 0),
    y1: box.y1,
  };
}

/**
 * The location path at `level`: Town, the place, then the place's own steps
 * (the last is where the user is).
 */
export function townInPlacePath(
  name: string,
  steps: readonly TownInPlaceStep[],
): readonly (Omit<TownInPlaceStep, "level"> & {
  level: 0 | TownInPlaceLevel;
})[] {
  return [{ label: "Town", level: 0 }, { label: name, level: 1 }, ...steps];
}

/**
 * Whether the area the second level grows into, `upper`, is dimmed until
 * it grows there: not when the place keeps that area undimmed (the
 * harbour's sea, which a walked pier grows over).
 */
export function townInPlaceDimsUpper(
  upper: TownBox | null,
  keep: TownBox | null,
): upper is TownBox {
  if (!upper) return false;
  return !(
    keep &&
    upper.x0 >= keep.x0 &&
    upper.y0 >= keep.y0 &&
    upper.x1 <= keep.x1 &&
    upper.y1 <= keep.y1
  );
}

/**
 * The dimmed rest of Town as rectangles: `outer` less the `holes` (the place
 * and any area it keeps undimmed). Plain rectangles, not a path with holes,
 * so a tile wholly inside one is a solid colour the browser never rasters.
 */
export function townDimRects(
  outer: TownBox,
  holes: readonly (TownBox | null)[],
): TownBox[] {
  const cut = holes
    .filter((hole): hole is TownBox => !!hole)
    .map((hole) => ({
      x0: Math.max(outer.x0, hole.x0),
      y0: Math.max(outer.y0, hole.y0),
      x1: Math.min(outer.x1, hole.x1),
      y1: Math.min(outer.y1, hole.y1),
    }))
    .filter((hole) => hole.x1 > hole.x0 && hole.y1 > hole.y0);
  const ys = [
    ...new Set([outer.y0, outer.y1, ...cut.flatMap((h) => [h.y0, h.y1])]),
  ].sort((a, b) => a - b);
  const rects: TownBox[] = [];
  for (let index = 1; index < ys.length; index += 1) {
    const y0 = ys[index - 1]!;
    const y1 = ys[index]!;
    const across = cut
      .filter((hole) => hole.y0 <= y0 && hole.y1 >= y1)
      .sort((a, b) => a.x0 - b.x0);
    let x = outer.x0;
    for (const hole of across) {
      if (hole.x0 > x) rects.push({ x0: x, y0, x1: hole.x0, y1 });
      x = Math.max(x, hole.x1);
    }
    if (x < outer.x1) rects.push({ x0: x, y0, x1: outer.x1, y1 });
  }
  // Join a band's rectangle with the one below it when they line up.
  const joined: TownBox[] = [];
  for (const rect of rects) {
    const above = joined.find(
      (kept) =>
        kept.x0 === rect.x0 && kept.x1 === rect.x1 && kept.y1 === rect.y0,
    );
    if (above) above.y1 = rect.y1;
    else joined.push({ ...rect });
  }
  return joined;
}

/**
 * `outer` less the `holes` as one even-odd SVG path, in pixels from
 * `outer`'s corner. The holes must not overlap one another.
 */
export function townDimPath(outer: TownBox, holes: readonly TownBox[]) {
  const w = outer.x1 - outer.x0;
  const h = outer.y1 - outer.y0;
  const rect = (x0: number, y0: number, x1: number, y1: number) =>
    `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
  return [
    rect(0, 0, w, h),
    ...holes.flatMap((hole) => {
      const x0 = Math.max(0, hole.x0 - outer.x0);
      const y0 = Math.max(0, hole.y0 - outer.y0);
      const x1 = Math.min(w, hole.x1 - outer.x0);
      const y1 = Math.min(h, hole.y1 - outer.y0);
      return x1 > x0 && y1 > y0 ? [rect(x0, y0, x1, y1)] : [];
    }),
  ].join("");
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
export class TownInPlaceState<P extends { key: TownPlaceKey }> {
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
    for (const listener of this.listeners) listener();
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
 * Where a place's scroll bar thumb lies (TownInPlaceScroll.tsx), as shares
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

/**
 * The camera's keep for an open place over a phone's card sheet `below`
 * pixels tall: most places stand above the sheet; a place with `sheetOver`
 * keeps its zoom and lets the sheet cover its foot (#1918).
 */
export function townSheetKeep<K extends { bottom: number }>(
  keep: K,
  below: number,
  sheetOver = false,
): K & { cover?: number } {
  if (sheetOver) return below > 0 ? { ...keep, cover: below } : keep;
  return { ...keep, bottom: Math.max(below, keep.bottom) };
}
