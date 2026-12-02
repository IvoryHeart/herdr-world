import { useLayoutEffect, useRef, type RefObject } from "react";
import { type Box, observeVisibleArea, visibleArea } from "../visibleArea";

const BOARD_EDGE_GAP = 8;
/**
 * The height a squeezed board keeps before it gives up its gap to the
 * visible bottom: its title and a few rows. It never grows past that bottom.
 */
const BOARD_MIN_ROOM = 96;

/**
 * Where the board fits, given where its CSS hangs it (`hung`, its box with no
 * shift) and the visible `area`: a shift right or down only when a cover
 * (the navigator, a revealed top bar) or a safe-area inset hides its left or
 * top edge, and the height left for it down to the area's bottom, less a
 * gap while that leaves it its least room. The room never passes the area's
 * bottom, so a short window (a landscape phone) gets a shorter, scrolling
 * board rather than a clipped one. It never moves up or left of where it
 * hangs, so the status chip and the recap line above it stay uncovered.
 * @internal Test seam.
 */
export function fitBoard(
  hung: Box,
  area: Box,
  gap = BOARD_EDGE_GAP,
): { x: number; y: number; room: number } {
  const x = Math.max(0, area.left + gap - hung.left);
  const y = Math.max(0, area.top + gap - hung.top);
  const below = area.bottom - (hung.top + y);
  return {
    x,
    y,
    room: Math.max(0, Math.min(BOARD_MIN_ROOM, below), below - gap),
  };
}

/** The viewport's safe-area insets, which the board's CSS reads as `scroll-margin`. */
function safeArea(board: HTMLElement): Box {
  const style = getComputedStyle(board);
  const inset = (value: string) => parseFloat(value) || 0;
  return {
    left: inset(style.scrollMarginLeft),
    top: inset(style.scrollMarginTop),
    right: window.innerWidth - inset(style.scrollMarginRight),
    bottom: window.innerHeight - inset(style.scrollMarginBottom),
  };
}

/** The board's border-box height with every row shown, scrolled or not. */
function naturalHeight(board: HTMLElement) {
  const last = board.lastElementChild;
  if (!(last instanceof HTMLElement)) return 0;
  const style = getComputedStyle(board);
  return (
    last.offsetTop +
    last.offsetHeight +
    parseFloat(style.paddingBottom) +
    parseFloat(style.borderTopWidth) +
    parseFloat(style.borderBottomWidth)
  );
}

/**
 * Keeps the open Town board inside the visible Town area (#1602): the
 * window less its safe-area insets, the Town's clipping stage, and shell
 * chrome over its edges (visibleArea.ts, as place cards use). A board taller
 * than the room below it scrolls inside its border (`--town-board-room`,
 * `data-scroll`); one whose left or top a cover hides moves clear of it with
 * `translate`.
 * It follows layout, viewport and shell reveal events while it shows.
 */
export function useBoardInView(
  boardRef: RefObject<HTMLElement | null>,
  open: boolean,
) {
  const shift = useRef({ x: 0, y: 0 });
  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!open || !board) return;
    const place = () => {
      if (!board.isConnected) return;
      const rect = board.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const hung: Box = {
        left: rect.left - shift.current.x,
        right: rect.right - shift.current.x,
        top: rect.top - shift.current.y,
        bottom: rect.bottom - shift.current.y,
      };
      const seen = visibleArea(board);
      const safe = safeArea(board);
      const area: Box = {
        left: Math.max(seen.left, safe.left),
        top: Math.max(seen.top, safe.top),
        right: Math.min(seen.right, safe.right),
        bottom: Math.min(seen.bottom, safe.bottom),
      };
      const fit = fitBoard(hung, area);
      const room = `${fit.room}px`;
      if (board.style.getPropertyValue("--town-board-room") !== room)
        board.style.setProperty("--town-board-room", room);
      // Only a board taller than its room scrolls: one that fits keeps a
      // fuel gauge's details free to hang below its border. The rows'
      // height leaves out those details, so a hover never flips it.
      const scroll = String(naturalHeight(board) > fit.room + 0.5);
      if (board.dataset.scroll !== scroll) board.dataset.scroll = scroll;
      if (
        Math.abs(fit.x - shift.current.x) < 0.5 &&
        Math.abs(fit.y - shift.current.y) < 0.5
      )
        return;
      shift.current = { x: fit.x, y: fit.y };
      board.style.translate = fit.x || fit.y ? `${fit.x}px ${fit.y}px` : "";
    };
    // A DOM without layout observers (a unit test's) places it once.
    if (
      typeof MutationObserver !== "function" ||
      typeof ResizeObserver !== "function"
    ) {
      place();
      return;
    }
    return observeVisibleArea(board, place);
  }, [boardRef, open]);
}
