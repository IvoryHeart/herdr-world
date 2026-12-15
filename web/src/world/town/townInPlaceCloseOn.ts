import type { TownCamera } from "./townCamera";
import {
  TOWN_IN_PLACE_PHONE,
  type TownInPlaceController,
} from "./TownInPlaceLayer";
import { type TownBox, townInPlaceBuilding } from "./townInPlace";
import type { TownPoint } from "./townLayout";

/** Close stands at least this far inside Town's visible area. */
const TOWN_CLOSE_MARGIN = 12;
/**
 * And this far from the building's corner, the location path, Town's zoom
 * controls and a desktop's views.
 */
const TOWN_CLOSE_GAP = 6;

/**
 * Where the open building's Close stands on screen (its top-left corner, in
 * the screen layer's pixels), given the open `building`'s box on screen
 * (`TownCamera.toScreen`), so it moves with the building as Town pans and
 * zooms: just outside the building's top-right corner, so it never covers
 * the building's signs, boards or controls (#1802). Right of the wall level
 * with the roof when that is on the visible `area` and clear of what it
 * must keep `clear` of (the location path, the zoom controls, a desktop's
 * views), else just above the corner. With neither on screen (Town zoomed
 * in on the building), it waits on the visible edge nearest the corner,
 * beside the wall where it can, stepping beside whatever it would cover on
 * the nearest side that keeps it off the building, else the nearest side.
 */
export function townInPlaceClose(
  building: TownBox,
  size: number,
  area: TownBox,
  clear: readonly TownBox[] = [],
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
    at.x < building.x1 - 0.5 &&
    at.x + size > building.x0 + 0.5 &&
    at.y < building.y1 - 0.5 &&
    at.y + size > building.y0 + 0.5;
  // Beside the wall, level with the roof; else above the corner.
  const beside = { x: building.x1 + TOWN_CLOSE_GAP, y: building.y0 };
  const above = {
    x: building.x1 - size,
    y: building.y0 - TOWN_CLOSE_GAP - size,
  };
  for (const at of [beside, above]) {
    const shown = inside(at);
    if (
      shown.x === at.x &&
      shown.y === at.y &&
      !clear.some((box) => covers(at, box))
    )
      return at;
  }
  let at = inside(beside);
  for (const box of clear) {
    if (!covers(at, box)) continue;
    // Beside it, on a side that stays on screen and clear of it: the
    // nearest that keeps it off the building, else the nearest (left,
    // right, above, below: the first of equals).
    const from = at;
    const ways = [
      { x: box.x0 - TOWN_CLOSE_GAP - size, y: from.y },
      { x: box.x1 + TOWN_CLOSE_GAP, y: from.y },
      { x: from.x, y: box.y0 - TOWN_CLOSE_GAP - size },
      { x: from.x, y: box.y1 + TOWN_CLOSE_GAP },
    ]
      .map(inside)
      .filter((way) => !covers(way, box));
    const far = (way: TownPoint) =>
      Math.hypot(way.x - from.x, way.y - from.y) +
      (on(way) && !on(from) ? Number.MAX_SAFE_INTEGER / 2 : 0);
    if (ways.length)
      at = ways.reduce((best, way) => (far(way) < far(best) ? way : best));
  }
  return at;
}

/**
 * The band a phone's floating controls (Views, Needs you, search:
 * WorldViewPicker.css `--world-phone-controls-band`) take at the bottom of
 * the screen, in pixels; 0 where they are not shown. The property is a
 * `calc()` with the safe area, so the browser resolves it as a length on a
 * probe inside `within` rather than parsing its text.
 */
export function townPhoneControlsBand(within: HTMLElement): number {
  if (!document.querySelector(".world-view-picker-phone")) return 0;
  const probe = document.createElement("div");
  probe.setAttribute("aria-hidden", "true");
  probe.style.cssText =
    "position:absolute;visibility:hidden;pointer-events:none;width:0;height:var(--world-phone-controls-band, 0px)";
  within.append(probe);
  const band = probe.getBoundingClientRect().height;
  probe.remove();
  return band;
}

type CloseController = Pick<
  TownInPlaceController,
  "chrome" | "below" | "renderer" | "shape" | "reserve"
>;

/**
 * The Close's measures (its size, Town's screen part, the phone's controls
 * band and the boxes it keeps clear of), taken by a ResizeObserver after
 * the browser's own layout, never inside Town's frames; null: not yet.
 */
let fit: {
  size: number;
  width: number;
  height: number;
  band: number;
  clear: TownBox[];
} | null = null;
let put = "";
/** The placement the observer redoes once it has measured. */
let placing: CloseController | null = null;
let sizes: ResizeObserver | null = null;
let watched: readonly Element[] = [];

/**
 * Measures the Close's surroundings in the screen layer `chrome`. Called
 * from a ResizeObserver, where the page's layout is already up to date.
 */
function measure(
  controller: CloseController,
  chrome: HTMLElement,
  close: HTMLElement,
) {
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
  const size = close.offsetWidth;
  const width = chrome.clientWidth;
  const zoom = local(chrome.parentElement?.querySelector(".town-zoom"));
  // A phone's floating controls cover the bottom of Town.
  const band = townPhoneControlsBand(chrome);
  fit = {
    size,
    width,
    height: chrome.clientHeight,
    band,
    clear: [
      local(chrome.querySelector(".town-in-place-path")),
      zoom,
      // A desktop's views hang from the top edge (WorldViewPicker.css).
      local(document.querySelector(".zen-dock")),
    ].filter((box): box is TownBox => box !== null),
  };
  put = "";
  // The camera frames the building clear of the zoom controls, with room
  // for its Close, and above a phone's floating controls (#1802). On a
  // desktop the zoom controls stand on the right edge: the building is
  // framed left of them, its Close beside it. A phone has no width to
  // spare (a building's 44 px targets need its whole width: #1594), so
  // while a building is open there the zoom controls tuck away but for
  // the shell's More in the top-right corner (townInPlace.css): the building is
  // framed below it, with room for its Close above the building, or
  // beside it when the building's top is not framed (a focused floor).
  const phone = matchMedia(TOWN_IN_PLACE_PHONE).matches;
  controller.reserve(
    phone
      ? {
          top: Math.round(zoom ? zoom.y1 + TOWN_CLOSE_GAP : 0),
          right: 0,
          bottom: Math.round(band),
        }
      : {
          top: 0,
          right: Math.round(
            Math.max(zoom ? width - zoom.x0 : 0, size + TOWN_CLOSE_GAP) +
              TOWN_CLOSE_GAP,
          ),
          bottom: Math.round(band),
        },
    phone
      ? {
          top: Math.round(size + 2 * TOWN_CLOSE_GAP),
          right: Math.round(size + 2 * TOWN_CLOSE_GAP),
        }
      : null,
  );
}

/**
 * What the Close's measures depend on: the screen layer, the Close, the
 * location path, Town's zoom controls and a desktop's views. Their sizes
 * change with the window, the sheet and the path's steps.
 */
function watch(
  controller: CloseController,
  chrome: HTMLElement,
  close: HTMLElement,
) {
  const elements = [
    chrome,
    close,
    chrome.querySelector(".town-in-place-path"),
    chrome.parentElement?.querySelector(".town-zoom"),
    document.querySelector(".zen-dock"),
  ].filter((element): element is Element => !!element);
  if (
    elements.length === watched.length &&
    elements.every((element, index) => element === watched[index])
  )
    return;
  sizes?.disconnect();
  watched = elements;
  fit = null;
  if (typeof ResizeObserver !== "function") return;
  sizes = new ResizeObserver(() => {
    if (!chrome.isConnected || !close.isConnected) return;
    measure(controller, chrome, close);
    if (placing) townInPlaceCloseOn(placing);
  });
  for (const element of elements) sizes.observe(element);
}

/**
 * Keeps the open building's Close at the building (#1791, #1802): each
 * drawn frame it is put just outside the corner of the open building at its
 * level (`townInPlaceBuilding`) as the camera shows it (`townInPlaceClose`), with
 * the `translate` property, which the button's own hover transform leaves
 * alone. The `controller` (TownInPlaceController.placeClose) gives the open
 * place's screen layer (`chrome`, TownInPlaceChrome), a phone sheet's height
 * (`below`), the open place and the camera; a `drawn` camera is a drawn
 * frame's, none means the screen part rendered or was measured. It only
 * writes: the page's layout is read by a ResizeObserver when the screen
 * part, the Close, the path, the zoom controls or the views change size
 * (`watch`), never in Town's frames, where reading it would force a layout
 * (TownFrameBudget.browser.test.ts); it also tells the controller how much
 * room to keep right of the building (`reserve`). Until that first measure the Close
 * keeps its place at the screen part's top right (townInPlace.css). A still
 * frame writes nothing.
 */
export function townInPlaceCloseOn(
  controller: CloseController,
  drawn?: TownCamera,
) {
  const { chrome, below } = controller;
  const camera = drawn ?? controller.renderer.current?.camera;
  const open = controller.shape();
  if (!camera || !open) return;
  const close = chrome?.querySelector<HTMLElement>(":scope > .place-close");
  if (!chrome || !close) return;
  placing = controller;
  watch(controller, chrome, close);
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
  if (!fit) return;
  const from = camera.toScreen(building.x0, building.y0);
  const to = camera.toScreen(building.x1, building.y1);
  const at = townInPlaceClose(
    { x0: from.x, y0: from.y, x1: to.x, y1: to.y },
    fit.size,
    // A phone's sheet covers more of Town than its controls.
    { x0: 0, y0: 0, x1: fit.width, y1: fit.height - Math.max(below, fit.band) },
    fit.clear,
  );
  const next = `${Math.round(at.x)}px ${Math.round(at.y)}px`;
  if (next === put && close.dataset.onBuilding !== undefined) return;
  put = next;
  close.style.translate = next;
  close.dataset.onBuilding = "";
}
