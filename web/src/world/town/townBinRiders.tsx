import {
  type ComponentProps,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { clock } from "../../clock";
import { lazyWithReload } from "../../lazyWithReload";
import { binRiderKey } from "../../../../shared/bin";
import { useWorldBin, worldBinStore } from "../bin/useWorldBin";
import {
  createTownLookResolver,
  type TownLook,
  usePublishedLooks,
} from "../spatial/look";
import {
  type TownBinRider,
  type TownRiderReturn,
  townBinRiders,
  townBusRoute,
  townRiderReturns,
  townTourRouteM,
} from "./townBus";
import {
  townBusDemoBin,
  townBusDemoNext,
  townBusDemoShown,
  townBusDemoStart,
} from "./townBusDemo";
import { TOWN_CLOSEUP_ART, townCloseupFrame } from "./townCloseup";
import type { TownLayout } from "./townLayout";
import type { TownModel } from "./townModel";
import { type TownDirection, townCharacter, townLookKey } from "./townSprites";

/*
 * What Town needs of the bin before its bus layer (TownBusLayer.tsx, loaded
 * on demand) arrives: the agents the bin takes out of their rooms, and the
 * painter its riders and arriving agents share (TownArrivalLayer).
 */

const TownBusLayer = lazyWithReload("town-bus", () =>
  import("./TownBusLayer").then((module) => ({ default: module.TownBusLayer })),
);

/** Town's bus, its stops and riders: they load with Town, after its first frame. */
export function TownBus(props: ComponentProps<typeof TownBusLayer>) {
  return (
    <Suspense fallback={null}>
      <TownBusLayer {...props} />
    </Suspense>
  );
}

/**
 * Bin entries this page has shown outside, across Town's mounts: one binned
 * on Board walks from its door the first time Town shows it, not again.
 */
export const shownOutside = new Set<string>();
/**
 * The waiting agents (binRiderKey) whose next trip this page last measured
 * for World (world.bin.route), so it says so once.
 */
let reported: string | null = null;

export const reducedMotion = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * The bin as Town shows it: the agents it takes out of their rooms (`away`,
 * for the actors), those it draws at stops and those put back walking home
 * from them (`returning`, still away until they reach their door). The set
 * keeps its identity while its members are unchanged, so the actors resync
 * only on a change.
 */
export function useTownBin(model: TownModel, layout: TownLayout) {
  const served = useWorldBin();
  // ?townBusDemo: a local trip in place of the service's bin (townBusDemo.ts).
  const [demo] = useState(townBusDemoStart);
  const [demoNow, setDemoNow] = useState(() => clock.monotonic());
  useEffect(() => {
    if (demo === null) return;
    const next = townBusDemoNext(demo, demoNow);
    if (next === null) return;
    const timer = clock.setTimeout(
      () => setDemoNow(clock.monotonic()),
      Math.max(0, next - clock.monotonic()) + 20,
    );
    return () => clock.clearTimeout(timer);
  }, [demo, demoNow]);
  const demoBin = useMemo(
    () => (demo === null ? null : townBusDemoBin(model, demo, demoNow)),
    [demo, model, demoNow],
  );
  useEffect(() => {
    if (!demoBin) return;
    townBusDemoShown.set(demoBin);
    return () => townBusDemoShown.set(null);
  }, [demoBin]);
  const bin = demoBin ?? served;
  const route = useMemo(() => townBusRoute(layout), [layout]);
  const placed = useMemo(
    () => townBinRiders(bin.entries, bin.closing, model, layout, route),
    [bin.entries, bin.closing, model, layout, route],
  );
  // World times the bus by its route (binBusTripMs): until some Town has,
  // measure the next trip on this town's roads, its one way past every
  // waiting agent's stop and back. World keeps the first measure of exactly
  // those waiting, and every page draws the bus to it.
  useEffect(() => {
    if (demoBin || !served.verified || served.bus.next_measured) return;
    const ids = served.entries
      .filter((entry) => !entry.riding)
      .map((entry) => entry.id);
    const key = binRiderKey(ids);
    if (!ids.length || reported === key) return;
    const stops = new Map(
      placed.riders
        .filter(({ entry }) => !entry.riding)
        .map(({ entry, stop }) => [entry.id, stop]),
    );
    // One this town cannot place would make the tour too short.
    if (ids.some((id) => !stops.has(id))) return;
    const tour = townTourRouteM(route, [...stops.values()]);
    if (!tour) return;
    reported = key;
    void worldBinStore()
      .route({ ids, ...tour })
      .then((error) => {
        if (error && reported === key) reported = null;
      });
  }, [demoBin, served, placed.riders, route]);
  // Riders put back walk home from the queue; kept from the riders before.
  const [walks, setWalks] = useState<{
    riders: readonly TownBinRider[];
    returning: readonly TownRiderReturn[];
  }>(() => ({ riders: placed.riders, returning: [] }));
  if (walks.riders !== placed.riders)
    setWalks({
      riders: placed.riders,
      returning: townRiderReturns(
        walks.returning,
        walks.riders,
        placed.riders,
        bin,
        (id) => shownOutside.has(id) && !reducedMotion(),
        clock.monotonic(),
      ),
    });
  const { returning } = walks;
  useEffect(() => {
    if (!returning.length) return;
    const end = Math.min(...returning.map((walk) => walk.end));
    const timer = clock.setTimeout(
      () =>
        setWalks((current) => ({
          ...current,
          returning: current.returning.filter(
            (walk) => walk.end > clock.monotonic(),
          ),
        })),
      Math.max(0, end - clock.monotonic()) + 20,
    );
    return () => clock.clearTimeout(timer);
  }, [returning]);
  const members = [
    ...new Set([
      ...placed.away,
      ...returning.map((walk) => walk.rider.agentKey),
    ]),
  ]
    .sort()
    .join("\n");
  const away: ReadonlySet<string> = useMemo(
    () => new Set(members ? members.split("\n") : []),
    [members],
  );
  // The look Town gives each agent indoors, so it is the same agent outside.
  const resolveLook = useMemo(() => createTownLookResolver(), []);
  const looks = usePublishedLooks();
  const lookOf = useCallback(
    (key: string) => resolveLook(model.agents.get(key), key),
    // A new publication's looks draw the riders again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [resolveLook, model, looks],
  );
  return {
    bin,
    route,
    riders: placed.riders,
    returning,
    away,
    lookOf,
    demo: demo !== null,
  };
}

/**
 * Paint an agent's character frame onto a rider's, passenger's or arriving
 * agent's canvas (TownArrivalLayer): its close-up when the renderer draws
 * agents up close (townRendererCloseup.ts), in the same CSS box.
 */
export function paintTownRider(
  canvas: HTMLCanvasElement,
  look: TownLook,
  dir: TownDirection,
  frame: number,
  closeup = false,
) {
  const key = `${townLookKey(look)}|${dir}|${frame}|${closeup ? "near" : "far"}`;
  if (canvas.dataset.frame === key) return;
  canvas.dataset.frame = key;
  const scale = closeup ? TOWN_CLOSEUP_ART : 1;
  // A canvas of the frame's size: resizing clears it.
  if (canvas.width !== SPRITE.width * scale) {
    canvas.width = SPRITE.width * scale;
    canvas.height = SPRITE.height * scale;
  }
  canvas.toggleAttribute("data-closeup", closeup);
  const context = canvas.getContext("2d");
  if (!context) return;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.drawImage(
    closeup
      ? townCloseupFrame(look, dir, frame, "stand", false)
      : townCharacter(look, dir, frame, "stand", false),
    0,
    0,
  );
}

/** A character frame's size in pixels (townCharacter). */
export const SPRITE = { width: 14, height: 20 };
