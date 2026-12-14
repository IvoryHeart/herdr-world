/**
 * What a share's grant lets its recipient drive (openspec share-world, D9 and
 * D15). Tasks and drivers name a person by their World and a grant by their
 * Tailscale login; the accept exchange ties the two, and this is where it
 * counts:
 *
 * - the sharer's World lets its person agree to the recipient driving their
 *   agent only within the grant. The sharer's World enforces this;
 * - the recipient's World takes a terminal, and types into it, only within
 *   the grant. That is coordination: with one shared account the recipient
 *   can type into the container's terminals, or write its drivers file,
 *   without any World, so for them `join` alone already is full control.
 */
import {
  type DriveScope,
  driveScopeWords,
} from "../../../../shared/shareDrivers";
import { samePerson } from "../../../../shared/shareTasks";
import type { PublicCoreConnectionProfile } from "../../connections/profiles";
import { isLiveGrant, type ShareRecord } from "../../storage/share-store";
import type { SharesPort } from "../../storage/share-store";
import type { ShareDriverCommand } from "../drivers/commands";

export type DriveLimits = {
  /** Why the grant doesn't allow a driver command, or null. */
  command(command: ShareDriverCommand): string | null;
  /** Why the grant no longer covers a lock's scopes there, or null. */
  scopes(connectionId: string, scopes: readonly DriveScope[]): string | null;
};

export function createDriveLimits(ports: {
  shares: Pick<SharesPort, "list" | "get">;
  coreList(): readonly PublicCoreConnectionProfile[];
}): DriveLimits {
  /** The active share a connection's container is in, or null. */
  const shareAt = (connectionId: string): ShareRecord | null => {
    const profile = ports.coreList().find(({ id }) => id === connectionId);
    if (profile?.type !== "container") return null;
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
  const beyond = (share: ShareRecord, scopes: readonly DriveScope[]) =>
    isLiveGrant(share)
      ? scopes.filter((scope) => !share.grant.scopes.includes(scope))
      : [...scopes];

  const limits: DriveLimits = {
    scopes(connectionId, scopes) {
      const share = shareAt(connectionId);
      if (share?.role !== "recipient") return null;
      const missing = beyond(share, scopes);
      return missing.length
        ? `${share.grant.person} hasn't let you drive here for ${driveScopeWords(missing)}.`
        : null;
    },
    command({ entity, ...command }) {
      if (command.field === "take")
        return limits.scopes(entity.connection_id, command.value.scopes);
      if (command.field !== "agree") return null;
      const share = shareAt(entity.connection_id);
      if (share?.role !== "owner") return null;
      const { person, member } = share.grant;
      if (!member || !samePerson(member, command.value.to))
        return `This container is shared with ${person} only; you can agree to nobody else driving here.`;
      const missing = beyond(share, command.value.scopes);
      return missing.length
        ? `What you share with ${person} doesn't include driving for ${driveScopeWords(missing)}; change the share first.`
        : null;
    },
  };
  return limits;
}
