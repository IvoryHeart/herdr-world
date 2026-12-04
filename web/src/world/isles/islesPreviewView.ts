import { syntheticScene } from "../scale/scaleScene";
import type { ArchipelagoLayout } from "../spatial/islands";
import { MathUtils } from "three";
import { type IslesCameraPose, ISLES_FOV, islesFrame } from "./islesCamera";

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
  | { kind: "house"; room: string };

/** The prototype's turn for its framings: 0.2 rad. */
const TURN = 0.2;
const OVERVIEW_PITCH = 0.92;
const ISLAND_PITCH = 0.95;
const HOUSE_PITCH = 1.0;
/** A house's framed circle: the prototype's `view=api` distance (19). */
const HOUSE_RADIUS = 4.8;

/**
 * How much of the screen's height an island's depth spans in the
 * prototype's island framings (`islandView`): nearly all of it, its front
 * beach (its name and quay) still above the foot. Its own sizes and
 * padding are at its larger scale, so the view matches what it shows
 * rather than its numbers.
 */
const ISLAND_FILL = 0.85;

/** An island framed as the prototype frames one, at its pitch and turn. */
function fitIsland(
  x: number,
  z: number,
  radius: number,
  aspect: number,
): IslesCameraPose {
  const k = 2 * Math.tan(MathUtils.degToRad(ISLES_FOV / 2));
  return {
    x,
    z,
    distance: Math.max(
      (2 * radius * Math.sin(ISLAND_PITCH)) / (ISLAND_FILL * k),
      (2 * radius * 1.06) / (Math.max(0.2, aspect) * k),
    ),
    azimuth: TURN,
    elevation: ISLAND_PITCH,
  };
}

/** @internal The framing the page asked for, or null. */
export function islesPreviewView(search: string): PreviewView | null {
  if (syntheticScene(search) !== "world-preview") return null;
  const view = new URLSearchParams(search).get("view");
  if (!view) return null;
  if (view === "overview") return { kind: "overview" };
  if (view === "home") return { kind: "home" };
  if (view.startsWith("house:")) return { kind: "house", room: view.slice(6) };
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
  const pitched = (pose: IslesCameraPose, elevation: number) => ({
    ...pose,
    elevation,
  });
  if (view.kind === "overview")
    return pitched(
      islesFrame(0, 0, layout.extent, aspect, TURN),
      OVERVIEW_PITCH,
    );
  if (view.kind === "house") {
    const key = roomKey(view.room);
    for (const island of layout.islands) {
      const plot = island.plots.find((one) => one.key === key);
      if (plot)
        return pitched(
          islesFrame(
            island.x + plot.x,
            island.z + plot.z,
            HOUSE_RADIUS,
            aspect,
            TURN,
          ),
          HOUSE_PITCH,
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
  return fitIsland(island.x, island.z, island.radius, aspect);
}
