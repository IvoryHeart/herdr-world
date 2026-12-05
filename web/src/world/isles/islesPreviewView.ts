import { syntheticScene } from "../scale/scaleScene";
import type { ArchipelagoLayout } from "../spatial/islands";
import {
  type IslesCameraPose,
  islesFitBox,
  islesHousePose,
  islesIslandViewBox,
  islesLayoutBox,
} from "./islesCamera";
import { ISLES_HARBOUR_ANGLE, towerHeight } from "./islesPlaces";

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
const PLACE_FRAMES: Record<string, { distance: number; y: number }> = {
  apartments: { distance: 15, y: 1.65 },
  warehouse: { distance: 12.5, y: 1.5 },
  // Taller here than the prototype draws them: aimed higher, from
  // farther, so the dome and the clock tower stay in the frame.
  observatory: { distance: 15.5, y: 2.6 },
  library: { distance: 9.5, y: 0.75 },
  university: { distance: 12.5, y: 1.7 },
  "post-office": { distance: 8.75, y: 1 },
};

/** The prototype's names for places World names otherwise. */
const PLACE_IDS: Record<string, string> = { post: "post-office" };

/** The prototype's turn for its framings: 0.2 rad. */
const TURN = 0.2;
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
): IslesCameraPose | null {
  if (view.kind === "overview")
    // The prototype's start, a phone's steeper and straighter one included.
    return islesFitBox(islesLayoutBox(layout.islands), aspect);
  if (view.kind === "place" && view.place === "shipyard") {
    // The prototype's `view=yard`: the harbour from above and inland, its
    // piers running out to sea side by side.
    const home = layout.islands.find((island) => island.home);
    if (!home) return null;
    const out = home.radius - 0.4;
    return {
      x: home.x + Math.cos(ISLES_HARBOUR_ANGLE) * out,
      y: 0.4,
      z: home.z + Math.sin(ISLES_HARBOUR_ANGLE) * out,
      distance: 19,
      azimuth:
        0.55 +
        Math.atan2(
          -Math.cos(ISLES_HARBOUR_ANGLE),
          -Math.sin(ISLES_HARBOUR_ANGLE),
        ),
      elevation: 0.8,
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
          x: island.x + plot.x,
          y: frame.y,
          z: island.z + plot.z,
          distance: frame.distance,
          azimuth: 0,
          elevation: 0.42,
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
  return islesFitBox(islesIslandViewBox(island), aspect, {
    elevation: ISLAND_PITCH,
    azimuth: TURN,
    headroom: 0,
  });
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
