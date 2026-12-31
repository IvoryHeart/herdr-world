import { afterAll, beforeAll, expect, test } from "bun:test";
import { Sprite } from "pixi.js";
import { TownAmbient } from "./townAmbient";
import { TownCamera } from "./townCamera";
import { TOWN_CLOSEUP_SIZE } from "./townCloseup";
import { TOWN_AGENT_SCALE } from "./townSprites";
import {
  createTownCloseups,
  TOWN_CLOSEUP_ART_PIXEL,
  townCloseupAt,
  townOnScreen,
} from "./townRendererCloseup";
import type { TownLook } from "../spatial/look";

/** A canvas stand-in: the painters only fill rectangles and copy canvases. */
class FakeCanvas {
  width = 0;
  height = 0;
  getContext() {
    return new Proxy({}, { get: () => () => {}, set: () => true });
  }
}
const realDocument = globalThis.document;
beforeAll(() => {
  globalThis.document = {
    createElement: () => new FakeCanvas(),
  } as unknown as Document;
});
afterAll(() => {
  globalThis.document = realDocument;
});

const look: TownLook = {
  skin: "#e3ad80",
  hair: "#5a3825",
  shirt: "#59a86b",
  pants: "#2e3447",
  style: 1,
  outfit: "coat",
  accessory: "glasses",
};

/** A camera at rest at `z`, within a range that holds every crisp zoom. */
const cameraAt = (z: number) => {
  const camera = new TownCamera();
  camera.viewport = {
    width: 800,
    height: 600,
    inset: { top: 0, right: 0, bottom: 0, left: 0 },
  };
  camera.limits = {
    min: 0.2,
    max: 5,
    roof: 0.5,
    card: 0.9,
    desk: 1.6,
  } as TownCamera["limits"];
  camera.setZoom(z, 400, 300);
  return camera;
};

test("agents turn to close-ups at 2 canvas pixels per Town pixel and back only below 1.75", () => {
  expect(townCloseupAt(1.9, 1, false)).toBe(false);
  expect(townCloseupAt(2, 1, false)).toBe(true);
  expect(townCloseupAt(1.8, 1, true)).toBe(true);
  expect(townCloseupAt(1.74, 1, true)).toBe(false);
  // A phone's desk level (zoom about 1.26, the renderer at resolution 2)
  // shows close-ups; a 1x screen at that zoom does not.
  expect(townCloseupAt(1.26, 2, false)).toBe(true);
  expect(townCloseupAt(1.26, 1, false)).toBe(false);
  expect(townCloseupAt(0.9, 2, true)).toBe(true);
  expect(townCloseupAt(0.85, 2, true)).toBe(false);
  const closeups = createTownCloseups(() => 1);
  const camera = cameraAt(1.9);
  const zooms = [1.9, 2.05, 1.8, 1.76, 1.95, 1.7, 1.9, 2];
  const seen = zooms.map((z) => {
    camera.setZoom(z, 400, 300);
    closeups.frame(camera);
    return closeups.active;
  });
  // A pinch wobbling across the switch does not flicker.
  expect(seen).toEqual([false, true, true, true, true, false, false, true]);
});

test("only agents on screen get close-up frames, at today's footprint", () => {
  const closeups = createTownCloseups(() => 2);
  const camera = cameraAt(0.8);
  closeups.frame(camera);
  const sprite = new Sprite();
  closeups.dress(sprite, look, "down", 0, "sit", false, true);
  // Far away: today's character.
  expect([sprite.texture.width, sprite.texture.height]).toEqual([14, 20]);
  expect(sprite.scale.x).toBeCloseTo(TOWN_AGENT_SCALE);
  expect(closeups.frames).toBe(0);
  camera.setZoom(2.5, 400, 300);
  closeups.frame(camera);
  closeups.dress(sprite, look, "down", 0, "sit", false, true);
  expect([sprite.texture.width, sprite.texture.height]).toEqual([
    TOWN_CLOSEUP_SIZE.width,
    TOWN_CLOSEUP_SIZE.height,
  ]);
  // The same size on screen as today's character.
  expect(sprite.texture.width * sprite.scale.x).toBeCloseTo(
    14 * TOWN_AGENT_SCALE,
  );
  expect(closeups.frames).toBe(1);
  // Off screen it keeps today's character and makes no close-up frame.
  const away = new Sprite();
  closeups.dress(away, look, "up", 1, "sit", false, false);
  expect(away.texture.width).toBe(14);
  expect(closeups.frames).toBe(1);
  // A dragged agent keeps its own scale relation.
  closeups.dress(away, look, "down", 0, "stand", false, true, 2);
  expect(away.scale.x).toBeCloseTo(2 / 4);
  // Frames no longer shown are released; zooming out releases them all.
  for (let i = 0; i < 130; i += 1) {
    closeups.frame(camera);
    closeups.dress(sprite, look, "down", 0, "sit", false, true);
  }
  expect(closeups.frames).toBe(1);
  camera.setZoom(0.8, 400, 300);
  closeups.frame(camera);
  expect(closeups.frames).toBe(0);
});

test("close-ups are crisp at rest on a crisp zoom and smoothed otherwise", () => {
  const closeups = createTownCloseups(() => 1);
  const crisp = 1 / TOWN_CLOSEUP_ART_PIXEL;
  const camera = cameraAt(crisp);
  closeups.frame(camera);
  const sprite = new Sprite();
  closeups.dress(sprite, look, "down", 0, "stand", false, true);
  expect(sprite.texture.source.scaleMode).toBe("nearest");
  // Easing towards another zoom: smoothed, the frames already made too.
  camera.zoomAt(1.2, 400, 300);
  closeups.frame(camera);
  expect(sprite.texture.source.scaleMode).toBe("linear");
  camera.update(10);
  closeups.frame(camera);
  // At rest between crisp zooms the art stays smoothed.
  expect(sprite.texture.source.scaleMode).toBe("linear");
});

test("enlarged close-ups at rest stay sharp between crisp zooms", () => {
  // The wide desk step at resolution 2: zoom 3.6 puts 2.52 canvas pixels
  // under each art pixel, and the crisp zooms 20/7 and 30/7 lie too far to
  // settle on.
  const closeups = createTownCloseups(() => 2);
  const camera = cameraAt(3.6);
  closeups.frame(camera);
  const sprite = new Sprite();
  closeups.dress(sprite, look, "down", 0, "stand", false, true);
  expect(sprite.texture.source.scaleMode).toBe("nearest");
  // Moving it is smoothed, and sharp again once it rests.
  camera.zoomAt(1.2, 400, 300);
  closeups.frame(camera);
  expect(sprite.texture.source.scaleMode).toBe("linear");
  camera.update(10);
  closeups.frame(camera);
  expect(sprite.texture.source.scaleMode).toBe("nearest");
  // A 1x screen at 3.6: 1.26 canvas pixels per art pixel, smoothed.
  const coarse = createTownCloseups(() => 1);
  coarse.frame(cameraAt(3.6));
  coarse.dress(sprite, look, "down", 0, "stand", false, true);
  expect(sprite.texture.source.scaleMode).toBe("linear");
});

test("at rest the camera settles on the nearest crisp zoom, when in range", () => {
  const closeups = createTownCloseups(() => 1);
  const camera = cameraAt(2.6);
  camera.reducedMotion = true;
  closeups.frame(camera);
  // It waits a moment at rest first, and asks for a frame then.
  let ambient = new TownAmbient(10);
  expect(closeups.settle(camera, 10, ambient)).toBe(false);
  expect(ambient.change).toBeGreaterThan(10);
  ambient = new TownAmbient(10.1);
  expect(closeups.settle(camera, 10.1, ambient)).toBe(false);
  // A held finger keeps it where it is.
  camera.held = true;
  ambient = new TownAmbient(10.5);
  expect(closeups.settle(camera, 10.5, ambient)).toBe(false);
  expect(camera.z).toBe(2.6);
  camera.held = false;
  closeups.settle(camera, 10.6, new TownAmbient(10.6));
  expect(closeups.settle(camera, 11, new TownAmbient(11))).toBe(true);
  // Reduced motion: the zoom applies at once.
  expect(camera.z).toBeCloseTo(20 / 7);
  closeups.frame(camera);
  expect(closeups.settle(camera, 12, new TownAmbient(12))).toBe(false);
  // A crisp zoom far off does not fit: zooming out to 2.2 stays at 2.2,
  // already at rest.
  const out = cameraAt(2.2);
  closeups.frame(out);
  closeups.settle(out, 20, new TownAmbient(20));
  expect(closeups.settling).toBe(false);
  expect(closeups.settle(out, 21, new TownAmbient(21))).toBe(false);
  expect(out.z).toBe(2.2);
  // No crisp zoom in range: it stays, smoothed.
  const tight = cameraAt(2.05);
  tight.limits = { ...tight.limits!, max: 2.2 };
  closeups.frame(tight);
  closeups.settle(tight, 0, new TownAmbient(0));
  expect(closeups.settle(tight, 1, new TownAmbient(1))).toBe(false);
  expect(tight.z).toBe(2.05);
  // Below desk level nothing settles.
  const far = cameraAt(1.2);
  const fresh = createTownCloseups(() => 1);
  fresh.frame(far);
  fresh.settle(far, 0, new TownAmbient(0));
  expect(fresh.settle(far, 1, new TownAmbient(1))).toBe(false);
  expect(far.z).toBe(1.2);
  // At resolution 2 close-ups start at zoom 1, and 1.5 settles on 10/7,
  // where one art pixel covers one canvas pixel.
  const sharp = createTownCloseups(() => 2);
  const desk = cameraAt(1.5);
  desk.reducedMotion = true;
  sharp.frame(desk);
  expect(sharp.active).toBe(true);
  sharp.settle(desk, 0, new TownAmbient(0));
  expect(sharp.settle(desk, 1, new TownAmbient(1))).toBe(true);
  expect(desk.z).toBeCloseTo(10 / 7);
});

test("an open place's art pixel and fit own the settle, not the agents'", () => {
  // On a 2x display the place's quarter-pixel art is crisp at zoom 4; the
  // agents' close-ups would settle it elsewhere.
  const closeups = createTownCloseups(() => 2);
  const camera = cameraAt(4);
  camera.reducedMotion = true;
  camera.place = { artPixel: 1 / 4, fit: 4 };
  closeups.frame(camera);
  closeups.settle(camera, 0, new TownAmbient(0));
  expect(closeups.settle(camera, 1, new TownAmbient(1))).toBe(false);
  expect(camera.z).toBe(4);
  // Without the place the agents' crisp zoom takes it off the place's.
  camera.place = null;
  closeups.settle(camera, 2, new TownAmbient(2));
  expect(closeups.settle(camera, 3, new TownAmbient(3))).toBe(true);
  expect(camera.z).not.toBe(4);
  // Never past the zoom that fits the place: 3.9 fits, the nearest crisp
  // zoom (4) does not, so it stays.
  const fitted = cameraAt(3.9);
  fitted.place = { artPixel: 1 / 4, fit: 3.9 };
  closeups.settle(fitted, 10, new TownAmbient(10));
  expect(closeups.settle(fitted, 11, new TownAmbient(11))).toBe(false);
  expect(fitted.z).toBe(3.9);
  // Below the agents' switch it still settles the place's art: 1.9 -> 2.
  const low = cameraAt(1.9);
  low.reducedMotion = true;
  low.place = { artPixel: 1 / 4, fit: 2.1 };
  closeups.settle(low, 20, new TownAmbient(20));
  expect(closeups.settle(low, 21, new TownAmbient(21))).toBe(true);
  expect(low.z).toBeCloseTo(2);
});

test("a zoom that jumps past the switch at once still settles", () => {
  // Reduced motion: one wheel step from 1.9 lands on 2.6 before the frame
  // that turns close-ups on. Settle runs before that frame's switch.
  const closeups = createTownCloseups(() => 1);
  const camera = cameraAt(1.9);
  camera.reducedMotion = true;
  closeups.frame(camera);
  expect(closeups.active).toBe(false);
  camera.zoomAt(2.6 / 1.9, 400, 300);
  expect(camera.z).toBeCloseTo(2.6);
  const ambient = new TownAmbient(10);
  expect(closeups.settle(camera, 10, ambient)).toBe(false);
  expect(camera.update(1 / 60)).toBe(false);
  closeups.frame(camera);
  expect(closeups.active).toBe(true);
  // The resting scene still asks for the frame that settles it.
  expect(Number.isFinite(ambient.change)).toBe(true);
  expect(
    closeups.settle(camera, ambient.change, new TownAmbient(ambient.change)),
  ).toBe(true);
  expect(camera.z).toBeCloseTo(20 / 7);
});

test("a camera that stops moving settles without another frame asked", () => {
  // An eased zoom ends inside update(), after settle ran; no input or scene
  // change draws a frame after it. Its last moving frame asks for the one
  // that settles.
  const closeups = createTownCloseups(() => 1);
  const camera = cameraAt(2.6);
  closeups.frame(camera);
  camera.zoomAt(2.7 / 2.6, 400, 300);
  let clock = 10;
  let ambient = new TownAmbient(clock);
  for (let step = 0; camera.moving && step < 600; step += 1) {
    clock += 1 / 60;
    ambient = new TownAmbient(clock);
    expect(closeups.settle(camera, clock, ambient)).toBe(false);
    camera.update(1 / 60);
    closeups.frame(camera);
  }
  expect(camera.moving).toBe(false);
  expect(camera.z).toBeCloseTo(2.7);
  expect(Number.isFinite(ambient.change)).toBe(true);
  // A frame drawn before the settle is not at rest: captures wait for it.
  expect(
    closeups.settle(camera, clock + 0.1, new TownAmbient(clock + 0.1)),
  ).toBe(false);
  expect(closeups.settling).toBe(true);
  expect(
    closeups.settle(camera, ambient.change, new TownAmbient(ambient.change)),
  ).toBe(true);
  expect(closeups.settling).toBe(false);
  // It eases onto the crisp zoom from there.
  for (let step = 0; camera.moving && step < 600; step += 1)
    camera.update(1 / 60);
  expect(camera.z).toBeCloseTo(20 / 7);
});

test("DOM-drawn agents count as on screen only near the viewport", () => {
  const camera = cameraAt(2);
  camera.x = 1000;
  camera.y = 500;
  // The viewport is 800 by 600 at zoom 2: Town 800..1200 by 350..650.
  expect(townOnScreen(camera, 1000, 500, 0)).toBe(true);
  expect(townOnScreen(camera, 1199, 649, 0)).toBe(true);
  expect(townOnScreen(camera, 1220, 500, 0)).toBe(false);
  expect(townOnScreen(camera, 1220, 500, 32)).toBe(true);
  expect(townOnScreen(camera, 760, 500, 32)).toBe(false);
  expect(townOnScreen(camera, 1000, 300, 32)).toBe(false);
});
