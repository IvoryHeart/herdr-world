import {
  type CSSProperties,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { TownWarehouse } from "../places/warehouse/model";
import { IntegrationsWindow } from "../places/IntegrationsWindow";
import {
  Plate,
  SHIPYARD_ARRIVE_MS,
  SHIPYARD_KEY as KEY,
  useShipyardInPlace,
  type ShipyardSpot,
} from "../places/shipyard/useShipyardInPlace";
import {
  shipyardShipTag,
  type ShipyardShip,
  type ShipyardView,
} from "../shipyard/shipyardModel";
import type { ShipyardCatalog } from "../../../../shared/shipyard";
import type { TownHarbourLot } from "./townHarbour";
import {
  TOWN_IN_PLACE_DENSITY as D,
  townInPlaceUpper,
  type TownBox,
} from "./townInPlaceBox";
import {
  TOWN_IN_PLACE_PHONE,
  TownInPlaceContext,
  useTownInPlace,
  type TownInPlaceControl,
  type TownInPlaceLabel,
  type TownInPlaceLayer,
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import { useMediaQuery } from "../deskMediaQuery";
import type { TownShipyardLane } from "./TownShipyard";
import {
  paintTownHarbourHut,
  paintTownPier,
  paintTownPierShip,
  TOWN_PIER_LAMPS,
  TOWN_PIER_PLANKS,
  TOWN_PIER_SHIP,
  TOWN_PIER_SHIPS,
  townPierArt,
  townPierBerth,
  townPierHits,
  townPierLabels,
  townPierStations,
  townShipyardHarbour,
} from "./townShipyardPierArt";
import { TownPlacesContext } from "./useTownPlace";

/**
 * The harbour opened in place in Town (#1594, change town-shipyard-pier):
 * the shared model (places/shipyard/useShipyardInPlace.tsx) placed on
 * Town's close-up art, each spot on its box in townShipyardPierArt.ts; a
 * walked pier grows upward over the sea, and each ship is painted at its
 * berth, launching from the slipway when it is new.
 */

/** One ship in close-up, painted once per look. */
function PierShip({
  ship,
  colour,
  arriving,
  latest,
  from,
}: {
  ship: ShipyardShip;
  colour: string;
  arriving: boolean;
  latest: boolean;
  /** The slipway's offset from its berth, where a launched ship starts. */
  from: { x: number; y: number };
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const flying = ship.running.some((instance) => instance.state === "fresh");
  const kind = ship.release.channel === "stable" ? "stable" : "prerelease";
  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    canvas.width = TOWN_PIER_SHIP.w * D;
    canvas.height = TOWN_PIER_SHIP.h * D;
    context.setTransform(D, 0, 0, D, 0, 0);
    paintTownPierShip(
      townPierArt(context, { x: 0, y: 0 }),
      kind,
      colour,
      flying,
    );
  }, [kind, colour, flying]);
  return (
    <span
      className="town-pier-ship"
      data-arriving={arriving || undefined}
      data-new={latest || undefined}
      data-running={flying || undefined}
      style={
        {
          "--from-x": `${from.x}px`,
          "--from-y": `${from.y}px`,
        } as CSSProperties
      }
    >
      <canvas ref={ref} aria-hidden="true" />
      <Plate at="below">{shipyardShipTag(ship)}</Plate>
    </span>
  );
}

/**
 * The harbour as a place that opens in place. Returns how Town's harbour
 * opens it (`open`: at the harbour; `walk`: on a repository's pier, with a
 * station's card), whether a pier is walked (Town's own harbour then steps
 * aside) and Town's Integrations window while the hut opens it.
 */
export function useTownShipyardPier({
  lot,
  drawn,
  rest,
  chosen,
  catalog,
  now,
  warehouse,
}: {
  /** The harbour placed for its drawn lanes (townHarbourPlaced). */
  lot: TownHarbourLot;
  /** The lanes drawn, in order. */
  drawn: readonly TownShipyardLane[];
  /** The lanes past the last drawn one, listed on the "+N" lane. */
  rest: readonly TownShipyardLane[];
  /** The chosen repository's pipeline, for the hut. */
  chosen: ShipyardView;
  /** The open projects, for the hut: those without a repository. */
  catalog: ShipyardCatalog | null;
  now: number;
  /** The Warehouse, for a walked pier's crates. */
  warehouse: TownWarehouse;
}) {
  const controller = useContext(TownInPlaceContext);
  const places = useContext(TownPlacesContext);
  const [connecting, setConnecting] = useState(false);
  const walk = [
    ...drawn.map((lane) => [lane.repo]),
    ...(rest.length ? [rest.map((lane) => lane.repo)] : []),
  ];
  // A phone frames the harbour without its boards' room and gives every
  // control a 44 px cell (townShipyardHarbour, townPierHits).
  const phone = useMediaQuery(TOWN_IN_PLACE_PHONE);
  const geometryKey = JSON.stringify([lot, walk, phone]);
  const harbour = useMemo(
    () => townShipyardHarbour(lot, walk, phone),
    // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by value
    [geometryKey],
  );
  // Where a ship launches from: the slipway, from its berth.
  const upperRef = useRef<TownBox | null>(null);
  const shared = useShipyardInPlace({
    driver: controller,
    drawn,
    rest,
    chosen,
    catalog,
    now,
    warehouse,
    hold: {
      ships: TOWN_PIER_SHIPS,
      planks: TOWN_PIER_PLANKS,
      lamps: TOWN_PIER_LAMPS,
    },
    connect: () => setConnecting(true),
    openWarehouse: () => places?.open("warehouse"),
    ship: (ship, { index, colour, arriving, latest }) => {
      const upper = upperRef.current;
      const berth = upper ? townPierBerth(upper, index) : null;
      const slipway = upper ? townPierStations(upper, phone).slipway : null;
      return (
        <PierShip
          ship={ship}
          colour={colour}
          arriving={arriving}
          latest={latest}
          from={
            berth && slipway
              ? { x: slipway.x0 - berth.x0, y: slipway.y1 - berth.y1 }
              : { x: 0, y: 0 }
          }
        />
      );
    },
  });
  const { level, grown, art: picture } = shared;
  const upper = townInPlaceUpper(harbour.shape, grown);
  upperRef.current = upper;
  const pictureFacts = picture ? JSON.stringify(picture) : "";
  const { hut } = harbour;
  const layers = useMemo<TownInPlaceLayer[]>(() => {
    const list: TownInPlaceLayer[] = [
      {
        id: "hut",
        level: 1,
        box: hut,
        facts: "hut",
        paint: (context) => paintTownHarbourHut(context, hut),
      },
    ];
    if (upper && picture)
      list.push({
        id: "pier",
        level: 2,
        box: upper,
        facts: pictureFacts,
        paint: (context) => paintTownPier(context, upper, picture),
      });
    return list;
    // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by facts
  }, [
    hut.x0,
    hut.y0,
    upper?.x0,
    upper?.y0,
    upper?.x1,
    upper?.y1,
    pictureFacts,
  ]);

  // Each spot's box on Town's art, and a phone's 44 px cell for it.
  const at = upper ? townPierStations(upper, phone) : null;
  const points = upper ? townPierLabels(upper) : null;
  const hits = phone && upper ? townPierHits(upper) : null;
  const place = (
    spot: ShipyardSpot,
  ): { box: TownBox; hit?: TownBox } | null => {
    switch (spot.at) {
      case "lane":
        return { box: harbour.boards[spot.index]! };
      case "more": {
        const box = harbour.boards[drawn.length];
        return box ? { box } : null;
      }
      case "hut":
        return { box: hut, hit: harbour.hutHit };
      case "another":
        return { box: harbour.another };
      case "intro":
        return { box: harbour.intro };
      case "lamp":
        return at ? { box: at.lamp } : null;
      case "station": {
        if (!at) return null;
        const box =
          spot.name === "mast"
            ? { ...at.mast, x0: at.mast.x0 - 4, y1: at.worlds.y0 }
            : at[spot.name];
        return { box, hit: hits?.[spot.name] };
      }
      case "ship":
        return upper
          ? {
              box: townPierBerth(upper, spot.index),
              hit: hits?.ship(spot.index),
            }
          : null;
      case "note":
        return points ? { box: points[spot.name] } : null;
    }
  };
  const townPlace: TownInPlacePlace = {
    key: KEY,
    name: shared.place.name,
    shape: harbour.shape,
    layers,
    controls: (level) =>
      shared.place.controls(level).flatMap(({ spot, ...control }) => {
        const where = place(spot);
        return where
          ? [
              {
                ...control,
                box: where.box,
                ...(where.hit ? { hit: where.hit } : {}),
              } as TownInPlaceControl,
            ]
          : [];
      }),
    labels: (level) =>
      shared.place.labels(level).flatMap(({ spot, ...label }) => {
        const where = place(spot);
        return where ? [{ ...label, box: where.box } as TownInPlaceLabel] : [];
      }),
    steps: shared.place.steps,
  };
  const enter = useTownInPlace(townPlace);
  /**
   * Whether the walked pier covers `box` (world pixels): its sea is Town's
   * own, so what it grows over steps aside while it is walked.
   */
  const covers = (box: TownBox) =>
    level === 2 &&
    !!upper &&
    box.x0 < upper.x1 &&
    box.x1 > upper.x0 &&
    box.y0 < upper.y1 &&
    box.y1 > upper.y0;
  return {
    open: enter ? () => enter({ from: "sign" }) : null,
    walk: enter
      ? (repo: string, card: string | null = null) =>
          enter({ from: "building", level: 2, target: repo, card })
      : null,
    walking: level === 2,
    covers,
    /** Whether the walked pier covers drawn lane `index` ("+N" included). */
    coversLane: (index: number) => {
      const box = harbour.lanes[index];
      return !!box && covers(box);
    },
    window: connecting ? (
      <IntegrationsWindow onClose={() => setConnecting(false)} />
    ) : null,
  };
}

/** @internal The ship's launch from the slipway, for tests. */
export const TOWN_PIER_ARRIVE_MS = SHIPYARD_ARRIVE_MS;
