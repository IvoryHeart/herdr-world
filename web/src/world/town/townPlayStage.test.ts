import { expect, test } from "bun:test";
import { TownCameraWatch } from "./townPlayStage";

test("a camera that pans or zooms tells who watches; a still one's frames don't", () => {
  const camera = {
    x: 0,
    zoom: 1,
    toScreen(x: number, y: number) {
      return { x: (x - this.x) * this.zoom, y: y * this.zoom };
    },
  };
  const watch = new TownCameraWatch();
  let moved = 0;
  const watching = () => watch.watch(camera, () => moved++);
  let stop = watching();
  watch.drawn(camera);
  expect(moved).toBe(0);
  camera.x = 40;
  watch.drawn(camera);
  expect(moved).toBe(1);
  // Each view once, though a still camera goes on drawing.
  watch.drawn(camera);
  expect(moved).toBe(1);
  stop();
  // From here on: what counts is a move since the watch began.
  stop = watching();
  watch.drawn(camera);
  expect(moved).toBe(1);
  camera.zoom = 1.25;
  watch.drawn(camera);
  expect(moved).toBe(2);
  stop();
  camera.x = 0;
  watch.drawn(camera);
  expect(moved).toBe(2);
});
