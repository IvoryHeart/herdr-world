import { useEffect, useRef, useState } from "react";
import { useLayer } from "../../layerStack";
import type { Order } from "../spatial/move/orders";
import type { IslesHandMove } from "./islesGesture";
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
  /** The agents in sight in the box between two points. */
  boxed(from: Point, to: Point): readonly string[];
  /** Every agent of this one's harness on its island. */
  alike(agentKey: string): readonly string[];
  carry: IslesCarryHands;
  /** What the selected agents would do at a target. */
  order(target: IslesTarget | null): Order;
  run(order: Order): void;
};

type Hands = {
  onHands(listener: (move: IslesHandMove) => void): () => void;
  onHover(listener: (at: Point | null) => void): () => void;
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
export function useIslesOrders(stage: Hands | null, ports: IslesOrderPorts) {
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
  });

  useEffect(() => {
    if (!stage) return;
    const give = (at: Point) => {
      const { order, run, targetAt } = latest.current;
      run(order(targetAt(at)));
    };
    const offHands = stage.onHands((move) => {
      const { selected, select, targetAt, boxed, alike, carry } =
        latest.current;
      switch (move.type) {
        case "tap": {
          if (!move.add && !move.same) return;
          const key = targetAt(move.at)?.agent;
          if (!key) return;
          return select(move.same ? alike(key) : toggled(selected, key));
        }
        case "order":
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
    place: () => setPlacing(selected),
    /** Takes a plain press at `at` when an order was waiting for it. */
    press(at: Point): boolean {
      if (!placing) return false;
      const order = ports.order(ports.targetAt(at));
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
