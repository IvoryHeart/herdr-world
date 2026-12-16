import type {
  PublishedContainer,
  WorldShareContainers,
} from "../../../../shared/shareContainers";
import type {
  ContainersList,
  ContainersWords,
  SharedContainer,
} from "./containersReply";

const sharedContainer = (container: PublishedContainer): SharedContainer => ({
  engine: container.engine,
  id: container.id,
  name: container.name,
  shareId: container.share_id,
  access: container.access,
  network: container.network,
  image: container.image,
  state: container.state,
  status: container.status,
});

/**
 * What the Containers screens show: the containers, kept volumes, the
 * engines that didn't answer and the image build come only from what World
 * published (one value for every browser and the CLI); the protections,
 * harnesses and what a build downloads are the service's fixed words. Until
 * World has published an inventory there is nothing to show, never a reply
 * of the window's own (R2-B2).
 */
export function inventoryList(
  words: ContainersWords | null,
  published: WorldShareContainers | undefined,
): ContainersList | null {
  if (!words || !published) return null;
  return {
    hardening: words.hardening,
    harnesses: words.harnesses,
    containers: published.containers.map(sharedContainer),
    unavailable: published.unavailable,
    retained: published.retained,
    omitted: published.omitted,
    image: {
      engines: published.images,
      building: published.building,
      note: words.image.note,
    },
  };
}
