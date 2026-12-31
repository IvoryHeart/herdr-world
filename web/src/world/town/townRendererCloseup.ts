/**
 * The Town renderer's close-up agents (townCloseup.ts): when the camera is
 * close enough, every agent Town draws (seated, standing, walking, dragged)
 * wears its close-up frame instead of today's character, at the same scale,
 * anchor and footprint. The switch counts canvas pixels, not CSS zoom: on
 * once one Town pixel covers 2 canvas pixels (zoom × the renderer's
 * resolution), off below 1.75, so a pinch across it does not flicker. A
 * phone's desk level (zoom about 1.26 at resolution 2) shows close-ups as a
 * 1x laptop's zoom 2 does. Close-up textures are kept in
 * a bounded cache, made only for agents on screen and released once no
 * longer shown. At rest the art is sampled nearest where one art pixel
 * covers 2 or more canvas pixels, or exactly a whole number; while moving,
 * or shrinking below 2 canvas pixels between whole numbers, it is smoothed
 * so shrinking art never drops rows of pixels. The camera settles
 * on the nearest crisp zoom when it is within range and close by.
 */

import { CanvasSource, Texture, type Sprite } from "pixi.js";
import type { TownAmbient } from "./townAmbient";
import type { TownCamera } from "./townCamera";
import {
  createTownFrameCache,
  TOWN_CLOSEUP_ART,
  townCloseup,
  townCloseupKey,
  townArtSharp,
  townCrispZoom,
} from "./townCloseup";
import { TOWN_AGENT_SCALE } from "./townSprites";
import { textureOf } from "./townRendererScene";
import {
  townCharacter,
  type TownDirection,
  type TownPose,
} from "./townSprites";
import { type TownLook } from "../spatial/look";

/** Canvas pixels per Town pixel at which agents turn to their close-ups. */
const TOWN_CLOSEUP_ON = 2;
/** Canvas pixels per Town pixel below which they return to today's character. */
const TOWN_CLOSEUP_OFF = 1.75;
/** @internal One close-up art pixel, in Town pixels at zoom 1. */
export const TOWN_CLOSEUP_ART_PIXEL = TOWN_AGENT_SCALE / TOWN_CLOSEUP_ART;
/** Frames kept at once (about 18 KB of texture each). */
const LIMIT = 256;
/** Drawn frames a close-up frame outlives its last use (a walk or a blink). */
const KEEP = 120;
/** Seconds the camera rests before it settles on a crisp zoom. */
const SETTLE_DELAY = 0.25;
/**
 * How far, as a share of the zoom, the camera settles. Farther crisp zooms
 * do not fit: on a 1x screen they lie 2.86 apart, and settling from 2.2 to
 * 2.86 would undo a zoom out.
 */
const SETTLE_REACH = 0.15;

/**
 * @internal Whether a zoom shows close-ups at `resolution` canvas pixels per
 * CSS pixel, given whether it showed them before.
 */
export function townCloseupAt(
  zoom: number,
  resolution: number,
  before: boolean,
) {
  const pixels = zoom * resolution;
  return before ? pixels >= TOWN_CLOSEUP_OFF : pixels >= TOWN_CLOSEUP_ON;
}

/**
 * Whether a Town point lies on screen, or within `reach` Town pixels of it:
 * DOM-drawn agents (bus riders, arrivals) get close-up frames only there.
 */
export function townOnScreen(
  camera: TownCamera,
  x: number,
  y: number,
  reach: number,
) {
  const at = camera.toScreen(x, y);
  const pad = reach * camera.z;
  const { width, height } = camera.viewport;
  return (
    at.x >= -pad && at.y >= -pad && at.x <= width + pad && at.y <= height + pad
  );
}

export type TownCloseups = ReturnType<typeof createTownCloseups>;

/** `resolution`: the renderer's canvas pixels per CSS pixel. */
export function createTownCloseups(resolution: () => number) {
  let active = false;
  let sharp = false;
  let restingSince: number | null = null;
  let settling = false;
  const textures = createTownFrameCache<Texture>({
    limit: LIMIT,
    keep: KEEP,
    // A sprite in a hidden building may still hold it: unloading frees the
    // GPU copy and uploads it again if that sprite is ever drawn.
    evict: (texture) => texture.source.unload(),
  });
  const sample = (texture: Texture) => {
    const mode = sharp ? "nearest" : "linear";
    if (texture.source.scaleMode === mode) return;
    texture.source.scaleMode = mode;
    texture.source.style.update();
  };
  return {
    /** Whether agents are drawn as close-ups this frame. */
    get active() {
      return active;
    },
    /**
     * Whether the camera rests where it will settle on a crisp zoom: the
     * scene is not at rest yet, so captures wait for the settle.
     */
    get settling() {
      return settling;
    },
    /** Frames held now. */
    get frames() {
      return textures.size;
    },
    /**
     * Once per drawn frame, after the camera moved and before agents are
     * placed: switch with hysteresis, age the frames and pick the sampling.
     */
    frame(camera: TownCamera) {
      const next = townCloseupAt(camera.z, resolution(), active);
      if (active && !next) textures.clear();
      active = next;
      textures.tick();
      const nowSharp =
        active &&
        !camera.moving &&
        townArtSharp(TOWN_CLOSEUP_ART_PIXEL * resolution() * camera.z);
      if (nowSharp !== sharp) {
        sharp = nowSharp;
        textures.forEach(sample);
      }
    },
    /**
     * Show `look` on `sprite`: its close-up when close-ups are on and the
     * sprite is on screen, else today's character. `scale` is the
     * character's scale in Town pixels per pixel of today's character.
     */
    dress(
      sprite: Sprite,
      look: TownLook,
      dir: TownDirection,
      frame: number,
      pose: TownPose,
      blink: boolean,
      onScreen: boolean,
      scale = TOWN_AGENT_SCALE,
    ) {
      if (active && onScreen) {
        const texture = textures.get(
          townCloseupKey(look, dir, frame, pose, blink),
          () =>
            new Texture({
              source: new CanvasSource({
                resource: townCloseup(look, dir, frame, pose, blink),
                scaleMode: sharp ? "nearest" : "linear",
              }),
            }),
        );
        sample(texture);
        sprite.texture = texture;
        sprite.scale.set(scale / TOWN_CLOSEUP_ART);
      } else {
        sprite.texture = textureOf(
          townCharacter(look, dir, frame, pose, blink),
        );
        sprite.scale.set(scale);
      }
    },
    /**
     * Settle the camera on the nearest crisp zoom once it has rested for a
     * moment with no finger or button held, when that zoom is within range and close by.
     * Returns whether it started settling. It runs before `frame`, so it
     * judges by the zoom alone: a zoom that jumped past the switch at once
     * (reduced motion) already asks for the frame that settles it.
     */
    settle(camera: TownCamera, clock: number, ambient: TownAmbient) {
      settling = false;
      const limits = camera.limits;
      // A place open in place (spatial/inPlace.ts) owns the settle: its own
      // art-pixel size, at any zoom, never past the zoom that fits it.
      const place = camera.place;
      const art = place?.artPixel ?? TOWN_CLOSEUP_ART_PIXEL;
      const floor = place ? (limits?.min ?? 0) : TOWN_CLOSEUP_ON / resolution();
      // At or past the switch's on zoom, close-ups show this frame.
      if (!limits || camera.z < floor) {
        restingSince = null;
        return false;
      }
      if (camera.moving || camera.held) {
        // Rest counts from the last frame that moved or held it, and that
        // frame asks for the one that settles: a flight or zoom ends inside
        // `update`, after this call, and draws no frame of its own after.
        restingSince = clock;
        ambient.changeAt(clock + SETTLE_DELAY + 1e-4);
        return false;
      }
      const target = townCrispZoom(
        art,
        resolution(),
        camera.z,
        floor,
        place && camera.z <= place.fit + 1e-6 ? place.fit : limits.max,
      );
      if (
        target === null ||
        Math.abs(target - camera.z) < 1e-6 ||
        Math.abs(target / camera.z - 1) > SETTLE_REACH
      ) {
        restingSince = null;
        return false;
      }
      restingSince ??= clock;
      if (clock - restingSince < SETTLE_DELAY) {
        settling = true;
        ambient.changeAt(restingSince + SETTLE_DELAY + 1e-4);
        return false;
      }
      restingSince = null;
      const { width, height } = camera.viewport;
      camera.zoomAt(target / camera.z, width / 2, height / 2);
      return true;
    },
    dispose() {
      textures.clear();
    },
  };
}
