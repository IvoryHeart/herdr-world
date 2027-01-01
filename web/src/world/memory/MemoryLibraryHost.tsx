import { useEffect } from "react";
import type { FeatureSlotProps } from "../../features/FeatureHosts";
import { requestArtefactFile } from "../artefactOpen";
import type { WorldObject } from "../worldObject";
import type { ArtefactRoute } from "./LibraryArtefacts";
import { type MemoryLibraryRequest, WORLD_MEMORY_EVENT } from "./memoryEvents";
import { libraryAvailable, useMemoryHostPublisher } from "./memoryTargets";
import {
  publishLibraryRoute,
  requestLibrary,
  showTown,
} from "./libraryRequest";

/**
 * How the Library reaches a made file (#1327) through World's live agents
 * on its host: its maker while it runs (else an agent in its room, else
 * any) reads it and, in its Inspector's Files, opens it. With every agent
 * there gone (#1342), the maker's room is still read through, else any
 * room World shows on that host.
 */
function artefactRoute(
  world: Pick<WorldObject, "leaves" | "spaces">,
  onOpen: FeatureSlotProps["dialogs"]["onOpen"],
  onOpened: () => void,
): ArtefactRoute {
  const agents = (connectionId: string) =>
    world.leaves.filter(
      (leaf) =>
        leaf.kind === "agent" &&
        !leaf.stale &&
        leaf.connectionId === connectionId,
    );
  const via = (artefact: Parameters<ArtefactRoute["workspace"]>[0]) => {
    const live = agents(artefact.made_by.connection_id);
    const maker = artefact.gone_maker
      ? undefined
      : live.find(
          (leaf) =>
            (leaf.pane.pane_id ?? leaf.terminalId) === artefact.made_by.pane_id,
        );
    const room = live.find(
      (leaf) => leaf.workspaceId === artefact.made_by.workspace_id,
    );
    return [maker, room, ...live].filter((leaf) => leaf !== undefined);
  };
  const roomOf = (artefact: Parameters<ArtefactRoute["workspace"]>[0]) => {
    const rooms = world.spaces.filter(
      (space) =>
        !space.stale &&
        space.capabilities.files &&
        space.connectionId === artefact.made_by.connection_id,
    );
    return (
      rooms.find(
        (space) =>
          space.workspace.workspace_id === artefact.made_by.workspace_id,
      ) ?? rooms[0]
    )?.workspace.workspace_id;
  };
  return {
    workspace: (artefact) =>
      via(artefact)[0]?.workspaceId ?? roomOf(artefact) ?? null,
    openInFiles(artefact, file) {
      if (artefact.where.type !== "file") return null;
      const path = file?.path ?? artefact.where.path;
      const leaf = via(artefact).find((one) => one.capabilities.files);
      if (!leaf) return null;
      return () => {
        requestArtefactFile(leaf.id, path, file?.line);
        onOpen({
          connectionId: leaf.connectionId,
          runtimeGeneration: leaf.generation,
          terminalId: leaf.terminalId,
        });
        onOpened();
      };
    },
  };
}

/**
 * Mounted once by FeatureHosts, whichever view is open: publishes the
 * hosts the Library may read and, on WORLD_MEMORY_EVENT, switches to Town,
 * where the Library opens in place at the asked host and reader
 * (TownLibraryHall.tsx takes the request).
 */
export function MemoryLibraryHost({
  world,
  onOpen,
}: FeatureSlotProps["dialogs"]) {
  useMemoryHostPublisher(world);
  useEffect(() => {
    const onOpenLibrary = (event: Event) => {
      const next = { ...(event as CustomEvent<MemoryLibraryRequest>).detail };
      if (!libraryAvailable(world, next)) return;
      requestLibrary(next);
      showTown();
    };
    window.addEventListener(WORLD_MEMORY_EVENT, onOpenLibrary);
    return () => window.removeEventListener(WORLD_MEMORY_EVENT, onOpenLibrary);
  }, [world]);
  useEffect(
    () => publishLibraryRoute(artefactRoute(world, onOpen, () => undefined)),
    [world, onOpen],
  );
  useEffect(() => () => publishLibraryRoute(null), []);
  return null;
}
