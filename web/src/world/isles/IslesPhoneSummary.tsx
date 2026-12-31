import { sharedGreeting } from "../townMasterGreeting";
import { useWorldBin } from "../bin/useWorldBin";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { itemName, needsYouItems, openNeedsYou } from "../needsYou";
import { useStageShellControls } from "../spatial/StageMoreButton";
import type { useReviewedWork } from "../useReviewedWork";
import { useWorldNeedsYou } from "../useWorldNeedsYou";
import type { WorldAsk } from "../worldAsks";
import type { WorldObject } from "../worldObject";
import { TOWN_LENS_NAMES } from "../spatial/lens";
import { ISLES_LENSES, type IslesLensId } from "./islesLens";
import type { IslesStageHandle } from "./islesStage";
import { spatialQueues } from "../spatial/next";
import "../town/townOverlay.css";
import "./islesSummary.css";

/** The tray lists this many of what waits on you; Needs you has the rest. */
const TRAY_ITEMS = 1;

/** The prototype's tray filter: everything, the questions, or finished work. */
const FILTERS = [
  { key: "all", label: "All" },
  { key: "asks", label: "Asks" },
  { key: "done", label: "Done" },
] as const;
type TrayFilter = (typeof FILTERS)[number]["key"];

const WAITS: Record<"asks" | "needs" | "done", string> = {
  asks: "asks you",
  needs: "waiting for you",
  done: "to review",
};

/**
 * World at a glance, as the prototype keeps it: a card with World's agents
 * and islands and its four counts, across a phone's top (M1) or in Town's
 * board slot at a desktop's top left (H1), and on a phone a tray at the
 * bottom with what needs you. Every count is the list its find key steps
 * through (spatial/next.ts `spatialQueues`). The tray opens Needs you; the card's
 * chevron folds its counts for this page. A desktop's card holds the
 * lenses too, Attention and Spend first (owner try 6, item 6); a phone
 * keeps them on its rail. While a place is open the card
 * gives the top to its path; a phone keeps its tray, as the prototype its sheet.
 */
export function IslesPhoneSummary({
  world,
  asks,
  work,
  islands,
  placeOpen,
  now,
  stage,
  lens,
  onLens,
}: {
  world: WorldObject;
  asks: readonly WorldAsk[];
  work: Pick<ReturnType<typeof useReviewedWork>, "toReview">;
  islands: number;
  placeOpen: boolean;
  /** The view's clock reading, for which finished work is still to review. */
  now: number;
  /** The stage, which frames the islands between the card and the tray. */
  stage: IslesStageHandle | null;
  /** The lens shown, and choosing one (L steps through them too). */
  lens?: IslesLensId;
  onLens?(lens: IslesLensId): void;
}) {
  const phone = useStageShellControls() !== null;
  // Presentation for this page only, as the camera is.
  const [folded, setFolded] = useState(false);
  const [filter, setFilter] = useState<TrayFilter>("all");
  const published = useWorldNeedsYou();
  const { toReview } = work;
  const items = useMemo(
    () => needsYouItems(world, asks, (leaf) => toReview(leaf, now), published),
    [world, asks, toReview, published, now],
  );
  // The lists the find keys step through, so a count is what its key finds.
  const bin = useWorldBin();
  const queues = useMemo(() => {
    // It reads what was reviewed and what is published itself.
    void [published, toReview, now];
    return spatialQueues(world, asks, bin);
  }, [world, asks, bin, published, toReview, now]);
  const review = queues.finished.length;
  const shown = !placeOpen;
  const card = useRef<HTMLElement | null>(null);
  const tray = useRef<HTMLElement | null>(null);
  // The phone's camera rail stands in the band between the card and the
  // tray (isles.css `--isles-card`, `--isles-tray`): the tray's own height,
  // so the rail clears it whether it lists what needs you or says nothing
  // does.
  useLayoutEffect(() => {
    const sheet = tray.current;
    const view = sheet?.closest<HTMLElement>(".isles-view");
    if (!phone || !sheet || !view) return;
    const measure = () => {
      const height = sheet.offsetHeight;
      if (height > 0) view.style.setProperty("--isles-tray", `${height}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(sheet);
    return () => {
      observer.disconnect();
      view.style.removeProperty("--isles-tray");
    };
  }, [phone]);
  // On a phone the islands frame in the band the card and the tray leave
  // free, and the rail stands below the card (an open place's path and
  // search: IslesInPlace.tsx); a desktop's card stands over the sea's
  // corner.
  useLayoutEffect(() => {
    const top = card.current;
    const view = top?.closest<HTMLElement>(".isles-view");
    if (!phone || !top || !view) return;
    const measure = () => {
      const box = view.getBoundingClientRect();
      const below = top.getBoundingClientRect().bottom - box.top;
      view.style.setProperty("--isles-card", `${Math.round(below)}px`);
      const floor =
        view.querySelector(".isles-phone-tray")?.getBoundingClientRect().top ??
        box.bottom;
      // The camera rail on the right edge: the scene frames left of it.
      const rail = view.querySelector(".isles-controls[data-phone]");
      const right = rail
        ? rail.getBoundingClientRect().left - box.left - 8
        : undefined;
      stage?.setFrameBand({
        top: below + 8,
        bottom: floor - box.top - 8,
        ...(right === undefined ? {} : { right }),
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    observer.observe(top);
    const rail = view.querySelector(".isles-controls[data-phone]");
    if (rail) observer.observe(rail);
    // The tray's height moves the band's floor.
    if (tray.current) observer.observe(tray.current);
    return () => {
      observer.disconnect();
      view.style.removeProperty("--isles-card");
      stage?.setFrameBand(null);
    };
  }, [stage, shown, phone]);
  // On a desktop the Town Master's greeting opens at this card, as the
  // prototype's from the town's almanac: World's portrait beside it is not
  // in this view's frame (IslesDock.tsx).
  useLayoutEffect(() => {
    const top = card.current;
    if (phone || !top) return;
    const greeting = sharedGreeting();
    const before = greeting.get().anchor;
    greeting.anchor(top);
    return () => {
      if (greeting.get().anchor === top)
        greeting.anchor(before?.isConnected ? before : null);
    };
  }, [phone, shown]);
  // A phone keeps its tray while a place is open, as the prototype keeps its
  // sheet; the card gives the top to the place's path.
  if (!shown && !phone) return null;
  const listed = items.filter(
    (item) =>
      filter === "all" ||
      (filter === "done" ? item.kind === "done" : item.kind === "asks"),
  );
  const tiles = [
    { key: "busy", label: "Busy", count: queues.busy.length },
    { key: "needs", label: "Needs you", count: queues.needs.length },
    { key: "review", label: "Finished", count: review },
    { key: "quiet", label: "Quiet", count: queues.quiet.length },
  ];
  const plural = (n: number, one: string, many = `${one}s`) =>
    `${n} ${n === 1 ? one : many}`;
  return (
    <>
      {shown ? (
        <section
          ref={card}
          className="isles-phone-card"
          aria-label="World at a glance"
          data-form={phone ? "phone" : "desktop"}
        >
          <header>
            <img src="/herdr-world-logo.svg" alt="" width={28} height={28} />
            <strong>Herdr World</strong>
            <span>
              {plural(world.coverage.agents, "agent")} ·{" "}
              {plural(islands, "island")}
            </span>
            <button
              type="button"
              className="isles-phone-card-fold"
              aria-expanded={!folded}
              aria-label={
                folded ? "Show World's counts" : "Hide World's counts"
              }
              onClick={() => setFolded(!folded)}
            />
          </header>
          {folded ? null : (
            <ul>
              {tiles.map((tile) => (
                <li key={tile.key} data-tile={tile.key}>
                  <b>{tile.count}</b>
                  <span>{tile.label}</span>
                </li>
              ))}
            </ul>
          )}
          {!phone && lens && onLens ? (
            <div
              className="isles-phone-card-lenses"
              role="radiogroup"
              aria-label="Lens"
            >
              {ISLES_LENSES.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={lens === id}
                  onClick={() => onLens(id)}
                >
                  {TOWN_LENS_NAMES[id]}
                </button>
              ))}
            </div>
          ) : null}
        </section>
      ) : null}
      {phone ? (
        <section ref={tray} className="isles-phone-tray" aria-label="Needs you">
          <div className="isles-phone-tray-top">
            <button
              type="button"
              className="isles-phone-tray-head"
              onClick={() => openNeedsYou()}
            >
              <strong>{queues.needs.length} need you</strong>
              <span>
                {review} to review · {plural(queues.busy.length, "agent")}{" "}
                working
              </span>
            </button>
            <div
              className="isles-phone-tray-filter"
              role="group"
              aria-label="Filter"
            >
              {FILTERS.map((one) => (
                <button
                  key={one.key}
                  type="button"
                  aria-pressed={filter === one.key}
                  onClick={() => setFilter(one.key)}
                >
                  {one.label}
                </button>
              ))}
            </div>
          </div>
          {listed.length ? (
            <ul>
              {listed.slice(0, TRAY_ITEMS).map((item) => (
                <li key={item.key}>
                  <button type="button" onClick={() => openNeedsYou(item.key)}>
                    <b data-kind={item.kind}>
                      {item.kind === "asks"
                        ? "?"
                        : item.kind === "done"
                          ? "✓"
                          : "!"}
                    </b>
                    <span>{itemName(item)}</span>
                    <small>{WAITS[item.kind]}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="isles-phone-tray-empty">
              {filter === "done" ? "Nothing to review" : "Nothing needs you"}
            </p>
          )}
        </section>
      ) : null}
    </>
  );
}
