/**
 * Which connection of this World opens which share (openspec share-world,
 * D15). A container's name is chosen by each sharer, so two people may both
 * share a "pair-box": a received share is matched by its identity and this
 * World's own by the container it started. Views read the answer as the
 * published `connection_id` and never match names themselves.
 */
import type { PublicCoreConnectionProfile } from "../../connections/profiles";
import type { ShareRecord, SharesPort } from "../../storage/share-store";

export type ShareConnections = {
  /** The share a connection's container is in, or null. */
  shareAt(connectionId: string): ShareRecord | null;
  /** The connection that opens a share, or null while there is none. */
  connectionOf(share: ShareRecord): string | null;
};

export function createShareConnections(ports: {
  shares: Pick<SharesPort, "list" | "get">;
  coreList(): readonly PublicCoreConnectionProfile[];
}): ShareConnections {
  const shareOf = (profile: PublicCoreConnectionProfile) => {
    if (profile.type !== "container") return null;
    if (profile.share_role === "recipient")
      return profile.share_uid ? ports.shares.get(profile.share_uid) : null;
    return (
      ports.shares
        .list()
        .find(
          (share) =>
            share.role === "owner" &&
            share.state === "active" &&
            share.engine === profile.container_engine &&
            share.shareId === profile.share_id,
        ) ?? null
    );
  };
  return {
    shareAt(connectionId) {
      const profile = ports.coreList().find(({ id }) => id === connectionId);
      return profile ? shareOf(profile) : null;
    },
    connectionOf: ({ uid }) =>
      ports.coreList().find((profile) => shareOf(profile)?.uid === uid)?.id ??
      null,
  };
}
