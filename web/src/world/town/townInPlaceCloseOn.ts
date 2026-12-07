import type { TownCamera } from "./townCamera";
import {
  TOWN_IN_PLACE_PHONE,
  type TownInPlaceController,
} from "./TownInPlaceLayer";
import {
  type TownBox,
  type TownInPlaceLevel,
  type TownInPlaceShape,
  townInPlaceFrame,
} from "./townInPlace";
import type { TownPoint } from "./townLayout";

/**
 * The open building at `level`, in world pixels, as drawn: what the camera
 * frames (`townInPlaceFrame`) without what is not the building, the room
 * kept for boards and cards, nor only the part a level frames (one college's
 * floor and its docked card's room, #1802; a phone harbour's top). Close
 * stands at its top-right corner.
 */
export function townInPlaceBuilding(
  shape: TownInPlaceShape,
  level: TownInPlaceLevel,
  target: string | null = null,
): TownBox {
  return townInPlaceFrame(
    { ...shape, room: undefined, focus: undefined, first: undefined },
    level,
    target,
  );
}

/** Close stands this far inside the building's corner, in screen pixels. */
const TOWN_CLOSE_INSET = 4;
/** And at least this far inside Town's visible area. */
const TOWN_CLOSE_MARGIN = 12;
/** And this far clear of the location path and Town's zoom controls. */
const TOWN_CLOSE_GAP = 6;

/**
 * Where the open building's Close stands on screen (its top-left corner, in
 * the screen layer's pixels): just inside the top-right corner of the open
 * `building` (its box on screen, `TownCamera.toScreen`), so it moves with
 * the building as Town pans and zooms. A corner off the visible `area` puts
 * it on the edge nearest that corner; it never covers what it must keep
 * `clear` of (the location path, the zoom controls, a desktop's views),
 * stepping beside it on the nearest side that keeps it on the building,
 * else the nearest side. `outside` (a phone, whose building fills the
 * screen's width and whose signs reach its corner) stands it just above
 * that corner instead, off the building, wherever there is room for it.
 */
export function townInPlaceClose(
  building: TownBox,
  size: number,
  area: TownBox,
  clear: readonly TownBox[] = [],
  outside = false,
): TownPoint {
  const fit = (value: number, low: number, high: number) =>
    Math.max(low, Math.min(high, value));
  const low = {
    x: area.x0 + TOWN_CLOSE_MARGIN,
    y: area.y0 + TOWN_CLOSE_MARGIN,
  };
  const high = {
    x: Math.max(low.x, area.x1 - TOWN_CLOSE_MARGIN - size),
    y: Math.max(low.y, area.y1 - TOWN_CLOSE_MARGIN - size),
  };
  const inside = (at: TownPoint) => ({
    x: fit(at.x, low.x, high.x),
    y: fit(at.y, low.y, high.y),
  });
  const covers = (at: TownPoint, box: TownBox) =>
    at.x < box.x1 + TOWN_CLOSE_GAP - 0.5 &&
    at.x + size > box.x0 - TOWN_CLOSE_GAP + 0.5 &&
    at.y < box.y1 + TOWN_CLOSE_GAP - 0.5 &&
    at.y + size > box.y0 - TOWN_CLOSE_GAP + 0.5;
  const on = (at: TownPoint) =>
    at.x >= building.x0 &&
    at.x + size <= building.x1 &&
    at.y >= building.y0 &&
    at.y + size <= building.y1;
  const off = (at: TownPoint) =>
    !covers(at, { ...building, y0: building.y0 + TOWN_CLOSE_GAP });
  const place = (corner: TownPoint, keepOn: boolean) => {
    let at = inside(corner);
    for (const box of clear) at = beside(at, box, keepOn);
    return at;
  };
  const beside = (at: TownPoint, box: TownBox, keepOn: boolean) => {
    if (!covers(at, box)) return at;
    // Beside it, on a side that stays on screen and clear of it: the
    // nearest that keeps it on the building, else the nearest (left, right,
    // above, below: the first of equals).
    const from = at;
    const ways = [
      { x: box.x0 - TOWN_CLOSE_GAP - size, y: from.y },
      { x: box.x1 + TOWN_CLOSE_GAP, y: from.y },
      { x: from.x, y: box.y0 - TOWN_CLOSE_GAP - size },
      { x: from.x, y: box.y1 + TOWN_CLOSE_GAP },
    ]
      .map(inside)
      .filter((way) => !covers(way, box));
    const kept = keepOn ? on : off;
    const far = (way: TownPoint) =>
      Math.hypot(way.x - from.x, way.y - from.y) +
      (kept(way) || !kept(from) ? 0 : Number.MAX_SAFE_INTEGER / 2);
    return ways.length
      ? ways.reduce((best, way) => (far(way) < far(best) ? way : best))
      : at;
  };
  if (outside) {
    const above = place(
      { x: building.x1 - size, y: building.y0 - TOWN_CLOSE_GAP - size },
      false,
    );
    if (off(above)) return above;
  }
  return place(
    {
      x: building.x1 - TOWN_CLOSE_INSET - size,
      y: building.y0 + TOWN_CLOSE_INSET,
    },
    true,
  );
}

/** The Close's measures for Town's size then; null: measure again. */
let fit: {
  size: number;
  area: TownBox;
  clear: TownBox[];
  outside: boolean;
  key: string;
} | null = null;
let put = "";

/**
 * Keeps the open building's Close on the building (#1791): each drawn frame
 * it is put just inside the corner of the open building at its level
 * (`townInPlaceBuilding`) as the camera shows it (`townInPlaceClose`), with
 * the `translate` property, which the button's own hover transform leaves
 * alone. The `controller` (TownInPlaceController.placeClose) gives the open
 * place's screen layer (`chrome`, TownInPlaceChrome), a phone sheet's height
 * (`below`), the open place and the camera; a `drawn` camera is a drawn
 * frame's, none means the screen part rendered. The page's layout is read
 * only when Town's size or the sheet changed, or the screen part rendered;
 * a still frame writes nothing.
 */
export function townInPlaceCloseOn(
  controller: Pick<
    TownInPlaceController,
    "chrome" | "below" | "renderer" | "shape"
  >,
  drawn?: TownCamera,
) {
  const { chrome, below } = controller;
  const camera = drawn ?? controller.renderer.current?.camera;
  const open = controller.shape();
  const fresh = !drawn;
  if (!camera || !open) return;
  const close = chrome?.querySelector<HTMLElement>(":scope > .place-close");
  if (!chrome || !close) return;
  const building = townInPlaceBuilding(open.shape, open.level, open.part);
  // The building's outline in Town's overlay, invisible: placed by the
  // overlay's own transform, it is what tests measure the Close against.
  const stage = chrome.parentElement?.querySelector(
    ".town-world .town-in-place",
  );
  if (stage) {
    let outline = stage.querySelector<HTMLElement>(
      ":scope > .town-in-place-building",
    );
    if (!outline) {
      outline = document.createElement("div");
      outline.className = "town-in-place-building";
      outline.setAttribute("aria-hidden", "true");
      stage.append(outline);
    }
    const style = `left:${building.x0}px;top:${building.y0}px;width:${building.x1 - building.x0}px;height:${building.y1 - building.y0}px`;
    if (outline.dataset.box !== style) {
      outline.dataset.box = style;
      outline.style.cssText = style;
    }
  }
  const key = `${camera.viewport.width} ${camera.viewport.height} ${below}`;
  if (fresh || fit?.key !== key) {
    const origin = chrome.getBoundingClientRect();
    const local = (element: Element | null | undefined) => {
      const rect = element?.getBoundingClientRect();
      return rect?.width
        ? {
            x0: rect.left - origin.left,
            y0: rect.top - origin.top,
            x1: rect.right - origin.left,
            y1: rect.bottom - origin.top,
          }
        : null;
    };
    // A phone's floating controls or sheet cover the bottom of Town
    // (`below`, TownInPlaceChrome).
    fit = {
      size: close.offsetWidth,
      area: {
        x0: 0,
        y0: 0,
        x1: chrome.clientWidth,
        y1: chrome.clientHeight - below,
      },
      clear: [
        local(chrome.querySelector(".town-in-place-path")),
        local(chrome.parentElement?.querySelector(".town-zoom")),
        // A desktop's views hang from the top edge (WorldViewPicker.css).
        local(document.querySelector(".zen-dock")),
      ].filter((box): box is TownBox => box !== null),
      outside: matchMedia(TOWN_IN_PLACE_PHONE).matches,
      key,
    };
    put = "";
  }
  const from = camera.toScreen(building.x0, building.y0);
  const to = camera.toScreen(building.x1, building.y1);
  const at = townInPlaceClose(
    { x0: from.x, y0: from.y, x1: to.x, y1: to.y },
    fit.size,
    fit.area,
    fit.clear,
    fit.outside,
  );
  const next = `${Math.round(at.x)}px ${Math.round(at.y)}px`;
  if (next === put && close.dataset.onBuilding !== undefined) return;
  put = next;
  close.style.translate = next;
  close.dataset.onBuilding = "";
}
