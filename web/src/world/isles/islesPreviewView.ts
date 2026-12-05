import { syntheticScene } from "../scale/scaleScene";
import type { ArchipelagoLayout } from "../spatial/islands";
import {
  type IslesCameraPose,
  islesFitBox,
  islesHousePose,
  islesIslandBox,
  islesLayoutBox,
} from "./islesCamera";
import { towerHeight } from "./islesPlaces";

/**
 * The preview scene's framings (`?scene=world-preview&view=…`), so each of
 * the parity screens (openspec/changes/world-view/parity.md) is taken from
 * the prototype's camera: its `#view=` deep links' targets, pitches and
 * turn (docs/design/world-view/prototype.html `homeView`, `islandView` and
 * `view=api`). Presentation only, read once when the scene's layout first
 * draws; the scene alone reads it.
 */
type PreviewView =
  | { kind: "overview" }
  | { kind: "island"; label: string }
  | { kind: "home" }
  | { kind: "house"; room: string; close?: boolean };

/** The prototype's turn for its framings: 0.2 rad. */
const TURN = 0.2;
const OVERVIEW_PITCH = 0.92;
const ISLAND_PITCH = 0.95;
/** The prototype's `view=close` stands 30 of its units away: 15 at half scale. */
const CLOSE_DISTANCE = 15;

/** @internal The framing the page asked for, or null. */
export function islesPreviewView(search: string): PreviewView | null {
  if (syntheticScene(search) !== "world-preview") return null;
  const view = new URLSearchParams(search).get("view");
  if (!view) return null;
  if (view === "overview") return { kind: "overview" };
  if (view === "home") return { kind: "home" };
  if (view.startsWith("house:")) return { kind: "house", room: view.slice(6) };
  // The prototype's `view=close`: a room's street, its houses open.
  if (view.startsWith("close:"))
    return { kind: "house", room: view.slice(6), close: true };
  return { kind: "island", label: view };
}

/**
 * @internal The pose for a framing in this layout, or null when it names
 * nothing here. `roomKey` finds a room's key by its name.
 */
export function islesPreviewPose(
  view: PreviewView,
  layout: ArchipelagoLayout,
  aspect: number,
  roomKey: (name: string) => string | undefined,
): IslesCameraPose | null {
  if (view.kind === "overview")
    return islesFitBox(islesLayoutBox(layout.islands), aspect, {
      elevation: OVERVIEW_PITCH,
      azimuth: TURN,
    });
  if (view.kind === "house") {
    const key = roomKey(view.room);
    for (const island of layout.islands) {
      const plot = island.plots.find((one) => one.key === key);
      if (plot && view.close)
        return {
          x: island.x + plot.x,
          z: island.z + plot.z,
          distance: CLOSE_DISTANCE,
          azimuth: 0.3,
          elevation: 0.9,
        };
      if (plot)
        return islesHousePose(
          island.x + plot.x,
          island.z + plot.z,
          towerHeight(plot),
          TURN,
        );
    }
    return null;
  }
  const island = layout.islands.find((one) =>
    view.kind === "home"
      ? one.home
      : one.label.toLowerCase() === view.label.toLowerCase(),
  );
  if (!island) return null;
  return islesFitBox(islesIslandBox(island, 2), aspect, {
    elevation: ISLAND_PITCH,
    azimuth: TURN,
    headroom: 0,
  });
}
