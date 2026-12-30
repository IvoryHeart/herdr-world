import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import { requestTownPlace } from "../spatial/placeRequest";
import { injectClock } from "../../clock";
import { openPlace } from "../spatial/openPlace";
import { TownCamera } from "./townCamera";
import {
  TownInPlaceController,
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import {
  TOWN_IN_PLACE_DENSITY as D,
  townInPlaceFrame,
  type TownBox,
} from "./townInPlaceBox";
import { layoutTown, TOWN_SHAPES, TOWN_TILE as T } from "./townLayout";
import type { TownRendererHandle } from "./townRendererHandle";
import { townWarehouseLot } from "./townWarehouseYard";
import { townWarehouseInside } from "./townWarehouseRoom";

let restore = () => {};
const globals = globalThis as { devicePixelRatio?: number };
const ratio = globals.devicePixelRatio;
beforeAll(() => {
  // Frames never run: the motion is driven by each step's own call.
  restore = injectClock({
    monotonic: () => 0,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
  });
  globals.devicePixelRatio = 1;
});
// The open place is shared page-wide (spatial/openPlace.ts): each case
// starts with none, so a place one case left open never resumes in the next.
afterEach(() => openPlace.set(null));
afterAll(() => {
  restore();
  globals.devicePixelRatio = ratio;
});

const box: TownBox = { x0: 160, y0: 96, x1: 256, y1: 160 };
const place: TownInPlacePlace = {
  key: "observatory",
  name: "Test place",
  shape: {
    box,
    wall: { ...box, y0: box.y0 + T },
    keep: null,
    rise: 6 * T,
    artPixel: 1 / D,
    door: { x: 208, y: 160 },
  },
  layers: [],
  controls: () => [],
  steps: () => [],
};

/** A renderer stand-in: a real camera at rest, and every settle it gets. */
function renderer(width = 1440, height = 900) {
  const { layout } = layoutTown(
    {
      hosts: [{ key: "a", displayOrder: 0 }],
      rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
    },
    width < 640 ? TOWN_SHAPES.phone : TOWN_SHAPES.wide,
  );
  const camera = new TownCamera();
  camera.reducedMotion = true;
  camera.configure(layout, {
    width,
    height,
    inset: { top: 0, right: 0, bottom: 0, left: 0 },
  });
  camera.jumpTo(layout.width * 8, layout.height * 8, camera.limits!.home);
  const settled: TownBox[] = [];
  const kept: unknown[] = [];
  const settleOn = camera.settleOn.bind(camera);
  camera.settleOn = (area, artPixel, resolution, keep, ...rest) => {
    settled.push(area);
    kept.push(keep);
    return settleOn(area, artPixel, resolution, keep, ...rest);
  };
  const handle = { camera, invalidate: () => {} };
  return {
    handle: handle as unknown as TownRendererHandle,
    camera,
    settled,
    kept,
    layout,
  };
}

test("a place requested before Town's renderer starts settles on its first frame", () => {
  const ref: { current: TownRendererHandle | null } = { current: null };
  const controller = new TownInPlaceController(ref);
  const detach = controller.attach();
  // Another view asks first; the place comes, then the renderer.
  requestTownPlace("observatory", { from: "view", level: 2, target: "b" });
  controller.define(place);
  expect(controller.state.open).toMatchObject({ level: 2, target: "b" });
  const { handle, camera, settled } = renderer();
  ref.current = handle;
  controller.drew(camera);
  expect(settled).toEqual([townInPlaceFrame(place.shape, 2)]);
  expect(camera.place).not.toBeNull();
  // Later frames do not settle it again.
  controller.drew(camera);
  expect(settled).toHaveLength(1);
  detach();
});

test("zooming out never closes the place nor steps it out, wherever the user puts the camera (#1665)", () => {
  const { handle, camera, settled } = renderer();
  const controller = new TownInPlaceController({ current: handle });
  const detach = controller.attach();
  controller.define(place);
  controller.enter("observatory", { from: "sign", level: 2 });
  expect(settled).toHaveLength(1);
  const at = camera.z;
  // Zoom out a little, then far, then past the minimum: the second level
  // stays open and the camera stays where the user put it.
  for (const factor of [0.9, 0.7, 0.4]) {
    camera.setZoom(at * factor, 720, 450);
    controller.drew(camera);
    expect(controller.state.open?.level).toBe(2);
    expect(camera.z).toBeCloseTo(camera.clampZoom(at * factor));
  }
  const min = camera.limits!.min;
  camera.zoomAt(0.01, 720, 450, false);
  camera.zoomAt(0.5, 720, 450, false);
  expect(camera.z).toBe(min);
  controller.drew(camera);
  controller.drew(camera);
  expect(controller.state.open?.level).toBe(2);
  expect(camera.place).not.toBeNull();
  // The camera did not fly back to the place either.
  expect(settled).toHaveLength(1);
  expect(camera.z).toBe(min);
  // The first level stays open too.
  controller.stepTo(1);
  camera.zoomAt(0.5, 720, 450, false);
  controller.drew(camera);
  expect(controller.state.open?.level).toBe(1);
  detach();
});

test("panning and moving the camera never closes the place nor steps it out (#1665)", () => {
  const { handle, camera, settled } = renderer();
  const controller = new TownInPlaceController({ current: handle });
  const detach = controller.attach();
  controller.define(place);
  controller.enter("observatory", { from: "sign", level: 2 });
  const before = { x: camera.x, y: camera.y };
  camera.panBy(600, -400);
  controller.drew(camera);
  camera.panBy(-1200, 800);
  camera.jumpTo(0, 0, camera.limits!.min);
  controller.drew(camera);
  expect(controller.state.open?.level).toBe(2);
  expect(camera.place).not.toBeNull();
  expect(settled).toHaveLength(1);
  expect({ x: camera.x, y: camera.y }).not.toEqual(before);
  detach();
});

test("only stepping out closes the place: the second level folds, then Town returns at rest", () => {
  const { handle, camera, settled } = renderer();
  const controller = new TownInPlaceController({ current: handle });
  const detach = controller.attach();
  controller.define(place);
  controller.enter("observatory", { from: "sign", level: 2 });
  camera.zoomAt(0.5, 720, 450, false);
  controller.drew(camera);
  controller.stepTo(1);
  expect(controller.state.open?.level).toBe(1);
  expect(settled).toHaveLength(2);
  controller.stepTo(0);
  expect(controller.state.open).toBeNull();
  expect(camera.place).toBeNull();
  detach();
});

test("a place with parts settles on the part its second level grows on, from its latest description", () => {
  const { handle, settled } = renderer();
  const controller = new TownInPlaceController({ current: handle });
  const detach = controller.attach();
  const piers: Record<string, TownBox> = {
    a: { x0: 400, y0: 240, x1: 752, y1: 240 },
    b: { x0: 400, y0: 336, x1: 752, y1: 336 },
  };
  const harbour: TownInPlacePlace = {
    ...place,
    shape: {
      ...place.shape,
      wall: null,
      rise: 13 * T,
      part: (target) => piers[target ?? ""] ?? box,
    },
  };
  controller.define(harbour);
  controller.enter("observatory", { from: "building", level: 2, target: "a" });
  expect(settled.at(-1)).toEqual(townInPlaceFrame(harbour.shape, 2, "a"));
  // Back to the first level frames the whole place; another pier its own.
  controller.stepTo(1);
  expect(settled.at(-1)).toEqual(townInPlaceFrame(harbour.shape, 1));
  controller.stepTo(2, "b");
  expect(settled.at(-1)).toEqual(townInPlaceFrame(harbour.shape, 2, "b"));
  expect(settled).toHaveLength(3);
  // A new description (the lanes moved) settles on where the part now is,
  // at once, while the pier stays walked.
  const moved: Record<string, TownBox> = {
    ...piers,
    b: { ...piers.b!, y0: 352, y1: 352 },
  };
  const again: TownInPlacePlace = {
    ...harbour,
    shape: { ...harbour.shape, part: (target) => moved[target ?? ""] ?? box },
  };
  controller.define(again);
  expect(controller.state.open).toMatchObject({ level: 2, target: "b" });
  expect(settled).toHaveLength(4);
  expect(settled.at(-1)).toEqual(townInPlaceFrame(again.shape, 2, "b"));
  expect(settled.at(-1)?.y1).toBe(352);
  // The same geometry described again does not settle again.
  controller.define({ ...again });
  expect(settled).toHaveLength(4);
  detach();
});

test("an open place whose part moves is framed again on the next frame, also from the renderer's frames", () => {
  const { handle, camera, settled } = renderer();
  const controller = new TownInPlaceController({ current: handle });
  const detach = controller.attach();
  let pier: TownBox = { x0: 400, y0: 560, x1: 752, y1: 560 };
  const harbour: TownInPlacePlace = {
    ...place,
    shape: {
      ...place.shape,
      wall: null,
      rise: 13 * T,
      part: () => pier,
    },
  };
  controller.define(harbour);
  controller.enter("observatory", { from: "building", level: 2, target: "a" });
  expect(settled).toHaveLength(1);
  // Lanes arrive: the same description now places the pier elsewhere.
  pier = { x0: 400, y0: 208, x1: 752, y1: 208 };
  controller.drew(camera);
  expect(settled).toHaveLength(2);
  expect(settled.at(-1)?.y1).toBe(208);
  controller.drew(camera);
  expect(settled).toHaveLength(2);
  detach();
});

test("on a phone the camera keeps the Close's room above a building whose top it frames, else beside it (#1802, #1594)", () => {
  const { handle, kept } = renderer();
  const controller = new TownInPlaceController({ current: handle });
  const detach = controller.attach();
  // A tower whose second level focuses on a floor below its top.
  const floor = { x0: box.x0, y0: box.y0 + 2 * T, x1: box.x1, y1: box.y1 };
  controller.define({
    ...place,
    shape: { ...place.shape, focus: () => floor },
  });
  // A phone: More in the top-right corner, its floating controls below.
  controller.reserve({ top: 70, right: 0, bottom: 76 }, { top: 56, right: 56 });
  controller.enter("observatory", { from: "sign" });
  // Its top is framed: the Close stands above it.
  expect(kept.at(-1)).toEqual({ top: 126, right: 0, bottom: 76 });
  controller.stepTo(2, "a");
  // The focused floor leaves the tower's top off the frame: beside it.
  expect(kept.at(-1)).toEqual({ top: 70, right: 56, bottom: 76 });
  // A phone's sheet covers more than its floating controls.
  controller.cover(300);
  expect(kept.at(-1)).toEqual({ top: 70, right: 56, bottom: 300 });
  // A desktop: the zoom controls and the Close beside the building.
  controller.cover(0);
  controller.reserve({ top: 0, right: 62, bottom: 0 });
  expect(kept.at(-1)).toEqual({ top: 0, right: 62, bottom: 0 });
  detach();
});

test("on a phone the warehouse's card sheet covers its foot and never shrinks it (#1918)", () => {
  // A phone's Town under World's header: 390 by 788 screen pixels.
  const { handle, camera, layout } = renderer(390, 788);
  const controller = new TownInPlaceController({ current: handle });
  const detach = controller.attach();
  const inside = townWarehouseInside(townWarehouseLot(layout), true);
  controller.define({ ...place, key: "warehouse", shape: inside.shape });
  // More in the top-right corner, the floating controls below, and the
  // Close's room above the building.
  controller.reserve({ top: 60, right: 0, bottom: 76 }, { top: 60, right: 60 });
  controller.enter("warehouse", { from: "sign" });
  const whole = camera.z;
  // Its phone measures are sized for a zoom of 1.3 or more.
  expect(whole).toBeGreaterThanOrEqual(1.3);
  const top = () => camera.toScreen(inside.house.x0, inside.shape.box.y0).y;
  // The docked card opens as a sheet over 45% of Town and its band.
  controller.cover(Math.round(0.45 * 788) + 76);
  expect(camera.z).toBe(whole);
  // The building's top stays in view under the Close's room.
  expect(top()).toBeGreaterThanOrEqual(120);
  expect(top()).toBeLessThan(788 - (Math.round(0.45 * 788) + 76));
  // The sheet gone, the camera frames it whole again at the same zoom.
  controller.cover(0);
  expect(camera.z).toBe(whole);
  detach();
});
