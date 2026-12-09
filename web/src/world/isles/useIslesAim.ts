import { useEffect, useMemo, useRef, useState } from "react";
import type { ArchipelagoLayout } from "../spatial/islands";
import { islesTargetReads } from "./islesLabels";
import { islesBuildings, islesGhosts, islesShapePick } from "./islesSight";
import type { IslesStageHandle } from "./islesStage";
import { type IslesTarget, islesPick } from "./islesTargets";

/** The kinds a building can stand in front of: what you mean on the map. */
const AIMED = new Set<IslesTarget["kind"]>(["house", "place", "agent", "desk"]);

/**
 * What the pointer means on the World view's stage (world-view design D11):
 * a press or a hover goes to the figure, desk or building it lands on, and
 * the buildings in front of the one you mean (hovered, else the keyboard's
 * or the pressed target, else the selected room) are drawn see-through and
 * let a press through. A press that lands on none goes to the nearest
 * label's anchor, as before. While a place is open nothing is see-through:
 * the cutaway clears the place (islesCutaway.ts).
 */
export function useIslesAim({
  stage,
  layout,
  targets,
  focused,
  selectedRoom,
  placeOpen,
}: {
  stage: IslesStageHandle | null;
  layout: ArchipelagoLayout;
  targets: readonly IslesTarget[];
  /** The keyboard's or the last pressed target. */
  focused: string | null;
  /** The room World has selected. */
  selectedRoom: string | null;
  placeOpen: boolean;
}) {
  const buildings = useMemo(() => islesBuildings(layout), [layout]);
  const [hovered, setHovered] = useState<string | null>(null);
  const ghosts = useRef<ReadonlySet<string>>(new Set());
  const latest = useRef({ targets, buildings });
  latest.current = { targets, buildings };

  /** The target at (x, y) on the stage, in CSS pixels. */
  const pickAt = (x: number, y: number): IslesTarget | null => {
    if (!stage) return null;
    const { targets, buildings } = latest.current;
    return (
      islesShapePick(targets, buildings, stage.rayAt(x, y), {
        ghosts: ghosts.current,
        open: stage.open,
      }) ??
      islesPick(
        targets,
        (target) => stage.project(target.x, target.y, target.z),
        x,
        y,
        (target) =>
          islesTargetReads(target, {
            ...stage.size,
            distance: stage.distance,
          }),
      )
    );
  };
  const pickRef = useRef(pickAt);
  pickRef.current = pickAt;

  // A mouse over the stage hovers what it would press.
  useEffect(() => {
    if (!stage) return;
    const off = stage.onHover((at) =>
      setHovered(at ? (pickRef.current(at.x, at.y)?.key ?? null) : null),
    );
    return () => {
      off();
      setHovered(null);
    };
  }, [stage]);

  const byKey = useMemo(
    () => new Map(targets.map((target) => [target.key, target])),
    [targets],
  );
  const aimed =
    [hovered, focused, selectedRoom ? `house:${selectedRoom}` : null]
      .map((key) => (key ? byKey.get(key) : undefined))
      .find((target) => target && AIMED.has(target.kind)) ?? null;

  // What stands in front of it, judged again as the camera moves.
  const aimedRef = useRef(aimed);
  aimedRef.current = aimed;
  const aimedKey = aimed?.key ?? null;
  useEffect(() => {
    if (!stage) return;
    const judge = () => {
      const pose = stage.view;
      const keys =
        placeOpen || !pose || !aimedKey
          ? []
          : islesGhosts(buildings, pose, aimedRef.current);
      ghosts.current = new Set(keys);
      stage.setGhosts(keys);
    };
    judge();
    const off = stage.onView(judge);
    return () => {
      off();
      ghosts.current = new Set();
      stage.setGhosts([]);
    };
  }, [stage, buildings, aimedKey, placeOpen]);

  return { hovered: placeOpen ? null : hovered, setHovered, pickAt };
}
