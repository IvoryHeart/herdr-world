import { useEffect, useMemo, useRef, useState } from "react";
import { clock } from "../../clock";
import { formatShortcut } from "../../shortcutBindings";
import { getShortcutSnapshot } from "../../shortcutPreferences";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import { openNeedsYou } from "../needsYou";
import { officePresentationKey } from "../officeSelection";
import {
  spatialNextOrder,
  type TownNextCursor,
  townNextLabel,
  townNextStep,
} from "../spatial/next";
import type { WorldAsk } from "../worldAsks";
import { useWorldFinderSearch, worldFinder } from "../worldFinder";
import type { WorldObject } from "../worldObject";
import { type WorldSearchResult, worldSearchResults } from "../worldSearch";
import { WorldViewToolbar } from "../WorldViewToolbar";
import type { IslesStageHandle } from "./islesStage";
import type { IslesTarget } from "./islesTargets";
import { islesFlyTo } from "./useIslesFollow";
import type { useIslesLevels } from "./useIslesLevels";

/**
 * Finding things on the World view's map: Next steps the camera through
 * what needs you, and One search's chosen result flies it there. Either
 * leaves an open building first.
 */
export function useIslesFind({
  stage,
  world,
  office,
  asks,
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
  asks: readonly WorldAsk[];
  onSelect?: (nodeId: string) => unknown;
  targets: readonly IslesTarget[];
  byKey: ReadonlyMap<string, IslesTarget>;
  setFocused(key: string | null): void;
  levels: ReturnType<typeof useIslesLevels>;
  /** Whether an open room shows a target; whatever else is open closes. */
  shows(target: IslesTarget): boolean;
}) {
  /* ---------- Next: the next thing that needs you ---------- */
  const cursor = useRef<TownNextCursor>(null);
  const [status, setStatus] = useState("");
  const statusTimer = useRef<ReturnType<typeof clock.setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (statusTimer.current !== null) clock.clearTimeout(statusTimer.current);
    },
    [],
  );
  const say = (text: string) => {
    setStatus(text);
    if (statusTimer.current !== null) clock.clearTimeout(statusTimer.current);
    statusTimer.current = clock.setTimeout(() => setStatus(""), 2_200);
  };
  const next = (direction: 1 | -1) => {
    // The presented World, as Town's Next: the Hosts filter's hidden
    // islands are left out.
    const order = spatialNextOrder(world, asks);
    const step = townNextStep(
      order.map((item) => item.key),
      cursor.current,
      direction,
    );
    cursor.current = step;
    if (!step) return say("Nothing needs you");
    const item = order[step.index]!;
    const target = item.leaf ? byKey.get(`agent:${item.leaf.id}`) : undefined;
    if (target) {
      setFocused(target.key);
      if (!shows(target)) {
        levels.enter();
        stage?.focus(target.x, target.z, target.radius * 4);
      }
    }
    openNeedsYou(item.key);
    const { preset, platform } = getShortcutSnapshot();
    const key = preset.bindings["town.next"][0];
    say(
      townNextLabel(
        step.index,
        order.length,
        key ? formatShortcut(key, platform) : "",
      ),
    );
  };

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
  return { next, status, toolbar };
}
