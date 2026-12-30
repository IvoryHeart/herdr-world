import type { ShortcutNumber } from "../../shortcutBindings";
import type { SpatialAction } from "../spatial/play/actions";
import { useSpatialKeys } from "../spatial/play/keys";
import { type IslesLensId, islesLensStep } from "./islesLens";
import type { IslesStageHandle } from "./islesStage";
import type { IslesTarget } from "./islesTargets";

/** Why the world's own keys wait while a building stands open. */
const PLACE_OPEN = "Leave the open building first";

/**
 * The World view's keys (world-view design D11), from anywhere on the page
 * (spatial/play/keys.ts). While a building is open the camera's keys stay,
 * as its controls follow the camera, and Next leaves it and goes; lenses
 * and island flights wait, so the camera never flies off with the building
 * left open behind it.
 */
export function useIslesKeys({
  stage,
  islands,
  reach,
  next,
  lens,
  onLens,
  placeOpen,
}: {
  stage: IslesStageHandle | null;
  islands: readonly IslesTarget[];
  /** Brings the camera to an island. */
  reach(island: IslesTarget): void;
  next(direction: 1 | -1): void;
  lens: IslesLensId;
  onLens(lens: IslesLensId): void;
  placeOpen: boolean;
}) {
  const wait = placeOpen ? PLACE_OPEN : null;
  const camera = (
    shortcut: "turnLeft" | "turnRight" | "zoomIn" | "zoomOut",
    label: string,
    run: () => void,
  ): SpatialAction => ({
    id: shortcut,
    label,
    shortcut: `stage.${shortcut}`,
    why: null,
    repeats: true,
    run,
  });
  const actions: SpatialAction[] = stage
    ? [
        // Left as its button's icon shows: the scene counter-clockwise
        // (owner try 6, item 3).
        camera("turnLeft", "Turn left", () => stage.turnStep(-1)),
        camera("turnRight", "Turn right", () => stage.turnStep(1)),
        camera("zoomIn", "Zoom in", () => stage.zoomStep(1)),
        camera("zoomOut", "Zoom out", () => stage.zoomStep(-1)),
        {
          id: "next",
          label: "Next that needs you",
          shortcut: "town.next",
          why: null,
          run: () => next(1),
        },
        {
          id: "previous",
          label: "Previous that needs you",
          shortcut: "town.previous",
          why: null,
          run: () => next(-1),
        },
        {
          id: "lens",
          label: "Next lens",
          shortcut: "stage.lens",
          why: wait,
          run: () => onLens(islesLensStep(lens, 1)),
        },
        {
          id: "lens-previous",
          label: "Previous lens",
          shortcut: "stage.lensPrevious",
          why: wait,
          run: () => onLens(islesLensStep(lens, -1)),
        },
        ...islands.slice(0, 9).map(
          (island, index): SpatialAction => ({
            id: island.key,
            label: `Go to ${island.text}`,
            shortcut: `stage.island${(index + 1) as ShortcutNumber}`,
            why: wait,
            run: () => reach(island),
          }),
        ),
      ]
    : [];
  useSpatialKeys(actions);
}
