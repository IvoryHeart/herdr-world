/**
 * World's object for the page shell (WorldFoundationApp). The shell itself
 * does not follow World's revisions: rendering it again re-renders the whole
 * page, every dialog and view frame included. Only the parts that show World
 * follow it, through the small components here; handlers that act on World
 * read the current one when they run (currentFoundationWorld).
 */
import { closeSettings, openSettings } from "../settings/host";
import { type ReactNode, useEffect, useMemo } from "react";
import { store, useStoreSelector } from "../store";
import { libraryAvailable, libraryDecided } from "./memory/memoryTargets";
import type { MemoryLibraryRequest } from "./memory/memoryEvents";
import {
  type WorldRuntimeState,
  useWorldRuntime,
  worldRuntimeStore,
} from "./runtimeStore";
import { townScaleRuntime } from "./scale/sceneRuntime";
import { releaseTownStartup } from "./townStartup";
import { worldObjectForHosts } from "./worldFilters";
import { readWorldObject, type WorldObject } from "./worldObject";
import { type WorldOpenDeps, useWorldOpen } from "./worldOpen";

type FoundationWorld = {
  runtime: WorldRuntimeState;
  /** Every connected host's World; finds search it whatever Hosts shows. */
  full: WorldObject;
  /** The hosts the Hosts filter shows (`null`: every host). */
  shown: WorldObject;
};

const worldsOf = (
  runtime: WorldRuntimeState,
  connectionId: string | null,
  hostIds: readonly string[] | null,
): FoundationWorld => {
  // Both derivations are cached per published object, so every reader of
  // one revision shares them.
  const full = readWorldObject(runtime.connections, connectionId);
  return { runtime, full, shown: worldObjectForHosts(full, hostIds) };
};

/**
 * The current World, for a handler as it runs; a page with a synthetic scene
 * has the scene's, as its views do (useWorldObservation.ts).
 */
export const currentFoundationWorld = (
  hostIds: readonly string[] | null,
): FoundationWorld => {
  const scene = townScaleRuntime()?.get();
  if (!scene)
    return worldsOf(
      worldRuntimeStore.get(),
      store.get().activeConnectionId,
      hostIds,
    );
  const full = readWorldObject(scene, scene[0]!.connectionId);
  return { runtime: worldRuntimeStore.get(), full, shown: full };
};

/** The World a component shows; it renders again with each revision. */
function useFoundationWorld(
  hostIds: readonly string[] | null,
): FoundationWorld {
  const runtime = useWorldRuntime();
  const connectionId = useStoreSelector(
    (snapshot) => snapshot.activeConnectionId,
  );
  return useMemo(
    () => worldsOf(runtime, connectionId, hostIds),
    [runtime, connectionId, hostIds],
  );
}

/** Renders `children` with the current World. */
export function WithFoundationWorld({
  hostIds,
  children,
}: {
  hostIds: readonly string[] | null;
  children: (world: FoundationWorld) => ReactNode;
}) {
  return children(useFoundationWorld(hostIds));
}

/**
 * Town's startup cover lifts once World is known to show nothing: no host,
 * or a published World with none of the shown hosts in it.
 */
export function FoundationStartupRelease({
  catalogueReady,
  hostCount,
  hostIds,
}: {
  catalogueReady: boolean;
  hostCount: number;
  hostIds: readonly string[] | null;
}) {
  const { runtime, shown } = useFoundationWorld(hostIds);
  const empty = runtime.revision > 0 && shown.hosts.length === 0;
  useEffect(() => {
    if (catalogueReady && (hostCount === 0 || empty)) releaseTownStartup();
  }, [catalogueReady, hostCount, empty]);
  return null;
}

/**
 * `herdr-world open` and its links (#1383) in this page, checked against the
 * current World (worldOpen.ts).
 */
export function FoundationWorldOpen(
  props: Omit<
    WorldOpenDeps,
    "world" | "openLibrary" | "libraryReady" | "openSettings" | "closeSettings"
  > & {
    openMemoryLibrary(request: MemoryLibraryRequest): void;
  },
) {
  const { openMemoryLibrary, ...deps } = props;
  const { full } = useFoundationWorld(null);
  useWorldOpen({
    ...deps,
    world: full,
    openSettings,
    closeSettings,
    openLibrary: (request) => {
      if (!libraryAvailable(full, request)) return false;
      openMemoryLibrary(request);
      return true;
    },
    libraryReady: (request) => libraryDecided(full, request),
  });
  return null;
}
