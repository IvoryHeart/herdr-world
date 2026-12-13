import { useEffect, useMemo, useRef } from "react";
import { clock } from "../../clock";
import { binBusClock } from "../bin/binStore";
import { useBinSecondClock } from "../bin/binSecondClock";
import { useWorldBin, worldBinStore } from "../bin/useWorldBin";
import { openWorldBin } from "../bin/worldBinEvents";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type { OfficeAgent } from "../officeProjectionTypes";
import { townBusPose, townBusTimeline } from "../spatial/busDrive";
import { townRiderFirstOuting } from "../spatial/riderOuting";
import type { ArchipelagoLayout, IslandBridge } from "../spatial/islands";
import type { TownLook } from "../spatial/look";
import {
  ISLES_STOP_SHOWN,
  islesAboard,
  islesBinRiders,
  islesBusRoute,
  type IslesBusStop,
  islesNearestStop,
  islesStopSign,
  islesStopSpot,
  fromBus,
  toBus,
} from "./islesBus";
import { islesStill } from "./islesCalm";
import type { IslesBeach } from "./islesPlaces";
import type { IslesStageHandle } from "./islesStage";
import { islesDoor } from "./islesStreets";
import {
  type IslesWalk,
  type IslesWalkPoint,
  islesGroundedWalk,
  islesWalkGraph,
  islesWalkLength,
  islesBinWalkMs,
  islesWalkMs,
} from "./islesWalk";

/** Seconds a rider takes off the bus and in, with no way to Apartments' door. */
const BOARD_WALK_S = 1;

/**
 * Riders this page has shown at their stop, across mounts: one first seen
 * now walks there from its room's door, as Town's rider walks from its
 * front door (townRiderFirstOuting); one shown before stands at its stop.
 */
const shownAtStop = new Set<string>();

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
  /** Apartments stands open in place: the bus parked at its door steps aside. */
  apartmentsOpen = false,
) {
  const bin = useWorldBin();
  const route = useMemo(
    () => islesBusRoute(layout, bridges, beaches),
    [layout, bridges, beaches],
  );
  // The roads' graph, made the first time someone walks them.
  const roads = useMemo(() => {
    let made: ReturnType<typeof islesWalkGraph> | null = null;
    return () => (made ??= islesWalkGraph(layout, bridges));
  }, [layout, bridges]);
  // Back at the depot, the riders' way off the bus and in at Apartments'
  // door (owner try 6, item 7), and how long it takes.
  const alight = useMemo(() => {
    const home = layout.islands.find((island) => island.home);
    const apartments = home?.plots.find((plot) => plot.key === "apartments");
    if (!home || !apartments || !route.terminus) return null;
    const door = islesDoor(apartments);
    const path = islesGroundedWalk(layout, roads(), route.terminus, {
      x: home.x + door.x,
      z: home.z + door.z,
    });
    return path
      ? { path, seconds: islesWalkMs(islesWalkLength(path)) / 1000 }
      : null;
  }, [layout, route, roads]);
  // Each room's stop: the nearest by the roads (owner try 6, item 13),
  // found the first time someone from it is put in the bin.
  const stopOf = useMemo(() => {
    const found = new Map<string, IslesBusStop | null>();
    return (agent: { roomKey: string }) => {
      if (!found.has(agent.roomKey))
        found.set(
          agent.roomKey,
          islesNearestStop(
            layout,
            roads(),
            route.stops.values(),
            agent.roomKey,
          ),
        );
      return found.get(agent.roomKey) ?? null;
    };
  }, [layout, route, roads]);
  const riders = useMemo(
    () =>
      islesBinRiders(
        bin.entries,
        office.roster.map(({ agent }) => agent),
        stopOf,
        visible,
      ),
    [bin.entries, office, stopOf, visible],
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
      alight?.seconds ?? BOARD_WALK_S,
      tripMs,
    );
  }, [route, haltKey, seated, tripMs, alight]);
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
  // Each rider's walk to its stop, from when this page first showed it.
  const walks = useRef(new Map<string, Omit<IslesWalk, "key"> | null>());
  useEffect(() => {
    if (!stage) return;
    const now = clock.monotonic();
    const still = islesStill();
    const ids = new Set(riders.map((rider) => rider.entry.id));
    for (const id of walks.current.keys())
      if (!ids.has(id)) walks.current.delete(id);
    for (const id of shownAtStop) if (!ids.has(id)) shownAtStop.delete(id);
    const walkOf = (rider: (typeof riders)[number], to: IslesWalkPoint) => {
      const id = rider.entry.id;
      if (walks.current.has(id)) return walks.current.get(id)!;
      const first = townRiderFirstOuting(shownAtStop.has(id));
      shownAtStop.add(id);
      const island = rider.stop.island;
      const plot = island.plots.find((one) => one.key === rider.agent.roomKey);
      const door = plot && islesDoor(plot);
      const path =
        first.indoors && !still && door
          ? islesGroundedWalk(
              layout,
              roads(),
              { x: island.x + door.x, z: island.z + door.z },
              to,
            )
          : null;
      const ms = islesBinWalkMs(
        islesWalkLength(path ?? []),
        timeline?.halts.get(rider.stop.key)?.at ?? null,
        binBusClock(bin, now).elapsed,
      );
      const walk = path ? { path, begin: now, end: now + ms } : null;
      walks.current.set(id, walk);
      return walk;
    };
    // Off the bus at the depot in the order they got on.
    const order = riders
      .filter((rider) => rider.entry.riding)
      .map((rider) => ({
        id: rider.entry.id,
        on: timeline?.halts.get(rider.stop.key)?.at ?? 0,
        slot: rider.slot,
      }))
      .sort((a, b) => a.on - b.on || a.slot - b.slot)
      .map(({ id }) => id);
    stage.setBus({
      layout,
      terminus: route.terminus,
      timeline,
      elapsed: () => binBusClock(bin, clock.monotonic()).elapsed,
      running: bin.bus.elapsed_ms !== null && !bin.bus.stopped,
      parkedHidden: apartmentsOpen,
      stops: [...route.stops.values()]
        .filter((stop) => visible.has(stop.island.key))
        .map(islesStopSign),
      riders: riders
        .filter((rider) => rider.slot < ISLES_STOP_SHOWN)
        .map((rider) => {
          const at = islesStopSpot(rider.stop, rider.slot);
          const k = order.indexOf(rider.entry.id);
          return {
            key: rider.entry.id,
            at,
            color: look(rider.agent).shirt,
            boards: rider.entry.riding
              ? (timeline?.halts.get(rider.stop.key)?.at ?? null)
              : null,
            walk: walkOf(rider, at),
            alight:
              alight && timeline && k >= 0
                ? {
                    path: alight.path,
                    off: timeline.arrive.open + k * timeline.arrive.step,
                    seconds: alight.seconds,
                  }
                : null,
          };
        }),
    });
  }, [
    stage,
    layout,
    route,
    timeline,
    bin,
    riders,
    look,
    second,
    visible,
    roads,
    alight,
    apartmentsOpen,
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
  // streets'.
  const stops = useMemo(
    () =>
      [...route.stops.values()]
        .filter((stop) => visible.has(stop.island.key))
        .map((stop) => ({
          key: stop.key,
          at: islesStopSign(stop),
          ...(stop.gate ? {} : { corner: { island: stop.island.key } }),
        })),
    [route, visible],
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
