import { useEffect, useMemo } from "react";
import { withGroupWork } from "../../../../shared/groupViews";
import { NO_GROUPS } from "../../../../shared/worldGroups";
import { sharedBoardStore, useBoardDocument } from "../board/boardDocument";
import { groupRuntimeObservations } from "../groupObservations";
import { useWorldRuntime } from "../runtimeStore";
import { useWorldSources } from "../worldSources";

/**
 * One read model shared by the roster and Town Summary: the groups World
 * publishes (shared/worldGroups.ts), with each group's open pull requests
 * from World's sources.
 */
export function useGroups() {
  const boardStore = sharedBoardStore();
  const board = useBoardDocument(boardStore);
  const runtime = useWorldRuntime();
  const sources = useWorldSources();
  useEffect(() => {
    boardStore.start();
    return () => {
      boardStore.stop();
    };
  }, [boardStore]);
  // The terminals the member pickers offer.
  const observations = useMemo(
    () => groupRuntimeObservations(runtime.connections),
    [runtime.connections],
  );
  const published = (runtime.groups ?? NO_GROUPS).views;
  const groups = useMemo(
    () => withGroupWork(published, sources),
    [published, sources],
  );
  return { ...board, groups, observations, boardStore };
}
