import { syntheticScene } from "../scale/scaleScene";
import type { ArchipelagoLayout } from "../spatial/islands";
import {
  type IslesCameraPose,
  islesElevation,
  islesFitBox,
  islesHousePose,
  islesIslandPose,
  islesLayoutBox,
} from "./islesCamera";
import { ISLES_HARBOUR_ANGLE, shoreWobble, towerHeight } from "./islesPlaces";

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
  | { kind: "house"; room: string; close?: boolean }
  | { kind: "place"; place: string };

/**
 * The prototype's camera on a closed place (the one `inside=<id>` glides
 * to, `viewFor(place, 1)`), at half scale: straight on, pitched 0.42, at
 * this distance, aimed this high.
 */
const PLACE_FRAMES: Record<
  string,
  {
    distance: number;
    y: number;
    dx?: number;
    azimuth?: number;
    elevation?: number;
  }
> = {
  apartments: { distance: 15, y: 1.65 },
  // Aimed where the prototype's camera aims: its Warehouse stands 0.85 m
  // west of World's plot, so the dome stands beside the doors, not before.
  warehouse: {
    distance: 13,
    y: 1.7,
    dx: -1.0,
    azimuth: -0.25,
    elevation: 0.42,
  },
  // Taller here than the prototype draws them: aimed higher, from
  // farther, so the dome and the clock tower stay in the frame.
  observatory: { distance: 12, y: 2.6 },
  // A little farther: its steps and the path before them in the frame.
  library: { distance: 10, y: 0.85 },
  university: { distance: 9, y: 1.7 },
  // Aimed higher: its roof and the envelope sign in the frame.
  "post-office": { distance: 8.25, y: 1.5 },
};

/** The prototype's names for places World names otherwise. */
const PLACE_IDS: Record<string, string> = { post: "post-office" };

/** The prototype's turn for its framings: 0.2 rad. */
const TURN = 0.2;
/**
 * The prototype's `view=<island>` frames from its starting turn, 0.62 rad,
 * so the island's streets run across the frame on a slant.
 */
const ISLAND_TURN = 0.62;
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
  if (view.startsWith("place:")) {
    const id = view.slice(6);
    return { kind: "place", place: PLACE_IDS[id] ?? id };
  }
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
  /** The screen's height in CSS pixels, for an island's framing. */
  height?: number,
): IslesCameraPose | null {
  if (view.kind === "overview")
    // The prototype's start, a phone's steeper and straighter one included.
    return islesFitBox(islesLayoutBox(layout.islands), aspect);
  if (view.kind === "place" && view.place === "shipyard") {
    // The prototype's `view=yard`: from above, nearer
    // than its 56, as World's harbour is smaller than its yard island, over
    // the water its piers stand in. The camera stands off the pier heads,
    // turned a little, so the island and the hut are on the left, the quay
    // runs across the top and the piers come toward you with their ships,
    // as the prototype's yard shows them, and the bridge beyond the pier
    // heads stays behind the camera.
    const home = layout.islands.find((island) => island.home);
    if (!home) return null;
    const out = home.radius + shoreWobble(home)(ISLES_HARBOUR_ANGLE) + 1.5;
    const side = ISLES_HARBOUR_ANGLE + Math.PI / 2;
    return {
      x: home.x + Math.cos(ISLES_HARBOUR_ANGLE) * out + Math.cos(side) * 2.8,
      y: 0.4,
      z: home.z + Math.sin(ISLES_HARBOUR_ANGLE) * out + Math.sin(side) * 2.8,
      distance: 42,
      azimuth: Math.PI / 2 - side - 0.32,
      elevation: islesElevation(aspect),
    };
  }
  if (view.kind === "place") {
    const frame = PLACE_FRAMES[view.place];
    for (const island of frame ? layout.islands : []) {
      const plot = island.plots.find(
        (one) => one.kind === "civic" && one.key === view.place,
      );
      if (plot && frame)
        return {
          x: island.x + plot.x + (frame.dx ?? 0),
          y: frame.y,
          z: island.z + plot.z,
          distance: frame.distance,
          azimuth: frame.azimuth ?? 0,
          elevation: frame.elevation ?? 0.42,
        };
    }
    return null;
  }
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
          elevation: islesElevation(aspect),
        };
      if (plot)
        return islesHousePose(
          island.x + plot.x,
          island.z + plot.z,
          towerHeight(plot),
          TURN,
          aspect,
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
  return islesIslandPose(island, aspect, ISLAND_TURN, height);
}

/**
 * @internal The place the preview scene opens (`&inside=<id>&level=<1|2>`,
 * as the prototype's deep link), or null.
 */
export function islesPreviewInside(
  search: string,
): { place: string; level: 1 | 2 } | null {
  if (syntheticScene(search) !== "world-preview") return null;
  const query = new URLSearchParams(search);
  const id = query.get("inside");
  if (!id) return null;
  return {
    place: PLACE_IDS[id] ?? id,
    level: query.get("level") === "2" ? 2 : 1,
  };
}
