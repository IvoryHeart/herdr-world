import { afterAll, beforeAll, expect, test } from "bun:test";
import { injectClock } from "../../clock";
import { TownCamera } from "./townCamera";
import {
  requestTownPlace,
  TownInPlaceController,
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import {
  TOWN_IN_PLACE_DENSITY as D,
  townInPlaceFrame,
  type TownBox,
} from "./townInPlace";
import { layoutTown, TOWN_SHAPES, TOWN_TILE as T } from "./townLayout";
import type { TownRendererHandle } from "./townRendererHandle";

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
function renderer() {
  const { layout } = layoutTown(
    {
      hosts: [{ key: "a", displayOrder: 0 }],
      rooms: [{ key: "a/0", hostKey: "a", order: 0, deskKeys: ["a/0/0"] }],
    },
    TOWN_SHAPES.wide,
  );
  const camera = new TownCamera();
  camera.reducedMotion = true;
  camera.configure(layout, {
    width: 1440,
    height: 900,
    inset: { top: 0, right: 0, bottom: 0, left: 0 },
  });
  camera.jumpTo(layout.width * 8, layout.height * 8, camera.limits!.home);
  const settled: TownBox[] = [];
  const settleOn = camera.settleOn.bind(camera);
  camera.settleOn = (area, ...rest) => {
    settled.push(area);
    return settleOn(area, ...rest);
  };
  const handle = { camera, invalidate: () => {} };
  return { handle: handle as unknown as TownRendererHandle, camera, settled };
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

test("zooming out folds the second level, then returns to Town, where the user put the camera", () => {
  const { handle, camera, settled } = renderer();
  const controller = new TownInPlaceController({ current: handle });
  const detach = controller.attach();
  controller.define(place);
  controller.enter("observatory", { from: "sign", level: 2 });
  expect(settled).toHaveLength(1);
  const at = camera.z;
  // A little zoom out keeps the place open.
  camera.setZoom(at * 0.9, 720, 450);
  controller.drew(camera);
  expect(controller.state.open?.level).toBe(2);
  // Further out folds to the first level, without the camera flying back.
  camera.setZoom(at * 0.7, 720, 450);
  controller.drew(camera);
  expect(controller.state.open?.level).toBe(1);
  expect(settled).toHaveLength(1);
  expect(camera.z).toBeCloseTo(at * 0.7);
  // A quarter further out from there returns to Town.
  camera.setZoom(at * 0.7 * 0.8, 720, 450);
  controller.drew(camera);
  expect(controller.state.open?.level).toBe(1);
  camera.setZoom(at * 0.7 * 0.7, 720, 450);
  controller.drew(camera);
  expect(controller.state.open).toBeNull();
  expect(camera.place).toBeNull();
  expect(camera.z).toBeCloseTo(at * 0.7 * 0.7);
  detach();
});

test("a level folded at the minimum zoom still steps out on the next zoom out, one level at a time", () => {
  const { handle, camera } = renderer();
  const controller = new TownInPlaceController({ current: handle });
  const detach = controller.attach();
  controller.define(place);
  controller.enter("observatory", { from: "sign", level: 2 });
  const min = camera.limits!.min;
  // One hard zoom out lands on the minimum: only the second level folds.
  camera.zoomAt(0.01, 720, 450, false);
  expect(camera.z).toBe(min);
  controller.drew(camera);
  expect(controller.state.open?.level).toBe(1);
  controller.drew(camera);
  expect(controller.state.open?.level).toBe(1);
  // The minimum refuses the next zoom out; the place steps out to Town.
  camera.zoomAt(0.5, 720, 450, false);
  expect(camera.z).toBe(min);
  controller.drew(camera);
  expect(controller.state.open).toBeNull();
  expect(camera.place).toBeNull();
  detach();
});

test("scrolling a place taller than the view pans to its top and never steps out", () => {
  const { handle, camera } = renderer();
  const controller = new TownInPlaceController({ current: handle });
  const detach = controller.attach();
  // A second level far taller than the view at the minimum zoom.
  const tall = { ...place, shape: { ...place.shape, rise: 400 * T } };
  controller.define(tall);
  controller.enter("observatory", { from: "sign", level: 2 });
  controller.drew(camera);
  const top = townInPlaceFrame(tall.shape, 2).y0;
  expect(camera.toScreen(0, top).y).toBeLessThan(0);
  // An ordinary scroll up pans (TownInteraction.wheel), many times over.
  for (let step = 0; step < 200; step += 1) {
    camera.panBy(0, 120);
    controller.drew(camera);
  }
  expect(controller.state.open?.level).toBe(2);
  // The place's top came into view.
  expect(camera.toScreen(0, top).y).toBeGreaterThanOrEqual(0);
  // Back down to the building, still open.
  for (let step = 0; step < 200; step += 1) {
    camera.panBy(0, -120);
    controller.drew(camera);
  }
  expect(controller.state.open?.level).toBe(2);
  expect(camera.refusedOut).toBe(0);
  detach();
});

test("zoom outs refused before a place opens do not step it out", () => {
  const { handle, camera } = renderer();
  const min = camera.limits!.min;
  camera.zoomAt(0.01, 720, 450, false);
  camera.zoomAt(0.5, 720, 450, false);
  expect(camera.z).toBe(min);
  const controller = new TownInPlaceController({ current: handle });
  const detach = controller.attach();
  controller.define(place);
  controller.enter("observatory", { from: "sign", level: 1 });
  controller.drew(camera);
  expect(controller.state.open?.level).toBe(1);
  detach();
});

test("a place's card width is kept free beside it when the camera settles", () => {
  const { handle, camera } = renderer();
  const rights: unknown[] = [];
  const settleOn = camera.settleOn.bind(camera);
  camera.settleOn = (
    area,
    artPixel,
    resolution,
    below,
    duration,
    above,
    right,
  ) => {
    rights.push(right);
    return settleOn(area, artPixel, resolution, below, duration, above, right);
  };
  const controller = new TownInPlaceController({ current: handle });
  const detach = controller.attach();
  controller.define({ ...place, cardWidth: 340 });
  controller.enter("observatory", { from: "sign" });
  expect(rights).toEqual([340]);
  // The card's whole width is on screen beside the framed place.
  const frame = townInPlaceFrame(place.shape, 1);
  camera.update(10);
  expect(camera.toScreen(frame.x1, frame.y1).x + 340).toBeLessThanOrEqual(1440);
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
