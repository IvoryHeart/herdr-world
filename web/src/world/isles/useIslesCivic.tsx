import { useMemo, useRef, useSyncExternalStore } from "react";
import type { MemoryLibraryRequest } from "../memory/memoryEvents";
import { memoryErrorText } from "../memory/memoryClient";
import { useLibrary } from "../memory/useLibrary";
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
import { islesCivicSpot } from "./islesGeometry";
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
  const slot = useMemo(
    () =>
      hosts.length > 1 ? (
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
