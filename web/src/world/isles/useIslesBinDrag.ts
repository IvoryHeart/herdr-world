import { useEffect, useRef } from "react";
import { aimAtBinTarget } from "../bin/binDrop";
import { putInBin } from "../bin/putInBin";
import type { WorldLeafObject } from "../worldObject";

/** How far a press moves before it is a drag, in CSS pixels. */
const DRAG_FROM = 8;

/**
 * Dragging an agent's plate onto a bin bus stop's label or the bin chip
 * (both `data-bin-drop`, binDrop.ts) puts it in the bin from the World view,
 * as Town's carry does: World holds it and it waits at its island's stop.
 * `agentOf` gives a plate's (`data-label`) agent, null for any other label;
 * the press that ends a drag opens nothing.
 */
export function useIslesBinDrag(
  host: HTMLElement | null,
  agentOf: (label: string) => WorldLeafObject | null,
  onCarry: (carrying: boolean) => void,
) {
  const latest = useRef(agentOf);
  latest.current = agentOf;
  const carried = useRef(onCarry);
  carried.current = onCarry;
  useEffect(() => {
    // A plate carried (true) or set down: every stop reads meanwhile, so
    // there is somewhere to drop it.
    const setCarrying = (carrying: boolean) => carried.current(carrying);
    if (!host) return;
    let carry: {
      leaf: WorldLeafObject;
      from: { x: number; y: number };
      ghost: HTMLElement | null;
    } | null = null;
    let swallow = false;
    const end = () => {
      carry?.ghost?.remove();
      carry = null;
      setCarrying(false);
      aimAtBinTarget(null);
      document.documentElement.removeAttribute("data-bin-carry");
    };
    const down = (event: PointerEvent) => {
      swallow = false;
      if (event.button !== 0) return;
      const label = (event.target as Element | null)?.closest("[data-label]");
      const leaf = label && latest.current(label.getAttribute("data-label")!);
      if (!leaf) return;
      carry = {
        leaf,
        from: { x: event.clientX, y: event.clientY },
        ghost: null,
      };
    };
    const move = (event: PointerEvent) => {
      if (!carry) return;
      const at = { x: event.clientX, y: event.clientY };
      if (
        !carry.ghost &&
        Math.hypot(at.x - carry.from.x, at.y - carry.from.y) < DRAG_FROM
      )
        return;
      if (!carry.ghost) {
        const ghost = document.createElement("div");
        ghost.className = "isles-bin-carry";
        ghost.textContent = carry.leaf.label;
        document.body.append(ghost);
        carry.ghost = ghost;
        setCarrying(true);
      }
      carry.ghost.style.left = `${at.x}px`;
      carry.ghost.style.top = `${at.y}px`;
      const over = aimAtBinTarget(at);
      carry.ghost.toggleAttribute("data-over", over !== null);
    };
    const up = (event: PointerEvent) => {
      if (!carry) return;
      const dragged = carry.ghost !== null;
      const leaf = carry.leaf;
      const over = dragged
        ? aimAtBinTarget({ x: event.clientX, y: event.clientY })
        : null;
      end();
      if (!dragged) return;
      swallow = true;
      if (over) void putInBin(leaf, "world");
    };
    // The click that ends a drag is the drag's, not the plate's.
    const click = (event: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      event.stopPropagation();
      event.preventDefault();
    };
    host.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", end);
    host.addEventListener("click", click, true);
    return () => {
      end();
      host.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      host.removeEventListener("click", click, true);
    };
  }, [host]);
}
