import { useContext, useMemo } from "react";
import type { WorldSourcesSnapshot } from "../../../../shared/worldSources";
import { useMediaQuery } from "../deskMediaQuery";
import {
  useWarehouseInPlace,
  type WarehouseFit,
  type WarehouseSpot,
} from "../places/warehouse/useWarehouseInPlace";
import type { TownWarehouse as Office } from "../places/warehouse/model";
import {
  TownInPlaceContext,
  useTownInPlace,
  type TownInPlaceControl,
  type TownInPlaceLabel,
  type TownInPlacePlace,
} from "./TownInPlaceLayer";
import type { TownBox } from "./townInPlaceBox";
import type { TownLayout } from "./townLayout";
import {
  paintTownWarehouseFloors,
  paintTownWarehouseUpper,
  townWarehouseBoard,
  townWarehouseDay,
  townWarehouseDayMore,
  townWarehouseDayRow,
  townWarehouseDayRows,
  townWarehouseDock,
  townWarehouseDown,
  townWarehouseFilterButton,
  townWarehouseFloorNote,
  townWarehouseFloorPager,
  townWarehouseInside,
  townWarehouseLaneHeads,
  townWarehouseStoreyBoxes,
  townWarehouseStoreysAtOnce,
  townWarehouseUp,
  townWarehouseUpperTitle,
  type TownWarehouseStoreyArt,
} from "./townWarehouseRoom";
import { townWarehouseLot } from "./townWarehouseYard";

/**
 * The warehouse inside in Town (town-warehouse-inside), opened in place
 * (TownInPlaceLayer.tsx): the shared model
 * (places/warehouse/useWarehouseInPlace.tsx) placed on Town's close-up art,
 * each spot on its box in townWarehouseRoom.ts.
 */

const PHONE = "(max-width: 640px)";

/**
 * The warehouse opening in place. Returns how a yard crate, "+N" or the sign
 * opens it (`key`: that pull request docked), or null outside Town or while
 * GitHub is off, signed out or not yet answered.
 */
export function useTownWarehouseInside({
  layout,
  snapshot,
  office,
  now,
}: {
  layout: TownLayout;
  snapshot: WorldSourcesSnapshot;
  office: Office;
  now: number;
}) {
  const controller = useContext(TownInPlaceContext);
  const phone = useMediaQuery(PHONE);
  const lot = townWarehouseLot(layout);
  const inside = useMemo(
    () => townWarehouseInside(lot, phone),
    [lot.x, lot.y, lot.w, lot.yardY, phone],
  );
  const fit = useMemo<WarehouseFit>(
    () => ({
      atOnce: townWarehouseStoreysAtOnce(inside),
      dayRows: townWarehouseDayRows(inside),
      heads: !inside.phone,
      storeys: (counts) =>
        townWarehouseStoreyBoxes(inside, counts).map((box) => ({
          room: box.room,
          lanes: box.lanes.map((lane) => ({
            bay: lane.bay,
            more: lane.more !== null,
            head: lane.head !== null,
          })),
        })),
    }),
    [inside],
  );
  const { place: shared, choose } = useWarehouseInPlace({
    driver: controller,
    snapshot,
    office,
    now,
    phone,
    fit,
  });

  const place = useMemo<TownInPlacePlace | null>(() => {
    if (!shared) return null;
    const boxes = townWarehouseStoreyBoxes(inside, shared.counts);
    const heads = townWarehouseLaneHeads(inside);
    const box = (spot: WarehouseSpot): TownBox => {
      switch (spot.at) {
        case "dock":
          return townWarehouseDock(inside, spot.level);
        case "filter":
          return townWarehouseFilterButton(inside);
        case "floors":
          return townWarehouseFloorPager(inside);
        case "up":
          return townWarehouseUp(inside);
        case "dayMore":
          return townWarehouseDayMore(inside);
        case "down":
          return townWarehouseDown(inside);
        case "board":
          return townWarehouseBoard(inside);
        case "floorNote":
          return townWarehouseFloorNote(inside);
        case "upperTitle":
          return townWarehouseUpperTitle(inside);
        case "row":
          return boxes[spot.storey]!.lanes[spot.lane]!.rows[spot.row]!;
        case "more":
          return boxes[spot.storey]!.lanes[spot.lane]!.more!;
        case "sign":
          return boxes[spot.storey]!.sign;
        case "laneHead":
          return boxes[spot.storey]!.lanes[spot.lane]!.head!;
        case "head":
          return heads[spot.bay]!.head;
        case "day":
          return townWarehouseDay(inside, spot.index);
        case "dayRow":
          return townWarehouseDayRow(inside, spot.index);
      }
    };
    const floorArt: TownWarehouseStoreyArt[] = shared.art.storeys.map(
      (storey, index) => {
        const at = boxes[index]!;
        return {
          box: at,
          stripe: storey.stripe,
          crates: storey.crates.map((crate) => ({
            box: at.lanes[crate.lane]!.rows[crate.row]!,
            look: crate.look,
          })),
        };
      },
    );
    const { dayCounts } = shared.art;
    return {
      key: "warehouse",
      name: shared.name,
      shape: inside.shape,
      layers: [
        {
          id: "floors",
          level: 1,
          box: inside.floors,
          facts: JSON.stringify(
            floorArt.map((storey) => [
              storey.box.box,
              storey.stripe,
              storey.box.lanes.map((lane) => [lane.bay, lane.rack]),
              storey.crates,
            ]),
          ),
          paint: (context) =>
            paintTownWarehouseFloors(context, inside, floorArt),
        },
        {
          id: "upper",
          level: 2,
          box: inside.upper,
          facts: JSON.stringify(dayCounts),
          paint: (context) =>
            paintTownWarehouseUpper(context, inside, dayCounts),
        },
      ],
      controls: (level) =>
        shared.controls(level).map(
          ({ spot, ...control }): TownInPlaceControl => ({
            ...control,
            box: box(spot),
          }),
        ),
      labels: (level) =>
        shared.labels(level).map(
          ({ spot, ...label }): TownInPlaceLabel => ({
            ...label,
            box: box(spot),
          }),
        ),
      steps: shared.steps,
    };
  }, [shared, inside]);

  const open = useTownInPlace(place);
  return useMemo(
    () =>
      open
        ? (key?: string) => {
            choose(key ?? null);
            open({ from: key ? "building" : "sign" });
          }
        : null,
    [open, choose],
  );
}
