import { useEffect, useRef, useState } from "react";
import { useLayer } from "../../layerStack";
import type { Order } from "../spatial/move/orders";
import type { IslesPointing } from "./islesPointing";
import type { IslesTarget } from "./islesTargets";
import type { IslesCarryHands } from "./useIslesCarry";
import "./islesOrders.css";

type Point = { x: number; y: number };

/** What the hands act on, read as each gesture happens; points are page pixels. */
export type IslesOrderPorts = {
  selected: readonly string[];
  select(keys: readonly string[]): void;
  /** What the pointer is over. */
  targetAt(at: Point): IslesTarget | null;
  /** Whom choosing what is there means. */
  agentAt(at: Point): string | null;
  /** The agents in sight in the box between two points. */
  boxed(from: Point, to: Point): readonly string[];
  /** Every agent of this one's harness on its island. */
  alike(agentKey: string): readonly string[];
  carry: IslesCarryHands;
  /** What the selected agents would do at a target. */
  order(target: IslesTarget | null): Order;
  run(order: Order): void;
};

const NONE: Order = { kind: "none", reason: null };

/** `keys` with `key` added, or taken out when it was among them. */
const toggled = (keys: readonly string[], key: string) =>
  keys.includes(key) ? keys.filter((one) => one !== key) : [...keys, key];

/**
 * The hands' part of the World view's gestures (DIRECTION 2.4): a box and
 * Shift or Cmd clicks select agents, a drag on a figure carries it, and the
 * secondary button gives the order named by the pointer. A plain press is
 * not handled here: `press` says whether the hands took it, which they do
 * only while an order waits for its place (a phone's Move: the agents first,
 * then where).
 */
export function useIslesOrders(
  stage: IslesPointing | null,
  ports: IslesOrderPorts,
) {
  const latest = useRef(ports);
  latest.current = ports;
  const [box, setBox] = useState<{ from: Point; to: Point } | null>(null);
  const [hover, setHover] = useState<Point | null>(null);
  const [placing, setPlacing] = useState(false);
  const selected = ports.selected.length > 0;
  // Whoever was to be placed has gone, or was let go.
  if (placing && !selected) setPlacing(false);
  useLayer(placing, () => setPlacing(false), {
    element: () => null,
    // The press that names the place must not end the wait for it.
    stays: true,
    // Typed in a terminal or a field, Escape is theirs.
    fromFields: false,
  });

  useLayer(box !== null, () => stage?.cancel(), {
    element: () => null,
    stays: true,
  });
  useEffect(() => {
    if (!stage) return;
    const give = (at: Point) => {
      const { order, run, targetAt } = latest.current;
      run(order(targetAt(at)));
    };
    const offHands = stage.onHands((move) => {
      const { selected, select, agentAt, boxed, alike, carry } = latest.current;
      switch (move.type) {
        case "tap": {
          if (!move.add && !move.same) return;
          const key = agentAt(move.at);
          if (!key) return;
          return select(move.same ? alike(key) : toggled(selected, key));
        }
        case "order":
          // Given: its preview goes until the pointer moves on.
          setHover(null);
          return give(move.at);
        case "lift":
          return void carry.lift(move.key, move.at);
        case "carry":
          return carry.move(move.at);
        case "drop":
          return carry.drop(move.at);
        case "settle":
          return carry.cancel();
        case "box":
          return setBox({ from: move.from, to: move.to });
        case "boxDrop":
          setBox(null);
          return select([
            ...new Set([...selected, ...boxed(move.from, move.to)]),
          ]);
        case "boxCancel":
          return setBox(null);
      }
    });
    const offHover = stage.onHover(setHover);
    return () => {
      offHands();
      offHover();
      setBox(null);
      setHover(null);
    };
  }, [stage]);

  const preview =
    selected && hover && !box ? ports.order(ports.targetAt(hover)) : NONE;
  const words = preview.kind === "none" ? preview.reason : preview.label;
  return {
    /** Whether an order waits for the place it goes to. */
    placing,
    /** The next press on the map says where the selected agents go. */
    place: () => setPlacing(true),
    /** Waits no longer. */
    stay: () => setPlacing(false),
    /** Takes a plain press on `target` when an order was waiting for it. */
    press(target: IslesTarget | null): boolean {
      if (!placing) return false;
      const order = ports.order(target);
      // Open ground is no answer: still waiting.
      if (order.kind === "none" && !order.reason) return true;
      ports.run(order);
      if (order.kind !== "none") setPlacing(false);
      return true;
    },
    marks: (
      <>
        {box ? (
          <div
            className="isles-select-box"
            style={{
              left: Math.min(box.from.x, box.to.x),
              top: Math.min(box.from.y, box.to.y),
              width: Math.abs(box.to.x - box.from.x),
              height: Math.abs(box.to.y - box.from.y),
            }}
          />
        ) : null}
        {hover && words ? (
          <div
            className="isles-order-hint"
            data-refused={preview.kind === "none" || undefined}
            style={{ left: hover.x, top: hover.y }}
          >
            {words}
          </div>
        ) : null}
      </>
    ),
  };
}
