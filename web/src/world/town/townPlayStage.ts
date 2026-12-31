/**
 * Town's drawn scene as the shared card and keys ask it (spatial/play/):
 * where things are on screen and where the camera goes. The canvas offers
 * it while it is drawn; one Town is on screen at a time.
 */

import type { SpatialRef } from "../spatial/play/selection";
import type { TownPlaceKey } from "./townPlaces";

export type TownPlayStage = {
  /** Brings the camera to a thing, with the pulse Next gives it. */
  goTo(ref: Pick<SpatialRef, "kind" | "key">): void;
  /** The building of that place, left to right as Town lays them out. */
  goIsland(index: number): boolean;
  islands(): readonly string[];
  center(): void;
  all(): void;
  zoom(direction: 1 | -1): void;
  openPlace(key: TownPlaceKey): boolean;
  /** Calls back once the camera shows another view than now. */
  onCamera(moved: () => void): () => void;
  /** What is in view: agents, then rooms and places, in client pixels. */
  spots(): readonly {
    kind: "agent" | "room" | "place";
    key: string;
    label: string;
    x: number;
    y: number;
  }[];
};

let stage: TownPlayStage | null = null;

export const townPlayStage = {
  get: () => stage,
  /** Offers the drawn scene; the returned function takes it back. */
  offer(next: TownPlayStage) {
    stage = next;
    return () => {
      if (stage === next) stage = null;
    };
  },
};

type Camera = { toScreen(x: number, y: number): { x: number; y: number } };

/** What the camera shows, told apart from another view of it. */
const viewOf = (camera: Camera) =>
  [0, 1000]
    .map((at) => camera.toScreen(at, at))
    .map(({ x, y }) => `${Math.round(x)},${Math.round(y)}`)
    .join(" ");

/** Who waits for the camera to show another view, told as frames are drawn. */
export class TownCameraWatch {
  private readonly watching = new Set<{ was: string; moved(): void }>();

  watch(camera: Camera, moved: () => void) {
    const one = { was: viewOf(camera), moved };
    this.watching.add(one);
    return () => void this.watching.delete(one);
  }

  drawn(camera: Camera) {
    if (!this.watching.size) return;
    const view = viewOf(camera);
    for (const { was, moved } of this.watching) if (view !== was) moved();
  }
}
