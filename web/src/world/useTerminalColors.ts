import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { TabColorControl } from "../components/TabBar";
import { hostColorKey, workspaceColorKey } from "../../../shared/terminalColor";
import {
  placeColor,
  resolveTerminal,
  TERMINAL_COLOR_PALETTE,
  TERMINAL_COLORS,
  type TerminalColor,
  type TerminalColors,
  type TerminalColorTarget,
} from "./terminalColor";
import { worldRuntimeStore, type WorldRuntimeState } from "./runtimeStore";
import { colourThroughWorld, type ColourPlace } from "./worldCommands";
import { townScaleRuntime } from "./scale/sceneRuntime";

const NONE: TerminalColors = Object.freeze({});

/** Where World's published colours are read: the runtime store. */
export type ColorSource = {
  get(): Pick<WorldRuntimeState, "appearance">;
  subscribe(listener: () => void): () => void;
};

/**
 * The colours World published (shared/worldAppearance.ts): each chosen
 * colour still shown, and the colour each spawned tab inherits from its
 * parent's. Every view looks a tab's, room's or host's colour up in them
 * with the one rule (terminalColor.ts) and never resolves inheritance or
 * bound colours itself. The object changes only when a colour does
 * (runtimeStore.ts keeps it), so other publications never re-render the
 * views that colour terminals.
 */
export function useTerminalColors(
  runtime: ColorSource = worldRuntimeStore,
): TerminalColors {
  const snapshot = () => {
    const colours = runtime.get().appearance?.colours ?? NONE;
    return runtime === worldRuntimeStore ? withSceneColours(colours) : colours;
  };
  return useSyncExternalStore(runtime.subscribe, snapshot, snapshot);
}

let sceneColours: { base: TerminalColors; merged: TerminalColors } | null =
  null;

/**
 * The preview scene's rooms keep their chosen colours beside World's
 * (scale/previewScene.ts); the same object while World's do not change.
 */
function withSceneColours(base: TerminalColors): TerminalColors {
  const scene = townScaleRuntime()?.colours;
  if (!scene || !Object.keys(scene).length) return base;
  if (sceneColours?.base !== base)
    sceneColours = { base, merged: { ...scene, ...base } };
  return sceneColours.merged;
}

/**
 * Choose a tab's colour, or reset it to the default with `null`, through
 * World (world-agent-identity 8.2).
 */
export function setTerminalColor(
  target: TerminalColorTarget,
  color: TerminalColor | null,
) {
  return colourThroughWorld(
    { kind: "tab", connectionId: target.connectionId, tabId: target.tabId },
    color,
  );
}

/** Spaces' tab strip, coloured from World's store (TabBar's colour seam). */
export function useWorldTabColors(): TabColorControl {
  const colors = useTerminalColors();
  return useMemo(() => {
    const targetOf = (
      owner: Parameters<TabColorControl["colorOf"]>[0],
      tab: Parameters<TabColorControl["colorOf"]>[1],
    ): TerminalColorTarget => ({
      connectionId: owner.connectionId,
      workspaceId: tab.workspace_id,
      tabId: tab.tab_id,
      workspaceIds: new Set(owner.workspaceIds),
    });
    return {
      palette: TERMINAL_COLOR_PALETTE,
      colorOf: (owner, tab) => {
        const { color, own } = resolveTerminal(colors, targetOf(owner, tab));
        // Only the tab's own colour can be reset; a workspace's is not its.
        return { id: color, custom: own };
      },
      onColor: (owner, tab, id) =>
        void setTerminalColor(
          targetOf(owner, tab),
          TERMINAL_COLORS.includes(id as TerminalColor)
            ? (id as TerminalColor)
            : null,
        ),
    };
  }, [colors]);
}

export type TerminalColorChoice = {
  palette: typeof TERMINAL_COLOR_PALETTE;
  current: { id: TerminalColor; custom: boolean };
  onColor(id: string | null): void;
};

/**
 * Terminal colours for the shared picker (ColorSwatch.tsx): a function from a
 * tab to its colour, whether it is the tab's own, and how to change it.
 */
export function useTerminalColorChoices(): (
  target: TerminalColorTarget,
) => TerminalColorChoice {
  const colors = useTerminalColors();
  return useCallback(
    (target) => {
      const { color, own } = resolveTerminal(colors, target);
      return {
        palette: TERMINAL_COLOR_PALETTE,
        // Only the tab's own colour can be reset; a workspace's is not its.
        current: { id: color, custom: own },
        onColor: (id) =>
          void setTerminalColor(
            target,
            TERMINAL_COLORS.includes(id as TerminalColor)
              ? (id as TerminalColor)
              : null,
          ),
      };
    },
    [colors],
  );
}

/** The colour key World publishes a room's or host's own colour under. */
const placeKey = (place: Exclude<ColourPlace, { kind: "tab" }>) =>
  place.kind === "host"
    ? hostColorKey(place.connectionId)
    : workspaceColorKey(place.connectionId, place.roomId);

/**
 * Place colours for the shared picker: a function from a room or host to
 * its chosen colour (or "default") and how to change it through World.
 */
export function usePlaceColorChoices(): (
  place: Exclude<ColourPlace, { kind: "tab" }>,
) => TerminalColorChoice {
  const colors = useTerminalColors();
  return useCallback(
    (place) => {
      const own = placeColor(colors, placeKey(place));
      return {
        palette: TERMINAL_COLOR_PALETTE,
        current: {
          id: own ?? "default",
          custom: own !== null,
        } as TerminalColorChoice["current"],
        onColor: (id) =>
          void colourThroughWorld(
            place,
            TERMINAL_COLORS.includes(id as TerminalColor)
              ? (id as TerminalColor)
              : null,
          ),
      };
    },
    [colors],
  );
}
