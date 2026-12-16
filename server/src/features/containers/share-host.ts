/**
 * A started share container joins World as a herdr-core host (openspec
 * share-world, task 1.2). Its profile goes through the connection profile
 * service's own create and remove, the path Settings and the CLI use, so it
 * is saved in `connections.json`, published in `world.snapshot` and grouped
 * into its own island by `shared/hostGrouping.ts` like any other host.
 *
 * The profile keeps the engine, the share id and the engine's id of the
 * container it was added for; World derives the rest
 * (`containers/share-container.ts`, `herdr-core/container-transport.ts`).
 * Every command World runs in it names that id, so a container made again
 * under the name is never reached through an older host (R2-C2).
 */
import {
  CONTAINER_ENGINE_LABELS,
  type ContainerEngineId,
} from "../../../../shared/containerEngine";
import type { ShareAccess } from "../../../../shared/hostShare";
import type { ContainerCoreConnectionProfile } from "../../connections/container-profile";
import type { PublicCoreConnectionProfile } from "../../connections/profiles";
import { PlacementError, sameInstance } from "../../containers/placement";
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
  containerId?: string,
): ContainerCoreConnectionProfile {
  return {
    id: shareHostConnectionId(engine, shareId),
    label: `Shared container ${shareId} (${CONTAINER_ENGINE_LABELS[engine]})`,
    type: "container",
    runtime: "herdr-core",
    container_engine: engine,
    share_id: shareId,
    share_access: access,
    ...(containerId ? { container_id: containerId } : {}),
    auto_connect: true,
  };
}

/** A container host profile of this World's own, as the profile service lists it. */
export type OwnShareHost = Extract<
  PublicCoreConnectionProfile,
  { type: "container" }
>;

/** This World's own share host matching `matches`, if any. */
export function findShareHost(
  catalogue: Pick<ShareHostCatalogue, "coreList">,
  matches: (profile: ContainerCoreConnectionProfile) => boolean,
): OwnShareHost | undefined {
  // A container another person shared is never this computer's to manage.
  return catalogue
    .coreList()
    .find(
      (profile): profile is OwnShareHost =>
        profile.type === "container" &&
        profile.share_role !== "recipient" &&
        matches(profile),
    );
}

/**
 * Adds the share's core as a host for the container `instance`, or, when that
 * very container started again, connects the host World already has. A host
 * World kept for another container of the share (one removed outside World,
 * or a profile saved before the id was kept) is replaced. `current` reads the
 * engine once more just before the catalogue changes: when the name no
 * longer lists `instance`, the container was made again meanwhile and its
 * host is left alone. Returns the connection id.
 */
export async function addShareHost(
  catalogue: ShareHostCatalogue,
  engine: ContainerEngineId,
  shareId: string,
  access: ShareAccess,
  instance: { id: string; current(): Promise<boolean> },
): Promise<string> {
  const profile = shareHostProfile(engine, shareId, access, instance.id);
  const existing = findShareHost(
    catalogue,
    (each) => each.container_engine === engine && each.share_id === shareId,
  );
  if (!(await instance.current()))
    throw new PlacementError(
      "That container was removed and made again while it started, so World left its host alone.",
    );
  if (
    existing?.container_id &&
    sameInstance(existing.container_id, instance.id)
  ) {
    await catalogue.connect(existing.id);
    return existing.id;
  }
  if (existing) await catalogue.remove(existing.id);
  await catalogue.create(profile);
  return profile.id;
}

/**
 * Removes the host of the container `removedId` World just removed. A host
 * added for another container of that name (one made again since) is kept;
 * a host saved before the id was kept goes with the name, as it always did.
 */
export async function removeShareHost(
  catalogue: ShareHostCatalogue,
  engine: ContainerEngineId,
  containerName: string,
  removedId: string,
): Promise<void> {
  const host = findShareHost(
    catalogue,
    (each) =>
      each.container_engine === engine &&
      shareContainerName(each.share_id) === containerName &&
      (!each.container_id || sameInstance(each.container_id, removedId)),
  );
  if (host) await catalogue.remove(host.id);
}
