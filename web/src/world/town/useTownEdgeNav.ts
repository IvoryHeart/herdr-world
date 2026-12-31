import { clock } from "../../clock";
/**
 * Town's edge arrows (townEdgeArrows.ts) and its side of the finders for the
 * canvas: the marked agents, the arrows each drawn frame, the camera trips
 * with their pulse, what the shared card and keys ask of the drawn scene
 * (townPlayStage.ts), and help's Try to a control off camera
 * (useTownHelpReveal.ts). Only the camera moves; agents stay where they are.
 */

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { sharedDeskStore } from "../deskStateStore";
import { townWorldAnchor } from "./scene/townHud";
import type { TownSceneCamera } from "./scene/townSceneCamera";
import type { TownLevel } from "./townCamera";
import { TownEdgeArrowStore, type TownPulse } from "./TownEdgeLayer";
import {
  townEdgeArrows,
  townEdgeArrowsShown,
  type TownEdgeArrow,
  type TownEdgeMark,
  type TownEdgeRect,
  type TownEdgeTarget,
} from "./townEdgeArrows";
import { TOWN_TILE, type TownLayout } from "./townLayout";
import type { TownModel } from "./townModel";
import { townEdgeMarked, type TownEdgeMarked } from "./townEdgeMarked";
import { townReceptionMark } from "../spatial/receptionFilter";
import type { TownRendererHandle } from "./townRenderer";
import {
  TownCameraWatch,
  type TownPlayStage,
  townPlayStage,
} from "./townPlayStage";
import { type TownPlaces, townPlaceBoxes } from "./townPlaces";
import { useTownHelpReveal } from "./useTownHelpReveal";
import { townBuildingOf } from "../spatial/hostGroups";

/** Needs you's items in its order, each with its agent's leaf ID and mark. */
export type TownNeedsYouOrder = () => readonly {
  itemKey: string;
  leafId: string | null;
  mark: TownEdgeMark;
}[];

const middle = (box: { x0: number; y0: number; x1: number; y1: number }) => ({
  x: (box.x0 + box.x1) / 2,
  y: (box.y0 + box.y1) / 2,
});
const NO_ARROWS: readonly TownEdgeArrow[] = [];
const NO_MARKED: readonly TownEdgeMarked[] = [];
/** Reception's marks as edge marks. */
const EDGE_MARK = { blocked: "needs", ask: "asks", done: "done" } as const;

/**
 * For the canvas's current state, its camera, its renderer and its host (whose
 * parent, Town's shell, holds the chrome arrows keep out of).
 */
export function useTownEdgeNav(
  {
    model,
    layout,
    askingKeys,
    calm,
    needsYouOrder,
  }: {
    model: TownModel;
    layout: TownLayout;
    askingKeys: ReadonlySet<string>;
    calm: boolean;
    needsYouOrder: TownNeedsYouOrder | undefined;
  },
  view: TownSceneCamera,
  rendererRef: RefObject<TownRendererHandle | null>,
  hostRef: RefObject<HTMLElement | null>,
  places: Pick<TownPlaces, "opens" | "open">,
) {
  useTownHelpReveal(hostRef, rendererRef);
  // Agents with a mark (! ? ✓) as Town draws them; reviewed work is already
  // idle in Town's projection. Edge arrows point at those off screen, and at
  // finished work Needs you lists for review (edgeMarked below).
  const marked = useMemo(() => {
    const list: TownEdgeMarked[] = [];
    for (const agent of model.agents.values()) {
      if (agent.stale) continue;
      const mark = townReceptionMark(
        agent.semanticStatus,
        askingKeys.has(agent.key),
      );
      if (mark)
        list.push({
          key: agent.key,
          mark: EDGE_MARK[mark],
          buildingKey: townBuildingOf(agent),
        });
    }
    return list;
  }, [model, askingKeys]);
  const roomsByKey = useMemo(
    () =>
      new Map(
        layout.buildings.flatMap((building) =>
          building.rooms.map((room) => [room.key, room] as const),
        ),
      ),
    [layout],
  );
  const latest = useRef({
    model,
    layout,
    marked,
    roomsByKey,
    calm,
    needsYouOrder,
  });
  latest.current = { model, layout, marked, roomsByKey, calm, needsYouOrder };
  /** Where an agent is drawn: itself, its desk, else its room's middle. */
  const agentPoint = (key: string) => {
    const renderer = rendererRef.current;
    if (!renderer) return null;
    const { model: m, layout: l, roomsByKey: rooms } = latest.current;
    const at = townWorldAnchor(key, m, l, (agentKey) =>
      renderer.actorPosition(agentKey),
    );
    const point = at.agent ?? at.workbench;
    if (point) return point;
    const room = rooms.get(m.agents.get(key)?.roomKey ?? "");
    return room
      ? {
          x: (room.x + room.w / 2) * TOWN_TILE,
          y: (room.y + room.h / 2) * TOWN_TILE,
        }
      : null;
  };
  /**
   * Town's marks plus finished work awaiting review in the shared review
   * state, as Needs you lists it: Town marks a finish only when it saw the
   * agent busy, so after a reload such work is idle in Town. Read on drawn
   * frames, not rendered, so stop notices do not re-render Town; computed
   * again when the review records, Town or the time window change.
   */
  const reviewCache = useRef<{
    state: unknown;
    model: TownModel | null;
    marked: readonly TownEdgeMarked[];
    bucket: number;
    list: readonly TownEdgeMarked[];
  }>({ state: null, model: null, marked: [], bucket: -1, list: [] });
  const edgeMarked = () => {
    const { model: m, marked: own, needsYouOrder: order } = latest.current;
    const state = sharedDeskStore().get();
    const bucket = Math.floor(clock.now() / 5000);
    const cache = reviewCache.current;
    if (
      cache.state === state &&
      cache.model === m &&
      cache.marked === own &&
      cache.bucket === bucket
    )
      return cache.list;
    const list = townEdgeMarked(own, order?.() ?? [], m.agents);
    reviewCache.current = { state, model: m, marked: own, bucket, list };
    return list;
  };
  const arrowsShown = useRef(false);
  // A review record that changes while arrows show asks for a frame.
  useEffect(
    () =>
      sharedDeskStore().subscribe(() => {
        if (arrowsShown.current) rendererRef.current?.invalidate("edge-arrows");
      }),
    [rendererRef],
  );
  const [arrowStore] = useState(() => new TownEdgeArrowStore());
  const keepOut = useRef<{
    at: number;
    rects: TownEdgeRect[];
    timer: number | null;
  }>({ at: -Infinity, rects: [], timer: null });
  /** Reads where the board and the zoom group sit, outside any frame. */
  const measureKeepOut = () => {
    const cache = keepOut.current;
    cache.timer = null;
    const host = hostRef.current;
    const shell = host?.parentElement;
    if (!shell || !host) return;
    const origin = host.getBoundingClientRect();
    const rects: TownEdgeRect[] = [];
    for (const element of shell.querySelectorAll(
      ":scope > .town-board, :scope > .town-board-chip, :scope > .town-zoom",
    )) {
      const box = element.getBoundingClientRect();
      if (box.width && box.height)
        rects.push({
          left: box.left - origin.left,
          top: box.top - origin.top,
          right: box.right - origin.left,
          bottom: box.bottom - origin.top,
        });
    }
    const changed = JSON.stringify(rects) !== JSON.stringify(cache.rects);
    cache.at = clock.monotonic();
    cache.rects = rects;
    if (changed && arrowsShown.current)
      rendererRef.current?.invalidate("edge-arrows");
  };
  useEffect(() => {
    measureKeepOut();
    return () => {
      const { timer } = keepOut.current;
      if (timer !== null) clock.clearTimeout(timer);
      keepOut.current.timer = null;
    };
    // The measurement reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /**
   * The Town board and the zoom group, which arrows keep out of. Measured at
   * most every 500 ms in a task of its own: a read inside the frame forced a
   * layout of the whole overlay (#1248).
   */
  const edgeKeepOut = () => {
    const cache = keepOut.current;
    if (clock.monotonic() - cache.at >= 500 && cache.timer === null)
      cache.timer = clock.setTimeout(measureKeepOut, 0);
    return cache.rects;
  };
  const [pulse, setPulse] = useState<TownPulse | null>(null);
  const pulseSeq = useRef(0);
  /** A pulse whose camera is still on its way; the next still frame shows it. */
  const pulseComing = useRef<TownPulse | null>(null);
  const cameraWatch = useRef(new TownCameraWatch());
  const frameArrows = (
    camera: TownRendererHandle["camera"],
    level: TownLevel,
  ) => {
    cameraWatch.current.drawn(camera);
    // The pulse waits for the camera, whose glide runs on frame time and
    // can outlast its seconds when frames are slow.
    const coming = pulseComing.current;
    if (coming && !camera.flying) {
      pulseComing.current = null;
      setPulse(coming);
    }
    arrowsShown.current = townEdgeArrowsShown(level);
    const list = arrowsShown.current ? edgeMarked() : NO_MARKED;
    if (!list.length) {
      arrowStore.set(NO_ARROWS);
      return;
    }
    const targets: TownEdgeTarget[] = [];
    for (const agent of list) {
      const point = agentPoint(agent.key);
      if (point) targets.push({ ...agent, x: point.x, y: point.y });
    }
    arrowStore.set(townEdgeArrows(targets, camera, level, edgeKeepOut()));
  };
  useEffect(() => {
    if (!pulse) return;
    const timer = clock.setTimeout(() => setPulse(null), 1700);
    return () => clock.clearTimeout(timer);
  }, [pulse]);
  /**
   * Move the camera to an agent and pulse its mark: a glide, or a jump with
   * no pulse under calm or reduced motion. Agents stay where they are.
   */
  const goToAgent = (key: string, mark: TownEdgeMark | null, lift = 0) => {
    const point = agentPoint(key);
    if (!point) return;
    const { model: m, roomsByKey: rooms, calm: still } = latest.current;
    const room = rooms.get(m.agents.get(key)?.roomKey ?? "") ?? null;
    view.goTo(point, room, still, lift);
    setPulse(null);
    pulseComing.current = null;
    if (!mark || still || view.camera?.reducedMotion) return;
    pulseSeq.current += 1;
    pulseComing.current = {
      seq: pulseSeq.current,
      mark,
      x: point.x,
      y: point.y,
    };
    rendererRef.current?.invalidate("edge-pulse");
  };
  const goToArrow = (arrow: TownEdgeArrow) => {
    const key = arrow.keys[0];
    const mark = edgeMarked().find((agent) => agent.key === key);
    if (key) goToAgent(key, mark?.mark ?? arrow.mark);
  };
  const buildingLabel = (buildingKey: string) =>
    latest.current.model.hosts.get(buildingKey)?.displayLabel ??
    "another building";
  // A new or answered mark asks for a frame, so the arrows follow it.
  useEffect(() => {
    rendererRef.current?.invalidate("edge-arrows");
  }, [rendererRef, marked]);
  /** The buildings row by row, as the numbers and the Go to menu count them. */
  const inPlaces = () =>
    [...latest.current.layout.buildings].sort(
      (left, right) => left.y - right.y || left.x - right.x,
    );
  // The shared card and keys (spatial/play/) ask the drawn scene here.
  const stage: TownPlayStage = {
    goTo({ kind, key }) {
      const { layout: l } = latest.current;
      if (kind === "agent")
        return goToAgent(
          key,
          edgeMarked().find((agent) => agent.key === key)?.mark ?? null,
          // Above the selection's card (spatial/play/PlayCard.tsx).
          (view.camera?.viewport.height ?? 0) * 0.22,
        );
      if (kind === "room") return view.zoomToRoom(l, key);
      const box = townPlaceBoxes(l).find(([place]) => place === key)?.[1];
      if (box) view.goTo(middle(box), null, latest.current.calm);
    },
    goIsland(index) {
      const building = inPlaces()[index];
      if (!building) return false;
      view.zoomToBuilding(latest.current.layout, building.hostKey);
      return true;
    },
    islands: () => inPlaces().map(({ hostKey }) => buildingLabel(hostKey)),
    center() {
      const { center } = latest.current.layout;
      view.goTo(
        {
          x: (center.x + center.w / 2) * TOWN_TILE,
          y: (center.y + center.h / 2) * TOWN_TILE,
        },
        null,
        latest.current.calm,
      );
    },
    all: () => view.fitAll(latest.current.layout),
    zoom: (direction) => view.zoomBy(direction === 1 ? 1.25 : 0.8),
    openPlace: (key) => places.opens(key) && places.open(key, "building"),
    onCamera(moved) {
      const camera = rendererRef.current?.camera;
      return camera ? cameraWatch.current.watch(camera, moved) : () => {};
    },
    spots() {
      const camera = rendererRef.current?.camera;
      const box = hostRef.current?.getBoundingClientRect();
      if (!camera || !box) return [];
      const { model: m, layout: l } = latest.current;
      const seen = (
        kind: "agent" | "room" | "place",
        key: string,
        label: string,
        point: { x: number; y: number } | null,
      ) => {
        if (!point) return [];
        const at = camera.toScreen(point.x, point.y);
        return at.x >= 0 && at.y >= 0 && at.x <= box.width && at.y <= box.height
          ? [{ kind, key, label, x: box.left + at.x, y: box.top + at.y }]
          : [];
      };
      return [
        ...[...m.agents.values()].flatMap((agent) =>
          seen("agent", agent.key, agent.displayLabel, agentPoint(agent.key)),
        ),
        ...[...latest.current.roomsByKey.values()].flatMap((room) =>
          seen("room", room.key, m.rooms.get(room.key)?.displayLabel ?? "", {
            // Its name's corner, clear of the desks' own spots.
            x: (room.x + 1) * TOWN_TILE,
            y: (room.y + 0.5) * TOWN_TILE,
          }),
        ),
        ...townPlaceBoxes(l).flatMap(([key, box]) =>
          places.opens(key) ? seen("place", key, key, middle(box)) : [],
        ),
      ];
    },
  };
  const latestStage = useRef(stage);
  latestStage.current = stage;
  useEffect(
    () =>
      townPlayStage.offer({
        goTo: (ref) => latestStage.current.goTo(ref),
        goIsland: (index) => latestStage.current.goIsland(index),
        islands: () => latestStage.current.islands(),
        center: () => latestStage.current.center(),
        all: () => latestStage.current.all(),
        zoom: (direction) => latestStage.current.zoom(direction),
        openPlace: (key) => latestStage.current.openPlace(key),
        onCamera: (moved) => latestStage.current.onCamera(moved),
        spots: () => latestStage.current.spots(),
      }),
    [],
  );

  return {
    /** Recompute the arrows for a drawn frame. */
    frameArrows,
    arrowStore,
    goToArrow,
    buildingLabel,
    pulse,
  };
}
