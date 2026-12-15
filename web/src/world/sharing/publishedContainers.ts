import type {
  PublishedContainer,
  WorldShareContainers,
} from "../../../../shared/shareContainers";
import type { ContainersList, SharedContainer } from "./containersReply";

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
 * What the Containers screens show: the containers, the engines that didn't
 * answer and the image build come from what World published (one value for
 * every browser and the CLI); the protections, harnesses and what a build
 * downloads are the service's static words from its last reply. Before World
 * has published an inventory, the reply's own are shown.
 */
export function inventoryList(
  reply: ContainersList,
  published: WorldShareContainers | undefined,
): ContainersList {
  if (!published) return reply;
  return {
    ...reply,
    containers: published.containers.map(sharedContainer),
    unavailable: published.unavailable,
    image: {
      engines: published.images,
      building: published.building,
      note: reply.image.note,
    },
  };
}
