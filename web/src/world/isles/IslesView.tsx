import { useEffect, useMemo, useRef, useState } from "react";
import { worldLocalStorage } from "../../browserStorage";
import { clock } from "../../clock";
import { useLayoutPreferences } from "../../layoutPreferences";
import { useAgentDeskReads } from "../agentQuests";
import {
  createOfficeProjector,
  type HerdrOfficeProjection,
  TOWN_PRESENTATION_BOUNDS,
} from "../herdrOfficeProjection";
import {
  readOfficePreferences,
  WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
} from "../officePreferences";
import { worldRuntimeStore } from "../runtimeStore";
import { keepSince, pageWaitingSince } from "../spatial/agentPlaces";
import { createTownBuildings } from "../spatial/hostGroups";
import {
  type ArchipelagoLayout,
  archipelagoKey,
  islandInputs,
  islandsShown,
  layoutIslands,
} from "../spatial/islands";
import { createTownLookResolver, usePublishedLooks } from "../spatial/look";
import { useCurrentUsageStops } from "../spatial/outOfFuel";
import { townDeskPins } from "../spatial/pinOrder";
import { usePresentedOffice } from "../spatial/presentedOffice";
import {
  readPublishedHosts,
  usePublishedHostRecords,
} from "../spatial/publishedHosts";
import { townQuietAgents } from "../spatial/quietWork";
import {
  townReceptionHeld,
  townReceptionTakesFor,
} from "../spatial/receptionFilter";
import { useTownReceptionFilter } from "../spatial/receptionSetting";
import { useDeskPins } from "../useDeskPins";
import { useHostGrouping } from "../useHostGroups";
import { useReviewedWork } from "../useReviewedWork";
import { useTerminalColors } from "../useTerminalColors";
import { useWorldNeedsYou } from "../useWorldNeedsYou";
import { askingKeysForWorld } from "../worldAskTargets";
import { useWorldAsks } from "../worldAsks";
import type { WorldObject } from "../worldObject";
import { islesStage } from "./islesStage";
import type { IslesViewProps } from "./IslesGate";
import { type IslesScene, islesScene } from "./islesModel";
import "./isles.css";

type Props = IslesViewProps & {
  /** The context was lost and did not come back. */
  onLost(): void;
};

/** Quiet work is judged again this often (Town checks every 5 s). */
const QUIET_TICK_MS = 15_000;

/** A clock read that moves on every `ms`, through the injected clock. */
function useTick(ms: number) {
  const [now, setNow] = useState(() => clock.now());
  useEffect(() => {
    let timer = clock.setTimeout(function tick() {
      setNow(clock.now());
      timer = clock.setTimeout(tick, ms);
    }, ms);
    return () => clock.clearTimeout(timer);
  }, [ms]);
  return now;
}

function useQuietMinutes() {
  const [minutes, setMinutes] = useState(
    () => readOfficePreferences(worldLocalStorage).townQuietMinutes,
  );
  useEffect(() => {
    const refresh = () =>
      setMinutes(readOfficePreferences(worldLocalStorage).townQuietMinutes);
    window.addEventListener(WORLD_OFFICE_PREFERENCES_CHANGED_EVENT, refresh);
    return () =>
      window.removeEventListener(
        WORLD_OFFICE_PREFERENCES_CHANGED_EVENT,
        refresh,
      );
  }, []);
  return minutes;
}

/** The leaf an office agent stands for, for its last activity. */
const leafOf = (world: WorldObject, nodeId: string) => {
  const node = world.nodeById.get(nodeId);
  return node && (node.kind === "agent" || node.kind === "terminal")
    ? (node as { lastActivityAt?: number })
    : null;
};

/** What the scene shows, as one string: a new scene only when it changes. */
function sceneKey(scene: IslesScene) {
  return JSON.stringify([
    scene.bridges,
    [...scene.plots.values()],
    scene.agents.map((agent) => [
      agent.key,
      agent.island,
      agent.plot,
      agent.desk,
      agent.seat,
      agent.place,
      agent.mark,
      agent.grey,
      agent.look,
    ]),
    [...scene.greyIslands],
    [...scene.loungeSpots],
  ]);
}

/**
 * The World view's scene (world-view design D1–D5): the archipelago laid
 * out from the aggregate's published groups, with the Hosts filter's
 * islands shown, and on it the bridges, houses and agents as the shared
 * rules place them, on the page's one stage. This module and everything it
 * imports load in the view's lazy chunk with three.js.
 */
export default function IslesView({ world, aggregate, onLost }: Props) {
  // The World view reads Town's office projection: keep it prepared.
  useEffect(() => worldRuntimeStore.retainView("town"), []);
  const grouping = useHostGrouping();
  const { mobile } = useLayoutPreferences();
  const project = useMemo(
    () => createOfficeProjector(TOWN_PRESENTATION_BOUNDS),
    [],
  );
  const buildings = useMemo(() => createTownBuildings(), []);
  const source = aggregate ?? world;
  // Pinned desks come first in their rooms, as in Town (spatial/pinOrder.ts).
  const deskPins = useDeskPins();
  const pinnedKeys = Object.keys(deskPins).sort().join("\n");
  const pinnedTabs = useMemo(
    () => new Set(pinnedKeys ? pinnedKeys.split("\n") : []),
    [pinnedKeys],
  );
  const observed = useMemo(
    () => buildings(project(source, clock.now(), null, pinnedTabs), grouping),
    [buildings, project, source, grouping, pinnedTabs],
  );
  const work = useReviewedWork(undefined, false);
  const deskReads = useAgentDeskReads(source.leaves);
  const stops = useCurrentUsageStops(deskReads.stops);
  const { office } = usePresentedOffice(source, observed, work.reviewed, stops);
  const hostRecords = usePublishedHostRecords();
  const hosts = useMemo(() => readPublishedHosts(hostRecords), [hostRecords]);
  const layout = useMemo(
    () => layoutIslands(islandInputs(office, grouping, hosts)),
    [office, grouping, hosts],
  );
  const shownConnections = useMemo(
    () => new Set(world.hosts.map((host) => host.connection.connectionId)),
    [world.hosts],
  );
  const visible = useMemo(
    () => islandsShown(office, shownConnections, hosts),
    [office, shownConnections, hosts],
  );
  const asks = useWorldAsks();
  const needsYou = useWorldNeedsYou();
  const asking = useMemo(
    () => askingKeysForWorld(asks, source, needsYou),
    [asks, source, needsYou],
  );
  const filter = useTownReceptionFilter();
  const held = useMemo(
    () =>
      townReceptionHeld(
        office.roster.map(({ agent }) => agent),
        asking,
        townReceptionTakesFor(office.hosts, filter),
      ),
    [office, asking, filter],
  );
  const now = useTick(QUIET_TICK_MS);
  const minutes = useQuietMinutes();
  const quiet = useMemo(() => {
    const quietSince = townQuietAgents(
      office.roster.map(({ agent }) => agent),
      (agent) => leafOf(source, agent.nodeId)?.lastActivityAt,
      now,
      minutes,
    );
    return new Set(quietSince.keys());
  }, [office, source, now, minutes]);
  const colors = useTerminalColors();
  const looks = usePublishedLooks();
  // New published looks need a new resolver: its cache keeps the old ones.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const look = useMemo(() => createTownLookResolver(), [looks]);
  const scene = useMemo(() => {
    const since = waitingSince(office);
    return islesScene({
      office,
      layout,
      visible,
      grouping,
      hosts,
      colors,
      asking,
      held,
      pinnedDesks: townDeskPins(office, deskPins),
      quiet,
      since,
      look: (agent) => look(agent, agent.key),
    });
  }, [
    office,
    layout,
    visible,
    grouping,
    hosts,
    colors,
    asking,
    held,
    deskPins,
    quiet,
    look,
  ]);
  return (
    <IslesStageView
      layout={layout}
      visible={visible}
      scene={scene}
      phone={mobile}
      onLost={onLost}
    />
  );
}

/**
 * The page's waiting record, kept by this view while it is open: agents
 * start waiting when first seen blocked or finished (spatial/agentPlaces.ts).
 */
function waitingSince(office: HerdrOfficeProjection) {
  const since = pageWaitingSince();
  const blocked = new Set<string>();
  const done = new Set<string>();
  for (const { agent } of office.roster) {
    if (agent.stale) continue;
    if (agent.semanticStatus === "blocked") blocked.add(agent.key);
    else if (agent.semanticStatus === "done") done.add(agent.key);
  }
  const now = clock.now();
  keepSince(since.blocked, blocked, now);
  keepSince(since.done, done, now);
  return since;
}

/**
 * @internal Exported for the scale lane's page.
 * The stage on screen: attached while shown, detached (and kept) when
 * another view is in front. Test pages render it with their own layout.
 */
export function IslesStageView({
  layout,
  visible,
  scene,
  phone,
  onLost,
}: {
  layout: ArchipelagoLayout;
  visible: ReadonlySet<string>;
  scene: IslesScene;
  phone: boolean;
  onLost(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const lost = useRef(onLost);
  lost.current = onLost;
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const stage = islesStage();
    // No context after all: the gate's fallback, not the view's error.
    if (!stage) return lost.current();
    stage.attach(element, { phone, onLost: () => lost.current() });
    return () => stage.detach();
  }, [phone]);
  // Only a change on screen reaches the stage, not every World revision:
  // the same layout keeps its key, the same scene its content key.
  const key = archipelagoKey(layout, visible);
  const content = sceneKey(scene);
  // The first scene with this content: the same one until it changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stable = useMemo(() => scene, [content]);
  const shown = useRef({ layout, visible });
  shown.current = { layout, visible };
  useEffect(() => {
    islesStage()?.show(shown.current.layout, shown.current.visible, stable);
  }, [key, stable]);
  return (
    <div
      ref={ref}
      className="isles-stage"
      role="img"
      aria-label={`World: ${layout.islands.length} ${layout.islands.length === 1 ? "island" : "islands"}`}
    />
  );
}
