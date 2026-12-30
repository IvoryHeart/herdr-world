import { useEffect, useMemo, useState } from "react";
import { EdgeArrowStore } from "../spatial/EdgeArrowLayer";
import { edgeArrows, type EdgeRect } from "../spatial/edgeArrows";
import { islesEdgeAgents, islesEdgeTargets } from "./islesEdge";
import type { IslesScene } from "./islesModel";
import type { IslesStageHandle } from "./islesStage";
import type { IslesTarget } from "./islesTargets";

/**
 * The World view's edge arrows, computed as the camera moves by the rules
 * Town's use: `free` is the map left clear of the chrome along its sides,
 * and `keepOut` what floats over it, both read as the view changes.
 */
export function useIslesEdge({
  stage,
  targets,
  scene,
  reviewing,
  free,
  keepOut,
}: {
  stage: Pick<IslesStageHandle, "onView" | "project" | "size"> | null;
  targets: readonly IslesTarget[];
  scene: Pick<IslesScene, "agents">;
  /** Agents whose finished work Needs you still lists for review. */
  reviewing: ReadonlySet<string>;
  free(size: { width: number; height: number }): EdgeRect;
  keepOut(): readonly EdgeRect[];
}) {
  const [store] = useState(() => new EdgeArrowStore());
  const agents = useMemo(
    () => islesEdgeAgents(targets, scene.agents, reviewing),
    [targets, scene.agents, reviewing],
  );
  useEffect(() => {
    if (!stage) return;
    const draw = () => {
      const { size } = stage;
      store.set(
        edgeArrows(
          islesEdgeTargets(agents, (x, y, z) => stage.project(x, y, z), size),
          free(size),
          keepOut(),
        ),
      );
    };
    draw();
    return stage.onView(draw);
    // `free` and `keepOut` read the page as it is when called.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, agents, store]);
  return store;
}
