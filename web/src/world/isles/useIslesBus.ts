import { useEffect, useMemo, useRef } from "react";
import { clock } from "../../clock";
import { binBusClock } from "../bin/binStore";
import { useBinSecondClock } from "../bin/binSecondClock";
import { useWorldBin, worldBinStore } from "../bin/useWorldBin";
import { openWorldBin } from "../bin/worldBinEvents";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type { OfficeAgent } from "../officeProjectionTypes";
import { townBusPose, townBusTimeline } from "../spatial/busDrive";
import type { ArchipelagoLayout, IslandBridge } from "../spatial/islands";
import type { TownLook } from "../spatial/look";
import {
  ISLES_STOP_SHOWN,
  islesAboard,
  islesBinRiders,
  islesBusRoute,
  islesStopSign,
  islesStopSpot,
  fromBus,
  toBus,
} from "./islesBus";
import { islesCornerStops } from "./islesCornerStops";
import type { IslesBeach } from "./islesPlaces";
import type { IslesStageHandle } from "./islesStage";

/** Seconds a rider takes from the door to its seat (the timeline's walk). */
const BOARD_WALK_S = 1;

/**
 * The bin bus in the World view (task 5.3): World's bin, its riders at
 * their islands' stops, and the bus driving the shared timeline fitted into
 * the published trip, handed to the stage. Returns the riders, for the list
 * tree and their Put back cards.
 */
export function useIslesBus(
  stage: IslesStageHandle | null,
  layout: ArchipelagoLayout,
  bridges: readonly IslandBridge[],
  beaches: ReadonlyMap<string, IslesBeach>,
  office: HerdrOfficeProjection,
  look: (agent: OfficeAgent) => TownLook,
  visible: ReadonlySet<string>,
) {
  const bin = useWorldBin();
  const route = useMemo(
    () => islesBusRoute(layout, bridges, beaches),
    [layout, bridges, beaches],
  );
  // A stop at every street corner too, a sign and a drop target each
  // (islesCornerStops.ts, owner try 5, item 11).
  const corners = useMemo(
    () =>
      islesCornerStops(
        layout,
        beaches,
        (island) => visible.has(island),
        new Map(
          [...route.stops.values()].map((stop) => [
            stop.key,
            islesStopSign(stop),
          ]),
        ),
      ),
    [layout, beaches, visible, route],
  );
  const riders = useMemo(
    () =>
      islesBinRiders(
        bin.entries,
        office.roster.map(({ agent }) => agent),
        layout,
        route.stops,
        visible,
      ),
    [bin.entries, office, layout, route, visible],
  );
  // The stops this trip halts at, and its seats: kept for the whole trip,
  // so a rider put back moves no one (as Town's TownBusLayer keeps them).
  const plan = useRef<{
    trip: number | null;
    stops: Set<string>;
    seats: Set<string>;
  }>({
    trip: null,
    stops: new Set(),
    seats: new Set(),
  });
  if (plan.current.trip !== bin.bus.trip)
    plan.current = { trip: bin.bus.trip, stops: new Set(), seats: new Set() };
  for (const rider of riders)
    if (rider.entry.riding) {
      plan.current.stops.add(rider.stop.key);
      plan.current.seats.add(rider.entry.id);
    }
  const haltKey = [...plan.current.stops].sort().join("\n");
  const seated = plan.current.seats.size;
  // The trip out, or, parked, the next one for those waiting now.
  const tripMs = bin.bus.trip_ms || bin.bus.next_trip_ms;
  const timeline = useMemo(() => {
    if (!route.terminus || tripMs <= 0) return null;
    const halts = (haltKey ? haltKey.split("\n") : []).flatMap((key) => {
      const stop = route.stops.get(key);
      return stop ? [{ key, at: toBus(stop.halt) }] : [];
    });
    return townBusTimeline(
      route.graph,
      toBus(route.terminus),
      halts,
      seated,
      BOARD_WALK_S,
      tripMs,
    );
  }, [route, haltKey, seated, tripMs]);
  // Under calm the bus moves on once a second (the bin's own clock).
  const second = useBinSecondClock(bin.bus.elapsed_ms !== null);
  // Who is aboard: one riding still waits at its stop until the bus halts
  // there for it, as the stage draws it (port-62).
  const aboardKey = [
    ...islesAboard(
      riders,
      timeline?.halts ?? null,
      binBusClock(bin, second).elapsed,
    ),
  ]
    .sort()
    .join("\n");
  const shown = useMemo(() => {
    const aboard = new Set(aboardKey ? aboardKey.split("\n") : []);
    return riders.map((rider) => ({
      ...rider,
      aboard: aboard.has(rider.entry.id),
    }));
  }, [riders, aboardKey]);
  useEffect(() => {
    if (!stage) return;
    stage.setBus({
      layout,
      terminus: route.terminus,
      timeline,
      elapsed: () => binBusClock(bin, clock.monotonic()).elapsed,
      running: bin.bus.elapsed_ms !== null && !bin.bus.stopped,
      stops: [
        ...[...route.stops.values()]
          .filter((stop) => visible.has(stop.key))
          .map(islesStopSign),
        ...corners.map((corner) => corner.at),
      ],
      riders: riders
        .filter((rider) => rider.slot < ISLES_STOP_SHOWN)
        .map((rider) => ({
          key: rider.entry.id,
          at: islesStopSpot(rider.stop, rider.slot),
          color: look(rider.agent).shirt,
          boards: rider.entry.riding
            ? (timeline?.halts.get(rider.stop.key)?.at ?? null)
            : null,
        })),
    });
  }, [
    stage,
    layout,
    route,
    corners,
    timeline,
    bin,
    riders,
    look,
    second,
    visible,
  ]);
  // Where the bus is now while it is out, as the stage draws it; null at home.
  const out = useRef({ bin, route, timeline });
  out.current = { bin, route, timeline };
  const busOut = useMemo(
    () => () => {
      const now = out.current;
      const elapsed = binBusClock(now.bin, clock.monotonic()).elapsed;
      if (elapsed === null || !now.timeline || !now.route.terminus) return null;
      return fromBus(
        townBusPose(now.timeline, toBus(now.route.terminus), elapsed),
      );
    },
    [],
  );
  // Those riding it has yet to take, for the bin's tray (port-63).
  const yetKey = shown
    .filter((rider) => rider.entry.riding && !rider.aboard)
    .map((rider) => rider.entry.id)
    .join("\n");
  useEffect(() => {
    worldBinStore().setYet(yetKey ? yetKey.split("\n") : []);
  }, [yetKey]);
  useEffect(() => () => worldBinStore().setYet([]), []);
  // Every shown stop for its target: each island's by its gate, then its
  // corners'.
  const stops = useMemo(
    () => [
      ...[...route.stops.values()]
        .filter((stop) => visible.has(stop.key))
        .map((stop) => ({ key: stop.key, at: islesStopSign(stop) })),
      ...corners.map(({ key, island, at }) => ({
        key,
        at,
        corner: { island },
      })),
    ],
    [route, corners, visible],
  );
  return { route, stops, riders: shown, busOut };
}

/**
 * The bus pressed, as Town's: on a trip it stops where it is (nothing
 * closes until it goes on, from the tray or as the tray closes); either
 * way the bin's tray opens.
 */
export function islesPressBus() {
  const store = worldBinStore();
  const { bus } = store.get();
  if (bus.elapsed_ms !== null && !bus.stopped) void store.stopBus();
  openWorldBin();
}
