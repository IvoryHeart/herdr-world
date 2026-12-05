import { useLayoutEffect, useRef, useState } from "react";
import { observeVisibleArea } from "../visibleArea";

/**
 * How far the bar's controls move down to clear Zen's floating dock: from
 * the bar's top to the dock's bottom when the dock spans a control's width,
 * else nothing. Only across, so moving down never changes the answer.
 */
function clearOfDock(bar: HTMLElement) {
  const dock = document.querySelector(".zen-dock");
  if (!dock) return 0;
  const over = dock.getBoundingClientRect();
  const box = bar.getBoundingClientRect();
  if (
    over.width <= 0 ||
    over.height <= 0 ||
    over.bottom <= box.top ||
    over.top >= box.bottom
  )
    return 0;
  const covered = [...bar.children].some((child) => {
    if (child.classList.contains("code-view-bar-spacer")) return false;
    const rect = child.getBoundingClientRect();
    return rect.width > 0 && rect.left < over.right && over.left < rect.right;
  });
  return covered ? Math.ceil(over.bottom - box.top) : 0;
}

/**
 * The bar's ref and how far its controls move down to clear Zen's dock,
 * following layout and the dock as Town and Desk do (`visibleArea`).
 */
export function useBarClearOfDock() {
  const barRef = useRef<HTMLElement>(null);
  const [clear, setClear] = useState(0);
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (bar) return observeVisibleArea(bar, () => setClear(clearOfDock(bar)));
  }, []);
  // Its controls change with what the view shows.
  useLayoutEffect(() => {
    if (barRef.current) setClear(clearOfDock(barRef.current));
  });
  return [barRef, clear] as const;
}
