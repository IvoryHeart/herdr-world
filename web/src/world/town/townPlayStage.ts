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
