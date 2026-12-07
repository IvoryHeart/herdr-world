import { useLayoutEffect, useMemo, useRef } from "react";
import { itemName, needsYouItems, openNeedsYou } from "../needsYou";
import { useStageShellControls } from "../spatial/StageMoreButton";
import type { useReviewedWork } from "../useReviewedWork";
import { useWorldNeedsYou } from "../useWorldNeedsYou";
import type { WorldAsk } from "../worldAsks";
import type { WorldObject } from "../worldObject";
import type { IslesStageHandle } from "./islesStage";

/** The tray lists this many of what waits on you; Needs you has the rest. */
const TRAY_ITEMS = 1;

const WAITS: Record<"asks" | "needs" | "done", string> = {
  asks: "asks you",
  needs: "waiting for you",
  done: "to review",
};

/**
 * A phone's World at a glance, as the prototype's phone keeps it (M1): a
 * card at the top with World's agents and islands and its four counts,
 * and a tray at the bottom with what needs you. Every figure is World's:
 * agents at work and quiet from its published status counts, Needs you
 * from its one Needs you set and the finished work to review from the
 * same list Needs you shows (needsYou.ts `needsYouItems`). Pressing either
 * opens Needs you. Shown on a phone only, and not while a place is open.
 */
export function IslesPhoneSummary({
  world,
  asks,
  work,
  islands,
  placeOpen,
  now,
  stage,
}: {
  world: WorldObject;
  asks: readonly WorldAsk[];
  work: Pick<ReturnType<typeof useReviewedWork>, "toReview">;
  islands: number;
  placeOpen: boolean;
  /** The view's clock reading, for which finished work is still to review. */
  now: number;
  /** The stage, which frames the islands between the card and the tool bar. */
  stage: IslesStageHandle | null;
}) {
  const phone = useStageShellControls() !== null;
  const published = useWorldNeedsYou();
  const { toReview } = work;
  const items = useMemo(
    () => needsYouItems(world, asks, (leaf) => toReview(leaf, now), published),
    [world, asks, toReview, published, now],
  );
  const shown = phone && !placeOpen;
  const card = useRef<HTMLElement | null>(null);
  // The islands frame in the band the card and the tool bar leave free.
  useLayoutEffect(() => {
    const top = card.current;
    const view = top?.closest<HTMLElement>(".isles-view");
    if (!stage || !top || !view) return;
    const measure = () => {
      const box = view.getBoundingClientRect();
      const bar = view
        .querySelector(".isles-controls")
        ?.getBoundingClientRect();
      const tray = view
        .querySelector(".isles-phone-tray")
        ?.getBoundingClientRect();
      const floor = bar?.top ?? tray?.top ?? box.bottom;
      stage.setFrameBand({
        top: top.getBoundingClientRect().bottom - box.top + 8,
        bottom: floor - box.top - 8,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(view);
    observer.observe(top);
    return () => {
      observer.disconnect();
      stage.setFrameBand(null);
    };
  }, [stage, shown]);
  if (!shown) return null;
  const status = world.coverage.status;
  const review = items.filter((item) => item.kind === "done").length;
  const waiting = items.filter((item) => item.kind !== "done");
  const tiles = [
    { key: "busy", label: "Busy", count: status.working },
    { key: "needs", label: "Needs you", count: published.count },
    { key: "review", label: "Review", count: review },
    { key: "quiet", label: "Quiet", count: status.idle },
  ];
  const plural = (n: number, one: string, many = `${one}s`) =>
    `${n} ${n === 1 ? one : many}`;
  return (
    <>
      <section
        ref={card}
        className="isles-phone-card"
        aria-label="World at a glance"
      >
        <header>
          <strong>Herdr World</strong>
          <span>
            {plural(world.coverage.agents, "agent")} ·{" "}
            {plural(islands, "island")}
          </span>
        </header>
        <ul>
          {tiles.map((tile) => (
            <li key={tile.key} data-tile={tile.key}>
              <b>{tile.count}</b>
              <span>{tile.label}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="isles-phone-tray" aria-label="Needs you">
        <button
          type="button"
          className="isles-phone-tray-head"
          onClick={() => openNeedsYou()}
        >
          <strong>{published.count} need you</strong>
          <span>
            {review} to review · {plural(status.working, "agent")} working
          </span>
        </button>
        {waiting.length ? (
          <ul>
            {waiting.slice(0, TRAY_ITEMS).map((item) => (
              <li key={item.key}>
                <button type="button" onClick={() => openNeedsYou(item.key)}>
                  <b data-kind={item.kind}>
                    {item.kind === "asks" ? "?" : "!"}
                  </b>
                  <span>{itemName(item)}</span>
                  <small>{WAITS[item.kind]}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </>
  );
}
