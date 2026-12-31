import { useEffect, useRef } from "react";
import type { IslesCameraPose } from "./islesCamera";
import type { IslesStageHandle } from "./islesStageHandle";
import type { IslesTarget } from "./islesTargets";

/*
 * The camera keeps to what it was brought to as the town changes under it
 * (owner try 5): a tab closed shrinks its building or moves the desks, a
 * room closed moves the buildings after it. While the camera still stands
 * where it was flown, a focus that moved is flown to where it went; one
 * that is gone gives way to its building, and a building gone to its
 * island. The buildings in front of the focus stay cut away, as for any
 * focus (useIslesAim.ts). Only a close-up follows (its roofs lifted): a
 * camera further out, or one the user moved, is left where it is.
 */

type Followed = {
  key: string;
  plot: string | undefined;
  island: string;
  /** Where the target stood, as the camera framed it. */
  at: string;
  /** Where the camera was flown for it. */
  pose: IslesCameraPose;
};

const where = (target: IslesTarget) =>
  [target.x, target.z, target.tower ?? 0, target.radius]
    .map((value) => value.toFixed(2))
    .join(",");

const samePose = (a: IslesCameraPose, b: IslesCameraPose) =>
  Math.abs(a.x - b.x) < 1e-3 &&
  Math.abs(a.z - b.z) < 1e-3 &&
  Math.abs(a.distance - b.distance) < 1e-3 &&
  Math.abs(a.azimuth - b.azimuth) < 1e-4 &&
  Math.abs(a.elevation - b.elevation) < 1e-4;

/** Flies the camera to a target as a press on it does. */
export function islesFlyTo(stage: IslesStageHandle, target: IslesTarget) {
  if (target.kind === "island") stage.frameIsland(target.island);
  else if (target.kind === "house")
    stage.focusHouse(target.x, target.z, target.tower ?? 0);
  else stage.focus(target.x, target.z, target.radius * 4);
}

export function useIslesFollow({
  stage,
  focused,
  setFocused,
  byKey,
}: {
  stage: IslesStageHandle | null;
  focused: string | null;
  setFocused(key: string | null): void;
  byKey: ReadonlyMap<string, IslesTarget>;
}) {
  const followed = useRef<Followed | null>(null);
  // A new focus: remember where it stands and where the camera was flown
  // for it (the press flew it before this effect runs).
  useEffect(() => {
    const target = focused ? byKey.get(focused) : undefined;
    const pose = stage?.level()?.pose;
    followed.current =
      target && pose
        ? {
            key: target.key,
            plot: target.plot,
            island: target.island,
            at: where(target),
            pose,
          }
        : null;
    // Only a new focus; the town's changes are the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, stage]);
  useEffect(() => {
    const was = followed.current;
    const pose = stage?.level()?.pose;
    if (!stage || !was || !pose) return;
    // The user moved the camera: it stays, and so does the focus.
    if (!samePose(pose, was.pose)) return void (followed.current = null);
    if (!stage.closeUp) return;
    const target =
      byKey.get(was.key) ??
      (was.plot ? byKey.get(`house:${was.plot}`) : undefined) ??
      byKey.get(`island:${was.island}`);
    if (!target) return;
    if (target.key === was.key && where(target) === was.at) return;
    islesFlyTo(stage, target);
    const flown = stage.level()?.pose;
    followed.current = flown
      ? { ...was, key: target.key, at: where(target), pose: flown }
      : null;
    if (target.key !== was.key)
      setFocused(target.kind === "island" ? null : target.key);
  }, [byKey, stage, setFocused]);
}
