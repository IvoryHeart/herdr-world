/**
 * What a person can fix while typing in the share dialogs. The checks use
 * the service's own rules (shared/shareGrants.ts); World still refuses
 * anything else in its own words.
 */
import { isLoginKey } from "../../../../shared/containerShare";
import {
  DRIVE_NEEDS_JOIN,
  drivesUnopened,
  isDriving,
  parseLogin,
  parseScopes,
  type ShareInviteTarget,
  type ShareScope,
} from "../../../../shared/shareGrants";

const LOGIN_PROBLEM =
  "Use their Tailscale login, like name@example.com (the address they sign in to Tailscale with).";

export type InviteDraft = {
  /** The target as the service published it when chosen; null for none. */
  target: ShareInviteTarget | null;
  person: string;
  scopes: readonly ShareScope[];
};
export type InviteProblems = Partial<
  Record<"container" | "person" | "scopes", string>
>;

/** The invitation to send, or what is wrong with each field. */
export function checkInvite(draft: InviteDraft):
  | {
      ok: true;
      target: ShareInviteTarget;
      person: string;
      scopes: ShareScope[];
    }
  | { ok: false; problems: InviteProblems } {
  const person = parseLogin(draft.person);
  const scopes = parseScopes(draft.scopes);
  const unopened = scopes !== null && drivesUnopened(scopes);
  if (draft.target && person && scopes && !unopened)
    return { ok: true, target: draft.target, person, scopes };
  return {
    ok: false,
    problems: {
      ...(draft.target ? {} : { container: "Choose a container." }),
      ...(person ? {} : { person: LOGIN_PROBLEM }),
      ...(scopes ? {} : { scopes: "Choose at least one permission." }),
      ...(unopened ? { scopes: DRIVE_NEEDS_JOIN } : {}),
    },
  };
}

const LOGIN_KEY_PROBLEM =
  "Paste one whole public key line, like ssh-ed25519 AAAA…. Never paste a private key.";

/** @internal One public login key line to send, or what is wrong with it. */
export function checkLoginKey(
  draft: string,
): { ok: true; loginKey: string } | { ok: false; problem: string } {
  const loginKey = draft.trim();
  return isLoginKey(loginKey)
    ? { ok: true, loginKey }
    : { ok: false, problem: LOGIN_KEY_PROBLEM };
}

export type AcceptDraft = {
  invite: string;
  person: string;
  /** Their own public login key; empty when it is given later. */
  loginKey: string;
};
export type AcceptProblems = Partial<Record<keyof AcceptDraft, string>>;

/** The most an invitation holds (server/src/share/grants/command.ts). */
const INVITE_LONGEST = 200;

/** The acceptance to send, or what is wrong with each field. */
export function checkAccept(
  draft: AcceptDraft,
):
  | { ok: true; invite: string; person: string; loginKey: string | null }
  | { ok: false; problems: AcceptProblems } {
  const invite = draft.invite.trim();
  const person = parseLogin(draft.person);
  const invited = invite.length > 0 && invite.length <= INVITE_LONGEST;
  const loginKey = draft.loginKey.trim();
  const keyed = !loginKey || checkLoginKey(loginKey).ok;
  if (invited && person && keyed)
    return { ok: true, invite, person, loginKey: loginKey || null };
  return {
    ok: false,
    problems: {
      ...(invited
        ? {}
        : { invite: "Paste the whole invitation the other person gave you." }),
      ...(person ? {} : { person: `Who is it from? ${LOGIN_PROBLEM}` }),
      ...(keyed ? {} : { loginKey: LOGIN_KEY_PROBLEM }),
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
