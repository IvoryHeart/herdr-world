import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import type { IslandLayout } from "../spatial/islands";
import { shoreWobble, TOWER_WIDTH } from "./islesPlaces";

/**
 * The World view's camera: it looks down at a point on the sea from a
 * distance, turned by an azimuth. Per-browser presentation in this page's
 * memory (design D12), kept across view switches; never stored.
 */
export type IslesCameraPose = {
  x: number;
  z: number;
  distance: number;
  /** Radians around the vertical, 0 looking north (toward −z). */
  azimuth: number;
  /** Radians above the horizon. */
  elevation: number;
  /** The height it looks at; the sea (0) when left out. */
  y?: number;
};

/** The prototype's field of view (docs/design/world-view/prototype.html). */
export const ISLES_FOV = 30;
/** The prototype's nearest zoom (6.5 of its units, at half scale). */
const MIN_DISTANCE = 3.25;
/**
 * One angle at every level (world-view design D7): the archipelago, an
 * island, a house and a building opened on one floor are all seen from this
 * high, so nothing but the user ever tilts the world.
 */
const ELEVATION = 0.98;
/** A phone looks down more steeply. */
const PHONE_ELEVATION = 1.08;
/** The one angle for a screen this wide over its height. */
export const islesElevation = (aspect: number) =>
  aspect < 1 / 1.05 ? PHONE_ELEVATION : ELEVATION;
/**
 * Straight down, the one other angle the user can ask for (islesPlanView.ts):
 * a hair short of it, so the camera still knows which way is up.
 */
export const ISLES_DOWN = Math.PI / 2 - 1e-3;
/**
 * A place that still opens upward, a level over another, is seen from the
 * front at the prototype's pitch (`viewFor`: 0.42 rad), looking down into
 * it. A place on one floor keeps the one angle (islesCampusPose).
 */
const PLACE_ELEVATION = 0.42;
/** @internal A building opens no smaller than this on screen, in pixels a metre. */
export const ISLES_READABLE = 47;
/** The camera's distance at that size, on a screen `height` pixels high. */
export const islesReadableDistance = (height: number) =>
  height / (ISLES_READABLE * 2 * Math.tan(MathUtils.degToRad(ISLES_FOV / 2)));
/** How close the camera may come while a place is open. */
export const ISLES_PLACE_MIN = 2.5;

function islesCameraLimits(extent: number) {
  return { min: MIN_DISTANCE, max: Math.max(80, extent * 5) };
}

/** A pose that frames a circle of `radius` around (x, z). */
export function islesFrame(
  x: number,
  z: number,
  radius: number,
  aspect: number,
  azimuth = 0,
  elevation = islesElevation(aspect),
): IslesCameraPose {
  const half = MathUtils.degToRad(ISLES_FOV / 2);
  // The narrower of the two fields must hold the circle.
  const vertical = radius / Math.tan(half);
  const horizontal = radius / (Math.tan(half) * Math.max(0.2, aspect));
  return {
    x,
    z,
    distance: Math.max(MIN_DISTANCE, 1.1 * Math.max(vertical, horizontal)),
    azimuth,
    elevation,
  };
}

/**
 * Whether the camera still holds a framing of all islands (`framed`, as
 * JSON): it rests there, or flies there. A flight anywhere else (a place
 * opening, a house, an island) has moved it, so a change of the screen's
 * free band must not frame all again over that flight.
 */
export function islesFramedStill(
  framed: string | null,
  pose: IslesCameraPose | null,
  flyingTo?: IslesCameraPose | null,
): boolean {
  return framed !== null && framed === JSON.stringify(flyingTo ?? pose);
}

/** The width a room's close-up holds, in metres: its widest walls and a margin. */
const HOUSE_SPAN = 3.8;
const OFFICE_SPAN = TOWER_WIDTH * 1.15;

/** The prototype's close-up of one room (`focusOnHouse`), at half scale. */
export function islesHousePose(
  x: number,
  z: number,
  /** An office's height (islesPlaces.ts `towerHeight`); 0 for a house. */
  office: number,
  azimuth = 0,
  /** The screen's width over its height. */
  aspect = 16 / 10,
  elevation = islesElevation(aspect),
): IslesCameraPose {
  const k = 2 * Math.tan(MathUtils.degToRad(ISLES_FOV / 2));
  return {
    x,
    z: z + 0.2,
    // Framed whole across a narrow screen (a phone's) too.
    distance: Math.max(
      10,
      (office > 0 ? OFFICE_SPAN : HOUSE_SPAN) / (k * aspect),
    ),
    azimuth,
    elevation,
  };
}

/** Room over a campus's back wall for its names, in metres. */
const CAMPUS_HEADROOM = 2;

/**
 * In front of a building opened on one floor, `ground` its plan as it lies
 * now: whole in the screen's free `band`, but never under ISLES_READABLE
 * pixels a metre. One too big for that starts at its gate, the rest a pan
 * away.
 */
export function islesCampusPose(
  ground: { x: number; z: number; w: number; d: number },
  screen: { w: number; h: number },
  band: IslesFrameBand | null = null,
  elevation = islesElevation(screen.w / Math.max(1, screen.h)),
): IslesCameraPose {
  const free = {
    w: Math.max(80, band?.right ?? screen.w),
    top: band?.top ?? 0,
    bottom: Math.max((band?.top ?? 0) + 80, band?.bottom ?? screen.h),
  };
  const k = (2 * Math.tan(MathUtils.degToRad(ISLES_FOV / 2))) / screen.h;
  const sin = Math.sin(elevation);
  const cos = Math.cos(elevation);
  // The free band's edges as slopes from the camera's line: how much ground
  // shows before and behind what it looks at, a metre of distance, with
  // perspective (what is nearer shows larger).
  const below = (free.bottom - screen.h / 2) * k;
  const above = (screen.h / 2 - free.top) * k;
  const before = below / (sin + below * cos);
  const behind = above / Math.max(0.05, sin - above * cos);
  // The names over its back wall take this much of the ground behind.
  const names =
    (CAMPUS_HEADROOM * (cos + above * sin)) / Math.max(0.05, sin - above * cos);
  const distance = Math.min(
    islesReadableDistance(screen.h),
    Math.max(
      MIN_DISTANCE,
      (ground.d + names) / (before + behind),
      // Its front edge is its nearest, so its widest.
      ground.w / (free.w * k * (1 - before * cos)),
    ),
  );
  // Room to spare lies evenly round it; with none its gate is at the bottom.
  const spare = Math.max(0, distance * (before + behind) - names - ground.d);
  return {
    x: ground.x + ((screen.w - free.w) / 2) * k * distance,
    z: ground.z + ground.d / 2 + spare / 2 - distance * before,
    distance,
    azimuth: 0,
    elevation,
  };
}

export type IslesBox = { x0: number; x1: number; z0: number; z1: number };

/** Room above a framed box for its labels: the prototype's 26 units, at half scale. */
const FIT_HEADROOM = 13;

/**
 * Frames a box as the prototype's `fitView` does
 * (docs/design/world-view/prototype.html, "camera + input"): its width,
 * padded, across the screen, or its depth, foreshortened by the pitch and
 * with room for labels, down it, whichever needs the camera farther; looking
 * at the box's middle. A portrait screen squeezes the width a little, so a
 * wide archipelago's cluster fills it rather than a thin strip.
 */
export function islesFitBox(
  box: IslesBox,
  aspect: number,
  options: {
    azimuth?: number;
    pad?: number;
    squeeze?: number;
    /** Metres above the box kept for labels; the archipelago's by default. */
    headroom?: number;
    /** The share of the screen's height the box may take (the rest is tool bar). */
    room?: number;
    elevation?: number;
  } = {},
): IslesCameraPose {
  const portrait = aspect < 1 / 1.05;
  const elevation = options.elevation ?? islesElevation(aspect);
  const azimuth = options.azimuth ?? (portrait ? 0.08 : 0.2);
  const k = 2 * Math.tan(MathUtils.degToRad(ISLES_FOV / 2));
  // A phone frames most of the archipelago's width, the cluster rather than
  // its middle island (the prototype's phone start).
  const w = (box.x1 - box.x0) * (options.squeeze ?? (portrait ? 0.85 : 1));
  const d = box.z1 - box.z0;
  return {
    x: (box.x0 + box.x1) / 2,
    z: (box.z0 + box.z1) / 2,
    distance: Math.max(
      MIN_DISTANCE,
      (w * (options.pad ?? 1.06)) / (Math.max(0.2, aspect) * k),
      (d * Math.sin(elevation) * (options.pad ?? 1) +
        (options.headroom ?? FIT_HEADROOM)) /
        (k * (options.room ?? 1)),
    ),
    azimuth,
    elevation,
  };
}

/** The prototype's margin round an island framed whole: its 4 units, at half scale. */
const ISLAND_VIEW_PAD = 2;
/** The prototype's desktop tool bar, kept out of an island's framing (`freeArea`). */
const ISLAND_VIEW_BAR = 76;
/**
 * Room above an island for its labels: less than the archipelago's, so
 * each island takes the share of the frame it takes in the prototype's
 * island views (the home island about 85% of its width, a one-room island
 * 40%), its neighbours' shores at the edges.
 */
const ISLAND_VIEW_HEADROOM = 9;

/** One island's box by its coast drawn (shoreWobble), as the layout spaces them. */
function islesCoastBox(island: IslandLayout): IslesBox {
  const shore = shoreWobble(island);
  const box = { x0: island.x, x1: island.x, z0: island.z, z1: island.z };
  for (let k = 0; k < 72; k++) {
    const angle = (k / 72) * Math.PI * 2;
    const r = island.radius + shore(angle);
    const x = island.x + Math.cos(angle) * r;
    const z = island.z + Math.sin(angle) * r;
    box.x0 = Math.min(box.x0, x);
    box.x1 = Math.max(box.x1, x);
    box.z0 = Math.min(box.z0, z);
    box.z1 = Math.max(box.z1, z);
  }
  return box;
}

/** The archipelago's box: every island's. */
export function islesLayoutBox(islands: readonly IslandLayout[]): IslesBox {
  const boxes = islands.map(islesCoastBox);
  return {
    x0: Math.min(...boxes.map((b) => b.x0)),
    x1: Math.max(...boxes.map((b) => b.x1)),
    z0: Math.min(...boxes.map((b) => b.z0)),
    z1: Math.max(...boxes.map((b) => b.z1)),
  };
}

/**
 * One island framed whole from `azimuth`, as the prototype's `islandView`:
 * its coast and a margin, with the archipelago's room
 * for labels above, so a big island fills the frame and a small one shows
 * among its neighbours' shores; a portrait screen squeezes its width.
 */
export function islesIslandPose(
  island: IslandLayout,
  aspect: number,
  azimuth: number | undefined,
  /** The screen's height in CSS pixels: a landscape one keeps its tool bar's 76 px free. */
  height?: number,
  elevation?: number,
) {
  const coast = islesCoastBox(island);
  const box = {
    x0: coast.x0 - ISLAND_VIEW_PAD,
    x1: coast.x1 + ISLAND_VIEW_PAD,
    z0: coast.z0 - ISLAND_VIEW_PAD,
    z1: coast.z1 + ISLAND_VIEW_PAD,
  };
  return islesFitBox(box, aspect, {
    azimuth,
    elevation,
    squeeze: aspect < 1 ? 0.78 : 1,
    headroom: ISLAND_VIEW_HEADROOM,
    room:
      aspect >= 1 && height ? Math.max(0.5, 1 - ISLAND_VIEW_BAR / height) : 1,
  });
}

export function applyIslesPose(
  camera: PerspectiveCamera,
  pose: IslesCameraPose,
  /**
   * The view's centre moved this many CSS pixels (islesStage `shiftView`),
   * and the scene drawn this much smaller about it (a phone's open place
   * clear of its camera rail)…
   */
  shift?: readonly [number, number, number?],
  /** …on a view this many CSS pixels high. */
  height = 0,
) {
  const flat = Math.cos(pose.elevation) * pose.distance;
  const y = pose.y ?? 0;
  camera.position.set(
    pose.x + Math.sin(pose.azimuth) * flat,
    y + Math.sin(pose.elevation) * pose.distance,
    pose.z + Math.cos(pose.azimuth) * flat,
  );
  camera.lookAt(pose.x, y, pose.z);
  camera.near = Math.max(0.5, pose.distance / 50);
  camera.far = pose.distance * 12 + 2000;
  const view = camera.view;
  const [dx, dy, scale = 1] = shift ?? [0, 0];
  if ((dx || dy || scale !== 1) && height > 0) {
    const width = height * camera.aspect;
    // A window `1 / scale` the view's size, its middle `dx`, `dy` screen
    // pixels from the scene's: the scene stands that far left and up, that
    // much smaller.
    const k = Math.max(0.1, scale);
    camera.setViewOffset(
      width,
      height,
      width / 2 + dx / k - width / (2 * k),
      height / 2 + dy / k - height / (2 * k),
      width / k,
      height / k,
    );
  } else if (view?.enabled) camera.clearViewOffset();
  camera.updateProjectionMatrix();
}

/**
 * Where `spot` shows on a screen, in CSS pixels from its top left; whether it
 * is in front of the camera; and the pixels a metre facing the camera takes
 * there. `spot` is used up.
 */
export function islesProject(
  { matrixWorldInverse, projectionMatrix }: PerspectiveCamera,
  spot: Vector3,
  { width, height }: { width: number; height: number },
) {
  const away = -spot.applyMatrix4(matrixWorldInverse).z;
  const point = spot.applyMatrix4(projectionMatrix);
  return {
    x: ((point.x + 1) / 2) * width,
    y: ((1 - point.y) / 2) * height,
    front: point.z > -1 && point.z < 1,
    metre: (projectionMatrix.elements[5]! * height) / 2 / away,
  };
}

/** Moves the target by a screen drag of (dx, dy) CSS pixels in a view `height` tall. */
export function panIslesPose(
  pose: IslesCameraPose,
  dx: number,
  dy: number,
  height: number,
): IslesCameraPose {
  const perPixel =
    (2 * pose.distance * Math.tan(MathUtils.degToRad(ISLES_FOV / 2))) /
    Math.max(1, height);
  const right = { x: Math.cos(pose.azimuth), z: -Math.sin(pose.azimuth) };
  const forward = { x: -Math.sin(pose.azimuth), z: -Math.cos(pose.azimuth) };
  // Dragging the sea toward you moves the view away; the ground is tilted.
  const tilt = 1 / Math.max(0.3, Math.sin(pose.elevation));
  return {
    ...pose,
    x: pose.x - right.x * dx * perPixel + forward.x * dy * perPixel * tilt,
    z: pose.z - right.z * dx * perPixel + forward.z * dy * perPixel * tilt,
  };
}

/**
 * A box framed inside a band of the screen, as a phone's card and tool bar
 * leave it free: fitted to the band's shape and moved so its middle stands
 * at the band's; the whole screen without a band.
 */
export function islesFitInBand(
  box: IslesBox,
  width: number,
  height: number,
  /** The free band's top and bottom, and its right edge (a phone's camera rail) when it has one, in CSS pixels. */
  band: IslesFrameBand | null,
  /** Each island's name: where it stands, and half its width on screen. */
  names: readonly IslesNameSpan[] = [],
  /** Another angle than the one the screen's shape gives, and its turn. */
  angle: { elevation?: number; azimuth?: number } = {},
): IslesCameraPose {
  if (!band) return islesFitBox(box, width / height, angle);
  const free = Math.max(1, band.bottom - band.top);
  const right = Math.min(width, Math.max(1, band.right ?? width));
  // Every island whole in the band, none cropped under the rail: a
  // cropped island's name would stand over its neighbour's houses. The
  // margin holds the near corners, which perspective widens.
  const fit = (edge: number) => {
    const pose = islesFitBox(box, edge / free, {
      ...angle,
      squeeze: 1,
      pad: 1.12,
    });
    const fitted = { ...pose, distance: (pose.distance * height) / free };
    return panIslesPose(
      fitted,
      (edge - width) / 2,
      (band.top + band.bottom - height) / 2,
      height,
    );
  };
  // ...and every island's name whole beside it: where one would reach
  // under the rail, the band is narrowed by as much, so no name has to
  // step onto a neighbour's island.
  let edge = right;
  let pose = fit(edge);
  const camera = new PerspectiveCamera(ISLES_FOV, width / height, 0.5, 4000);
  for (let pass = 0; pass < 3 && names.length; pass++) {
    applyIslesPose(camera, pose);
    camera.updateMatrixWorld();
    const over = Math.max(
      ...names.map((name) => {
        const at = new Vector3(name.x, 0, name.z).project(camera);
        // Beside it, from its middle out (islesLabels.ts `fitsOf`): where
        // a small island's name stands clear of its neighbour's houses.
        return ((at.x + 1) / 2) * width + 2 * name.half + 4 + NAME_GAP - right;
      }),
    );
    if (over < 1) break;
    edge = Math.max(right * 0.6, edge - over);
    pose = fit(edge);
  }
  return pose;
}

/** An island's name: its island's middle, and half its width in CSS pixels. */
export type IslesNameSpan = { x: number; z: number; half: number };
/** The least gap between an island's name and the rail, in CSS pixels. */
const NAME_GAP = 8;

/**
 * A close-up (a room's house, an island, a target the keyboard reached)
 * framed in the band a phone leaves free: as far back as that band needs to
 * hold what the whole screen held, its middle moved to the band's, so the
 * card, the tray and the rail cover none of it.
 */
export function islesPoseInBand(
  pose: IslesCameraPose,
  width: number,
  height: number,
  band: IslesFrameBand | null,
): IslesCameraPose {
  if (!band) return pose;
  const right = Math.min(width, Math.max(1, band.right ?? width));
  const free = Math.min(height, Math.max(1, band.bottom - band.top));
  const back = Math.max(width / right, height / free);
  if (back <= 1) return pose;
  const fitted = { ...pose, distance: pose.distance * back };
  return panIslesPose(
    fitted,
    (right - width) / 2,
    (band.top + band.bottom - height) / 2,
    height,
  );
}

/** The screen left free to frame in: a phone's card, tray and camera rail kept out. */
export type IslesFrameBand = { top: number; bottom: number; right?: number };

export function zoomIslesPose(
  pose: IslesCameraPose,
  factor: number,
  extent: number,
  /** The nearest it may come: closer while a place is open. */
  nearest = MIN_DISTANCE,
): IslesCameraPose {
  const { max } = islesCameraLimits(extent);
  const min = Math.min(nearest, MIN_DISTANCE);
  return {
    ...pose,
    distance: MathUtils.clamp(pose.distance * factor, min, max),
  };
}

export function turnIslesPose(
  pose: IslesCameraPose,
  radians: number,
): IslesCameraPose {
  return { ...pose, azimuth: pose.azimuth + radians };
}

/**
 * The pose `t` (0–1) of the way from `from` to `to`, eased in and out; the
 * camera turns the short way round.
 */
export function blendIslesPose(
  from: IslesCameraPose,
  to: IslesCameraPose,
  t: number,
): IslesCameraPose {
  const k = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
  const turn = Math.atan2(
    Math.sin(to.azimuth - from.azimuth),
    Math.cos(to.azimuth - from.azimuth),
  );
  const mix = (a: number, b: number) => a + (b - a) * k;
  return {
    x: mix(from.x, to.x),
    z: mix(from.z, to.z),
    // Distance eases on a log scale, so a long zoom feels even.
    distance: Math.exp(mix(Math.log(from.distance), Math.log(to.distance))),
    azimuth: from.azimuth + turn * k,
    elevation: mix(from.elevation, to.elevation),
    ...(from.y !== undefined || to.y !== undefined
      ? { y: mix(from.y ?? 0, to.y ?? 0) }
      : {}),
  };
}

/** `pose` as the world is seen: from above, looking at the sea. */
export function islesWorldPose(
  pose: IslesCameraPose,
  aspect = 16 / 10,
  elevation = islesElevation(aspect),
): IslesCameraPose {
  return {
    x: pose.x,
    z: pose.z,
    distance: pose.distance,
    azimuth: pose.azimuth,
    elevation,
  };
}

/**
 * A pose in front of a place's open level: the rectangle `w` wide and `h`
 * tall, centred at (x, y, z) and facing the camera at `azimuth`, filling
 * the view with a margin (design D7: the camera settles in front of it).
 */
/** A stage's share of its window, from a half (never closer) to whole. */
const clampFill = (fill = 1) => Math.min(1, Math.max(0.5, fill));

export function islesPlacePose(
  rect: {
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    /** The stage's share of the window's height (IslesRect `fill`). */
    fill?: number;
  },
  aspect: number,
  azimuth = 0,
  elevation = PLACE_ELEVATION,
): IslesCameraPose {
  const tan = Math.tan(MathUtils.degToRad(ISLES_FOV / 2));
  // The prototype frames its place's height for its whole window: a stage
  // inside World's frame comes as much closer to show it at the prototype's
  // size. Its width spans the window (a phone's fit), so that stays.
  const fit = Math.max(
    (rect.h / 2 / tan) * clampFill(rect.fill),
    rect.w / 2 / (tan * Math.max(0.2, aspect)),
  );
  return {
    x: rect.x,
    y: rect.y,
    z: rect.z,
    // A narrow screen fits the width: its margin is the height left over.
    distance: Math.max(ISLES_PLACE_MIN, fit * (aspect < 0.8 ? 1.12 : 1.45)),
    azimuth,
    elevation,
  };
}

/**
 * Where the screen's corners, `inset` pixels in, fall on the sea for
 * `pose` on a `width` by `height` screen, clockwise from the top left (the
 * minimap's view, as the prototype's `groundAt`); null when one looks
 * above the horizon.
 */
export function islesFootprint(
  pose: IslesCameraPose,
  width: number,
  height: number,
  inset = 4,
): { x: number; z: number }[] | null {
  if (width <= 2 * inset || height <= 2 * inset) return null;
  const camera = new PerspectiveCamera(ISLES_FOV, width / height);
  applyIslesPose(camera, pose);
  camera.updateMatrixWorld();
  const corners = [
    [inset, inset],
    [width - inset, inset],
    [width - inset, height - inset],
    [inset, height - inset],
  ];
  const points: { x: number; z: number }[] = [];
  for (const [px, py] of corners) {
    const ray = new Vector3((px! / width) * 2 - 1, 1 - (py! / height) * 2, 0.5)
      .unproject(camera)
      .sub(camera.position);
    if (ray.y >= -1e-6) return null;
    const t = -camera.position.y / ray.y;
    points.push({
      x: camera.position.x + ray.x * t,
      z: camera.position.z + ray.z * t,
    });
  }
  return points;
}
