import type { ShareNetwork } from "../../../../shared/containerShare";
import type {
  PublishedShare,
  ShareInviteTarget,
  ShareScope,
} from "../../../../shared/shareGrants";
import { worldRuntimeStore } from "../runtimeStore";
import { fields, text } from "./replyReading";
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
  | "network";

/** The words shown while a change waits for World's publication. */
const PENDING_WORDS: Record<ShareChangeField, string> = {
  create: "Inviting…",
  accept: "Accepting…",
  scopes: "Saving permissions…",
  revoke: "Revoking…",
  login_key: "Sending your login key…",
  leave: "Taking it out of your World…",
  network: "Changing the network…",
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
    /** Share one of this World's containers with a person. */
    invite: (
      target: ShareInviteTarget,
      person: string,
      scopes: readonly ShareScope[],
      network: ShareNetwork,
    ) =>
      send(call, source, "create", { kind: "shares" }, "", {
        connection_id: target.connection_id,
        generation: target.generation,
        container_id: target.container_id,
        person,
        scopes,
        network,
      }),
    /** Take up an invitation from the person it is expected from. */
    accept: (invite: string, person: string, loginKey: string | null) =>
      send(call, source, "accept", { kind: "shares" }, "", {
        invite,
        person,
        ...(loginKey ? { login_key: loginKey } : {}),
      }),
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
    /** The invitation of a share still only offered, to give again. */
    invitation: async (uid: string): Promise<string> =>
      text(fields(await call("world.shares.invite", { uid })).invite),
  };
}

export const shareGrantCommands = shareGrantCommandsOver(bridgeShareCall);
export type ShareGrantCommands = ReturnType<typeof shareGrantCommandsOver>;
