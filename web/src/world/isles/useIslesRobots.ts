import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { clock } from "../../clock";
import type { TownWarehouse } from "../places/warehouse/model";
import { syntheticScene } from "../scale/scaleScene";
import type { ArchipelagoLayout, IslandBridge } from "../spatial/islands";
import {
  type Checker,
  type Machine,
  machineAlert,
  type MachinePose,
  MachineTrips,
  machineWords,
  pullRequestChecker,
} from "../spatial/machines";
import { islesStill } from "./islesCalm";
import type { IslesScene } from "./islesModel";
import {
  type IslesRobot,
  ISLES_ROBOT_LOOK,
  islesRobotStand,
} from "./islesRobots";
import {
  type IslesRobotsPreview,
  playIslesRobotsPreview,
} from "./islesRobotsPreview";
import { islesFootprint } from "./islesStreets";
import {
  type IslesWalkPoint,
  islesGroundedWalk,
  islesWalkGraph,
  islesWalkLength,
  islesWalkMs,
} from "./islesWalk";
import type { IslesTruck, IslesYard } from "./islesYard";

/*
 * The World view's robots (World 3D game UX, package 5a): a checker beside
 * each truck in the yard whose pull request has checks, and a robot for each
 * declared tick. World publishes no tick yet, so ticks are the preview
 * scene's alone (islesRobotsPreview.ts).
 */

/** A failed run's robot stops this far along its way, in metres: out on the street. */
const STOPS_AT = 2.6;
/** A tick's robot waits beside its room's door: this far aside and out. */
const HOME_BESIDE = { x: 0.62, z: 0.3 };
/** Its handler's cup stands on the step before the door. */
const STEP_OUT = 0.3;

/** One of each while there is no tick, so an equal update draws nothing again. */
const NO_MACHINES: readonly Machine[] = [];
const NO_WAYS: ReadonlyMap<string, ReturnType<typeof islesTickWay>> = new Map();

/** A checker with the truck it stands beside. */
export type IslesChecker = Checker & { key: string; truck: IslesTruck };

/** A tick with where its robot rests: at home, or where a failed run stopped it. */
export type IslesTick = {
  key: string;
  machine: Machine;
  island: string;
  at: { x: number; y: number; z: number };
  /** It is out on a trip: nothing stands at `at` to press. */
  out: boolean;
  /** Its state in words, and the part worth a look beside its name. */
  words: string;
  alert: string | null;
};

/** @internal Exported for its test. The checkers beside the trucks drawn. */
export function islesCheckers(
  warehouse: TownWarehouse,
  yard: IslesYard,
): IslesChecker[] {
  if (warehouse.status !== "open") return [];
  const checkers = new Map(
    warehouse.parcels.map((parcel) => [parcel.key, pullRequestChecker(parcel)]),
  );
  return yard.trucks.flatMap((truck) => {
    const checker = truck.slot === null ? null : checkers.get(truck.key);
    return checker ? [{ ...checker, key: `checker:${truck.key}`, truck }] : [];
  });
}

/** A room's doorstep and the place beside it, in world metres; null when it is not drawn. */
function doorOf(layout: ArchipelagoLayout, room: string) {
  for (const island of layout.islands) {
    const plot = island.plots.find((one) => one.key === room);
    if (!plot) continue;
    const front = island.z + islesFootprint(plot).z1;
    const x = island.x + plot.x;
    return {
      step: { x, z: front + STEP_OUT },
      beside: { x: x + HOME_BESIDE.x, z: front + HOME_BESIDE.z },
    };
  }
  return null;
}

/**
 * @internal Exported for its test. A tick's way: from beside its room's door
 * along the roads to its handler's doorstep. With no handler, or no way to
 * it, it is the robot's home alone; null when its room is not drawn.
 */
export function islesTickWay(
  layout: ArchipelagoLayout,
  graph: () => ReturnType<typeof islesWalkGraph>,
  room: string,
  handlerRoom: string | null,
) {
  const home = doorOf(layout, room);
  if (!home) return null;
  const to = handlerRoom === null ? null : doorOf(layout, handlerRoom);
  const walk = (goal: IslesWalkPoint) =>
    islesGroundedWalk(layout, graph(), home.beside, goal);
  const path = to && handlerRoom !== room ? walk(to.step) : null;
  if (path) {
    const metres = islesWalkLength(path);
    return {
      path,
      ms: islesWalkMs(metres),
      stop: Math.min(0.5, STOPS_AT / metres),
    };
  }
  const here = walk(home.beside);
  return here && { path: here, ms: 0, stop: 0 };
}

/**
 * @internal Exported for its test. Where a tick is named and pressed: where
 * its failed run stopped it, else at home, also while it is out, so its label
 * never covers the cup at its handler's door.
 */
export function islesTickRest(
  path: Parameters<typeof islesRobotStand>[0],
  pose: MachinePose,
): Pick<IslesTick, "at" | "out"> {
  const out = !pose.stopped && (pose.share > 0 || pose.heading !== "still");
  return { at: islesRobotStand(path, out ? { ...pose, share: 0 } : pose), out };
}

/** The preview scene's tick and looks, or null on every other page. */
function usePreview() {
  const [preview, setPreview] = useState<IslesRobotsPreview | null>(null);
  useEffect(() => {
    const search = typeof location === "undefined" ? "" : location.search;
    if (syntheticScene(search) === "world-preview")
      return playIslesRobotsPreview(search, setPreview);
  }, []);
  return preview;
}

/** What the stage draws, and what stands for each robot in labels and cards. */
export function useIslesRobots(
  layout: ArchipelagoLayout,
  warehouse: TownWarehouse,
  yard: IslesYard,
  scene: Pick<IslesScene, "agents" | "bridges"> | null,
) {
  const checkers = useMemo(
    () => islesCheckers(warehouse, yard),
    [warehouse, yard],
  );
  const preview = usePreview();
  const agents = scene?.agents;
  const bridges: readonly IslandBridge[] | undefined = scene?.bridges;
  const machines = useMemo<readonly Machine[]>(
    () => (preview && agents ? preview.machines(agents) : NO_MACHINES),
    [preview, agents],
  );
  const graph = useMemo(() => {
    let made: ReturnType<typeof islesWalkGraph> | null = null;
    return () => (made ??= islesWalkGraph(layout, bridges ?? []));
  }, [layout, bridges]);
  // Each tick's way, by its identity: its room and its handler's.
  const ways = useMemo(() => {
    if (!machines.length) return NO_WAYS;
    const rooms = new Map(agents?.map((agent) => [agent.key, agent.plot]));
    return new Map(
      machines.map((machine) => [
        machine.id,
        islesTickWay(
          layout,
          graph,
          machine.room,
          machine.handler === null
            ? null
            : (rooms.get(machine.handler) ?? null),
        ),
      ]),
    );
  }, [layout, graph, machines, agents]);
  const [trips] = useState(() => new MachineTrips());
  const [version, setVersion] = useState(0);
  useLayoutEffect(() => {
    const now = clock.monotonic();
    const changed = trips.update(
      machines,
      (machine) => {
        const way = ways.get(machine.id);
        return way?.ms ? way : null;
      },
      now,
      islesStill(),
    );
    if (changed) setVersion((n) => n + 1);
    const next = trips.nextChange(now);
    if (next === null) return;
    const timer = clock.setTimeout(
      () => setVersion((n) => n + 1),
      next - now + 20,
    );
    return () => clock.clearTimeout(timer);
  }, [trips, machines, ways, version]);
  // "Late 4 min" counts on while it is late.
  const late = machines.some((machine) => machine.state === "late");
  useEffect(() => {
    if (!late) return;
    const timer = clock.setInterval(() => setVersion((n) => n + 1), 60_000);
    return () => clock.clearInterval(timer);
  }, [late]);
  const { robots, ticks } = useMemo(() => {
    void version;
    const look = (n: number) => preview?.look(n) ?? ISLES_ROBOT_LOOK;
    const poses = trips.poses();
    const ticks: IslesTick[] = [];
    const islandOf = new Map(
      layout.islands.flatMap((island) =>
        island.plots.map((plot) => [plot.key, island.key]),
      ),
    );
    const robots = checkers.map(
      (checker, n): IslesRobot => ({
        key: checker.key,
        look: look(n),
        lamp: checker.result,
        truck: checker.truck.key,
      }),
    );
    machines.forEach((machine, n) => {
      const path = ways.get(machine.id)?.path;
      if (!path) return;
      const key = `tick:${machine.id}`;
      const pose = (now: number) => poses(machine.id, now);
      robots.push({
        key,
        look: look(n),
        lamp: machine.state === "late" ? "pending" : "idle",
        way: { path, pose },
      });
      ticks.push({
        key,
        machine,
        island: islandOf.get(machine.room) ?? "",
        ...islesTickRest(path, pose(clock.monotonic())),
        words: machineWords(machine, clock.now()),
        alert: machineAlert(machine, clock.now()),
      });
    });
    return { robots, ticks };
  }, [layout, checkers, machines, ways, trips, preview, version]);
  return { robots, checkers, ticks };
}
