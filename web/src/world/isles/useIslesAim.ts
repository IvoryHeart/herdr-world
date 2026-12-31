import { useEffect, useMemo, useRef, useState } from "react";
import type { ArchipelagoLayout } from "../spatial/islands";
import { islesTargetReads } from "./islesLabels";
import {
  islesBehind,
  islesBuildingOf,
  islesBuildings,
  islesGhosts,
  islesShapePick,
} from "./islesSight";
import { ISLES_GHOSTS } from "./islesOpen";
import type { IslesSightline } from "./islesSelect";
import type { IslesStageHandle } from "./islesStage";
import { type IslesShape, type IslesTarget, islesPick } from "./islesTargets";

/** The kinds a building can stand in front of: what you mean on the map. */
const AIMED = new Set<IslesTarget["kind"]>(["house", "place", "agent", "desk"]);

/**
 * What the pointer means on the World view's stage (world-view design D11):
 * a press or a hover goes to the figure, desk or building it lands on, and
 * the buildings in front of the ones you mean (hovered, on the stage or by
 * its label; the keyboard's or the pressed target; the selected room) are
 * drawn see-through and
 * let a press through. A press that lands on none goes to the nearest
 * label's anchor, as before. While a place is open nothing is see-through:
 * the cutaway clears the place (islesCutaway.ts); everything else visible
 * stays live, hovered as ever, the open place itself left to its own
 * controls (owner try 6, item 10).
 */
export function useIslesAim({
  stage,
  layout,
  targets,
  focused,
  selectedRoom,
  openPlace,
}: {
  stage: IslesStageHandle | null;
  layout: ArchipelagoLayout;
  targets: readonly IslesTarget[];
  /** The keyboard's or the last pressed target. */
  focused: string | null;
  /** The room World has selected. */
  selectedRoom: string | null;
  /** The place open in place, by its plot's key; null with none open. */
  openPlace: string | null;
}) {
  const placeOpen = openPlace !== null;
  const buildings = useMemo(() => islesBuildings(layout), [layout]);
  // The stage's hover and a label's, apart: moving from the stage onto a
  // label, React enters the label before the canvas reports it left, so
  // one shared value lost the label's hover to the canvas's leave.
  const [stageHover, setStageHover] = useState<string | null>(null);
  const [labelHover, setHovered] = useState<string | null>(null);
  const hovered = labelHover ?? stageHover;
  const ghosts = useRef<ReadonlySet<string>>(new Set());
  // Of those, the ones before the room in focus: not drawn (port-58).
  const gone = useRef<ReadonlySet<string>>(new Set());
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
        roofless: stage.roofless,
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
  /** The stage as the hands see it (islesSelect.ts); null before there is one. */
  const sight = (): IslesSightline | null =>
    stage && {
      project: (x, y, z) => stage.project(x, y, z),
      rayAt: (x, y) => stage.rayAt(x, y),
      buildings: latest.current.buildings,
      ghosts: ghosts.current,
      open: stage.open,
      roofless: stage.roofless,
    };
  const pickRef = useRef(pickAt);
  pickRef.current = pickAt;

  // A mouse over the stage hovers what it would press.
  useEffect(() => {
    if (!stage) return;
    const off = stage.onHover((at) =>
      setStageHover(at ? (pickRef.current(at.x, at.y)?.key ?? null) : null),
    );
    return () => {
      off();
      setStageHover(null);
    };
  }, [stage]);

  const byKey = useMemo(
    () => new Map(targets.map((target) => [target.key, target])),
    [targets],
  );
  // Each target you mean: the hovered (stage or label), the keyboard's or
  // pressed one, the selected room; a hover never hides a focus's fade.
  const aimed = [
    ...new Set([
      hovered,
      focused,
      selectedRoom ? `house:${selectedRoom}` : null,
    ]),
  ]
    .map((key) => (key ? byKey.get(key) : undefined))
    .filter(
      (target): target is IslesTarget => !!target && AIMED.has(target.kind),
    );

  // What stands in front of them, judged again as the camera moves: see-
  // through before a hovered one, gone before the room in focus (the
  // keyboard's, a search's or the selected one), so a close-up of it is
  // clear, its floors never seen through a haze (port-58).
  const aimedRef = useRef(aimed);
  aimedRef.current = aimed;
  const chosen = aimed.filter(
    (target) =>
      target.key === focused ||
      (selectedRoom !== null && target.key === `house:${selectedRoom}`),
  );
  const chosenRef = useRef(chosen);
  chosenRef.current = chosen;
  const aimedKey =
    aimed
      .map((target) => `${chosen.includes(target) ? "!" : ""}${target.key}`)
      .join("\n") || null;
  useEffect(() => {
    if (!stage) return;
    const judge = () => {
      // With every roof off no building stands before another.
      const pose = stage.roofless ? null : stage.view;
      const out =
        placeOpen || !pose || !aimedKey
          ? []
          : islesGhosts(buildings, pose, chosenRef.current);
      const keys =
        placeOpen || !pose || !aimedKey
          ? []
          : [
              ...new Set([
                ...out,
                ...islesGhosts(buildings, pose, aimedRef.current),
              ]),
            ].slice(0, ISLES_GHOSTS);
      ghosts.current = new Set(keys);
      gone.current = new Set(out);
      stage.setGhosts(keys, gone.current);
    };
    judge();
    const off = stage.onView(judge);
    return () => {
      off();
      ghosts.current = new Set();
      gone.current = new Set();
      stage.setGhosts([]);
    };
  }, [stage, buildings, aimedKey, placeOpen]);

  // What a pointer over the open place itself means is the place's own.
  const shown = hovered ? byKey.get(hovered) : undefined;
  const live =
    shown && openPlace !== null && islesInPlace(shown, openPlace)
      ? undefined
      : shown;
  // The hovered figure or desk is outlined on the stage, as its label is
  // ringed (islesHoverMark.ts).
  const hoveredShape = live?.shape ?? null;
  const markKey = hoveredShape ? JSON.stringify(hoveredShape) : "";
  useEffect(() => {
    if (!stage) return;
    stage.setHoverMark(markKey ? (JSON.parse(markKey) as IslesShape) : null);
  }, [stage, markKey]);
  useEffect(() => () => stage?.setHoverMark(null), [stage]);

  /**
   * Whether a target's label stands behind the building you opened close
   * up (the selected room's, while the houses stand open) or the one the
   * keyboard or a search reached (open or not), so it is not drawn over
   * its floors or facade.
   */
  const behindOpen = (target: IslesTarget) => {
    if (!stage || placeOpen || stage.roofless) return false;
    // A building gone before the room in focus takes its labels with it.
    const own = islesBuildingOf(target) ?? target.plot;
    if (own && gone.current.has(own)) return true;
    const pose = stage.view;
    if (!pose) return false;
    const focusedTarget = focused ? byKey.get(focused) : undefined;
    const open = new Set(
      [
        stage.open ? selectedRoom : null,
        focusedTarget?.kind === "house" || focusedTarget?.kind === "place"
          ? islesBuildingOf(focusedTarget)
          : null,
      ].filter((key): key is string => !!key),
    );
    for (const key of open)
      if (
        target.plot !== key &&
        islesBuildingOf(target) !== key &&
        islesBehind(latest.current.buildings, pose, key, target)
      )
        return true;
    return false;
  };

  return {
    hovered: live ? hovered : null,
    setHovered,
    pickAt,
    sight,
    behindOpen,
  };
}

/** Pressed while a place is open, these open their window over it. */
const OVER_PLACE: ReadonlySet<IslesTarget["kind"]> = new Set([
  "agent",
  "desk",
  "seat",
  "robot",
]);

/**
 * Whether `target` is the place open in place (`open`, its plot's key), or
 * part of it: the Shipyard's piers are its own. Who sits in an open office,
 * its desks and its free seat answer for themselves.
 */
function islesInPlace(target: IslesTarget, open: string) {
  return (
    (target.plot === open && !OVER_PLACE.has(target.kind)) ||
    target.key === `place:${open}` ||
    (target.kind === "pier" && open === "shipyard")
  );
}

/**
 * What a press on `hit` means while a place stands `open` (owner try 6,
 * item 10): "place" when it lands on the place itself or on nothing (the
 * place answers its own controls); "leave" when it takes the camera to
 * another building, which takes the place's level on the Escape stack, so
 * the place closes first; else "keep", a window opening over it, as with
 * no place open.
 */
export function islesPlaceTap(
  hit: IslesTarget | null,
  open: { place: { key: string } } | null,
): "place" | "leave" | "keep" {
  if (open === null) return "keep";
  if (!hit || islesInPlace(hit, open.place.key)) return "place";
  return OVER_PLACE.has(hit.kind) ? "keep" : "leave";
}
