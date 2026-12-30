import { useEffect, useMemo, useRef } from "react";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import { officePresentationKey } from "../officeSelection";
import { useWorldFinderSearch, worldFinder } from "../worldFinder";
import type { WorldObject } from "../worldObject";
import { type WorldSearchResult, worldSearchResults } from "../worldSearch";
import { WorldViewToolbar } from "../WorldViewToolbar";
import type { IslesStageHandle } from "./islesStage";
import type { IslesTarget } from "./islesTargets";
import { islesFlyTo } from "./useIslesFollow";
import type { useIslesLevels } from "./useIslesLevels";

/**
 * One search on the World view's map: a chosen result the map can't select
 * (an island, a building) flies the camera to it, leaving an open building
 * first; an agent or room is selected (spatial/play/SpatialPlay.tsx).
 */
export function useIslesFind({
  stage,
  world,
  office,
  onSelect,
  targets,
  byKey,
  setFocused,
  levels,
  shows,
}: {
  stage: IslesStageHandle | null;
  /** The World as presented: the Hosts filter's hidden islands are left out. */
  world: WorldObject;
  office: HerdrOfficeProjection;
  onSelect?: (nodeId: string) => unknown;
  targets: readonly IslesTarget[];
  byKey: ReadonlyMap<string, IslesTarget>;
  setFocused(key: string | null): void;
  levels: ReturnType<typeof useIslesLevels>;
  /** Whether an open room shows a target; whatever else is open closes. */
  shows(target: IslesTarget): boolean;
}) {
  /* ---------- One search ---------- */
  const running = useWorldFinderSearch("world");
  const query = running?.query ?? "";
  const results = useMemo(
    () => (query.trim() ? worldSearchResults(world, query) : []),
    [world, query],
  );
  const chosen = running?.chosen ?? null;
  const targetOf = (result: WorldSearchResult) => {
    const key =
      result.kind === "terminal"
        ? (officePresentationKey(office, result.id) ?? result.id)
        : result.id;
    return (
      byKey.get(`agent:${key}`) ??
      byKey.get(`house:${key}`) ??
      targets.find(
        (target) => target.kind === "island" && target.text === result.label,
      )
    );
  };
  const goneTo = useRef<number | null>(null);
  useEffect(() => {
    if (!chosen || goneTo.current === chosen.seq) return;
    goneTo.current = chosen.seq;
    const target = targetOf(chosen.result);
    // Nothing to fly to: open it as selecting does, as Town does.
    if (!target) return void onSelect?.(chosen.result.nodeId);
    setFocused(target.key);
    if (shows(target)) return;
    levels.enter(target.key);
    if (stage) islesFlyTo(stage, target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen]);
  const toolbar = (
    <WorldViewToolbar
      viewLabel="World"
      query={query}
      resultLabel={
        query.trim()
          ? results.length
            ? `${results.length} ${results.length === 1 ? "match" : "matches"}`
            : "No matches"
          : undefined
      }
      onClear={() => worldFinder.end("world")}
    />
  );
  return { toolbar };
}
