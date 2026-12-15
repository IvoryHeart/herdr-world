/**
 * What a person can fix while typing in the share dialogs. The checks use
 * the service's own rules (shared/shareGrants.ts); World still refuses
 * anything else in its own words.
 */
import { isLoginKey } from "../../../../shared/containerShare";
import {
  DRIVE_NEEDS_JOIN,
  drivesUnopened,
  type Invite,
  isDriving,
  parseInvite,
  parseScopes,
  type ShareInviteTarget,
  type ShareScope,
} from "../../../../shared/shareGrants";

export type InviteDraft = {
  /** The target as the service published it when chosen; null for none. */
  target: ShareInviteTarget | null;
  scopes: readonly ShareScope[];
};
export type InviteProblems = Partial<Record<"container" | "scopes", string>>;

/** The invitation to send, or what is wrong with each field. */
export function checkInvite(draft: InviteDraft):
  | {
      ok: true;
      target: ShareInviteTarget;
      scopes: ShareScope[];
    }
  | { ok: false; problems: InviteProblems } {
  const scopes = parseScopes(draft.scopes);
  const unopened = scopes !== null && drivesUnopened(scopes);
  if (draft.target && scopes && !unopened)
    return { ok: true, target: draft.target, scopes };
  return {
    ok: false,
    problems: {
      ...(draft.target ? {} : { container: "Choose a container." }),
      ...(scopes ? {} : { scopes: "Choose at least one permission." }),
      ...(unopened ? { scopes: DRIVE_NEEDS_JOIN } : {}),
    },
  };
}

const LOGIN_KEY_PROBLEM =
  "Paste one whole public key line, like ssh-ed25519 AAAA…. Never paste a private key.";

/** One public login key line to send, or what is wrong with it. */
export function checkLoginKey(
  draft: string,
): { ok: true; loginKey: string } | { ok: false; problem: string } {
  const loginKey = draft.trim();
  return isLoginKey(loginKey)
    ? { ok: true, loginKey }
    : { ok: false, problem: LOGIN_KEY_PROBLEM };
}

/** What the person pasted, or what the link that opened World carried. */
export type AcceptDraft = { invite: string };
export type AcceptProblems = Partial<Record<keyof AcceptDraft, string>>;

/** The invitation to open, or what is wrong with it. */
export function checkAccept(
  draft: AcceptDraft,
):
  | { ok: true; invite: string; read: Invite }
  | { ok: false; problems: AcceptProblems } {
  const invite = draft.invite.trim();
  const read = parseInvite(invite);
  return read
    ? { ok: true, invite, read }
    : {
        ok: false,
        problems: {
          invite:
            "Paste the whole invitation link the other person sent you; it starts with web+herdrworld:join/ or hw2.",
        },
      };
}

/** Whether a permission can be ticked beside these: driving needs `join`. */
export const mayTick = (scopes: readonly ShareScope[], scope: ShareScope) =>
  !isDriving(scope) || scopes.includes("join");

/**
 * A permission ticked or unticked, kept in `SHARE_SCOPES`' order by the
 * check. The two that drive go when the one that opens the container does.
 */
export function toggled(
  scopes: readonly ShareScope[],
  scope: ShareScope,
): ShareScope[] {
  const next = scopes.includes(scope)
    ? scopes.filter((each) => each !== scope)
    : [...scopes, scope];
  return next.filter((each) => mayTick(next, each));
}
