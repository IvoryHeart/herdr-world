/**
 * A share between two people's Worlds and what the other person may do in it
 * (openspec share-world, D14 and D15): the words both the service and every
 * view use. World publishes `shares` in `world.snapshot`; it names the other
 * person and their scopes, never a computer, address, port or key.
 */
import type { ContainerEngineId } from "./containerEngine";
import type { ShareAccess, ShareRole } from "./hostShare";
import type { WorldShareTasks } from "./shareTasks";

/** What a grant may allow, each off unless granted, in the order shown. */
export const SHARE_SCOPES = [
  "view",
  "ask",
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
  state: ShareState;
  generation: number;
  /** The value a command carries back as shown. */
  revision: number;
  /** The other person, and what the grant says. */
  person: string;
  scopes: ShareScope[];
  grant: GrantState;
};

/** What World publishes of shared containers, as a replica holds it. */
export type WorldSharing = {
  /** Each shared container's tasks and this World's person. */
  shareTasks?: WorldShareTasks;
  /** Each share with another person. */
  shares?: PublishedShare[];
};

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

/** One share in a line, for `herdr-world ls`. */
export function publishedShareLine(share: PublishedShare): string {
  const place = `Shared container ${share.share_id}`;
  if (share.state === "revoked")
    return `${place}: revoked (${share.role === "owner" ? "was shared with" : "was shared by"} ${share.person})`;
  return share.role === "owner"
    ? `${place}: ${share.grant === "offered" ? "offered to" : "shared with"} ${share.person} (${share.scopes.join(", ")})`
    : `${place}: shared by ${share.person} (${share.scopes.join(", ")})`;
}
