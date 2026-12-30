import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useLayer } from "../../layerStack";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type { OfficeAgent } from "../officeProjectionTypes";
import type { Order } from "../spatial/move/orders";
import {
  liveSelection,
  type SpatialRef,
  spatialRef,
  spatialSelection,
} from "../spatial/play/selection";
import { IslesSelectBar } from "./IslesSelectBar";
import { islesLabelAt, islesPointing } from "./islesPointing";
import {
  islesAgentMeant,
  islesBoxed,
  islesGrabOf,
  islesSameKind,
} from "./islesSelect";
import type { IslesStageHandle } from "./islesStage";
import type { IslesTarget } from "./islesTargets";
import type { useIslesAim } from "./useIslesAim";
import type { IslesCarryHands } from "./useIslesCarry";
import { useIslesOrders } from "./useIslesOrders";

type Point = { x: number; y: number };

/**
 * What is selected and still there on the connection it was selected on: the
 * last, which the card tells of, and every agent.
 */
export function useIslesSelected(office: HerdrOfficeProjection) {
  const refs = useSyncExternalStore(
    spatialSelection.subscribe,
    spatialSelection.get,
    spatialSelection.get,
  );
  return useMemo(() => {
    const live = liveSelection(refs, office);
    return {
      selected: live.at(-1) ?? null,
      agents: live.flatMap((ref) => (ref.kind === "agent" ? [ref.key] : [])),
    };
  }, [refs, office]);
}

/**
 * Commanding agents on the World view's map: who is selected, the box and
 * the clicks that select them, the figure a drag picks up, and the orders
 * given with the secondary button or, on a phone, with two taps.
 */
export function useIslesCommand({
  stage,
  root,
  office,
  agentByKey,
  selected,
  targets,
  aim,
  carry,
  placeOpen,
  mobile,
  order,
  run,
  onPlace,
  onList,
}: {
  stage: IslesStageHandle | null;
  root: HTMLElement | null;
  office: HerdrOfficeProjection;
  agentByKey: ReadonlyMap<string, OfficeAgent>;
  selected: readonly string[];
  /** The targets as labelled. */
  targets: readonly IslesTarget[];
  aim: Pick<ReturnType<typeof useIslesAim>, "pickAt" | "sight">;
  carry: IslesCarryHands;
  /** A building stands open in place: its own controls take the pointer. */
  placeOpen: boolean;
  mobile: boolean;
  order(keys: readonly string[], target: IslesTarget | null): Order;
  run(order: Order): void;
  /** An order waits for its place now: what covers the map closes. */
  onPlace(): void;
  /** Moves one agent through Move's list instead. */
  onList(agentKey: string): void;
}) {
  const [selecting, setSelecting] = useState(false);
  const select = (keys: readonly string[]) =>
    spatialSelection.set(
      keys
        .map((key) => spatialRef(office, "agent", key))
        .filter((ref): ref is SpatialRef => ref !== null),
    );
  const toStage = (at: Point): Point => {
    const box = root?.getBoundingClientRect();
    return { x: at.x - (box?.left ?? 0), y: at.y - (box?.top ?? 0) };
  };
  const targetAt = (at: Point) => {
    const label = islesLabelAt(at)?.getAttribute("data-names");
    const named = label && targets.find(({ key }) => key === label);
    if (named) return named;
    const { x, y } = toStage(at);
    return aim.pickAt(x, y);
  };
  const latest = useMemo<{
    grab: Parameters<typeof islesPointing>[2];
    selecting: boolean;
  }>(() => ({ grab: () => null, selecting: false }), []);
  latest.selecting = selecting;
  latest.grab = (at) => {
    const sight = placeOpen ? null : aim.sight();
    const { x, y } = toStage(at);
    return sight
      ? islesGrabOf(aim.pickAt(x, y), sight, new Set(selected))
      : null;
  };
  const pointing = useMemo(
    () =>
      stage && root
        ? islesPointing(
            stage,
            root,
            (at) => latest.grab(at),
            () => latest.selecting,
          )
        : null,
    [stage, root, latest],
  );
  const orders = useIslesOrders(pointing, {
    selected,
    select,
    targetAt,
    agentAt: (at) => islesAgentMeant(targetAt(at), agentByKey),
    boxed(from, to) {
      const sight = aim.sight();
      return sight && !placeOpen
        ? islesBoxed(targets, toStage(from), toStage(to), sight)
        : [];
    },
    alike: (key) => islesSameKind(key, targets, agentByKey),
    carry,
    order: (target) => order(selected, target),
    run,
  });
  useEffect(() => {
    stage?.setSelecting(selecting && !orders.placing);
  }, [stage, selecting, orders.placing]);
  const names = selected.map((key) => agentByKey.get(key)?.displayLabel ?? key);
  // Escape ends Select; the selection is the card's to let go of
  // (spatial/play/SpatialPlay.tsx). Typed in a terminal or a field, it is
  // theirs (an agent's run is stopped with it).
  useLayer(selecting, () => setSelecting(false), {
    element: () => null,
    stays: true,
    fromFields: false,
  });
  return {
    /** Takes a plain press on a target (null: open ground) when it answers the hands. */
    take(target: IslesTarget | null): boolean {
      if (orders.press(target)) return true;
      const key = selecting ? islesAgentMeant(target, agentByKey) : null;
      if (!key) return selecting;
      select(
        selected.includes(key)
          ? selected.filter((one) => one !== key)
          : [...selected, key],
      );
      return true;
    },
    /** The map itself is drawn or tapped on for the selection now. */
    onMap: selecting || orders.placing || selected.length > 1,
    marks: orders.marks,
    bar: (
      <IslesSelectBar
        phone={mobile}
        names={names}
        selecting={selecting}
        placing={orders.placing}
        onSelecting={setSelecting}
        onPlace={() => {
          setSelecting(false);
          onPlace();
          orders.place();
        }}
        onList={
          selected.length === 1
            ? () => {
                orders.stay();
                onList(selected[0]!);
              }
            : null
        }
        onClear={() => select([])}
        onCancel={orders.stay}
      />
    ),
  };
}
