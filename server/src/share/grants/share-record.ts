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
  endpointFingerprint,
  INVITATION_PERSON,
  isCount,
  type PublishedShare,
  parseScopes,
  SHARE_PROBLEM_LIMIT,
  type ShareScope,
} from "../../../../shared/shareGrants";
import { type Person, parsePerson } from "../../../../shared/shareTasks";
import { asRecord } from "../../containers/engine-call";
import { keyFingerprint, parseHostKey } from "../../containers/public-keys";
import {
  isLegacyGrant,
  type ShareChange,
  type ShareRecord,
} from "../../storage/share-store";
import { INVITE_LIFETIME_MS } from "../peer/protocol";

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
  grant: share.grant,
  // A containment World still owes goes on with every change.
  containment: share.containment ?? null,
});

/** The share ended: one generation later, so nothing of the old one counts. */
export const revokedChange = (share: ShareRecord): ShareChange => ({
  ...changeOf(share),
  generation: share.generation + 1,
  state: "revoked",
  // No login is let in again, so the key that would be is not kept; an
  // unused invitation and a World still waiting go with it.
  grant: {
    ...share.grant,
    state: "revoked",
    loginKey: null,
    invite: null,
    pending: null,
  },
});

/** Why a share made under the Tailscale route was revoked when World upgraded. */
export const LEGACY_SHARE = "Made with Tailscale: share again.";

/** Who a published share names: the other World's fingerprint, or the invitation. */
const personOf = ({ grant }: ShareRecord): string =>
  grant.node
    ? endpointFingerprint(grant.node)
    : isLegacyGrant(grant)
      ? grant.person
      : INVITATION_PERSON;

/**
 * As every view reads it: no secret, link, address or whole key. An
 * invitation or a waiting World is shown only while it may still be used.
 */
export const publishedShare = (
  share: ShareRecord,
  problem: string | null,
  connectionId: string | null,
  now: number,
): PublishedShare => {
  const { invite, pending } = share.grant;
  const live = share.state === "active";
  const why = problem ?? (isLegacyGrant(share.grant) ? LEGACY_SHARE : null);
  return {
    uid: share.uid,
    role: share.role,
    engine: share.engine,
    share_id: share.shareId,
    access: share.access,
    network: share.network,
    state: share.state,
    generation: share.generation,
    revision: share.revision,
    person: personOf(share),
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
    ...(why ? { problem: why.slice(0, SHARE_PROBLEM_LIMIT) } : {}),
    ...(live && invite && invite.expiresAt > now
      ? { invite_expires_at: invite.expiresAt }
      : {}),
    ...(live &&
    pending &&
    !pending.refused &&
    pending.askedAt + INVITE_LIFETIME_MS > now
      ? {
          pending: {
            member: pending.member,
            endpoint: endpointFingerprint(pending.endpoint),
            ...(pending.loginKey
              ? { login_key: keyFingerprint(pending.loginKey) }
              : {}),
            asked_at: pending.askedAt,
          },
        }
      : {}),
  };
};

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
  /** While the sharer has not allowed this World in yet. */
  pending?: true;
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
  ...(share.grant.state === "accepted" &&
  share.grant.hostKey &&
  share.grant.scopes.includes("join")
    ? { host_key: share.grant.hostKey }
    : {}),
  ...(share.grant.state === "accepted" ? {} : { pending: true as const }),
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
  const {
    share_id: shareId,
    generation,
    member,
    host_key: key,
    pending,
  } = terms ?? {};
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
    isCount(generation, 1) &&
    (pending === undefined || pending === true)
    ? {
        engine,
        share_id: shareId,
        access,
        network,
        generation,
        scopes,
        ...(who ? { member: who } : {}),
        ...(hostKey ? { host_key: hostKey } : {}),
        ...(pending ? { pending: true as const } : {}),
      }
    : null;
}

/** The other person, as history lines and answers name them. */
export const whoOf = ({ grant }: Pick<ShareRecord, "grant">): string => {
  const world = grant.node ? `World ${endpointFingerprint(grant.node)}` : null;
  if (grant.member)
    return world ? `${grant.member.name} (${world})` : grant.member.name;
  return world ?? (isLegacyGrant(grant) ? grant.person : "the person invited");
};
