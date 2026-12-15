/**
 * The share a host group publishes (openspec share-world, tasks 2.3 and 2.9):
 * a shared container's host says that it is shared, this World's role in the
 * share and the share's access mode. World derives it once from the host's
 * profile (`shared/hostGrouping.ts`), publishes it in `world.snapshot` and
 * every view and the CLI only display it.
 */
import type { ContainerEngineId } from "./containerEngine";
import { parseContainerEngine } from "./containerEngine";
import { SHARE_ID } from "./containerShare";

const SHARE_ACCESS_MODES = ["shared-account", "per-person"] as const;
export type ShareAccess = (typeof SHARE_ACCESS_MODES)[number];

/** This World's part in a share: it started it, or it was invited into it. */
const SHARE_ROLES = ["owner", "recipient"] as const;
export type ShareRole = (typeof SHARE_ROLES)[number];

/** A host's share: present on a shared container's host and on no other. */
export type HostShare = {
  shareId: string;
  role: ShareRole;
  access: ShareAccess;
  engine: ContainerEngineId;
};

/** Each mode's short name for marks and the CLI. */
const SHARE_ACCESS_LABELS: Record<ShareAccess, string> = {
  "shared-account": "shared account",
  "per-person": "per person",
};

/** What a mode means for the people in the share (design D8). */
const SHARE_ACCESS_NOTES: Record<ShareAccess, string> = {
  "shared-account":
    "One account for everyone in the share: trusted teammates only.",
  "per-person": "Each person has their own account in the container.",
};

export const parseShareAccess = (value: unknown): ShareAccess | null =>
  SHARE_ACCESS_MODES.find((mode) => mode === value) ?? null;

export const parseShareRole = (value: unknown): ShareRole | null =>
  SHARE_ROLES.find((role) => role === value) ?? null;

/** The mark's text: that the host is shared, and how. */
export const shareMarkText = (share: HostShare): string =>
  `Shared · ${SHARE_ACCESS_LABELS[share.access]}`;

/** Who shares with whom, in the owner's own words and the invitee's. */
const SHARE_ROLE_TEXT: Record<ShareRole, string> = {
  owner: "you share it with people you invited",
  recipient: "someone shares it with you",
};

/** The mark's tooltip and accessible detail, with the mode's meaning. */
export const shareDetail = (share: HostShare): string =>
  `Shared container ${share.shareId}: ${SHARE_ROLE_TEXT[share.role]}. ${SHARE_ACCESS_NOTES[share.access]}`;

/** A published share; null when any field is missing or not one of its values. */
export function parseHostShare(value: unknown): HostShare | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  const role = parseShareRole(item.role);
  const access = parseShareAccess(item.access);
  const engine = parseContainerEngine(item.engine);
  const { shareId } = item;
  return role &&
    access &&
    engine &&
    typeof shareId === "string" &&
    SHARE_ID.test(shareId)
    ? { shareId, role, access, engine }
    : null;
}
