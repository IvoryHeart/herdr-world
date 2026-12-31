import { useCallback, useEffect, useRef, useState } from "react";
import { useLayer } from "../../layerStack";
import type { IslesCameraLevel, IslesStageHandle } from "./islesStageHandle";

/*
 * Escape goes back one level (owner try 5): island, then building, then
 * floor or desk, then a panel. Each press that takes the camera in a level
 * first remembers where it stood and what was focused; each Escape (or
 * phone Back) pops one, flying back to it as it was. A panel (the peek, a
 * card) is the top level and closes first; an open search or text field
 * closes before any, and Escape typed in a field or a terminal stays
 * there. An Inspector window a building press opened is a level too,
 * above the camera's: Escape closes it as its Close does. All of it rides
 * World's one layer stack (layerStack.ts).
 */

type Level = {
  id: number;
  camera: IslesCameraLevel;
  focused: string | null;
  /** The target the camera went to in it, when one did. */
  key?: string;
  /** It went into a building. */
  building?: boolean;
};

/** A house's or a place's target key (islesTargets.ts). */
const BUILDING = /^(house|place):/;

/** One level on the layer stack: Escape or Back pops it. */
function IslesLevelLayer({ onBack }: { onBack(): void }) {
  useLayer(true, onBack, {
    element: () => null,
    stays: true,
    fromFields: false,
  });
  return null;
}

/** The Inspector window a press opened, a level while it is open. */
function IslesInspectorLayer({
  open,
  onClose,
  onGone,
}: {
  open: boolean;
  onClose(): void;
  onGone(): void;
}) {
  useLayer(open, onClose, {
    element: () => null,
    stays: true,
    fromFields: false,
  });
  // Closed any way (Escape, its Close, a view switch): no longer a level.
  const seen = useRef(false);
  useEffect(() => {
    if (open) seen.current = true;
    else if (seen.current) onGone();
  }, [open, onGone]);
  return null;
}

export function useIslesLevels({
  stage,
  focused,
  setFocused,
  panel,
  floatingTerminals: windows = [],
  onCloseInspector: closeWindow,
}: {
  stage: IslesStageHandle | null;
  focused: string | null;
  setFocused(key: string | null): void;
  /** A panel (the peek, a card) is open: the top level, closed so. */
  panel: (() => void) | null;
  /** The open Inspector windows (SpatialViewProps). */
  floatingTerminals?: readonly { nodeId: string }[];
  /** Closes a node's Inspector window (SpatialViewProps). */
  onCloseInspector?: (id: string) => void;
}) {
  // The node whose Inspector window a press opened, by press.
  const [inspected, setInspected] = useState<{ id: string; at: number } | null>(
    null,
  );
  const presses = useRef(0);
  /** A press opened (or raised) a node's Inspector window. */
  const inspect = useCallback((id: string) => {
    presses.current += 1;
    setInspected({ id, at: presses.current });
  }, []);
  const gone = useCallback(() => setInspected(null), []);
  const levels = useRef<Level[]>([]);
  const [shown, setShown] = useState<readonly Level[]>([]);
  const ids = useRef(0);
  const focusedNow = useRef(focused);
  focusedNow.current = focused;
  /**
   * Before the camera goes in a level (to `key`): remember where it stands.
   * A building gone into from another building replaces it, so Escape goes
   * back to where the camera stood before the first (owner try 6, X30).
   */
  const enter = useCallback(
    (key?: string) => {
      const building = BUILDING.test(key ?? "");
      const top = levels.current.at(-1);
      if (building && top?.building) {
        levels.current = [...levels.current.slice(0, -1), { ...top, key }];
        setShown(levels.current);
        return;
      }
      const camera = stage?.level();
      if (!camera) return;
      ids.current += 1;
      levels.current = [
        ...levels.current,
        { id: ids.current, camera, focused: focusedNow.current, key, building },
      ];
      setShown(levels.current);
    },
    [stage],
  );
  /**
   * Whether the camera stands at `key` in the top level, gone there by a
   * press or a search: pressed again, it stays. A label's focus (a mouse
   * press focuses it before its click) is no sign of that.
   */
  const standsAt = (key: string) => levels.current.at(-1)?.key === key;
  const back = (id: number) => {
    const top = levels.current.at(-1);
    if (top?.id !== id) return;
    levels.current = levels.current.slice(0, -1);
    setShown(levels.current);
    stage?.back(top.camera);
    setFocused(top.focused);
  };
  const latestPanel = useRef(panel);
  latestPanel.current = panel;
  // The panel opens after the level that brought it, so it is above it.
  useLayer(panel !== null, () => latestPanel.current?.(), {
    element: () => document.querySelector(".isles-peek-layer"),
  });
  const layers = [
    ...shown.map((level) => (
      <IslesLevelLayer key={level.id} onBack={() => back(level.id)} />
    )),
    inspected && closeWindow ? (
      <IslesInspectorLayer
        key={`inspector-${inspected.at}`}
        open={windows.some((one) => one.nodeId === inspected.id)}
        onClose={() => closeWindow(inspected.id)}
        onGone={gone}
      />
    ) : null,
  ];
  return { enter, standsAt, inspect, layers };
}
