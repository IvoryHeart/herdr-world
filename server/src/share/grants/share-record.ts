/**
 * A stored share turned into the next change, what it tells the other World
 * and what World publishes (openspec share-world, D15).
 */
import {
  type ContainerEngineId,
  parseContainerEngine,
} from "../../../../shared/containerEngine";
import { SHARE_ID } from "../../../../shared/containerShare";
import {
  parseShareAccess,
  type ShareAccess,
} from "../../../../shared/hostShare";
import {
  isCount,
  type PublishedShare,
  parseScopes,
  type ShareScope,
} from "../../../../shared/shareGrants";
import { asRecord } from "../../containers/engine-call";
import type { ShareChange, ShareRecord } from "../../storage/share-store";

export const NOT_STORED = "World couldn't save the change, so it made none.";

/** The shared container as history lines and answers name it. */
export const boxOf = (container: { shareId: string }) =>
  `container ${container.shareId}`;

/** The part of a stored share that a change carries on. */
export const changeOf = (share: ShareRecord): ShareChange => ({
  uid: share.uid,
  role: share.role,
  engine: share.engine,
  shareId: share.shareId,
  access: share.access,
  generation: share.generation,
  state: share.state,
  port: share.port,
  grant: share.grant,
});

/** The share ended: one generation later, so nothing of the old one counts. */
export const revokedChange = (share: ShareRecord): ShareChange => ({
  ...changeOf(share),
  generation: share.generation + 1,
  state: "revoked",
  grant: { ...share.grant, state: "revoked" },
});

/** As every view reads it: no computer, port or address. */
export const publishedShare = (share: ShareRecord): PublishedShare => ({
  uid: share.uid,
  role: share.role,
  engine: share.engine,
  share_id: share.shareId,
  access: share.access,
  state: share.state,
  generation: share.generation,
  revision: share.revision,
  person: share.grant.person,
  scopes: share.grant.scopes,
  grant: share.grant.state,
});

/** What the sharer's World tells the person it shared with. */
export type ShareTerms = {
  engine: ContainerEngineId;
  share_id: string;
  access: ShareAccess;
  generation: number;
  scopes: ShareScope[];
};

export const shareTerms = (share: ShareRecord): ShareTerms => ({
  engine: share.engine,
  share_id: share.shareId,
  access: share.access,
  generation: share.generation,
  scopes: share.grant.scopes,
});

/** The other World's words, or null when any of them is not one World knows. */
export function parseShareTerms(value: unknown): ShareTerms | null {
  const terms = asRecord(value);
  const engine = parseContainerEngine(terms?.engine);
  const access = parseShareAccess(terms?.access);
  const scopes = parseScopes(terms?.scopes);
  const { share_id: shareId, generation } = terms ?? {};
  return engine &&
    access &&
    scopes &&
    typeof shareId === "string" &&
    SHARE_ID.test(shareId) &&
    isCount(generation, 1)
    ? { engine, share_id: shareId, access, generation, scopes }
    : null;
}
