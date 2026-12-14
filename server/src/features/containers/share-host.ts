/**
 * A started share container joins World as a herdr-core host (openspec
 * share-world, task 1.2). Its profile goes through the connection profile
 * service's own create and remove, the path Settings and the CLI use, so it
 * is saved in `connections.json`, published in `world.snapshot` and grouped
 * into its own island by `shared/hostGrouping.ts` like any other host.
 *
 * The profile keeps only the engine and the share id; World derives the
 * rest (`containers/share-container.ts`, `herdr-core/container-transport.ts`).
 */
import {
  CONTAINER_ENGINE_LABELS,
  type ContainerEngineId,
} from "../../../../shared/containerEngine";
import type { ShareAccess } from "../../../../shared/hostShare";
import type { ContainerCoreConnectionProfile } from "../../connections/container-profile";
import type { PublicCoreConnectionProfile } from "../../connections/profiles";
import { shareContainerName } from "../../containers/share-container";

/** The profile service calls a share host needs; nothing else of it. */
export type ShareHostCatalogue = {
  coreList(): readonly PublicCoreConnectionProfile[];
  create(profile: ContainerCoreConnectionProfile): Promise<unknown>;
  connect(connectionId: string): Promise<unknown>;
  remove(connectionId: string): Promise<unknown>;
};

/** The connection id of a share's core: one per engine and share. */
function shareHostConnectionId(
  engine: ContainerEngineId,
  shareId: string,
): string {
  return `share-${engine}-${shareId}`;
}

/** @internal The profile a started share container's core is added with. */
export function shareHostProfile(
  engine: ContainerEngineId,
  shareId: string,
  access: ShareAccess,
): ContainerCoreConnectionProfile {
  return {
    id: shareHostConnectionId(engine, shareId),
    label: `Shared container ${shareId} (${CONTAINER_ENGINE_LABELS[engine]})`,
    type: "container",
    runtime: "herdr-core",
    container_engine: engine,
    share_id: shareId,
    share_access: access,
    auto_connect: true,
  };
}

function findShareHost(
  catalogue: ShareHostCatalogue,
  matches: (profile: ContainerCoreConnectionProfile) => boolean,
): PublicCoreConnectionProfile | undefined {
  // A container another person shared is never this computer's to manage.
  return catalogue
    .coreList()
    .find(
      (profile) =>
        profile.type === "container" &&
        profile.share_role !== "recipient" &&
        matches(profile),
    );
}

/**
 * Adds the share's core as a host, or, when a stopped container started
 * again, connects the host World already has. Returns its connection id.
 */
export async function addShareHost(
  catalogue: ShareHostCatalogue,
  engine: ContainerEngineId,
  shareId: string,
  access: ShareAccess,
): Promise<string> {
  const profile = shareHostProfile(engine, shareId, access);
  const existing = findShareHost(
    catalogue,
    (each) => each.container_engine === engine && each.share_id === shareId,
  );
  if (existing) await catalogue.connect(existing.id);
  else await catalogue.create(profile);
  return existing?.id ?? profile.id;
}

/** Removes the host of a destroyed container, found by its engine and name. */
export async function removeShareHost(
  catalogue: ShareHostCatalogue,
  engine: ContainerEngineId,
  containerName: string,
): Promise<void> {
  const host = findShareHost(
    catalogue,
    (each) =>
      each.container_engine === engine &&
      shareContainerName(each.share_id) === containerName,
  );
  if (host) await catalogue.remove(host.id);
}
