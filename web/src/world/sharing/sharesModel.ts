/**
 * The shares as the Containers panel shows them (openspec share-world, D15):
 * read from World's published `shares` and host grouping, never derived from
 * anything else. What a person may do to a share follows from its published
 * role and state, the same ones the service checks again on every command.
 */
import {
  SHARE_NETWORK_WORDS,
  type ShareNetwork,
} from "../../../../shared/containerShare";
import type { HostGrouping } from "../../../../shared/hostGrouping";
import type { PublishedShare } from "../../../../shared/shareGrants";
import type { SharedContainer } from "./containersReply";
import { scopeLabel } from "./shareScopeWords";

/** One share as a row. */
export type ShareRow = {
  share: PublishedShare;
  /** Who shares what with whom, in plain words. */
  headline: string;
  /** Where the share stands. */
  status: string;
  /** What the person invited may do, by name. */
  permissions: string;
  /** The container's outbound network, by name. */
  network: string;
  /** Only the person who shared an active share changes or ends it. */
  mayChange: boolean;
  /** The person invited gives their key, or leaves, while it is active. */
  mayAnswer: boolean;
  /** A share the sharer ended leaves its host here until it is removed. */
  mayRemove: boolean;
  /** The invitation can be given again while it has not been accepted. */
  mayShowInvitation: boolean;
};

function statusOf(share: PublishedShare): string {
  if (share.state === "revoked") return "Revoked";
  if (share.grant === "accepted")
    return share.role === "owner" || share.scopes.includes("join")
      ? "Accepted"
      : `Accepted; ${share.person} has not let you open the container`;
  if (share.grant === "revoked") return "Revoked";
  return share.role === "owner"
    ? `Waiting for ${share.person} to accept`
    : "Waiting to be accepted";
}

/** A share as a row for this World's own part in it. */
function shareRowOf(share: PublishedShare): ShareRow {
  const owner = share.role === "owner";
  const active = share.state === "active";
  const headline = owner
    ? `You ${active ? "share" : "shared"} ${share.share_id} with ${share.person}`
    : `${share.person} ${active ? "shares" : "shared"} ${share.share_id} with you`;
  return {
    share,
    headline,
    status: statusOf(share),
    permissions: `${owner ? "They" : "You"} may: ${share.scopes.map(scopeLabel).join(", ")}`,
    network: SHARE_NETWORK_WORDS[share.network],
    mayChange: owner && active,
    mayAnswer: !owner && active && share.grant === "accepted",
    mayRemove: !owner && !active && share.connection_id !== undefined,
    mayShowInvitation: owner && active && share.grant === "offered",
  };
}

/** Active shares first, then the ones that ended; each in the order published. */
export const shareRows = (shares: readonly PublishedShare[] | undefined) =>
  [...(shares ?? [])]
    .sort(
      (left, right) =>
        Number(left.state === "revoked") - Number(right.state === "revoked"),
    )
    .map(shareRowOf);

/** A container this World can invite a person to. */
export type InviteTarget = {
  connectionId: string;
  label: string;
  /** Its outbound network, which the invitation carries. */
  network: ShareNetwork;
};

/**
 * The containers an invitation can name: running ones World started, that
 * are connected as hosts and not already shared. `why` says what is missing
 * when there are none.
 */
export function inviteTargets(
  containers: readonly SharedContainer[],
  grouping: Pick<HostGrouping, "hosts"> | undefined,
  shares: readonly PublishedShare[] | undefined,
): { targets: InviteTarget[]; why: string } {
  const running = containers.filter((each) => each.state === "running");
  const shared = (container: SharedContainer) =>
    (shares ?? []).some(
      (share) =>
        share.role === "owner" &&
        share.state === "active" &&
        share.engine === container.engine &&
        share.share_id === container.shareId,
    );
  const targets = running.flatMap((container) => {
    if (shared(container)) return [];
    const host = grouping?.hosts.find(
      ({ share }) =>
        share?.role === "owner" &&
        share.shareId === container.shareId &&
        share.engine === container.engine,
    );
    const member = host?.members.find(
      ({ runtime }) => runtime === "herdr-core",
    );
    return member
      ? [
          {
            connectionId: member.connection_id,
            label: container.shareId,
            network: container.network,
          },
        ]
      : [];
  });
  if (targets.length) return { targets, why: "" };
  if (!running.length)
    return { targets, why: "Start a shared container first." };
  return {
    targets,
    why: running.every(shared)
      ? "Every running container is already shared; revoke a share to invite someone else."
      : "World has not connected to the running container yet. Try again in a moment.",
  };
}
