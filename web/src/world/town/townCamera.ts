/**
 * Office town camera: pan, zoom about a point, inertia and eased flights.
 * Pure state so the renderer, the DOM world layer and tests share one model.
 */

import {
  TOWN_CITY_BOARD_GAP,
  TOWN_CITY_BOARD_HEIGHT,
  TOWN_CITY_BOARD_SCALE,
  townCityBoardScale,
} from "./townCenter";
import { townCrispZoom } from "./townCloseup";
import { townHarbourLot } from "./townHarbour";
import type { TownBox } from "./townInPlace";
import { TOWN_TILE, type TownLayout } from "./townLayout";
import { TOWN_RECEPTION_LIFT } from "./townBoardPlacement";
import { TOWN_LIBRARY_ROOM } from "./townLibraryLot";
import { TOWN_OBSERVATORY_ROOM } from "./townObservatoryLot";
import { TOWN_POST_ROOM } from "./townPostLot";
import { townEase } from "./townTransition";

export type TownViewport = {
  width: number;
  height: number;
  /** Space covered by surrounding chrome (rail, tray, docked Inspector). */
  inset: { top: number; right: number; bottom: number; left: number };
};

export type TownLevel = "town" | "overview" | "room" | "desk";

export type TownZoomLimits = {
  /** Zoom that fits every building; desktop default. */
  all: number;
  /** Default zoom for this form factor. */
  home: number;
  /** Below this, roofs cover the buildings. */
  roof: number;
  /** Below this, rooms show status cards instead of tables. */
  card: number;
  /** At and above this, characters and per-seat targets appear. */
  desk: number;
  min: number;
  max: number;
};

/**
 * Tiles from the town's left edge past the side road of the last host's
 * building or the town center (with its library and observatory), whichever
 * stands further right, on to the harbour's shore and the water's edge, so
 * a wide town's home shows the warehouse and the shipping lanes' flags
 * (townHarbour.ts).
 */
export function townHostsWidth(layout: TownLayout) {
  if (!layout.buildings.length) return layout.width;
  // The library stands right of the center (townLibraryLot.ts), its
  // observatory right of the library (townObservatoryLot.ts).
  const civic = TOWN_LIBRARY_ROOM + TOWN_OBSERVATORY_ROOM;
  const right = Math.max(
    layout.center.x + layout.center.w + civic,
    ...layout.buildings.map((b) => b.x + b.w),
  );
  // Past the side road right of the last lot: the promenade and the
  // lanes' first tiles of sea.
  return Math.min(
    layout.width,
    Math.max(right + 6, townHarbourLot(layout).coast + TOWN_HOME_SEA),
  );
}

/** Tiles of sea a wide town's home shows past the promenade. */
const TOWN_HOME_SEA = 4;

/** Reception boards' measured heights in screen pixels, by host. */
export type TownBoardHeights = ReadonlyMap<string, number>;

/**
 * What a wide town's first view frames, in world pixels: from the city
 * billboard above the town center and the reception boards above the
 * buildings' doors down to the street under the last row of buildings,
 * leaving the park below off-screen. The boards keep their screen size, so
 * their tops depend on the zoom.
 */
export function townHomeSpan(
  layout: TownLayout,
  boards: TownBoardHeights = new Map(),
) {
  const board = layout.center.y * TOWN_TILE - TOWN_CITY_BOARD_GAP;
  const bottom = layout.roads[layout.roads.length - 1]! * TOWN_TILE;
  // Where each reception board stands, before it moves off what it would
  // cover: it only ever moves sideways or down.
  const receptions = layout.buildings.flatMap((building) => {
    const h = boards.get(building.hostKey);
    return h ? [{ foot: building.y * TOWN_TILE - TOWN_RECEPTION_LIFT, h }] : [];
  });
  return {
    /** The billboard's foot, just above the center's flag. */
    board,
    bottom,
    receptions,
    top: (z: number) =>
      Math.min(
        board - TOWN_CITY_BOARD_HEIGHT * townCityBoardScale(z),
        ...receptions.map(({ foot, h }) => foot - h / z),
      ),
  };
}

/** The largest zoom at which the home span fits `height` screen pixels. */
function homeSpanZoom(
  layout: TownLayout,
  height: number,
  boards: TownBoardHeights,
) {
  const { board, bottom, receptions } = townHomeSpan(layout, boards);
  // A reception board keeps its screen size: it takes a fixed height above
  // its foot.
  const fits = receptions
    .filter(({ foot, h }) => h < height && foot < bottom)
    .map(({ foot, h }) => (height - h) / (bottom - foot));
  const below = bottom - board;
  // While the billboard keeps its screen size, it takes a fixed height.
  const z = (height - TOWN_CITY_BOARD_HEIGHT) / below;
  if (z * TOWN_CITY_BOARD_SCALE.max >= 1 && z * TOWN_CITY_BOARD_SCALE.min <= 1)
    return Math.min(z, ...fits);
  // Past its limits, it scales with the town.
  const scale =
    z * TOWN_CITY_BOARD_SCALE.max < 1
      ? TOWN_CITY_BOARD_SCALE.max
      : TOWN_CITY_BOARD_SCALE.min;
  return Math.min(height / (below + TOWN_CITY_BOARD_HEIGHT * scale), ...fits);
}

/** Above this many rooms, the default wide view shows roofs instead of cards. */
export const TOWN_OVERVIEW_ROOMS = 48;

export function townZoomLimits(
  layout: TownLayout,
  viewport: TownViewport,
  /** Measured reception boards, framed in the first view. */
  boards: TownBoardHeights = new Map(),
): TownZoomLimits {
  const usableWidth = Math.max(
    160,
    viewport.width - viewport.inset.left - viewport.inset.right,
  );
  const usableHeight = Math.max(
    160,
    viewport.height - viewport.inset.top - viewport.inset.bottom,
  );
  const all =
    Math.min(
      usableWidth / (layout.width * TOWN_TILE),
      usableHeight / (layout.height * TOWN_TILE),
    ) * 0.98;
  const narrow = layout.formFactor === "narrow";
  // A stacked town's column also holds the post office beside the center
  // (townLots.ts), so a phone's first view shows both.
  const widest = Math.max(
    1,
    ...layout.buildings.map((b) => b.w),
    narrow ? TOWN_POST_ROOM + layout.center.w : 0,
  );
  // Wide screens open on the hosts' buildings, the town center above them
  // and its billboard above that; the verge and the park beyond stay just
  // off-screen; ALL shows them.
  const hosts = townHostsWidth(layout);
  const desk = narrow ? 1.05 : 1.3;
  // A large window still opens short of desk level, where the boards are
  // put away.
  const home = narrow
    ? (usableWidth - 12) / ((widest + 2) * TOWN_TILE)
    : Math.max(
        all,
        Math.min(
          usableWidth / (hosts * TOWN_TILE),
          homeSpanZoom(layout, usableHeight, boards),
          (desk * 0.9) / 0.98,
        ) * 0.98,
      );
  const card = narrow ? Math.max(0.5, home * 1.35) : 0.62;
  // A town too large for readable room cards opens at roof level; zooming in
  // past this point shows the cards of the buildings on screen.
  const rooms = layout.buildings.reduce((sum, b) => sum + b.rooms.length, 0);
  const roof = narrow
    ? home * 0.8
    : rooms > TOWN_OVERVIEW_ROOMS
      ? Math.min(card * 0.9, all * 1.5)
      : all * 0.88;
  return {
    all,
    home,
    roof,
    card,
    desk,
    min: Math.min(all * 0.85, roof * 0.8),
    max: narrow ? 4 : 5,
  };
}

/**
 * Where to centre the camera on a room at zoom `z`: its middle when it fits
 * the usable view, else its top-left corner (name tag and first desks) at the
 * view's top-left, so an extended room opens at its first desks.
 */
export function townRoomFocus(
  room: { x: number; y: number; w: number; h: number },
  viewport: TownViewport,
  z: number,
) {
  // The world point for the centre of the usable area (flyTo and jumpTo
  // place it there, minding the chrome), so the room's top-left corner lands
  // at the usable area's top-left when the room does not fit.
  const { width, height, inset } = viewport;
  const left = room.x * TOWN_TILE - 20;
  const top = room.y * TOWN_TILE - 24;
  const roomWidth = room.w * TOWN_TILE + 40;
  const roomHeight = room.h * TOWN_TILE + 48;
  const usableWidth = (width - inset.left - inset.right) / z;
  const usableHeight = (height - inset.top - inset.bottom) / z;
  return {
    x: roomWidth <= usableWidth ? left + roomWidth / 2 : left + usableWidth / 2,
    y:
      roomHeight <= usableHeight
        ? top + roomHeight / 2
        : top + usableHeight / 2,
  };
}

export function townLevel(z: number, limits: TownZoomLimits): TownLevel {
  if (z < limits.roof) return "town";
  if (z < limits.card) return "overview";
  if (z < limits.desk) return "room";
  return "desk";
}

/** Smooth 0..1 blend for crossfading between levels. */
export function townBlend(from: number, to: number, z: number) {
  const t = Math.min(1, Math.max(0, (z - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** Screen pixels kept around a place the camera settles on. */
const SETTLE_MARGIN = 24;

const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;

export class TownCamera {
  x = 0;
  y = 0;
  z = 1;
  private targetZ = 1;
  private anchor: { x: number; y: number } | null = null;
  private velocity = { x: 0, y: 0 };
  private flight: null | {
    x0: number;
    y0: number;
    z0: number;
    x: number;
    y: number;
    z: number;
    t: number;
    duration: number;
    dip: number;
  } = null;
  /** A glide that moves with the town's buildings (townTransition.ts). */
  private glide: null | {
    /** Where it began, so it may pass outside a town that shrank. */
    x0: number;
    y0: number;
    dx: number;
    dy: number;
    t: number;
    duration: number;
    /** How much of it is applied. */
    done: number;
  } = null;
  viewport: TownViewport = {
    width: 1,
    height: 1,
    inset: { top: 0, right: 0, bottom: 0, left: 0 },
  };
  bounds = { width: 1, height: 1 };
  limits: TownZoomLimits | null = null;
  /** The reception boards as measured, which the home view keeps whole. */
  boardHeights: TownBoardHeights = new Map();
  reducedMotion = false;
  calm = false;
  /** A finger or button is down on the town: the camera does not settle. */
  held = false;
  /**
   * World pixels the camera may go above the town: a place that opens in
   * place (townInPlace.ts) grown over the town's top is framed whole.
   */
  above = 0;
  /** Back within the town once the flight there ends (settleBack). */
  private leaving = false;
  /**
   * While a place is open in place (settleOn): its art-pixel size and the
   * zoom that fits it. Town's automatic crisp settle then keeps the place's
   * art crisp instead of the agents' and does not zoom past the fit
   * (townRendererCloseup.ts); null when no place is open.
   */
  place: { artPixel: number; fit: number } | null = null;
  /**
   * Zoom-out requests the minimum zoom refused, counted: a place open in
   * place steps out on one although the zoom cannot drop further
   * (TownInPlaceController.foldOnZoom).
   */
  refusedOut = 0;

  configure(layout: TownLayout, viewport: TownViewport) {
    this.viewport = viewport;
    this.bounds = {
      width: layout.width * TOWN_TILE,
      height: layout.height * TOWN_TILE,
    };
    this.limits = townZoomLimits(layout, viewport, this.boardHeights);
    this.z = this.clampZoom(this.z);
    this.targetZ = this.clampZoom(this.targetZ);
    this.clampPosition();
  }

  clampZoom(z: number) {
    const limits = this.limits;
    return limits ? Math.min(limits.max, Math.max(limits.min, z)) : z;
  }

  /** A requested zoom, clamped; counted when it asks below the minimum the zoom is already at. */
  private requestZoom(z: number) {
    const min = this.limits?.min;
    if (min !== undefined && z < min && this.targetZ <= min) this.refusedOut++;
    return this.clampZoom(z);
  }

  private clampPosition() {
    // A glide ends inside the bounds but may begin outside them (the town
    // shrank under the camera): its path stays allowed.
    if (this.leaving && !this.flight) {
      this.leaving = false;
      this.above = 0;
    }
    const glide = this.glide;
    const lo = { x: 0, y: -this.above };
    const hi = { x: this.bounds.width, y: this.bounds.height };
    if (glide) {
      lo.x = Math.min(lo.x, glide.x0, glide.x0 + glide.dx);
      lo.y = Math.min(lo.y, glide.y0, glide.y0 + glide.dy);
      hi.x = Math.max(hi.x, glide.x0, glide.x0 + glide.dx);
      hi.y = Math.max(hi.y, glide.y0, glide.y0 + glide.dy);
    }
    this.x = Math.min(hi.x, Math.max(lo.x, this.x));
    this.y = Math.min(hi.y, Math.max(lo.y, this.y));
  }

  toWorld(sx: number, sy: number) {
    return {
      x: this.x + (sx - this.viewport.width / 2) / this.z,
      y: this.y + (sy - this.viewport.height / 2) / this.z,
    };
  }

  toScreen(wx: number, wy: number) {
    return {
      x: (wx - this.x) * this.z + this.viewport.width / 2,
      y: (wy - this.y) * this.z + this.viewport.height / 2,
    };
  }

  /** Screen point at the centre of the area not covered by chrome. */
  focusPoint() {
    const { width, height, inset } = this.viewport;
    return {
      x: inset.left + (width - inset.left - inset.right) / 2,
      y: inset.top + (height - inset.top - inset.bottom) / 2,
    };
  }

  /** Camera centre that places world point (wx, wy) at the focus point at zoom z. */
  centreFor(wx: number, wy: number, z: number) {
    const focus = this.focusPoint();
    return {
      x: wx - (focus.x - this.viewport.width / 2) / z,
      y: wy - (focus.y - this.viewport.height / 2) / z,
    };
  }

  jumpTo(wx: number, wy: number, z: number) {
    this.flight = null;
    this.glide = null;
    this.z = this.targetZ = this.clampZoom(z);
    const centre = this.centreFor(wx, wy, this.z);
    this.x = centre.x;
    this.y = centre.y;
    this.velocity = { x: 0, y: 0 };
    this.clampPosition();
  }

  /**
   * Ease to frame world point (wx, wy) at zoom z, dipping out for long trips
   * unless `level` keeps the zoom (and so the level) all the way.
   */
  flyTo(
    wx: number,
    wy: number,
    z: number,
    duration = 0.75,
    { level = false }: { level?: boolean } = {},
  ) {
    const targetZ = this.clampZoom(z);
    const centre = this.centreFor(wx, wy, targetZ);
    if (this.reducedMotion || duration <= 0) {
      this.jumpTo(wx, wy, targetZ);
      return;
    }
    const length = this.calm ? Math.min(duration, 0.35) : duration;
    const distance =
      Math.hypot(centre.x - this.x, centre.y - this.y) *
      Math.min(this.z, targetZ);
    const dip =
      !this.calm && !level && distance > this.viewport.width * 0.9
        ? Math.min(0.6, Math.log(distance / this.viewport.width + 1) * 0.5)
        : 0;
    this.velocity = { x: 0, y: 0 };
    this.glide = null;
    this.flight = {
      x0: this.x,
      y0: this.y,
      z0: this.z,
      x: centre.x,
      y: centre.y,
      z: targetZ,
      t: 0,
      duration: length + (dip ? 0.25 : 0),
      dip,
    };
  }

  get flying() {
    return this.flight !== null;
  }

  /**
   * Settle on a place that opens in place (townInPlace.ts): `area` whole in
   * the usable view, less `below` screen pixels a card covers at the bottom,
   * `above` screen pixels a pinned bar covers at the top and `right` screen
   * pixels a card beside the area takes on its right, at the largest zoom
   * that fits where one of its art pixels (`artPixel`
   * Town pixels) lands on whole canvas pixels at `resolution`
   * (townCrispZoom), else at the zoom that fits. The camera may go above the
   * town to frame a place grown over its top. Returns the zoom it settles on.
   */
  settleOn(
    area: TownBox,
    artPixel: number,
    resolution: number,
    below = 0,
    duration = 0.6,
    above = 0,
    right = 0,
  ) {
    const { width, height, inset } = this.viewport;
    const usable = {
      w: Math.max(
        1,
        width - inset.left - inset.right - right - 2 * SETTLE_MARGIN,
      ),
      h: Math.max(
        1,
        height - inset.top - inset.bottom - below - above - 2 * SETTLE_MARGIN,
      ),
    };
    const fit = this.clampZoom(
      Math.min(
        usable.w / Math.max(1, area.x1 - area.x0),
        usable.h / Math.max(1, area.y1 - area.y0),
      ),
    );
    const min = this.limits?.min ?? 0;
    const step = 1 / Math.max(1e-6, artPixel * resolution);
    const z =
      townCrispZoom(artPixel, resolution, fit, min, fit) ??
      townCrispZoom(artPixel, resolution, fit - step, min, fit) ??
      fit;
    // The area's middle left of the card beside it.
    const wx = (area.x0 + area.x1) / 2 + right / 2 / z;
    // The focus point less half the card: the area's middle above the card
    // and below what covers the top (a place's pinned bar).
    const wy = (area.y0 + area.y1) / 2 + (below - above) / 2 / z;
    // The camera's centre there, which may lie above the town's top; a
    // place taller than the view scrolls up to its top (TownInteraction.wheel).
    const centre = this.centreFor(wx, wy, z);
    this.leaving = false;
    this.above = Math.max(this.above, -centre.y, -area.y0, 0);
    this.place = { artPixel, fit };
    this.flyTo(wx, wy, z, duration, { level: true });
    return this.clampZoom(z);
  }

  /** The place closed: back within the town if the camera is above it. */
  settleBack(duration = 0.45) {
    this.place = null;
    if (this.above === 0) return;
    const { x, y, z } = this.destination;
    if (y < 0) {
      const focus = this.focusPoint();
      this.flyTo(
        x + (focus.x - this.viewport.width / 2) / z,
        (focus.y - this.viewport.height / 2) / z,
        z,
        duration,
        { level: true },
      );
    }
    this.leaving = true;
    this.clampPosition();
  }

  /** Whether a glide with the town's buildings is still under way. */
  get gliding() {
    return this.glide !== null;
  }

  /** Where the camera is going: a flight's target, else where it is. */
  get destination() {
    const flight = this.flight;
    return flight
      ? { x: flight.x, y: flight.y, z: flight.z }
      : { x: this.x, y: this.y, z: this.z };
  }

  /**
   * Move by (dx, dy) world pixels over `duration` seconds with the easing
   * the town's buildings glide with, so what moved with them stays in place
   * on screen. Pans and zooms meanwhile add to it; a flight or the user's
   * own pan ends it. Instant under reduced motion. `from` is where the camera
   * was drawn, when the town's new bounds have since clamped it: the glide
   * starts there and ends inside the bounds.
   */
  glideBy(
    dx: number,
    dy: number,
    duration: number,
    from?: { x: number; y: number },
  ) {
    const left = this.glide
      ? {
          x: this.glide.dx * (1 - this.glide.done),
          y: this.glide.dy * (1 - this.glide.done),
        }
      : { x: 0, y: 0 };
    this.glide = null;
    if (from) {
      this.x = from.x;
      this.y = from.y;
    }
    const start = { x: this.x, y: this.y };
    this.x += left.x + dx;
    this.y += left.y + dy;
    this.clampPosition();
    const end = { x: this.x, y: this.y };
    if (this.reducedMotion || duration <= 0) return;
    this.x = start.x;
    this.y = start.y;
    this.glide = {
      x0: start.x,
      y0: start.y,
      dx: end.x - start.x,
      dy: end.y - start.y,
      t: 0,
      duration,
      done: 0,
    };
  }

  /** Whether update() still has motion to step: a flight, a zoom easing or a fling. */
  get moving() {
    return (
      this.flight !== null ||
      this.glide !== null ||
      this.z !== this.targetZ ||
      Math.abs(this.velocity.x) + Math.abs(this.velocity.y) > 1
    );
  }

  stop() {
    this.flight = null;
    this.glide = null;
    this.velocity = { x: 0, y: 0 };
  }

  panBy(dx: number, dy: number) {
    this.flight = null;
    this.glide = null;
    this.x -= dx / this.z;
    this.y -= dy / this.z;
    this.clampPosition();
  }

  /** Record release velocity in screen pixels per second for inertia. */
  release(vx: number, vy: number) {
    if (this.reducedMotion) return;
    this.velocity = { x: -vx / this.z, y: -vy / this.z };
  }

  /** Multiply zoom by `factor`, keeping screen point (sx, sy) fixed. */
  zoomAt(factor: number, sx: number, sy: number, smooth = true) {
    this.flight = null;
    this.targetZ = this.requestZoom(this.targetZ * factor);
    this.anchor = { x: sx, y: sy };
    if (!smooth || this.reducedMotion) this.applyZoom(this.targetZ);
  }

  setZoom(z: number, sx: number, sy: number) {
    this.flight = null;
    this.anchor = { x: sx, y: sy };
    this.targetZ = this.requestZoom(z);
    this.applyZoom(this.targetZ);
  }

  private applyZoom(next: number) {
    const anchor = this.anchor ?? {
      x: this.viewport.width / 2,
      y: this.viewport.height / 2,
    };
    const world = this.toWorld(anchor.x, anchor.y);
    this.z = next;
    this.x = world.x - (anchor.x - this.viewport.width / 2) / next;
    this.y = world.y - (anchor.y - this.viewport.height / 2) / next;
    this.clampPosition();
  }

  /** Advance by dt seconds; returns whether the camera moved. */
  update(dt: number) {
    let glided = false;
    if (this.glide) {
      const glide = this.glide;
      glide.t = Math.min(1, glide.t + dt / glide.duration);
      const e = townEase(glide.t);
      this.x += glide.dx * (e - glide.done);
      this.y += glide.dy * (e - glide.done);
      glide.done = e;
      if (glide.t >= 1) this.glide = null;
      this.clampPosition();
      glided = true;
    }
    if (this.flight) {
      const flight = this.flight;
      flight.t += dt / flight.duration;
      const e = easeInOut(Math.min(1, flight.t));
      this.x = flight.x0 + (flight.x - flight.x0) * e;
      this.y = flight.y0 + (flight.y - flight.y0) * e;
      this.z = Math.exp(
        Math.log(flight.z0) +
          (Math.log(flight.z) - Math.log(flight.z0)) * e -
          flight.dip * Math.sin(Math.PI * e),
      );
      this.targetZ = this.z;
      if (flight.t >= 1) this.flight = null;
      this.clampPosition();
      return true;
    }
    let moved = false;
    if (Math.abs(Math.log(this.targetZ / this.z)) > 0.0005) {
      this.applyZoom(
        this.z * (this.targetZ / this.z) ** (1 - Math.exp(-dt * 16)),
      );
      moved = true;
    } else if (this.z !== this.targetZ) {
      this.applyZoom(this.targetZ);
      moved = true;
    }
    if (Math.abs(this.velocity.x) + Math.abs(this.velocity.y) > 1) {
      this.x += this.velocity.x * dt;
      this.y += this.velocity.y * dt;
      const decay = Math.exp(-dt * 5);
      this.velocity.x *= decay;
      this.velocity.y *= decay;
      this.clampPosition();
      moved = true;
    }
    return moved || glided;
  }
}
