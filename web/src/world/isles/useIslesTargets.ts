import { useMemo } from "react";
import { clock } from "../../clock";
import type { AgentDeskReads } from "../agentQuests";
import { useWorldBin } from "../bin/useWorldBin";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import {
  townObservatory,
  townObservatoryShort,
} from "../places/observatory/model";
import { townPostShort, townPostSpoken } from "../places/post/model";
import { usePostCounts } from "../places/post/usePostCounts";
import {
  townWarehouseShortSign,
  townWarehouseSignText,
} from "../places/warehouse/model";
import type { ArchipelagoLayout } from "../spatial/islands";
import type { RoomSeats } from "../spatial/roomSeats";
import { useRoomMarks } from "../spatial/useRoomMarks";
import { useUsageAnalytics } from "../usage/usageStore";
import type { WorldObject } from "../worldObject";
import { placeFigures } from "./islesActors";
import { islesStopSpot, islesStopWaiting } from "./islesBus";
import type { IslesScene } from "./islesModel";
import type { islesBeaches } from "./islesPlaces";
import {
  ISLES_BUS_DEPOT_KEY,
  islesDeliveryTargets,
  islesRiderTargets,
  islesStopTargets,
  type IslesTarget,
  islesTargets,
  islesWorkOf,
} from "./islesTargets";
import { islesRobotTargets } from "./islesRobotTargets";
import type { useIslesBus } from "./useIslesBus";
import type { useIslesDelivery } from "./useIslesDelivery";

/** No lights: the label reads only the windows. */
const NO_LIGHTS: ReadonlyMap<string, number> = new Map();

/**
 * Everything on the World view's map that can be named, reached or pressed
 * (islesTargets.ts), with what its label says: rooms and agents with their
 * work, the places with their short signs, trucks, piers, and the bin's
 * riders and stops. Their spots are the layout's.
 */
export function useIslesTargets({
  world,
  source,
  office,
  layout,
  visible,
  scene,
  deskReads,
  roomActions: rooms,
  beaches,
  delivery,
  bus,
  carrying,
  placeOpen,
}: {
  world: WorldObject;
  source: WorldObject;
  office: HerdrOfficeProjection;
  layout: ArchipelagoLayout;
  visible: ReadonlySet<string>;
  scene: IslesScene;
  deskReads: AgentDeskReads;
  roomActions?: RoomSeats;
  beaches: ReturnType<typeof islesBeaches>;
  delivery: ReturnType<typeof useIslesDelivery>;
  bus: ReturnType<typeof useIslesBus>;
  /** A plate is carried: the bin's stops stand out. */
  carrying: boolean;
  /** The place open in place (its key), or null. */
  placeOpen: string | null;
}) {
  // A working agent's bubble, as the prototype's desks show it and Town's
  // step bubbles do: its quest's current step from World's desk reads, or
  // else the task its runtime publishes for it.
  const workOf = useMemo(
    () => islesWorkOf(office, source, deskReads.quests),
    [office, source, deskReads.quests],
  );
  // An agent's bubble while it works unpinned, and its quest's pennant
  // while it sits at its desk, as Town flies it beside the seat.
  const withWork = useMemo(() => {
    const seated = new Set(
      scene.agents
        .filter((agent) => agent.place.kind === "desk")
        .map((agent) => agent.key),
    );
    return (target: IslesTarget, key: string): IslesTarget => {
      const { quest, ...work } = workOf(key);
      return {
        ...target,
        ...(target.mark ? {} : work),
        ...(quest && seated.has(key) ? { quest } : {}),
      };
    };
  }, [scene, workOf]);
  // Each room's + as Town shows it, by value: Town's actions are new each
  // render, and the targets are rebuilt only when one changes.
  const seatText = JSON.stringify(
    office.rooms.flatMap((room) =>
      rooms?.showCreateSeat(room.key)
        ? [
            [
              room.key,
              {
                enabled: rooms.canCreateSeat(room.key),
                reason: rooms.createSeatReason(room.key),
              },
            ],
          ]
        : [],
    ),
  );
  const seats = useMemo(
    () =>
      new Map<string, { enabled: boolean; reason: string | null }>(
        JSON.parse(seatText),
      ),
    [seatText],
  );
  const post = usePostCounts(world);
  // The Observatory's label carries the 5-hour window nearest its limit, as
  // Town's sign reads it (places/observatory/model.ts).
  const usage = useUsageAnalytics("run", "7d");
  const used = useMemo(
    () => townObservatoryShort(townObservatory(usage, NO_LIGHTS, clock.now())),
    [usage],
  );
  const bin = useWorldBin();
  const binned = bin.entries.length + bin.closing.length;
  // What a room's label shows of its desks (the Room labels setting).
  const roomMarks = useRoomMarks();
  const targets = useMemo(() => {
    const byKey = new Map(layout.islands.map((island) => [island.key, island]));
    const shown = scene.agents.filter((agent) => visible.has(agent.island));
    const home = layout.islands.find((island) => island.home)?.key ?? "";
    const sign = townWarehouseSignText(delivery.warehouse);
    const posted = townPostShort(post);
    // The open Warehouse stands where its yard was: its trucks and their
    // checkers are not drawn, so none is named or pressed.
    const yardOpen = placeOpen === "warehouse";
    return [
      ...islesTargets({
        layout,
        scene,
        office,
        beaches,
        figures: placeFigures(shown, byKey, beaches, scene.plots),
        shown: (island) => visible.has(island.key),
        seat: (room) => seats.get(room) ?? null,
        roomMarks,
      }).map((target) =>
        // The Warehouse's label carries its short sign (ready, failing and
        // waiting; closed, "connect GitHub") when there is room; its name always shows
        // (islesLabels.ts) and its accessible name carries the whole sign.
        target.key === "place:warehouse"
          ? {
              ...target,
              name: `${target.name}: ${sign}`,
              sign: delivery.closed
                ? "connect GitHub"
                : townWarehouseShortSign(delivery.warehouse),
            }
          : // The prototype's red POST board while something is addressed
            // to you: its counts by kind (places/post/model.ts).
            target.key === "place:observatory" && used
            ? { ...target, name: `${target.name}: ${used}`, sign: used }
            : target.key === "place:post-office" && posted
              ? {
                  ...target,
                  name: `${target.name}: ${townPostSpoken(post)}`,
                  text: "POST",
                  sign: posted,
                  look: "post" as const,
                }
              : // The prototype's Bus depot sign: who waits in the bin.
                target.key === ISLES_BUS_DEPOT_KEY && binned
                ? {
                    ...target,
                    name: `${target.name}: ${binned} in the bin`,
                    sign: `${binned} in the bin`,
                  }
                : target.kind === "agent" && target.agent
                  ? withWork(target, target.agent)
                  : target,
      ),
      ...islesDeliveryTargets(
        home,
        yardOpen ? { ...delivery.yard, trucks: [] } : delivery.yard,
        delivery.harbour,
        delivery.closed ? sign : null,
      ),
      ...islesRobotTargets(
        home,
        yardOpen ? [] : delivery.checkers,
        delivery.ticks,
      ),
      ...islesRiderTargets(
        bus.riders.map((rider) => ({
          ...rider,
          at: islesStopSpot(rider.stop, rider.slot),
        })),
      ),
      ...islesStopTargets(bus.stops, islesStopWaiting(bus.riders), carrying),
    ];
  }, [
    carrying,
    placeOpen,
    roomMarks,
    layout,
    scene,
    office,
    beaches,
    visible,
    delivery,
    bus.riders,
    bus.stops,
    withWork,
    seats,
    post,
    used,
    binned,
  ]);
  const byKey = useMemo(
    () => new Map(targets.map((target) => [target.key, target])),
    [targets],
  );
  return { targets, byKey };
}
