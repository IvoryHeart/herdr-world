import { useEffect, useMemo, useState } from "react";
import { EdgeArrowStore } from "../spatial/EdgeArrowLayer";
import { edgeArrows } from "../spatial/edgeArrows";
import { islesEdgeAgents, islesEdgeTargets } from "./islesEdge";
import type { IslesKeepOut } from "./islesKeepOut";
import type { IslesScene } from "./islesModel";
import type { IslesStageHandle } from "./islesStage";
import type { IslesTarget } from "./islesTargets";

/**
 * The World view's edge arrows, computed as the camera moves by the rules
 * Town's use (spatial/edgeArrows.ts), clear of what floats over the map.
 */
export function useIslesEdge({
  stage,
  targets,
  scene,
  reviewing,
  hidden,
  keepOut,
}: {
  stage: Pick<IslesStageHandle, "onView" | "project" | "size"> | null;
  targets: readonly IslesTarget[];
  scene: Pick<IslesScene, "agents">;
  /** Agents whose finished work Needs you still lists for review. */
  reviewing: ReadonlySet<string>;
  /** A building stands open: its own things fill the view. */
  hidden: boolean;
  keepOut: IslesKeepOut;
}) {
  const [store] = useState(() => new EdgeArrowStore());
  const agents = useMemo(
    () => (hidden ? [] : islesEdgeAgents(targets, scene.agents, reviewing)),
    [targets, scene.agents, reviewing, hidden],
  );
  useEffect(() => {
    if (!stage) return;
    const draw = () => {
      const { size } = stage;
      store.set(
        edgeArrows(
          islesEdgeTargets(agents, (x, y, z) => stage.project(x, y, z), size),
          { left: 0, top: 0, right: size.width, bottom: size.height },
          agents.length ? keepOut.read() : [],
        ),
      );
    };
    draw();
    const offs = [stage.onView(draw), keepOut.onChange(draw)];
    return () => offs.forEach((off) => off());
  }, [stage, agents, store, keepOut]);
  return store;
}
