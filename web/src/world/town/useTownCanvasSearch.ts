/**
 * A search on Town's canvas (#159): what it lights up, how many of its
 * matches are off-screen, and the camera's trip to a chosen match and back
 * when the search ends.
 */

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { clock } from "../../clock";
import type { TownSceneCamera } from "./scene/townSceneCamera";
import type { TownLayout } from "./townLayout";
import type { TownModel } from "./townModel";
import type { TownRendererHandle } from "./townRenderer";
import {
  townRectOnScreen,
  townSearchLight,
  townSearchOffscreen,
  townSearchRect,
} from "./townSearch";
import { townHelpRevealPoint } from "./useTownHelpReveal";

/**
 * A search's matches on the map, by Town key (one per result), and the
 * chosen one to show and pulse (a new `seq` asks again). Null when no search
 * is open; ending one returns the camera it moved.
 */
export type TownCanvasSearch = {
  keys: readonly string[];
  chosen: { key: string; seq: number } | null;
} | null;

/** TownCanvas's search prop: the matches and what the map reports back. */
export type TownCanvasSearchProps = {
  search: TownCanvasSearch;
  /** A desk just moved, to bring into view and mark once Town draws it. */
  moved?: { key: string; seq: number } | null;
  /** How many matches are off-screen, when that changes. */
  onOffscreen?: (count: number) => void;
  /** A chosen match Town does not draw, so it cannot be shown. */
  onUnmapped?: (key: string) => void;
};

/** How long a desk just moved stays marked. */
const MOVED_MARK_MS = 4_000;

export function useTownCanvasSearch(
  props: TownCanvasSearchProps | undefined,
  renderer: RefObject<TownRendererHandle | null>,
  {
    model,
    layout,
    view,
    ready,
    failure,
    calm,
    lens,
  }: {
    model: TownModel;
    layout: TownLayout;
    view: TownSceneCamera;
    ready: boolean;
    failure: boolean;
    calm: boolean;
    /** Town's lenses: while one is on, its layer draws the marks. */
    lens: { view: object | null };
  },
) {
  const { search = null, moved = null, onOffscreen, onUnmapped } = props ?? {};
  /** The move whose desk is marked now. */
  const [marked, setMarked] = useState<number | null>(null);
  const overLens = lens.view !== null;
  const light = useMemo(
    () =>
      search
        ? {
            ...townSearchLight(model, search.keys, search.chosen),
            overLens,
          }
        : moved && marked === moved.seq
          ? {
              // Negative: never the number of a search's own pulse.
              ...townSearchLight(model, [moved.key], {
                key: moved.key,
                seq: -moved.seq,
              }),
              overLens,
              moved: true,
            }
          : null,
    [model, search, overLens, moved, marked],
  );
  /** The light for frames drawn outside React's render. */
  const lit = useRef(light);
  lit.current = light;
  const latest = useRef({
    search,
    model,
    layout,
    calm,
    onOffscreen,
    onUnmapped,
  });
  latest.current = { search, model, layout, calm, onOffscreen, onUnmapped };

  /** The count last reported, so only changes are. */
  const sent = useRef<number | null>(null);
  const countOffscreen = useRef(() => {
    const {
      search: shown,
      onOffscreen: report,
      model: m,
      layout: l,
    } = latest.current;
    const drawn = renderer.current;
    if (!shown || !report || !drawn) return;
    const count = townSearchOffscreen(
      shown.keys,
      (key) =>
        townSearchRect(key, m, l, (agentKey) => drawn.actorPosition(agentKey)),
      (rect) => townRectOnScreen(rect, drawn.camera),
    );
    if (count === sent.current) return;
    sent.current = count;
    report(count);
  }).current;

  // A new search or layout counts its matches again; the camera's frames do
  // as it moves (countOffscreen).
  useEffect(() => {
    if (!search) sent.current = null;
    else if (ready) countOffscreen();
  }, [search, ready, layout, countOffscreen]);

  // A chosen match flies the camera to it, once per choice however often the
  // town changes meanwhile; ending the search flies back.
  const searching = search !== null;
  const chosen = search?.chosen ?? null;
  const shown = useRef<number | null>(null);
  useEffect(() => {
    const drawn = renderer.current;
    const {
      model: m,
      layout: l,
      calm: still,
      onUnmapped: unmapped,
    } = latest.current;
    if (!searching) {
      if (ready) view.searchEnd(still);
      return;
    }
    if (!chosen || shown.current === chosen.seq) return;
    if (failure) {
      shown.current = chosen.seq;
      unmapped?.(chosen.key);
      return;
    }
    if (!ready || !drawn) return;
    shown.current = chosen.seq;
    const rect = townSearchRect(chosen.key, m, l, (agentKey) =>
      drawn.actorPosition(agentKey),
    );
    if (rect) view.searchFocus(chosen, rect, l, still);
    else unmapped?.(chosen.key);
  }, [view, renderer, ready, failure, searching, chosen]);

  // A moved desk is shown once, when World's new publication has Town draw
  // it: in view already it is only marked, and a held pointer keeps the town.
  const revealed = useRef<number | null>(null);
  useEffect(() => {
    const drawn = renderer.current;
    if (!moved || !ready || !drawn || revealed.current === moved.seq) return;
    const rect = townSearchRect(moved.key, model, layout, () => null);
    if (!rect) return;
    revealed.current = moved.seq;
    setMarked(moved.seq);
    const { camera } = drawn;
    const from = camera.toScreen(rect.x, rect.y);
    const to = camera.toScreen(rect.x + rect.w, rect.y + rect.h);
    const at = camera.held
      ? null
      : townHelpRevealPoint(camera, {
          left: from.x,
          top: from.y,
          right: to.x,
          bottom: to.y,
        });
    if (at) camera.flyTo(at.x, at.y, camera.z, calm ? 0 : 0.5);
    drawn.invalidate("moved-desk");
  }, [renderer, ready, moved, model, layout, calm]);
  useEffect(() => {
    if (marked === null) return;
    const timer = clock.setTimeout(() => setMarked(null), MOVED_MARK_MS);
    return () => clock.clearTimeout(timer);
  }, [marked]);

  /** Marks drawn outside the canvas, placed again on each frame it draws. */
  const followers = useRef(new Set<() => void>()).current;
  const handles = useRef({
    /** Each frame: count again when the camera moved; re-place the marks. */
    drew(moved: boolean) {
      if (moved) countOffscreen();
      for (const place of followers) place();
    },
    follow(place: () => void) {
      followers.add(place);
      return () => void followers.delete(place);
    },
    actorPosition: (key: string) =>
      renderer.current?.actorPosition(key) ?? null,
  }).current;

  return { light, lit, countOffscreen, ...handles };
}
