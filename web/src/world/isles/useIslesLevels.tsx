import { useCallback, useRef, useState } from "react";
import { useLayer } from "../../layerStack";
import type { IslesCameraLevel, IslesStageHandle } from "./islesStageHandle";

/*
 * Escape goes back one level (owner try 5): island, then building, then
 * floor or desk, then a panel. Each press that takes the camera in a level
 * first remembers where it stood and what was focused; each Escape (or
 * phone Back) pops one, flying back to it as it was. A panel (the peek, a
 * card) is the top level and closes first; an open search or text field
 * closes before any, and Escape typed in a field or a terminal stays
 * there. All of it rides World's one layer stack (layerStack.ts).
 */

type Level = { id: number; camera: IslesCameraLevel; focused: string | null };

/** One level on the layer stack: Escape or Back pops it. */
function IslesLevelLayer({ onBack }: { onBack(): void }) {
  useLayer(true, onBack, {
    element: () => null,
    stays: true,
    fromFields: false,
  });
  return null;
}

export function useIslesLevels({
  stage,
  focused,
  setFocused,
  panel,
}: {
  stage: IslesStageHandle | null;
  focused: string | null;
  setFocused(key: string | null): void;
  /** A panel (the peek, a card) is open: the top level, closed so. */
  panel: (() => void) | null;
}) {
  const levels = useRef<Level[]>([]);
  const [shown, setShown] = useState<readonly Level[]>([]);
  const ids = useRef(0);
  const focusedNow = useRef(focused);
  focusedNow.current = focused;
  /** Before the camera goes in a level: remember where it stands. */
  const enter = useCallback(() => {
    const camera = stage?.level();
    if (!camera) return;
    ids.current += 1;
    levels.current = [
      ...levels.current,
      { id: ids.current, camera, focused: focusedNow.current },
    ];
    setShown(levels.current);
  }, [stage]);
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
  const layers = shown.map((level) => (
    <IslesLevelLayer key={level.id} onBack={() => back(level.id)} />
  ));
  return { enter, layers };
}
