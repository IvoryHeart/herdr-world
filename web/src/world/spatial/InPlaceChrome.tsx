import {
  type CSSProperties,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { anyInputYet, closeTopLayer, useLayer } from "../../layerStack";
import { lazyWithReload } from "../../lazyWithReload";
import { useMediaQuery } from "../deskMediaQuery";
import { PlaceClose } from "../PlaceClose";
import {
  type InPlaceCard as Card,
  type InPlaceDriver,
  townInPlacePath,
} from "./inPlace";
import { TownInPlaceScroll } from "./InPlaceScroll";
import { useStageSheet } from "./StageMoreButton";
import "./inPlaceChrome.css";

/**
 * A place's search field, loaded when a place first has one; a view that
 * shows it in the place itself (`search.inPlace`) renders this one too.
 */
export const InPlaceSearch = lazyWithReload("in-place-search", () =>
  import("./InPlaceSearch").then((module) => ({
    default: module.InPlaceSearch,
  })),
);

/** A phone's screen: cards open as a bottom sheet. */
export const IN_PLACE_PHONE = "(max-width: 640px)";

/**
 * A control's card: its title, ×, and its body, which scrolls under the
 * head (InPlaceScroll.tsx). Render it keyed by the card, so a card opened
 * from another card (a run from the observatory's Table) is a new one.
 */
export function InPlaceCardBody({
  card,
  onClose,
}: {
  card: Card;
  onClose(): void;
}) {
  // A card opened from another card replaces the button that opened it:
  // focus comes to this card instead of the page.
  const close = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body)
      close.current?.focus({ preventScroll: true });
  }, []);
  return (
    <>
      <div className="town-in-place-card-head">
        {card.icon ? (
          <span
            className="town-in-place-card-icon"
            style={{ "--tone": card.tone } as CSSProperties}
            aria-hidden="true"
          >
            {card.icon}
          </span>
        ) : null}
        <div className="town-in-place-card-titles">
          <h3>{card.title}</h3>
          {card.sub ? <small>{card.sub}</small> : null}
        </div>
        <button
          ref={close}
          type="button"
          className="town-in-place-card-close"
          aria-label={`Close ${card.title}`}
          onClick={onClose}
        >
          ×
        </button>
      </div>
      <TownInPlaceScroll label={card.title} className="town-in-place-card-body">
        {card.body}
      </TownInPlaceScroll>
    </>
  );
}

/**
 * The open place's screen part, the same in every spatial view: the
 * location path (Back, `root` › place › steps and the place's slot), Close
 * (PlaceClose) on the building's top right where the view places it
 * (`InPlaceDriver.placeClose`) and, on a phone, the card as a bottom sheet with the place framed above
 * it. Back, Escape and the path step out one level at a time (layerStack.ts):
 * the card, then the second level, then the place; Close leaves the place at
 * once. An open place stays open until the user closes it (#1665): a press
 * outside closes only the card, never a level, so the user can pan and zoom
 * around it. Each level starts at its first control, so Tab and Enter work
 * at once.
 */
export function InPlaceChrome({
  driver,
  root,
}: {
  driver: InPlaceDriver;
  /** The path's first step: the view ("Town", "World"). */
  root: string;
}) {
  const { state } = driver;
  useSyncExternalStore(state.subscribe, state.snapshot, state.snapshot);
  const phone = useMediaQuery(IN_PLACE_PHONE);
  const open = state.open;
  const place = open ? driver.place(open.place.key) : null;
  const ref = useRef<HTMLDivElement | null>(null);
  const sheet = useRef<HTMLDivElement | null>(null);
  const element = () => driver.stage;
  const inside = () => (driver.inside ? driver.inside() : driver.stage);
  const anchors = () => [ref.current];
  const stays = true;
  // Where the map's windows stay beside an open building, Escape typed in
  // one of theirs is theirs.
  const fromFields = driver.inside ? "own" : true;
  useLayer(!!open, () => driver.stepTo(0), {
    element: inside,
    anchors,
    stays,
    fromFields,
  });
  useLayer(open?.level === 2, () => driver.stepTo(1), {
    element: inside,
    anchors,
    stays,
    fromFields,
  });
  useLayer(!!open?.card, () => driver.showCard(null), { element, anchors });
  useLayoutEffect(() => {
    driver.chrome = ref.current;
    // From the sheet's top to the stage's foot: the sheet stands above the
    // phone's dock, which covers the rest.
    const covering = sheet.current;
    driver.cover(
      covering
        ? (covering.offsetParent?.clientHeight ?? 0) - covering.offsetTop
        : 0,
    );
    driver.placeClose?.();
  });
  useStageSheet(phone && !!open?.card);
  const level = open ? `${open.place.key}:${open.level}` : "";
  const hall = place?.hall;
  // A level focuses its first control, so Tab goes on from there; a hall
  // focuses its own first field. Opened by a link before any input, focus
  // stays, so no control wears the keyboard's ring with its card closed.
  useEffect(() => {
    if (!level || hall || !anyInputYet()) return;
    driver.stage
      ?.querySelector<HTMLElement>(
        '.town-in-place-control:not([tabindex="-1"])',
      )
      ?.focus({ preventScroll: true });
    // `hall` is read when the level changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driver, level]);
  if (!open || !place) return null;
  // Every building's one Close, at the top right of its expanded view: the
  // building's own, or a hall's.
  const close = (
    <PlaceClose name={place.name} onClose={() => driver.stepTo(0)} />
  );
  if (hall)
    return (
      <div ref={ref} className="town-in-place-chrome" data-hall="">
        <section
          className="town-in-place-hall"
          role="dialog"
          aria-label={place.name}
          onPointerDown={(event) => event.stopPropagation()}
        >
          {hall}
          {close}
        </section>
      </div>
    );
  const path = townInPlacePath(
    place.name,
    place.steps(open.level, open.target),
    root,
  );
  const card =
    phone && open.card
      ? place
          .controls(open.level, open.target)
          .find((control) => control.id === open.card)?.card
      : undefined;
  return (
    <div ref={ref} className="town-in-place-chrome">
      <nav className="town-in-place-path" aria-label="Location">
        <button
          type="button"
          className="town-in-place-back"
          data-layer-back
          aria-label="Back"
          onClick={() => closeTopLayer()}
        >
          ‹
        </button>
        <ol>
          {path.map((step, index) =>
            index === path.length - 1 ? (
              <li key={index}>
                <span aria-current="location">{step.label}</span>
              </li>
            ) : (
              <li key={index}>
                <button
                  type="button"
                  onClick={() => driver.stepTo(step.level, step.target)}
                >
                  {step.label}
                </button>
              </li>
            ),
          )}
        </ol>
        {place.slot ? (
          <div className="town-in-place-slot">{place.slot}</div>
        ) : null}
      </nav>
      {place.search && !place.search.inPlace ? (
        <Suspense fallback={null}>
          <InPlaceSearch key={open.place.key} place={place} driver={driver} />
        </Suspense>
      ) : null}
      {close}
      {card ? (
        <div
          ref={sheet}
          className="town-in-place-sheet"
          role="dialog"
          aria-label={card.title}
        >
          <InPlaceCardBody
            key={open.card}
            card={card}
            onClose={() => driver.showCard(null)}
          />
        </div>
      ) : null}
    </div>
  );
}
