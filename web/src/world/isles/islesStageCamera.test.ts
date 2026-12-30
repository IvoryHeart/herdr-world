import { afterEach, beforeEach, expect, test } from "bun:test";
import { injectClock } from "../../clock";
import { openPlace } from "../spatial/openPlace";
import { islesCampusPose, islesWorldPose } from "./islesCamera";
import {
  type IslesCampusPlace,
  IslesInPlaceController,
} from "./islesPlaceController";
import { IslesStageCamera } from "./islesStageCamera";
import type { IslesStageHandle } from "./islesStageHandle";

/*
 * The stage's own camera under the controller that opens buildings: what
 * the views' tests replace with a stand-in.
 */

const SCREEN = { w: 1000, h: 800 };

/** The camera with no renderer, cutting to where it is sent. */
class Camera extends IslesStageCamera {
  constructor() {
    super();
    this.container = this.canvas;
    this.frame(
      islesWorldPose({ x: 0, z: 0, distance: 60, azimuth: 0, elevation: 1 }),
    );
  }
  get at() {
    return this.pose!;
  }
  setCampuses() {}
  makeRoom() {}
  setPlace() {}
  movePlace() {}
  onView() {
    return () => undefined;
  }
  protected still() {
    return true;
  }
  protected request() {}
  protected asked() {}
  protected wake() {
    this.camera.aspect = this.size.width / this.size.height;
    this.aimCamera();
  }
}

type Ground = { x: number; z: number; w: number; d: number };

/** An office open on its floor, `desks` its ground, `gate` a part of it. */
function office(desks: Ground): IslesCampusPlace {
  return {
    key: "office",
    name: "office",
    hasUpper: true,
    controls: () => [],
    campus: {
      opening: {
        key: "office",
        island: { key: "home", x: 0, z: 0 },
        base: { x: 0, z: 0, w: 4, d: 3 },
        grown: { w: desks.w, d: desks.d },
        open: 1,
      },
      facts: "",
      draw: () => ({ lit: [], glow: [] }),
    },
    ground: (level: number) =>
      level === 2 ? { x: 6, z: 2, w: 6, d: 4 } : desks,
  } as unknown as IslesCampusPlace;
}

const page = Object.getOwnPropertyDescriptor(globalThis, "document");
let undo: () => void = () => undefined;
beforeEach(() => {
  openPlace.set(null);
  // The opening's own frames are not what these look at.
  undo = injectClock({
    monotonic: () => 0,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => undefined,
  });
});
afterEach(() => {
  undo();
  openPlace.set(null);
  if (page) Object.defineProperty(globalThis, "document", page);
  else Reflect.deleteProperty(globalThis, "document");
});

function opened(ground: Ground = BIG, screen = SCREEN) {
  // The camera asks the page only for its canvas's size.
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      createElement: () => ({
        clientWidth: screen.w,
        clientHeight: screen.h,
      }),
    },
  });
  const camera = new Camera();
  const controller = new IslesInPlaceController();
  controller.use(camera as unknown as IslesStageHandle);
  controller.define(office(ground));
  controller.enter("office", { from: "building" });
  return { camera, controller };
}

const BIG: Ground = { x: 0, z: 0, w: 30, d: 20 };
const SMALL: Ground = { x: 0, z: 0, w: 22, d: 14 };
const framed = (ground: Ground) => islesCampusPose(ground, SCREEN);

test("an open office that shrank is framed again while the camera still stands where it was put", () => {
  const { camera, controller } = opened();
  expect(camera.at).toEqual(framed(BIG));
  controller.define(office(SMALL));
  expect(framed(SMALL)).not.toEqual(framed(BIG));
  expect(camera.at).toEqual(framed(SMALL));
});

test("a camera the user moved stays when the open office shrinks or the free screen changes; going to another part of it frames that", () => {
  const { camera, controller } = opened();
  camera.turnStep(1);
  camera.zoomStep(1);
  const moved = { ...camera.at };
  expect(moved).not.toEqual(framed(BIG));
  controller.define(office(SMALL));
  expect(camera.at).toEqual(moved);
  controller.frameIn({ top: 60, right: 1000, bottom: 500 });
  expect(camera.at).toEqual(moved);
  controller.stepTo(2, "gate");
  expect(camera.at).not.toEqual(moved);
  expect(camera.at.x).toBeCloseTo(
    islesCampusPose({ x: 6, z: 2, w: 6, d: 4 }, SCREEN).x,
    5,
  );
  // And home, to where it stood before the office opened.
  controller.stepTo(0);
  expect(camera.at.distance).toBeCloseTo(60, 5);
});

const DESK = { x: 4, z: -2 };
/** Whether a spot stands on the screen, or its free part. */
const onScreen = (
  camera: Camera,
  { x, z }: { x: number; z: number },
  free: { top: number; bottom: number; right: number },
) => {
  const at = camera.project(x, 0, z);
  return (
    at.front &&
    at.x > 0 &&
    at.x < free.right &&
    at.y > free.top &&
    at.y < free.bottom
  );
};
const WHOLE = { top: 0, bottom: SCREEN.h, right: SCREEN.w };

test("an agent of the open office the camera was moved off is framed again; one in sight leaves the camera where the user put it", () => {
  const { camera, controller } = opened();
  // Turned and a step closer, the desk still in sight: nothing moves.
  camera.turnStep(1);
  const near = { ...camera.at };
  expect(onScreen(camera, DESK, WHOLE)).toBe(true);
  controller.show(DESK);
  expect(camera.at).toEqual(near);
  // Dragged off to the sea.
  camera.frame({ ...near, x: near.x + 60, z: near.z + 40 });
  expect(onScreen(camera, DESK, WHOLE)).toBe(false);
  controller.show(DESK);
  expect(camera.at).toEqual(framed(BIG));
  expect(onScreen(camera, DESK, WHOLE)).toBe(true);
  // On screen, but from so far that no desk reads.
  camera.frame({ ...camera.at, distance: 200 });
  expect(onScreen(camera, DESK, WHOLE)).toBe(true);
  controller.show(DESK);
  expect(camera.at).toEqual(framed(BIG));
  // Escape still goes back to before the office opened.
  controller.stepTo(0);
  expect(camera.at.distance).toBeCloseTo(60, 5);
});

test("in an office wider than a phone each desk comes into the free part of the screen, at the size the office opened", () => {
  const phone = { w: 390, h: 844 };
  const { camera, controller } = opened(BIG, phone);
  const free = { top: 110, bottom: 640, right: 320 };
  controller.frameIn(free);
  const whole = { ...camera.at };
  for (const desk of [
    { x: -13, z: -8 },
    { x: 13, z: -8 },
    { x: 13, z: 8 },
  ]) {
    controller.show(desk);
    expect(onScreen(camera, desk, free)).toBe(true);
    expect(camera.at.distance).toBeCloseTo(whole.distance, 5);
  }
});
