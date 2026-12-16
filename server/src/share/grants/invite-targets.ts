/**
 * Where an invitation can go now (openspec share-world, D15): the service's
 * own decision, published as `share_invite` in `world.snapshot`, so every
 * view offers exactly the containers it would accept. A target names the
 * connection, its runtime generation and the engine's id of the container
 * running now; creating a share names all three, and the service checks
 * them again after its listener is up and right before it saves.
 */
import type {
  PublishedShareInvite,
  ShareInviteTarget,
} from "../../../../shared/shareGrants";
import type { ShareNetwork } from "../../../../shared/containerShare";
import type { ShareRecord } from "../../storage/share-store";
import type { PublishedConnection } from "../state-watch";
import type { OwnContainer } from "./commands";

const INVITE_WHY = {
  none: "Start a shared container first.",
  shared:
    "Every running container is already shared; revoke a share to invite someone else.",
  held: "What someone you shared a container with started may still run in it; stop the container first.",
  connecting:
    "World has not connected to the running container yet. Try again in a moment.",
} as const;

/** The containers an invitation can name now, and why none when none. */
export function shareInviteTargets(input: {
  /** This World's own shareable containers, by their connection. */
  own: readonly { connectionId: string; container: OwnContainer }[];
  /** The engine's id of the container running now, or null. */
  instance(container: OwnContainer): string | null;
  /** Its outbound network as World last read it, or null before a read (D11). */
  network(container: OwnContainer): ShareNetwork | null;
  /** The connections World publishes now. */
  connections: readonly Pick<
    PublishedConnection,
    "connection_id" | "generation" | "stale"
  >[];
  shares: readonly ShareRecord[];
  /** Whether a container may still run what someone shut out started. */
  holds(container: OwnContainer): boolean;
}): PublishedShareInvite {
  const running = input.own.flatMap(({ connectionId, container }) => {
    const id = input.instance(container);
    const network = input.network(container);
    return id && network ? [{ connectionId, container, id, network }] : [];
  });
  const shared = ({ engine, shareId }: OwnContainer) =>
    input.shares.some(
      (share) =>
        share.role === "owner" &&
        share.state === "active" &&
        share.engine === engine &&
        share.shareId === shareId,
    );
  const free = running.filter(({ container }) => !shared(container));
  const targets: ShareInviteTarget[] = free.flatMap(
    ({ connectionId, container, id, network }) => {
      if (input.holds(container)) return [];
      const connection = input.connections.find(
        (each) => each.connection_id === connectionId && !each.stale,
      );
      return connection
        ? [
            {
              connection_id: connectionId,
              generation: connection.generation,
              container_id: id,
              label: container.shareId,
              network,
            },
          ]
        : [];
    },
  );
  if (targets.length) return { targets, why: "" };
  if (!running.length) return { targets, why: INVITE_WHY.none };
  if (!free.length) return { targets, why: INVITE_WHY.shared };
  return {
    targets,
    why: free.every(({ container }) => input.holds(container))
      ? INVITE_WHY.held
      : INVITE_WHY.connecting,
  };
}

/** Whether `target` is still one the service would invite to. */
export const sameInviteTarget = (
  target: Pick<
    ShareInviteTarget,
    "connection_id" | "generation" | "container_id"
  >,
  invite: PublishedShareInvite,
): boolean =>
  invite.targets.some(
    (each) =>
      each.connection_id === target.connection_id &&
      each.generation === target.generation &&
      each.container_id === target.container_id,
  );
