import { describe, expect, test } from "bun:test";
import { PerspectiveCamera, Vector3 } from "three";
import {
  applyIslesPose,
  blendIslesPose,
  ISLES_FOV,
  ISLES_READABLE,
  type IslesCameraPose,
  islesCampusPose,
  islesElevation,
  islesFitBox,
  islesFitInBand,
  islesFootprint,
  islesFrame,
  islesFramedStill,
  islesHousePose,
  islesPlacePose,
  islesPoseInBand,
  turnIslesPose,
} from "./islesCamera";
import { TOWER_STOREY, TOWER_WIDTH } from "./islesPlaces";

type P = { x: number; z: number };

/* The camera's flight between two poses (world-view design D11). */

const pose = (over: Partial<IslesCameraPose> = {}): IslesCameraPose => ({
  x: 0,
  z: 0,
  distance: 100,
  azimuth: 0,
  elevation: 0.8,
  ...over,
});

test("a negative turn (Turn left, Q) turns the scene counter-clockwise on screen, as its icon shows; a positive one clockwise (owner try 6, item 3)", () => {
  const pose: IslesCameraPose = {
    x: 0,
    z: 0,
    distance: 40,
    azimuth: 0.3,
    elevation: 0.9,
  };
  const screen = (at: IslesCameraPose, x: number, z: number) => {
    const camera = new PerspectiveCamera(ISLES_FOV, 16 / 10, 0.5, 4000);
    applyIslesPose(camera, at);
    camera.updateMatrixWorld();
    const p = new Vector3(x, 0, z).project(camera);
    return { x: p.x, y: p.y };
  };
  // The signed angle the scene turns on screen, about its middle: a point
  // ahead of the target, seen before and after the turn.
  const turned = (radians: number) => {
    const after = turnIslesPose(pose, radians);
    const ahead = {
      x: -Math.sin(pose.azimuth) * 8,
      z: -Math.cos(pose.azimuth) * 8,
    };
    const centre0 = screen(pose, 0, 0);
    const centre1 = screen(after, 0, 0);
    const a = screen(pose, ahead.x, ahead.z);
    const b = screen(after, ahead.x, ahead.z);
    return (
      Math.atan2(b.y - centre1.y, b.x - centre1.x) -
      Math.atan2(a.y - centre0.y, a.x - centre0.x)
    );
  };
  // Screen y up: a positive angle is counter-clockwise.
  expect(turned(-0.3)).toBeGreaterThan(0);
  expect(turned(0.3)).toBeLessThan(0);
});

describe("the camera's flight", () => {
  test("starts at the first pose and ends at the second", () => {
    const from = pose();
    const to = pose({ x: 40, z: -20, distance: 25, azimuth: 1, elevation: 1 });
    const start = blendIslesPose(from, to, 0);
    const end = blendIslesPose(from, to, 1);
    for (const key of Object.keys(to) as (keyof IslesCameraPose)[]) {
      expect(start[key]).toBeCloseTo(from[key]!, 9);
      expect(end[key]).toBeCloseTo(to[key]!, 9);
    }
  });

  test("turns the short way round", () => {
    const from = pose({ azimuth: 3 });
    const to = pose({ azimuth: -3 });
    const middle = blendIslesPose(from, to, 0.5).azimuth;
    // Through π, not back through 0.
    expect(Math.abs(Math.cos(middle) - Math.cos(Math.PI))).toBeLessThan(0.01);
  });

  test("zooms evenly on a log scale: halfway is the geometric mean", () => {
    const middle = blendIslesPose(
      pose({ distance: 10 }),
      pose({ distance: 1000 }),
      0.5,
    );
    expect(middle.distance).toBeCloseTo(100, 6);
  });
});

test("every framing keeps one angle over the ground: the same at every level, steeper on a phone", () => {
  const box = { x0: -40, x1: 32, z0: -24, z1: 24 };
  for (const [aspect, elevation] of [
    [16 / 10, 0.98],
    [390 / 844, 1.08],
  ] as const) {
    const w = 844 * aspect;
    expect(islesElevation(aspect)).toBe(elevation);
    for (const at of [
      islesFrame(3, -2, 9, aspect),
      islesFitBox(box, aspect),
      islesFitInBand(box, w, 844, null),
      islesHousePose(3, -2, 0, 1.1, aspect),
      islesHousePose(3, -2, 1.3, 1.1, aspect),
      islesCampusPose({ x: 0, z: 0, w: 30, d: 16 }, { w, h: 844 }, null),
    ])
      expect(at.elevation).toBe(elevation);
  }
  // Turned as the camera was.
  expect(islesHousePose(3, -2, 1.3, 1.1).azimuth).toBe(1.1);
});

test("a campus opens whole when it reads so, and from its gate, never below 47 px a metre, when it is bigger than the screen", () => {
  const k = 2 * Math.tan((ISLES_FOV / 2) * (Math.PI / 180));
  const scale = (at: IslesCameraPose, h: number) => h / (at.distance * k);
  const small = islesCampusPose(
    { x: 5, z: -3, w: 12, d: 9 },
    { w: 1440, h: 900 },
    null,
  );
  expect(scale(small, 900)).toBeGreaterThanOrEqual(ISLES_READABLE - 1e-6);
  // Its gate, at its front, is on screen, and so is its back.
  const seen = (at: IslesCameraPose, w: number, h: number, z: number) => {
    const camera = new PerspectiveCamera(ISLES_FOV, w / h, 0.5, 4000);
    applyIslesPose(camera, at);
    camera.updateMatrixWorld();
    return ((1 - new Vector3(5, 0, z).project(camera).y) / 2) * h;
  };
  expect(seen(small, 1440, 900, 1.5)).toBeLessThan(900.01);
  expect(seen(small, 1440, 900, -7.5)).toBeGreaterThan(0);
  const long = islesCampusPose(
    { x: 5, z: -3, w: 10.8, d: 60 },
    { w: 390, h: 844 },
    null,
  );
  expect(scale(long, 844)).toBeCloseTo(ISLES_READABLE, 6);
  expect(seen(long, 390, 844, 27)).toBeLessThanOrEqual(845);
  expect(seen(long, 390, 844, 27)).toBeGreaterThan(844 / 2);
  expect(seen(long, 390, 844, -33)).toBeLessThan(0);
});

test("a flight away from the framing of all islands keeps it, whatever the screen's free band does", () => {
  const all = pose({ distance: 300 });
  const framed = JSON.stringify(all);
  // At rest on the framing, or flying back to it: a band change frames again.
  expect(islesFramedStill(framed, all)).toBe(true);
  expect(islesFramedStill(framed, pose({ x: 9 }), all)).toBe(true);
  // A place opening on a phone hides its card, so the band changes in the
  // same moment its flight starts from the framing: that flight is kept.
  expect(islesFramedStill(framed, all, pose({ x: 40, distance: 30 }))).toBe(
    false,
  );
  // Moved by hand, or never framed: the band leaves the camera alone.
  expect(islesFramedStill(framed, pose({ x: 9 }))).toBe(false);
  expect(islesFramedStill(null, all)).toBe(false);
});

test("the minimap's view: the screen's corners on the sea, wider at the top, null above the horizon", () => {
  const pose = { x: 10, z: -4, distance: 30, azimuth: 0, elevation: 0.92 };
  const corners = islesFootprint(pose, 1440, 900, 0)!;
  expect(corners).toHaveLength(4);
  const [tl, tr, br, bl] = corners as [P, P, P, P];
  // Looking north (−z): the top edge lies farther north and wider than the bottom.
  expect(tl.z).toBeLessThan(bl.z);
  expect(tr.x - tl.x).toBeGreaterThan(br.x - bl.x);
  // Around the point looked at, symmetric left to right.
  expect((tl.x + tr.x) / 2).toBeCloseTo(10, 5);
  expect(tl.z).toBeLessThan(-4);
  expect(bl.z).toBeGreaterThan(-4);
  // Nearly level, the top of the screen sees the sky.
  expect(islesFootprint({ ...pose, elevation: 0.1 }, 1440, 900)).toBeNull();
});

describe("an open place's framing", () => {
  const rect = { x: 0, y: 1, z: 0, w: 0.04, h: 4 };

  test("comes as much closer as World's frame takes of the window's height", () => {
    const whole = islesPlacePose(rect, 1.6);
    const share = islesPlacePose({ ...rect, fill: 0.9 }, 1.6);
    expect(share.distance).toBeCloseTo(whole.distance * 0.9, 9);
    // Never closer than half, never farther than whole.
    expect(islesPlacePose({ ...rect, fill: 0.2 }, 1.6).distance).toBeCloseTo(
      whole.distance * 0.5,
      9,
    );
    expect(islesPlacePose({ ...rect, fill: 3 }, 1.6).distance).toBeCloseTo(
      whole.distance,
      9,
    );
    // A width fit (a phone's) keeps its distance: the stage spans the width.
    const wide = { ...rect, w: 40, h: 0.1 };
    expect(islesPlacePose({ ...wide, fill: 0.9 }, 0.5).distance).toBeCloseTo(
      islesPlacePose(wide, 0.5).distance,
      9,
    );
  });

  test("moves the view's centre for the free area, and back", () => {
    const camera = new PerspectiveCamera(30, 2, 0.1, 100);
    const at = pose({ x: 0, z: 0, distance: 10, elevation: 0.42 });
    const centre = () => new Vector3(0, 0, 0).project(camera);
    applyIslesPose(camera, at);
    expect(centre().x).toBeCloseTo(0, 6);
    // 100 px right and 50 down on an 800 by 400 view: the target moves left
    // by a quarter of the half-width and up by a quarter of the half-height.
    applyIslesPose(camera, at, [100, 50], 400);
    expect(centre().x).toBeCloseTo(-0.25, 6);
    expect(centre().y).toBeCloseTo(0.25, 6);
    applyIslesPose(camera, at, [0, 0], 400);
    expect(camera.view?.enabled ?? false).toBe(false);
    expect(centre().x).toBeCloseTo(0, 6);
    // A phone's open place clear of its rail: 100 px left and drawn at
    // three quarters, so a point beside the target stands a quarter nearer.
    const beside = () => new Vector3(1, 0, 0).project(camera);
    const across = beside().x - centre().x;
    applyIslesPose(camera, at, [100, 0, 0.75], 400);
    expect(centre().x).toBeCloseTo(-0.25, 6);
    expect(beside().x - centre().x).toBeCloseTo(across * 0.75, 6);
  });
});

test("a phone frames the islands in the band its card, tray and camera rail leave free, the rail's side too", () => {
  const W = 390;
  const H = 700;
  const box = { x0: -60, x1: 60, z0: -40, z1: 40 };
  /** The box's corners across the screen: its middle and its width. */
  const across = (band: { top: number; bottom: number; right?: number }) => {
    const camera = new PerspectiveCamera(ISLES_FOV, W / H, 0.5, 4000);
    applyIslesPose(camera, islesFitInBand(box, W, H, band));
    camera.updateMatrixWorld();
    const xs = [box.x0, box.x1].flatMap((x) =>
      [box.z0, box.z1].map(
        (z) => ((new Vector3(x, 0, z).project(camera).x + 1) / 2) * W,
      ),
    );
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    return { middle: (left + right) / 2, width: right - left };
  };
  const free = across({ top: 130, bottom: 590 });
  const railed = across({ top: 130, bottom: 590, right: 318 });
  // Without the rail the islands stand in the screen's middle; with it, in
  // the middle of what the rail leaves, as wide for that width.
  expect(Math.abs(free.middle - W / 2)).toBeLessThan(15);
  expect(Math.abs(railed.middle - 318 / 2)).toBeLessThan(15);
  expect(railed.width / 318).toBeCloseTo(free.width / W, 1);
});

test("a room's close-up on a phone stands in the width its rail leaves, all of it in view", () => {
  const W = 390;
  const H = 700;
  // A room's house (3 m wide at most, spatial/islands.ts `houseSize`): its
  // walls' corners, 1.6 m either side of its middle.
  const close = islesHousePose(20, 10, 0, 0, W / H);
  const corners = [-1.6, 1.6].flatMap((dx) =>
    [-1.6, 1.6].map((dz) => new Vector3(20 + dx, 0, 10 + dz)),
  );
  const across = (pose: IslesCameraPose) => {
    const camera = new PerspectiveCamera(ISLES_FOV, W / H, 0.5, 4000);
    applyIslesPose(camera, pose);
    camera.updateMatrixWorld();
    const xs = corners.map(
      (at) => ((at.clone().project(camera).x + 1) / 2) * W,
    );
    return { left: Math.min(...xs), right: Math.max(...xs) };
  };
  // Without the rail's room, its right walls stand under the rail.
  const band = { top: 130, bottom: 590, right: 326 };
  expect(across(close).right).toBeGreaterThan(326);
  const railed = across(islesPoseInBand(close, W, H, band));
  // Clear of the rail, and its middle the free width's.
  expect(railed.right).toBeLessThan(326);
  expect(railed.left).toBeGreaterThan(0);
  expect(Math.abs((railed.left + railed.right) / 2 - 326 / 2)).toBeLessThan(4);
  // No rail, or one past the screen's edge: the close-up as it was.
  expect(islesPoseInBand(close, W, H, null)).toEqual(close);
  expect(islesPoseInBand(close, W, H, { top: 0, bottom: H, right: W })).toEqual(
    close,
  );
});

test("an office's close-up on a phone stands between its card and tray, clear of the rail", () => {
  const W = 390;
  const H = 700;
  // A closed office, to its chimneys.
  const tall = 2 * TOWER_STOREY;
  const close = islesHousePose(20, 10, tall, 0, W / H);
  const corners = [-TOWER_WIDTH / 2, TOWER_WIDTH / 2].flatMap((dx) =>
    [-TOWER_WIDTH / 2, TOWER_WIDTH / 2].flatMap((dz) =>
      [0, tall].map((y) => new Vector3(20 + dx, y, 10 + dz)),
    ),
  );
  const on = (pose: IslesCameraPose) => {
    const camera = new PerspectiveCamera(ISLES_FOV, W / H, 0.5, 4000);
    applyIslesPose(camera, pose);
    camera.updateMatrixWorld();
    const at = corners.map((corner) => corner.clone().project(camera));
    const xs = at.map((p) => ((p.x + 1) / 2) * W);
    const ys = at.map((p) => ((1 - p.y) / 2) * H);
    return {
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
    };
  };
  const band = { top: 130, bottom: 590, right: 326 };
  const fitted = on(islesPoseInBand(close, W, H, band));
  expect(fitted.top).toBeGreaterThan(band.top);
  expect(fitted.bottom).toBeLessThan(band.bottom);
  expect(fitted.left).toBeGreaterThan(0);
  expect(fitted.right).toBeLessThan(band.right);
});

test("a phone's overview holds every island whole beside its rail, none cropped under it", () => {
  const W = 390;
  const H = 844;
  // Two islands: a big one on the left, a small one on the right.
  const box = { x0: -40, x1: 32, z0: -24, z1: 24 };
  const band = { top: 130, bottom: 650, right: 326 };
  const camera = new PerspectiveCamera(ISLES_FOV, W / H, 0.5, 4000);
  applyIslesPose(camera, islesFitInBand(box, W, H, band));
  camera.updateMatrixWorld();
  const xs = [box.x0, box.x1].flatMap((x) =>
    [box.z0, box.z1].map(
      (z) => ((new Vector3(x, 0, z).project(camera).x + 1) / 2) * W,
    ),
  );
  expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
  expect(Math.max(...xs)).toBeLessThanOrEqual(band.right);
});
