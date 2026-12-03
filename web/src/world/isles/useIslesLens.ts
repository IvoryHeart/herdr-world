import type { IslesHarbour } from "./islesHarbour";
import { useEffect, useMemo } from "react";
import { clock } from "../../clock";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import {
  townPlaceEconomy,
  townUsageStore,
  useTownCurrentUsage,
} from "../places/usage";
import type { ArchipelagoLayout } from "../spatial/islands";
import {
  lensView,
  type LensRoom,
  type TownLensView,
  townSpendUnit,
} from "../spatial/lens";
import {
  type IslesLensColors,
  type IslesLensId,
  islesLensDrawing,
} from "./islesLens";
import type { IslesStageHandle } from "./islesStage";

/** How often Spend reads today's usage again while it is on (as Town). */
const USAGE_REFRESH_MS = 60_000;

/** A lens token's colour, read from the view's element. */
function token(element: Element, color: string) {
  const name = /var\((--[^),]+)/.exec(color)?.[1];
  return name
    ? getComputedStyle(element).getPropertyValue(name).trim() || "#888888"
    : color;
}

/**
 * The World view's lens (islesLens.ts): Spend's room marks from today's
 * usage, the same marks Town's and Board's Spend lens shows
 * (spatial/lens.ts), and the drawing the stage shows. Returns the marks,
 * for the legend and the houses' labels, or null under Attention.
 */
export function useIslesLens(
  lens: IslesLensId,
  stage: IslesStageHandle | null,
  {
    office,
    layout,
    visible,
    element,
    quay,
  }: {
    office: HerdrOfficeProjection;
    layout: ArchipelagoLayout;
    visible: ReadonlySet<string>;
    /** The harbour's quay while it stands, lit under Pull requests. */
    quay: IslesHarbour | null;
    /** An element inside the view, where the lens tokens are set. */
    element: () => Element | null;
  },
): TownLensView | null {
  const store = townUsageStore();
  const usage = useTownCurrentUsage(store);
  useEffect(() => {
    if (lens !== "spend") return;
    store.request();
    const timer = clock.setInterval(() => store.request(), USAGE_REFRESH_MS);
    return () => clock.clearInterval(timer);
  }, [lens, store]);
  const rooms = useMemo(
    (): LensRoom[] =>
      office.roomRoster.map((room) => ({
        key: room.key,
        workspaceRef: room.workspaceRef,
        hostLabel: room.hostLabel,
        desks: [],
        agents: [],
      })),
    [office.roomRoster],
  );
  const spend = useMemo(() => {
    if (lens !== "spend") return null;
    const economy = (room: LensRoom) =>
      townPlaceEconomy(usage, { kind: "room", target: room.workspaceRef });
    const view = lensView(
      "spend",
      { rooms },
      {
        now: 0,
        activityAt: () => undefined,
        economy: (place) => townPlaceEconomy(usage, place),
        work: () => undefined,
        quest: () => undefined,
      },
    );
    if (!view) return null;
    const economies = new Map(rooms.map((room) => [room.key, economy(room)]));
    const by = townSpendUnit(economies);
    const amounts = new Map<string, number>();
    for (const [key, value] of economies)
      if (value.status === "ready")
        amounts.set(key, by === "cost" ? (value.costUsd ?? 0) : value.tokens);
    return { view, amounts };
  }, [lens, rooms, usage]);
  const drawing = useMemo(
    () =>
      islesLensDrawing(
        lens,
        layout,
        (island) => visible.has(island),
        spend?.view.rooms,
        spend?.amounts,
        quay,
      ),
    [lens, layout, visible, spend, quay],
  );
  useEffect(() => {
    const at = element();
    if (!stage || !at) return;
    const colors: IslesLensColors = {
      swatches: (spend?.view.swatches ?? []).map((swatch) =>
        token(at, swatch.color),
      ),
      noData: token(at, "var(--town-lens-draft)"),
      beacon: token(at, "var(--town-lens-wait)"),
    };
    stage.setLens(drawing, colors);
    // The element only names where to read tokens: not a reason to redraw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, drawing, spend]);
  return spend?.view ?? null;
}
