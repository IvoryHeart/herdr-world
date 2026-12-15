import type { ShareNetwork } from "../../../../shared/containerShare";
import type {
  PublishedShare,
  ShareInviteTarget,
  ShareScope,
} from "../../../../shared/shareGrants";
import { worldRuntimeStore } from "../runtimeStore";
import {
  bridgeShareCall,
  type ShareCall,
  type ShareSent,
  sendShare,
} from "./shareCommand";
import { holdSharePending } from "./shareGrantPending";
import { type PublishedShares, pendingKey } from "./sharePending";

/** What happens to the container when a share is revoked. */
type RevokeChoice = { container: "archive" } | { container: "destroy" };

/** The key a share's change is pending under; a new share has no id yet. */
export const shareKey = (uid: string | null) => pendingKey("shares", uid);

type ShareChangeField =
  | "create"
  | "accept"
  | "scopes"
  | "revoke"
  | "login_key"
  | "leave"
  | "network"
  | "invite_again"
  | "allow"
  | "deny";

/** The words shown while a change waits for World's publication. */
const PENDING_WORDS: Record<ShareChangeField, string> = {
  create: "Inviting…",
  accept: "Accepting…",
  scopes: "Saving permissions…",
  revoke: "Revoking…",
  login_key: "Sending your login key…",
  leave: "Taking it out of your World…",
  network: "Changing the network…",
  invite_again: "Making a new invitation…",
  allow: "Letting them in…",
  deny: "Saying no…",
};

/** The share a command changes, at the revision the view showed. */
type Shown = Pick<PublishedShare, "uid" | "revision">;

/**
 * Sends one share command (World's `world.command` on `shares` or `share`):
 * the answer is the service's reply when stored, else its own sentence.
 */
function send(
  call: ShareCall,
  source: PublishedShares,
  field: ShareChangeField,
  entity: { kind: "shares" } | { kind: "share"; uid: string },
  expected: string,
  value: unknown,
): Promise<ShareSent> {
  const uid = "uid" in entity ? entity.uid : null;
  return sendShare(
    call,
    holdSharePending(shareKey(uid), PENDING_WORDS[field], source),
    { entity, field, expected, value },
  );
}

/** The share changes, over one `call`. @internal Tests inject the call. */
export function shareGrantCommandsOver(
  call: ShareCall,
  source: PublishedShares = worldRuntimeStore,
) {
  return {
    /** Share one of this World's containers; the reply carries the link once. */
    invite: (
      target: ShareInviteTarget,
      scopes: readonly ShareScope[],
      network: ShareNetwork,
    ) =>
      send(call, source, "create", { kind: "shares" }, "", {
        connection_id: target.connection_id,
        generation: target.generation,
        container_id: target.container_id,
        scopes,
        network,
      }),
    /** Open an invitation link: join, and wait for the sharer to allow it. */
    accept: (invite: string) =>
      send(call, source, "accept", { kind: "shares" }, "", { invite }),
    /** A new link for an offer, which replaces the old; the reply carries it once. */
    inviteAgain: (share: Shown) =>
      send(
        call,
        source,
        "invite_again",
        { kind: "share", uid: share.uid },
        String(share.revision),
        "",
      ),
    /** Let in the World that opened the invitation, or not. */
    answer: (share: Shown, allow: boolean) =>
      send(
        call,
        source,
        allow ? "allow" : "deny",
        { kind: "share", uid: share.uid },
        String(share.revision),
        "",
      ),
    /** Give, or replace, the public key this person logs in with. */
    giveKey: (share: Shown, loginKey: string) =>
      send(
        call,
        source,
        "login_key",
        { kind: "share", uid: share.uid },
        String(share.revision),
        loginKey,
      ),
    /** End this World's part in a share someone else made, or remove one they ended. */
    leave: (share: Shown) =>
      send(
        call,
        source,
        "leave",
        { kind: "share", uid: share.uid },
        String(share.revision),
        "",
      ),
    /** Change the container's outbound network; World stops it for a new start. */
    network: (share: Shown, network: ShareNetwork) =>
      send(
        call,
        source,
        "network",
        { kind: "share", uid: share.uid },
        String(share.revision),
        network,
      ),
    /** Change what the other person may do. */
    scopes: (share: Shown, scopes: readonly ShareScope[]) =>
      send(
        call,
        source,
        "scopes",
        { kind: "share", uid: share.uid },
        String(share.revision),
        scopes,
      ),
    /** End the share; removing the container is sent as confirmed. */
    revoke: (share: Shown, choice: RevokeChoice) =>
      send(
        call,
        source,
        "revoke",
        { kind: "share", uid: share.uid },
        String(share.revision),
        choice.container === "destroy"
          ? { container: "destroy", confirmed: true }
          : { container: "archive" },
      ),
  };
}

export const shareGrantCommands = shareGrantCommandsOver(bridgeShareCall);
export type ShareGrantCommands = ReturnType<typeof shareGrantCommandsOver>;
