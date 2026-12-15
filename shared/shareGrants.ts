/**
 * A share between two people's Worlds and what the other person may do in it
 * (openspec share-world, D14 and D15): the words both the service and every
 * view use. World publishes `shares` in `world.snapshot`; it names the other
 * person, their scopes and the fingerprints of the two public keys a login to
 * the container uses, never a computer, address, port or private key.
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
  /** The other person, and what the grant says. */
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
};

/** The most characters of a published `problem`. */
export const SHARE_PROBLEM_LIMIT = 200;

/** What every revoke says, before and after. */
export const REVOKE_NOTE =
  "Copies the other person already pulled can't be recalled.";

const LOGIN =
  /^[^\s@\u0000-\u001f\u007f-\u009f]{1,128}@[a-z0-9][a-z0-9.-]{0,125}$/u;

/** A person's Tailscale login, as compared and stored; null when it is not one. */
export function parseLogin(value: unknown): string | null {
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

/**
 * Where a share stands, in the words every view and the CLI use (one
 * derivation of the published facts, so the two never disagree).
 */
export function shareStatus(share: PublishedShare): string {
  if (share.state === "revoked" || share.grant === "revoked") return "Revoked";
  if (share.grant === "accepted")
    return share.role === "owner" || share.scopes.includes("join")
      ? "Accepted"
      : `Accepted; ${share.person} has not let you open the container`;
  return share.role === "owner"
    ? `Waiting for ${share.person} to accept`
    : "Waiting to be accepted";
}

/** What this World's person may do with a share now, from its published role and state. */
export type ShareActions = {
  /** Only the person who shared an active share changes or ends it. */
  change: boolean;
  /** The person invited gives their key, or leaves, while it is accepted. */
  answer: boolean;
  /** A share the sharer ended leaves its host here until it is removed. */
  remove: boolean;
  /** The invitation can be given again while it has not been accepted. */
  showInvitation: boolean;
};

export function shareActions(share: PublishedShare): ShareActions {
  const owner = share.role === "owner";
  const active = share.state === "active";
  return {
    change: owner && active,
    answer: !owner && active && share.grant === "accepted",
    remove: !owner && !active && share.connection_id !== undefined,
    showInvitation: owner && active && share.grant === "offered",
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

/**
 * The outbound network an invitation says the container has, so the person
 * sees it before accepting; null for text that doesn't end in one. The
 * service checks the whole invitation (`server/src/share/peer/protocol.ts`).
 */
export function invitationNetwork(text: string): ShareNetwork | null {
  const parts = text.trim().split(".");
  const last = parts.at(-1);
  return parts[0] === "hw1" && parts.length === 5
    ? parseShareNetwork(last)
    : null;
}

/** One share in a line, for `herdr-world ls`. */
export function publishedShareLine(share: PublishedShare): string {
  const place = `Shared container ${share.share_id}`;
  const who = share.member
    ? `${share.member.name} <${share.person}>`
    : share.person;
  if (share.state === "revoked")
    return `${place}: revoked (${share.role === "owner" ? "was shared with" : "was shared by"} ${who})`;
  const words =
    share.role === "recipient"
      ? "shared by"
      : share.grant === "offered"
        ? "offered to"
        : "shared with";
  return [
    `${place}: ${words} ${who} (${share.scopes.join(", ")}); ${SHARE_NETWORK_WORDS[share.network].toLowerCase()}`,
    shareStatus(share),
    ...(share.login_key ? [`login key ${share.login_key}`] : []),
    ...(share.host_key ? [`host key ${share.host_key}`] : []),
    ...(share.problem ? [share.problem] : []),
  ].join("; ");
}
