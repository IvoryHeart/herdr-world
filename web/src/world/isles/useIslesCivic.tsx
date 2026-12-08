import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { clock } from "../../clock";
import {
  openProfileEditor,
  requestAgentLaunch,
  useAgentProfiles,
} from "../agentProfiles";
import type { MemoryLibraryRequest } from "../memory/memoryEvents";
import { memoryErrorText } from "../memory/memoryClient";
import { useLibrary } from "../memory/useLibrary";
import { noteAgentStarted } from "../agentStarts";
import { useWorldColleges, worldCollegeHost } from "../colleges";
import { townTerminalLook, usePublishedLooks } from "../spatial/look";
import type { ArchipelagoLayout } from "../spatial/islands";
import {
  hallCases,
  hallPastReaders,
  hallReaders,
  libraryActivity,
} from "../places/library/model";
import { itemName, needsYouItems, openNeedsYou } from "../needsYou";
import { useReviewedWork } from "../useReviewedWork";
import { useWorldNeedsYou } from "../useWorldNeedsYou";
import { useAnswerDeliveryCounts } from "../worldAnswerDeliveries";
import { sharedAsksStore, useWorldAsks } from "../worldAsks";
import type { WorldObject } from "../worldObject";
import {
  townDomeGauges,
  townObservatoryAtWork,
} from "../places/observatory/model";
import { useUsageAnalytics } from "../usage/usageStore";
import type { WorldUsageAnalytics } from "../../../../shared/usageAnalytics";
import {
  type ObservatoryGrouping,
  type ObservatoryRunNames,
  observatoryGroupLabel,
  worldRunNames,
} from "../places/observatory/runGroups";
import type { IslesStarsBy } from "./islesSkyBoard";
import { IslesCollegeChooser } from "./IslesCollegeChooser";
import { islesCivicSpot } from "./islesGeometry";
import {
  type IslesUniversityFacts,
  islesUniversityPlace,
} from "./islesUniversity";
import {
  type IslesObservatoryAgent,
  type IslesObservatoryFacts,
  islesObservatoryPlace,
} from "./islesObservatory";
import {
  type IslesPostFacts,
  type IslesPostLetter,
  islesPostPlace,
} from "./islesPost";
import { type IslesLibraryFacts, islesLibraryPlace } from "./islesLibrary";
import type { IslesInPlaceController } from "./islesPlaceController";
import { useIslesPlace } from "./IslesInPlace";

/**
 * The civic places that open in place in the World view beside Apartments,
 * the Warehouse and the harbour (world-view design D6, D7): each reads the
 * same shared state its Town place reads and draws it in 3D.
 */

/** Whether `key` is the place on screen in the World view. */
function useShown(controller: IslesInPlaceController, key: string) {
  const { state } = controller;
  const read = () => state.shown?.key === key;
  return useSyncExternalStore(state.subscribe, read, read);
}

/** Every host, every reader: the Library's opening as its sign gives it. */
const OPENING: MemoryLibraryRequest = {};

/**
 * The Library opened in place: its chosen host's catalog, readers and
 * cases, as Town's reading hall reads them (town/TownLibraryHall.tsx), on
 * the shared Library state (memory/useLibrary.ts). Returns whether it can
 * open: a host serves the Library.
 */
export function useIslesLibrary(
  controller: IslesInPlaceController,
  layout: ArchipelagoLayout,
  phone: boolean,
) {
  const shown = useShown(controller, "library");
  const lib = useLibrary(OPENING, shown);
  const looks = usePublishedLooks();
  const spot = useMemo(() => islesCivicSpot(layout, "library"), [layout]);
  const { host, catalog, state } = lib;
  const facts = useMemo((): IslesLibraryFacts | null => {
    if (!host) return null;
    const rooms = host.rooms ?? {};
    const readers = catalog
      ? hallReaders(catalog, host.names, rooms, libraryActivity(host))
      : [];
    return {
      host: host.connection_id,
      catalog,
      seats: readers.map((reader) => {
        const agent = host.agents?.[reader.id];
        return {
          reader,
          look: townTerminalLook(
            looks,
            host.connection_id,
            agent?.terminal ?? null,
            agent?.node ?? reader.id,
          ),
        };
      }),
      cases: catalog
        ? hallCases(catalog, readers, rooms, host.label, "all")
        : [],
      past: catalog ? hallPastReaders(catalog, rooms).length : 0,
      made: lib.shelf?.artefacts.length ?? 0,
      madeList: (lib.shelf?.artefacts ?? []).slice(0, 8).map((one) => ({
        id: one.id,
        title: one.title,
        kind: one.kind,
      })),
      note: !lib.hasMemory
        ? "No agent that keeps memory runs here now."
        : state?.status === "failed"
          ? memoryErrorText(state.error)
          : catalog
            ? null
            : "Reading the shelves…",
    };
  }, [host, catalog, state, looks, lib.shelf, lib.hasMemory]);
  const { hosts } = lib;
  const choose = useRef(lib.chooseHost);
  choose.current = lib.chooseHost;
  // The prototype's host chooser names the host read, even when it is the
  // only one.
  const slot = useMemo(
    () =>
      hosts.length ? (
        <select
          className="isles-library-host"
          aria-label="Host"
          value={host?.connection_id ?? ""}
          onChange={(event) => choose.current(event.target.value)}
        >
          {hosts.map((one) => (
            <option key={one.connection_id} value={one.connection_id}>
              {one.label}
            </option>
          ))}
        </select>
      ) : undefined,
    [hosts, host],
  );
  const place = useMemo(
    () =>
      spot && facts
        ? islesLibraryPlace(facts, spot.at, spot.building, spot.dz, phone, slot)
        : null,
    [spot, facts, phone, slot],
  );
  useIslesPlace(controller, place);
  return place !== null;
}

/**
 * The Post office opened in place: what waits on you, as Needs you lists
 * it (needsYou.ts) and Town's post office counts it (town/TownPostOffice.tsx):
 * the questions agents asked you and the agents blocked, oldest first,
 * each in the look World published for it, and your answers on their way.
 */
export function useIslesPost(
  controller: IslesInPlaceController,
  layout: ArchipelagoLayout,
  world: WorldObject,
  phone: boolean,
  now: number,
) {
  const asks = useWorldAsks(sharedAsksStore());
  // Its toReview is stable; the hook's own result is new each render.
  const { toReview } = useReviewedWork();
  const published = useWorldNeedsYou();
  const looks = usePublishedLooks();
  const { checks, waiting } = useAnswerDeliveryCounts();
  const spot = useMemo(() => islesCivicSpot(layout, "post-office"), [layout]);
  const facts = useMemo((): IslesPostFacts => {
    const items = needsYouItems(
      world,
      asks,
      (leaf) => toReview(leaf, now),
      published,
    );
    const letters: IslesPostLetter[] = [];
    for (const item of items) {
      if (item.kind === "done") continue;
      const leaf = item.leaf;
      const look = leaf
        ? townTerminalLook(looks, leaf.connectionId, leaf.terminalId, leaf.id)
        : item.kind === "asks"
          ? townTerminalLook(
              looks,
              item.ask.actor.connection_id ?? "",
              item.ask.actor.terminal_id ?? null,
              item.ask.id,
            )
          : townTerminalLook(looks, "", null, item.key);
      letters.push({
        key: item.key,
        kind: item.kind,
        name: itemName(item),
        look,
        at: item.kind === "asks" ? item.ask.at : (leaf?.lastActivityAt ?? now),
        question: item.kind === "asks" ? item.ask.question : null,
        options: item.kind === "asks" ? item.ask.options : [],
      });
    }
    letters.sort((left, right) => left.at - right.at);
    return { letters, outgoing: { checks, waiting }, now };
  }, [world, asks, toReview, published, looks, checks, waiting, now]);
  const place = useMemo(
    () =>
      spot
        ? islesPostPlace(facts, spot.at, spot.building, spot.dz, phone, (key) =>
            openNeedsYou(key, { window: true }),
          )
        : null,
    [spot, facts, phone],
  );
  useIslesPlace(controller, place);
  return place !== null;
}

/**
 * The Observatory opened in place: the week's usage read Town's
 * Observatory reads (usage/usageStore.ts, by run over 7 days), its gauges
 * from the shared model (places/observatory/model.ts `townDomeGauges`) over
 * World's published count at work, and the agents World publishes at work
 * on each harness, in their published looks.
 */
/** The week's groups of runs by agent, project and room, named by World. */
function starGroups(
  data: WorldUsageAnalytics,
  names: ObservatoryRunNames,
): IslesObservatoryFacts["groups"] {
  const groups = data.runs?.groups;
  if (!groups) return undefined;
  const of = (grouping: ObservatoryGrouping) =>
    groups[grouping].map((group) => ({
      key: group.key,
      label: observatoryGroupLabel(grouping, group, data.projects, names),
      runKeys: group.runs,
      runs: group.count,
      tokens: group.run_tokens.value,
    }));
  return { agent: of("agent"), project: of("project"), room: of("room") };
}

export function useIslesObservatory(
  controller: IslesInPlaceController,
  layout: ArchipelagoLayout,
  world: WorldObject,
  phone: boolean,
  now: number,
) {
  const shown = useShown(controller, "observatory");
  const state = useUsageAnalytics("run", "7d", shown);
  const looks = usePublishedLooks();
  const spot = useMemo(() => islesCivicSpot(layout, "observatory"), [layout]);
  const published = world.coverage.atWork;
  const facts = useMemo((): IslesObservatoryFacts => {
    const atWork = townObservatoryAtWork(published);
    const agents = new Map<string, IslesObservatoryAgent[]>();
    for (const leaf of world.leaves) {
      const harness = leaf.pane.agent;
      if (leaf.status !== "working" || !harness) continue;
      agents.set(harness, [
        ...(agents.get(harness) ?? []),
        {
          id: leaf.id,
          name: leaf.name,
          look: townTerminalLook(
            looks,
            leaf.connectionId,
            leaf.terminalId,
            leaf.id,
          ),
        },
      ]);
    }
    if (state.status !== "ready")
      return {
        status: state.status === "failed" ? "failed" : "loading",
        gauges: [],
        agents,
        runs: [],
        window: null,
        tokens: null,
        atOnce: null,
        now,
      };
    const { data } = state;
    return {
      status: "ready",
      gauges: townDomeGauges(data, atWork, now),
      agents,
      runs: data.rows.flatMap((row) =>
        row.run && row.run.counted_in === null
          ? [
              {
                key: row.key,
                harness: row.run.harness,
                role: row.run.role,
                at: row.run.first_at,
                tokens: row.total_tokens.value,
                live: row.run.live,
                pr: row.run.pull_request?.number ?? null,
              },
            ]
          : [],
      ),
      window: { from: data.window.from, until: data.window.until },
      tokens: data.runs?.total_tokens.value ?? null,
      atOnce: data.runs?.at_once ?? null,
      groups: data.runs ? starGroups(data, worldRunNames(world)) : undefined,
      now,
    };
  }, [state, published, world, looks, now]);
  // The skyline's harness: per-browser presentation, as the prototype's switch.
  const [chosen, choose] = useState<string | null>(null);
  const [starsBy, chooseStars] = useState<IslesStarsBy>("day");
  const place = useMemo(
    () =>
      spot
        ? islesObservatoryPlace(facts, spot.at, spot.building, spot.dz, phone, {
            chosen,
            choose,
            starsBy,
            chooseStars,
          })
        : null,
    [spot, facts, phone, chosen, starsBy],
  );
  useIslesPlace(controller, place);
  return place !== null;
}

/**
 * The University opened in place: World's saved agent profiles
 * (agentProfiles.ts `useAgentProfiles`) and the University's host's
 * harnesses as World publishes them (colleges.ts, as Town's University
 * reads them). Hiring opens World's launcher with the profile chosen;
 * editing opens the profile editor; a college's panel hires, copies skills
 * and adds servers through World as Town's does.
 */
export function useIslesUniversity(
  controller: IslesInPlaceController,
  layout: ArchipelagoLayout,
  world: WorldObject,
  phone: boolean,
) {
  const { document } = useAgentProfiles();
  const spot = useMemo(() => islesCivicSpot(layout, "university"), [layout]);
  const published = useWorldColleges();
  const colleges = worldCollegeHost(published, world, null);
  const hostName = colleges
    ? (world.hosts.find((one) => one.connectionId === colleges.connection_id)
        ?.connection.label ?? null)
    : null;
  const connected = world.hosts.some((one) => one.connection.actionable);
  const facts = useMemo(
    (): IslesUniversityFacts => ({
      profiles: document?.profiles ?? [],
      colleges,
      host: hostName,
      world,
      now: clock.now(),
      note: colleges
        ? (colleges.stale?.message ?? null)
        : connected
          ? "Checking the host's harnesses…"
          : "No host is connected: harness readiness is unknown.",
    }),
    [document, colleges, hostName, world, connected],
  );
  const place = useMemo(
    () =>
      spot
        ? {
            ...islesUniversityPlace(
              facts,
              spot.at,
              spot.building,
              spot.dz,
              phone,
              {
                hire: (profile) =>
                  requestAgentLaunch({ profileId: profile.id }),
                edit: (id) => openProfileEditor(id),
                enrol: (harness) =>
                  void import("../places/university/UniversityCards").then(
                    (module) =>
                      module.enrolNewAgent(harness, document?.profiles ?? []),
                  ),
                hired: (started) => {
                  controller.showCard(null);
                  noteAgentStarted({ ...started, from: "elsewhere" });
                },
                college: (harness) => controller.showCard(`college:${harness}`),
              },
            ),
            // The prototype's "All colleges" chooser in the path.
            slot: <IslesCollegeChooser driver={controller} />,
          }
        : null,
    [spot, facts, phone, controller, document],
  );
  useIslesPlace(controller, place);
  return place !== null;
}
