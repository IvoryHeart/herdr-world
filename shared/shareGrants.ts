/**
 * A share between two people's Worlds and what the other person may do in it
 * (openspec share-world, D14 and D15): the words both the service and every
 * view use. World publishes `shares` in `world.snapshot`; it names the other
 * World by a short fingerprint of its endpoint id, their scopes and the
 * fingerprints of the two public keys a login to the container uses, never
 * an invitation link, secret, address or private key.
 */
import type { ContainerEngineId } from "./containerEngine";
import {
  parseShareNetwork,
  SHARE_NETWORK_WORDS,
  type ShareNetwork,
} from "./containerShare";
import type { ShareAccess, ShareRole } from "./hostShare";
import type { Person } from "./shareTasks";

/**
 * What a grant may allow, each off unless granted, in the order shown.
 * Every share is listed in the other person's World with its state, scopes
 * and fingerprints whatever it allows. Only `join` opens the container: its
 * one account is full control of it, so no other scope ever does (design,
 * decision 7).
 */
export const SHARE_SCOPES = [
  "ask",
  "join",
  "drive:prompt",
  "drive:approve",
] as const;
export type ShareScope = (typeof SHARE_SCOPES)[number];

/** A share's identity: random, made by the sharer's World, held by both. */
export const SHARE_UID = /^s-[a-z0-9]{26}$/;

export const SHARE_STATES = ["active", "revoked"] as const;
export type ShareState = (typeof SHARE_STATES)[number];

/** Offered by the sharer, accepted by the person it names, or revoked. */
export const GRANT_STATES = ["offered", "accepted", "revoked"] as const;
export type GrantState = (typeof GRANT_STATES)[number];

/** A share as every view and the CLI read it. */
export type PublishedShare = {
  uid: string;
  /** This World's part: it started the container, or it was invited. */
  role: ShareRole;
  engine: ContainerEngineId;
  share_id: string;
  access: ShareAccess;
  /** The container's outbound network, as the other person accepted it or was last told. */
  network: ShareNetwork;
  state: ShareState;
  generation: number;
  /** The value a command carries back as shown. */
  revision: number;
  /**
   * The other World, as the fingerprint of its endpoint id
   * ({@link endpointFingerprint}); `invitation` while the sharer's grant is
   * only offered.
   */
  person: string;
  scopes: ShareScope[];
  grant: GrantState;
  /** This World's connection to the container; absent while it has none. */
  connection_id?: string;
  /** The other World's person, as tasks and drivers name them; absent until known. */
  member?: Person;
  /** The invited person's login key, as `ssh-keygen -lf` prints it; absent until given. */
  login_key?: string;
  /** The container's host key in the same form; absent until it was read. */
  host_key?: string;
  /** Why the other World can't be reached or can't reach this one now, in plain words. */
  problem?: string;
  /**
   * On the sharer's side: a World that opened the invitation and waits to be
   * allowed in. Absent while nobody did, and once allowed or denied.
   */
  pending?: PendingJoin;
  /** On the sharer's side: when the unused invitation stops working. */
  invite_expires_at?: number;
};

/** Who opened an invitation, as the sharer's World verified and shows them. */
export type PendingJoin = {
  /** The other World's person, in its own words. */
  member: Person;
  /** The fingerprint of its endpoint id, which the connection verified. */
  endpoint: string;
  /** The fingerprint of its login key; absent when it sent none. */
  login_key?: string;
  asked_at: number;
};

/** What a published share's `person` says while nobody was let in yet. */
export const INVITATION_PERSON = "invitation";

/** An iroh endpoint id: an ed25519 public key in 64 lowercase hex digits. */
export const ENDPOINT_ID = /^[0-9a-f]{64}$/;

/**
 * The short form of an endpoint id that two people can compare aloud: its
 * first 16 hex digits, in groups of four.
 */
export const endpointFingerprint = (endpoint: string): string =>
  (endpoint.slice(0, 16).match(/.{1,4}/g) ?? []).join("-");

/** The most characters of a published `problem`. */
export const SHARE_PROBLEM_LIMIT = 200;

/** What every revoke says, before and after. */
export const REVOKE_NOTE =
  "Copies the other person already pulled can't be recalled.";

const LOGIN =
  /^[^\s@\u0000-\u001f\u007f-\u009f]{1,128}@[a-z0-9][a-z0-9.-]{0,125}$/u;

/**
 * The login a share made before direct connections named its person by, as
 * stored then; null when it is not one. Such a share is only ever revoked.
 */
export function parseLegacyLogin(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const login = value.trim().toLowerCase();
  return LOGIN.test(login) ? login : null;
}

/** Scopes in their one order; null for an unknown or repeated one, or none. */
export function parseScopes(value: unknown): ShareScope[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const scopes = SHARE_SCOPES.filter((scope) => value.includes(scope));
  return scopes.length === value.length ? scopes : null;
}

/**
 * Whether scopes allow driving without `join`. Driving happens inside the
 * container, so without it the two drive scopes would allow nothing: the
 * browser doesn't offer that and the service refuses it.
 */
export const drivesUnopened = (scopes: readonly ShareScope[]): boolean =>
  !scopes.includes("join") && scopes.some(isDriving);

/** Whether a scope is one of the two that drive. */
export const isDriving = (scope: ShareScope): boolean =>
  scope.startsWith("drive:");

/** Why scopes that drive without `join` are refused, before and after sending. */
export const DRIVE_NEEDS_JOIN =
  "Driving needs the permission to open the container.";

export const isShareUid = (value: unknown): value is string =>
  typeof value === "string" && SHARE_UID.test(value);

/** A whole number from `least` up that JavaScript holds exactly. */
export const isCount = (value: unknown, least: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= least;

const isPublishedShare = (value: unknown): value is PublishedShare =>
  !!value && typeof value === "object" && isShareUid(Reflect.get(value, "uid"));

/**
 * The shares in a snapshot. They come from this World's own service, which
 * checks every stored row, so a replica only drops what has no share id.
 */
export const publishedShares = (value: unknown): PublishedShare[] | null =>
  Array.isArray(value) ? value.filter(isPublishedShare) : null;

/**
 * @internal
 * How many revoked shares `world.snapshot` carries, the most recently
 * changed first; older ones stay stored and `world.shares.revoked` reads them.
 */
export const RECENT_REVOKED_SHARES = 16;

/** The most rows one `world.shares.revoked` answer carries. */
export const REVOKED_SHARES_PAGE = 64;

/**
 * Splits shares into what a snapshot carries (every live share and the
 * {@link RECENT_REVOKED_SHARES} most recently revoked, in their stored
 * order) and the older revoked ones, most recent first.
 */
export function windowShares<
  T extends { uid: string; state: ShareState; updatedAt: number },
>(shares: readonly T[]): { shown: T[]; older: T[] } {
  const revoked = shares
    .filter(({ state }) => state === "revoked")
    .sort(
      (left, right) =>
        right.updatedAt - left.updatedAt || left.uid.localeCompare(right.uid),
    );
  const older = revoked.slice(RECENT_REVOKED_SHARES);
  const dropped = new Set(older);
  return { shown: shares.filter((share) => !dropped.has(share)), older };
}

/** What `herdr-world ls` and Settings say of the revoked shares not shown. */
export const olderRevokedLine = (count: number) =>
  `${count} older revoked ${count === 1 ? "share is" : "shares are"} kept; world.shares.revoked lists them.`;

/** Who the other World is, as a line names it: its name and fingerprint. */
export const otherWorldName = (share: PublishedShare): string =>
  share.member
    ? `${share.member.name} (World ${share.person})`
    : share.person === INVITATION_PERSON
      ? "the person you invite"
      : `World ${share.person}`;

/**
 * Where a share stands, in the words every view and the CLI use (one
 * derivation of the published facts, so the two never disagree).
 */
export function shareStatus(share: PublishedShare): string {
  if (share.state === "revoked" || share.grant === "revoked") return "Revoked";
  if (share.grant === "accepted")
    return share.role === "owner" || share.scopes.includes("join")
      ? "Accepted"
      : `Accepted; ${otherWorldName(share)} has not let you open the container`;
  if (share.role === "recipient")
    return `Waiting for ${otherWorldName(share)} to allow`;
  if (share.pending)
    return `${share.pending.member.name} (World ${share.pending.endpoint}) wants to join container ${share.share_id}`;
  return share.invite_expires_at === undefined
    ? "No open invitation; invite again"
    : "Invitation sent; waiting for them to open it";
}

/** What this World's person may do with a share now, from its published role and state. */
export type ShareActions = {
  /** Only the person who shared an active share changes or ends it. */
  change: boolean;
  /** The person invited gives their key, or leaves, while it is accepted. */
  answer: boolean;
  /** The person invited gives up waiting to be allowed in. */
  withdraw: boolean;
  /** A share the sharer ended leaves its host here until it is removed. */
  remove: boolean;
  /** A new invitation link, which replaces the old, while nobody was let in. */
  inviteAgain: boolean;
  /** The sharer lets the World that opened the invitation in, or not. */
  allow: boolean;
  deny: boolean;
};

export function shareActions(share: PublishedShare): ShareActions {
  const owner = share.role === "owner";
  const active = share.state === "active";
  const offered = owner && active && share.grant === "offered";
  return {
    change: owner && active,
    answer: !owner && active && share.grant === "accepted",
    withdraw: !owner && active && share.grant === "offered",
    remove: !owner && !active && share.connection_id !== undefined,
    inviteAgain: offered,
    allow: offered && share.pending !== undefined,
    deny: offered && share.pending !== undefined,
  };
}

/**
 * A container this World can invite a person to, as its service decided:
 * the connection, its runtime generation and the engine's id of the
 * container running now. Create names all three, and the service checks
 * them again before it saves anything.
 */
export type ShareInviteTarget = {
  connection_id: string;
  generation: number;
  container_id: string;
  label: string;
  /** The container's outbound network, which the invitation carries (D11). */
  network: ShareNetwork;
};

/** Where invitations can go now, and why nowhere when there are none. */
export type PublishedShareInvite = {
  targets: ShareInviteTarget[];
  why: string;
};

/** The published invite eligibility, or null when it isn't one. */
export function parseShareInvite(value: unknown): PublishedShareInvite | null {
  if (!value || typeof value !== "object") return null;
  const targets: unknown = Reflect.get(value, "targets");
  const why: unknown = Reflect.get(value, "why");
  if (!Array.isArray(targets) || typeof why !== "string") return null;
  const read: ShareInviteTarget[] = [];
  for (const entry of targets) {
    const row = entry && typeof entry === "object" ? entry : null;
    const [connection, container, label, generation, said] = [
      "connection_id",
      "container_id",
      "label",
      "generation",
      "network",
    ].map((name) => (row ? Reflect.get(row, name) : undefined));
    const network = parseShareNetwork(said);
    if (
      typeof connection !== "string" ||
      typeof container !== "string" ||
      typeof label !== "string" ||
      !isCount(generation, 0) ||
      !network
    )
      return null;
    read.push({
      connection_id: connection,
      generation,
      container_id: container,
      label,
      network,
    });
  }
  return { targets: read, why };
}

/** The scheme a link to join a share starts with; World registers it as an app. */
export const INVITE_SCHEME = "web+herdrworld:";
/** Where in the scheme a join goes. */
const JOIN = `${INVITE_SCHEME}join/`;
/** The invitation's own version: hw2 is the direct-connection one. */
const INVITE_PREFIX = "hw2";
/** 32 random bytes in base32 (RFC 4648, lower case, no padding). */
const INVITE_SECRET = /^[a-z2-7]{52}$/;

/**
 * What a link to join names: the share, the sharer's World, a one-time
 * secret and the container's outbound network, which the person sees before
 * joining. The link is the only thing that carries the secret.
 */
export type Invite = {
  uid: string;
  endpoint: string;
  secret: string;
  network: ShareNetwork;
};

export const formatInvite = ({ uid, endpoint, secret, network }: Invite) =>
  `${JOIN}${[INVITE_PREFIX, uid, endpoint, secret, network].join(".")}`;

/**
 * An invitation as the person opened or pasted it: the whole link, or only
 * its `hw2.` part; null for anything else.
 */
export function parseInvite(text: unknown): Invite | null {
  if (typeof text !== "string" || text.length > 300) return null;
  let said = text.trim();
  if (said.toLowerCase().startsWith(JOIN)) said = said.slice(JOIN.length);
  const [prefix, uid = "", endpoint = "", secret = "", word = "", ...rest] =
    said.split(".");
  const network = parseShareNetwork(word);
  return prefix === INVITE_PREFIX &&
    rest.length === 0 &&
    SHARE_UID.test(uid) &&
    ENDPOINT_ID.test(endpoint) &&
    INVITE_SECRET.test(secret) &&
    network
    ? { uid, endpoint, secret, network }
    : null;
}

/** One share in a line, for `herdr-world ls`. */
export function publishedShareLine(share: PublishedShare): string {
  const place = `Shared container ${share.share_id}`;
  const who = otherWorldName(share);
  if (share.state === "revoked")
    return `${place}: revoked (${share.role === "owner" ? "was shared with" : "was shared by"} ${who})${share.problem ? `; ${share.problem}` : ""}`;
  const words =
    share.role === "recipient"
      ? "shared by"
      : share.grant === "offered"
        ? "offered to"
        : "shared with";
  return [
    `${place}: ${words} ${who} (${share.scopes.join(", ")}); ${SHARE_NETWORK_WORDS[share.network].toLowerCase()}`,
    shareStatus(share),
    ...(share.pending?.login_key
      ? [`their login key ${share.pending.login_key}`]
      : []),
    ...(share.login_key ? [`login key ${share.login_key}`] : []),
    ...(share.host_key ? [`host key ${share.host_key}`] : []),
    ...(share.problem ? [share.problem] : []),
  ].join("; ");
}
