import {
  type ReactNode,
  Suspense,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useMediaQuery } from "../deskMediaQuery";
import {
  IN_PLACE_PHONE,
  InPlaceCardBody,
  InPlaceChrome,
  InPlaceSearch,
} from "../spatial/InPlaceChrome";
import {
  type IslesAnyPlace,
  type IslesCampusPlace,
  IslesInPlaceController,
  type IslesRect,
} from "./islesPlaceController";
import "./islesCampus.css";
import type { IslesStageHandle } from "./islesStage";

/**
 * The open place's DOM in the World view (task 6.1): its open level's
 * controls pinned over their objects as the camera sees them, the card
 * beside its object on a desktop (a bottom sheet on a phone, in the shared
 * chrome), a soft vignette over the rest of the world, and the location
 * path rooted at "World" (spatial/InPlaceChrome.tsx).
 */

/** The card's width (isles.css .isles-in-place-card). */
const CARD_WIDTH = 320;
/**
 * The prototype's free area (`freeArea`) on a desktop: its panel and the gap
 * beside it off the right, its bottom bar's 76 px off the foot. An open place
 * centres in what is left.
 */
const PANEL_GAP = 32;
const DOCK_HEIGHT = 76;
/** The open building's own one-row card over the bottom bar,
 * (spatial/play/PlayCard.tsx); a phone's lies over its tray. */
const OPEN_CARD = 54;

/** The World view's controller, made once and attached while the view shows. */
export function useIslesInPlaceController(stage: IslesStageHandle | null) {
  const [controller] = useState(() => new IslesInPlaceController());
  // As in Town: the attach's cleanup runs before the places' own, so they
  // fold without clearing the open place the next view opens.
  useLayoutEffect(() => controller.attach(), [controller]);
  useEffect(() => controller.settledPlaces(), [controller]);
  useEffect(() => controller.use(stage), [controller, stage]);
  const { state } = controller;
  useSyncExternalStore(state.subscribe, state.snapshot, state.snapshot);
  return controller;
}

/** A place that opens in place in the World view: kept current while shown. */
export function useIslesPlace(
  controller: IslesInPlaceController,
  place: IslesAnyPlace | null,
) {
  useLayoutEffect(() => {
    if (place) controller.define(place);
  });
  const key = place?.key ?? null;
  useLayoutEffect(() => {
    if (!key) return;
    return () => controller.forget(key);
  }, [controller, key]);
}

/**
 * Town's compact target (24 CSS pixels): a control projected smaller, a far
 * floor or a bed, grows to it about its centre so a finger can press it.
 */
const TARGET = 24;

/** A control's box: its rectangle's, at least a target wide and tall. */
function targetBox(box: NonNullable<ReturnType<typeof screenBox>>) {
  const width = Math.max(TARGET, box.width);
  const height = Math.max(TARGET, box.height);
  return {
    left: box.left - (width - box.width) / 2,
    top: box.top - (height - box.height) / 2,
    width,
    height,
  };
}

/** Pixels a metre facing the camera takes at a spot; null behind it. */
function metreAt(
  stage: IslesStageHandle,
  { x, y, z }: Pick<IslesRect, "x" | "y" | "z">,
) {
  const at = stage.project(x, y, z);
  const over = stage.project(x, y + 0.5, z);
  const pose = stage.view;
  if (!at.front || !over.front || !pose) return null;
  // Half a metre straight up, seen at the camera's angle.
  return (
    Math.hypot(over.x - at.x, over.y - at.y) /
    (0.5 * Math.max(0.2, Math.cos(pose.elevation)))
  );
}

/**
 * Zoomed out until a metre takes less than this, in pixels, a campus shows
 * its signs alone: its smaller plates would cover each other.
 */
const CAMPUS_SIGNS_ONLY = 26;

const campusFar = (stage: IslesStageHandle, { campus }: IslesCampusPlace) => {
  const { x, z } = campus.opening.base;
  return (metreAt(stage, { x, y: 0, z }) ?? Infinity) < CAMPUS_SIGNS_ONLY;
};

/** The box of a rectangle that turns to the camera, its size at its middle. */
function facingBox(stage: IslesStageHandle, rect: IslesRect) {
  const at = stage.project(rect.x, rect.y, rect.z);
  const metre = metreAt(stage, rect);
  if (!metre) return null;
  const width = rect.w * metre;
  const height = rect.h * metre;
  return { left: at.x - width / 2, top: at.y - height / 2, width, height };
}

/** A rectangle's box on the stage, in CSS pixels; null when behind the camera. */
function screenBox(stage: IslesStageHandle, rect: IslesRect) {
  if (rect.facing) return facingBox(stage, rect);
  // Its width runs across the way it faces.
  const turn = rect.turn ?? 0;
  const across = { x: Math.cos(turn), z: -Math.sin(turn) };
  const corners = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].map(([sx, sy]) =>
    stage.project(
      rect.x + (sx! * rect.w * across.x) / 2,
      rect.y + (sy! * rect.h) / 2,
      rect.z + (sx! * rect.w * across.z) / 2,
    ),
  );
  if (corners.some((corner) => !corner.front)) return null;
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return {
    left,
    top,
    width: Math.max(...xs) - left,
    height: Math.max(...ys) - top,
  };
}

/**
 * A phone's free band over the stage: under the place's path and search,
 * over the tray and a card's sheet (the camera rail stands at its side): how far up the view's centre
 * moves to the band's. As the prototype's `freeArea`, it moves the centre
 * only: its phone framings already leave room for its sheet.
 * @internal Exported for its test.
 */
export function phoneBand(view: HTMLElement) {
  const { box, top, bottom } = phoneEdges(view);
  return (box.bottom - bottom - (top - box.top)) / 2;
}

/**
 * How far below the view's top an open place's path and search reach: the
 * phone's camera rail stands below them (isles.css `--isles-place-top`).
 * @internal Exported for its test.
 */
export function phoneRailTop(view: HTMLElement) {
  const { box, top } = phoneEdges(view);
  return Math.round(top - box.top);
}

/**
 * How a phone's open place stands clear of the camera rail on the right
 * edge (IslesDock.tsx), as a desktop's clears its panel: drawn in the width
 * the rail and its gap leave (`scale`), its middle moved left to that
 * width's (`shift`, CSS pixels).
 * @internal Exported for its test.
 */
export function phoneRail(view: HTMLElement) {
  const rail = view.querySelector(".isles-controls[data-phone]");
  if (!rail) return { shift: 0, scale: 1 };
  const box = view.getBoundingClientRect();
  const free = Math.max(1, rail.getBoundingClientRect().left - 8 - box.left);
  if (free >= box.width) return { shift: 0, scale: 1 };
  // A little smaller than the free width: a phone's place framings fill the
  // whole screen, edge to edge, so the rail's side needs a margin too.
  return {
    shift: (box.width - free) / 2,
    scale: (free / box.width) * PHONE_PLACE_ROOM,
  };
}

/**
 * What an open campus is framed in: under its path, over the bottom bar (a
 * phone's tray and sheet), left of the camera rail or the open card.
 */
function campusBand(view: HTMLElement, phone: boolean, card: number) {
  const { box, top, bottom } = phoneEdges(view);
  const rail = phone && view.querySelector(".isles-controls[data-phone]");
  return {
    top: Math.round(top - box.top) + 8,
    bottom: Math.round(
      bottom - box.top - (phone ? 8 : DOCK_HEIGHT + OPEN_CARD),
    ),
    ...(rail
      ? { right: Math.round(rail.getBoundingClientRect().left - box.left) - 8 }
      : card
        ? { right: Math.round(box.width) - card - PANEL_GAP }
        : {}),
  };
}

/** How much of the width a phone's rail leaves an open place fills. */
const PHONE_PLACE_ROOM = 0.9;

function phoneEdges(view: HTMLElement) {
  const box = view.getBoundingClientRect();
  const edge = (selector: string, side: "top" | "bottom") =>
    [...view.querySelectorAll(selector)].map(
      (element) => element.getBoundingClientRect()[side],
    );
  const top = Math.max(
    box.top,
    ...edge(
      ".town-in-place-path, .town-in-place-search, .isles-in-place-label[data-dock]",
      "bottom",
    ),
  );
  const bottom = Math.min(
    box.bottom,
    ...edge(".isles-phone-tray, .town-in-place-sheet", "top"),
  );
  return { box, top, bottom };
}

export function IslesInPlaceStage({
  controller,
  stage,
}: {
  controller: IslesInPlaceController;
  stage: IslesStageHandle | null;
}) {
  const { state } = controller;
  useSyncExternalStore(state.subscribe, state.snapshot, state.snapshot);
  const phone = useMediaQuery(IN_PLACE_PHONE);
  // The controls follow the camera.
  const [, viewed] = useReducer((n: number) => n + 1, 0);
  useEffect(() => stage?.onView(viewed), [stage]);
  // So does what a campus is framed in: a search field that arrives.
  const shown = state.open?.place;
  useEffect(() => {
    const chrome = controller.chrome;
    if (!shown || !("campus" in shown) || !chrome) return;
    const watch = new MutationObserver(viewed);
    watch.observe(chrome, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, [controller, shown]);
  const panel = useRef<HTMLDivElement>(null);
  const framed = !!state.open && !phone;
  useLayoutEffect(() => {
    // A phone centres in the band its path, tray and sheets leave free, as
    // the prototype's phone `freeArea` does.
    const view = controller.stage?.closest<HTMLElement>(".isles-view");
    const card = framed ? (panel.current?.offsetWidth ?? 0) : 0;
    // A campus is framed whole in what is left free, at the one angle.
    if (state.open && view && "campus" in state.open.place) {
      if (phone)
        view.style.setProperty("--isles-place-top", `${phoneRailTop(view)}px`);
      controller.frameIn(campusBand(view, phone, card));
      stage?.shiftView(0, 0);
      return;
    }
    if (state.open && phone && view) {
      view.style.setProperty("--isles-place-top", `${phoneRailTop(view)}px`);
      const rail = phoneRail(view);
      stage?.shiftView(rail.shift, phoneBand(view), rail.scale);
      return;
    }
    view?.style.removeProperty("--isles-place-top");
    stage?.shiftView(
      card ? (card + PANEL_GAP) / 2 : 0,
      framed ? DOCK_HEIGHT / 2 : 0,
    );
  });
  useEffect(() => () => stage?.shiftView(0, 0), [stage]);
  const open = state.open;
  const place = open ? controller.place(open.place.key) : null;
  if (!open || !place || !stage) return null;
  const controls = place.controls(open.level, open.target);
  const card = open.card
    ? controls.find((control) => control.id === open.card)
    : undefined;
  const cardBox = card ? screenBox(stage, card.rect) : null;
  return (
    <div
      className="isles-in-place place-world"
      data-place={place.key}
      data-level={open.level}
      data-campus={"campus" in place || undefined}
      data-far={("campus" in place && campusFar(stage, place)) || undefined}
    >
      <div className="isles-in-place-dim" aria-hidden="true" />
      <div className="isles-in-place-controls">
        {place.labels?.(open.level, open.target).map((label) => {
          const box = label.dock ? null : screenBox(stage, label.rect);
          if (!label.dock && !box) return null;
          return (
            <div
              key={label.id}
              className="isles-in-place-label"
              data-label={label.id}
              data-look={label.look}
              data-dock={label.dock}
              style={box ?? undefined}
              onPointerDown={(event) => event.stopPropagation()}
            >
              {label.content}
              {label.search && place.search ? (
                <Suspense fallback={null}>
                  <InPlaceSearch
                    key={place.key}
                    place={place}
                    driver={controller}
                  />
                </Suspense>
              ) : null}
            </div>
          );
        })}
        {controls.map((control) => {
          if (control.pinned) return null;
          const rect = screenBox(stage, control.rect);
          if (!rect) return null;
          const box = targetBox(rect);
          return (
            <button
              key={control.id}
              type="button"
              className="town-in-place-control isles-in-place-control"
              data-control={control.id}
              data-look={control.look}
              aria-label={control.label}
              tabIndex={
                control.tab === false || control.pointerOnly ? -1 : undefined
              }
              aria-hidden={control.pointerOnly ? true : undefined}
              aria-expanded={
                control.card ? open.card === control.id : undefined
              }
              aria-pressed={control.pressed}
              style={box}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => {
                if (control.card) {
                  const opening = open.card !== control.id;
                  // A card that frames its own part too: step there first.
                  if (
                    opening &&
                    control.up &&
                    (open.level !== 2 || open.target !== control.up.target)
                  )
                    controller.stepTo(2, control.up.target);
                  controller.showCard(opening ? control.id : null);
                } else if (control.up) controller.stepTo(2, control.up.target);
                else if (control.down) controller.stepTo(1);
                else control.run?.();
              }}
            >
              {control.text ? (
                <span className="isles-in-place-tag">{control.text}</span>
              ) : null}
              {control.content as ReactNode}
            </button>
          );
        })}
      </div>
      {card?.card && cardBox && !phone ? (
        <div
          ref={panel}
          className="town-in-place-card isles-in-place-card"
          role="dialog"
          aria-label={card.card.title}
          data-dock={card.card.dock}
          // Beside its object, kept on the stage; docked at the right.
          style={
            card.card.dock
              ? undefined
              : {
                  // Its width is the place's (--isles-card-width, isles.css).
                  left: `max(8px, min(${cardBox.left + cardBox.width + 8}px, calc(100% - var(--isles-card-width, ${CARD_WIDTH}px) - 8px)))`,
                  // Its max-height is 60% of the stage (isles.css).
                  top: cardTop(cardBox.top, stage.size.height),
                  // And its foot stops above the controls' band.
                  maxHeight:
                    stage.size.height -
                    cardTop(cardBox.top, stage.size.height) -
                    ISLES_CONTROLS_BAND,
                }
          }
          onPointerDown={(event) => event.stopPropagation()}
        >
          <InPlaceCardBody
            key={card.id}
            card={card.card}
            onClose={() => controller.showCard(null)}
          />
        </div>
      ) : null}
    </div>
  );
}

/** The location path, rooted at "World". */
export function IslesInPlaceChrome({
  controller,
}: {
  controller: IslesInPlaceController;
}) {
  return <InPlaceChrome driver={controller} root="World" />;
}

/** @internal The stage's foot the view's controls hold: a card stops above it. */
export const ISLES_CONTROLS_BAND = 64;

/** A card's top beside an object whose top is `top`, on a `height` stage. */
function cardTop(top: number, height: number) {
  return Math.max(8, Math.min(top, height * 0.4 - 8));
}
