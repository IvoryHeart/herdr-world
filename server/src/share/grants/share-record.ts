/**
 * A stored share turned into the next change, what it tells the other World
 * and what World publishes (openspec share-world, D15).
 */
import {
  type ContainerEngineId,
  parseContainerEngine,
} from "../../../../shared/containerEngine";
import {
  parseShareNetwork,
  SHARE_ID,
  type ShareNetwork,
} from "../../../../shared/containerShare";
import {
  parseShareAccess,
  type ShareAccess,
} from "../../../../shared/hostShare";
import {
  isCount,
  type PublishedShare,
  parseScopes,
  SHARE_PROBLEM_LIMIT,
  type ShareScope,
} from "../../../../shared/shareGrants";
import { type Person, parsePerson } from "../../../../shared/shareTasks";
import { asRecord } from "../../containers/engine-call";
import { keyFingerprint, parseHostKey } from "../../containers/public-keys";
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
  network: share.network,
  generation: share.generation,
  state: share.state,
  port: share.port,
  grant: share.grant,
  // A containment World still owes goes on with every change.
  containment: share.containment ?? null,
});

/** The share ended: one generation later, so nothing of the old one counts. */
export const revokedChange = (share: ShareRecord): ShareChange => ({
  ...changeOf(share),
  generation: share.generation + 1,
  state: "revoked",
  // No login is let in again, so the key that would be is not kept.
  grant: { ...share.grant, state: "revoked", loginKey: null },
});

/** As every view reads it: no computer, port or address, and no whole key. */
export const publishedShare = (
  share: ShareRecord,
  problem: string | null,
  connectionId: string | null,
): PublishedShare => ({
  uid: share.uid,
  role: share.role,
  engine: share.engine,
  share_id: share.shareId,
  access: share.access,
  network: share.network,
  state: share.state,
  generation: share.generation,
  revision: share.revision,
  person: share.grant.person,
  scopes: share.grant.scopes,
  grant: share.grant.state,
  ...(connectionId ? { connection_id: connectionId } : {}),
  ...(share.grant.member ? { member: share.grant.member } : {}),
  ...(share.grant.loginKey
    ? { login_key: keyFingerprint(share.grant.loginKey) }
    : {}),
  ...(share.grant.hostKey
    ? { host_key: keyFingerprint(share.grant.hostKey) }
    : {}),
  ...(problem ? { problem: problem.slice(0, SHARE_PROBLEM_LIMIT) } : {}),
});

/** What the sharer's World tells the person it shared with. */
export type ShareTerms = {
  engine: ContainerEngineId;
  share_id: string;
  access: ShareAccess;
  /** The container's outbound network now (D11). */
  network: ShareNetwork;
  generation: number;
  scopes: ShareScope[];
  /** The sharer as tasks and drivers name them; absent while unknown. */
  member?: Person;
  /** The container's host key, once read; only for a person who may join. */
  host_key?: string;
};

export const shareTerms = (
  share: ShareRecord,
  me: Person | null,
): ShareTerms => ({
  engine: share.engine,
  share_id: share.shareId,
  access: share.access,
  network: share.network,
  generation: share.generation,
  scopes: share.grant.scopes,
  ...(me ? { member: me } : {}),
  ...(share.grant.hostKey && share.grant.scopes.includes("join")
    ? { host_key: share.grant.hostKey }
    : {}),
});

/** The other World's words, or null when any of them is not one World knows. */
export function parseShareTerms(value: unknown): ShareTerms | null {
  const terms = asRecord(value);
  const engine = parseContainerEngine(terms?.engine);
  const access = parseShareAccess(terms?.access);
  const scopes = parseScopes(terms?.scopes);
  // A World from before the setting only ever had none.
  const network =
    terms?.network === undefined ? "none" : parseShareNetwork(terms.network);
  const { share_id: shareId, generation, member, host_key: key } = terms ?? {};
  const who = member === undefined ? undefined : parsePerson(member);
  const hostKey = key === undefined ? undefined : parseHostKey(key);
  return who !== null &&
    hostKey !== null &&
    engine &&
    access &&
    network &&
    scopes &&
    typeof shareId === "string" &&
    SHARE_ID.test(shareId) &&
    isCount(generation, 1)
    ? {
        engine,
        share_id: shareId,
        access,
        network,
        generation,
        scopes,
        ...(who ? { member: who } : {}),
        ...(hostKey ? { host_key: hostKey } : {}),
      }
    : null;
}
