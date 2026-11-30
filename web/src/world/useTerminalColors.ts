import { runtimeAppearanceTargets, saveAppearance } from "./appearance";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { TabColorControl } from "../components/TabBar";
import {
  sharedBoardStore,
  type BoardDocumentStore,
} from "./board/boardDocument";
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
  const snapshot = () => runtime.get().appearance?.colours ?? NONE;
  return useSyncExternalStore(runtime.subscribe, snapshot, snapshot);
}

/** Choose a tab's colour, or reset it to the default with `null`. */
export function setTerminalColor(
  target: TerminalColorTarget,
  color: TerminalColor | null,
  store: BoardDocumentStore = sharedBoardStore(),
) {
  const connections = worldRuntimeStore.get().connections;
  const connection = connections.find(
    (item) => item.connectionId === target.connectionId,
  );
  const observed = runtimeAppearanceTargets(connections).find(
    (item) =>
      item.kind === "tab" &&
      item.connection_id === target.connectionId &&
      item.native_id === target.tabId,
  );
  if (!connection || !observed)
    return Promise.resolve("Terminal appearance is unavailable");
  return saveAppearance(
    { ...observed, connection_generation: connection.generation },
    { color },
    store,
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

/** Choose a workspace's or host's colour (see placeColor), or reset it. */
export function setPlaceColor(
  key: string,
  color: TerminalColor | null,
  store: BoardDocumentStore = sharedBoardStore(),
) {
  return store.patch([{ op: "card.color", key, color }]);
}

/**
 * Place colours for the shared picker: a function from a workspace's or
 * host's colour key to its chosen colour (or "default") and how to change it.
 */
export function usePlaceColorChoices(): (key: string) => TerminalColorChoice {
  const colors = useTerminalColors();
  return useCallback(
    (key) => {
      const own = placeColor(colors, key);
      return {
        palette: TERMINAL_COLOR_PALETTE,
        current: {
          id: own ?? "default",
          custom: own !== null,
        } as TerminalColorChoice["current"],
        onColor: (id) =>
          void setPlaceColor(
            key,
            TERMINAL_COLORS.includes(id as TerminalColor)
              ? (id as TerminalColor)
              : null,
          ),
      };
    },
    [colors],
  );
}
