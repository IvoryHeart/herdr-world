/**
 * Which connection of this World opens which share (openspec share-world,
 * D15). A container's name is chosen by each sharer, so two people may both
 * share a "pair-box": a received share is matched by its identity and this
 * World's own by the container it started. Views read the answer as the
 * published `connection_id` and never match names themselves.
 *
 * Nothing here reads the whole share history (R3-15): a connection's share
 * is one indexed read, and a publication joins its one list of shares with
 * lookups built once from the connections.
 */
import type { PublicCoreConnectionProfile } from "../../connections/profiles";
import type { ShareRecord, SharesPort } from "../../storage/share-store";

export type ShareConnections = {
  /** The share a connection's container is in, or null. */
  shareAt(connectionId: string): ShareRecord | null;
  /** The connection that opens a share, or null while there is none. */
  connectionOf(share: ShareRecord): string | null;
  /**
   * `connectionOf` for many shares at once: the connections are read once,
   * then each share is a lookup.
   */
  connections(): (share: ShareRecord) => string | null;
  /**
   * Whether the share a connection's container is in now still stands, as
   * a check for later: one indexed read each time. A container shared with
   * nobody has none to lose.
   */
  standing(connectionId: string): () => boolean;
};

const containerKey = (engine: string, shareId: string) =>
  `${engine}\u0000${shareId}`;

export function createShareConnections(ports: {
  shares: Pick<SharesPort, "get" | "activeOwned">;
  coreList(): readonly PublicCoreConnectionProfile[];
}): ShareConnections {
  const shareOf = (profile: PublicCoreConnectionProfile) => {
    if (profile.type !== "container") return null;
    if (profile.share_role === "recipient")
      return profile.share_uid ? ports.shares.get(profile.share_uid) : null;
    return ports.shares.activeOwned(profile.container_engine, profile.share_id);
  };
  function connections() {
    const received = new Map<string, string>();
    const own = new Map<string, string>();
    for (const profile of ports.coreList()) {
      if (profile.type !== "container") continue;
      if (profile.share_role === "recipient") {
        if (profile.share_uid && !received.has(profile.share_uid))
          received.set(profile.share_uid, profile.id);
      } else {
        const key = containerKey(profile.container_engine, profile.share_id);
        if (!own.has(key)) own.set(key, profile.id);
      }
    }
    return (share: ShareRecord): string | null =>
      share.role === "recipient"
        ? (received.get(share.uid) ?? null)
        : share.state === "active"
          ? (own.get(containerKey(share.engine, share.shareId)) ?? null)
          : null;
  }
  const shareAt = (connectionId: string) => {
    const profile = ports.coreList().find(({ id }) => id === connectionId);
    return profile ? shareOf(profile) : null;
  };
  return {
    shareAt,
    connectionOf: (share) => connections()(share),
    connections,
    standing(connectionId) {
      const share = shareAt(connectionId);
      const uid = share?.state === "active" ? share.uid : null;
      return () => uid === null || ports.shares.get(uid)?.state === "active";
    },
  };
}
