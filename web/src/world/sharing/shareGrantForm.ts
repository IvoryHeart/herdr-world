/**
 * What a person can fix while typing in the share dialogs. The checks use
 * the service's own rules (shared/shareGrants.ts); World still refuses
 * anything else in its own words.
 */
import {
  parseLogin,
  parseScopes,
  type ShareScope,
} from "../../../../shared/shareGrants";

const LOGIN_PROBLEM =
  "Use their Tailscale login, like name@example.com (the address they sign in to Tailscale with).";

export type InviteDraft = {
  connectionId: string;
  person: string;
  scopes: readonly ShareScope[];
};
export type InviteProblems = Partial<
  Record<"container" | "person" | "scopes", string>
>;

/** The invitation to send, or what is wrong with each field. */
export function checkInvite(
  draft: InviteDraft,
):
  | { ok: true; connectionId: string; person: string; scopes: ShareScope[] }
  | { ok: false; problems: InviteProblems } {
  const person = parseLogin(draft.person);
  const scopes = parseScopes(draft.scopes);
  if (draft.connectionId && person && scopes)
    return { ok: true, connectionId: draft.connectionId, person, scopes };
  return {
    ok: false,
    problems: {
      ...(draft.connectionId ? {} : { container: "Choose a container." }),
      ...(person ? {} : { person: LOGIN_PROBLEM }),
      ...(scopes ? {} : { scopes: "Choose at least one permission." }),
    },
  };
}

export type AcceptDraft = { invite: string; person: string };
export type AcceptProblems = Partial<Record<keyof AcceptDraft, string>>;

/** The most an invitation holds (server/src/share/grants/command.ts). */
const INVITE_LONGEST = 200;

/** The acceptance to send, or what is wrong with each field. */
export function checkAccept(
  draft: AcceptDraft,
):
  | { ok: true; invite: string; person: string }
  | { ok: false; problems: AcceptProblems } {
  const invite = draft.invite.trim();
  const person = parseLogin(draft.person);
  const invited = invite.length > 0 && invite.length <= INVITE_LONGEST;
  if (invited && person) return { ok: true, invite, person };
  return {
    ok: false,
    problems: {
      ...(invited
        ? {}
        : { invite: "Paste the whole invitation the other person gave you." }),
      ...(person ? {} : { person: `Who is it from? ${LOGIN_PROBLEM}` }),
    },
  };
}

/** A permission ticked or unticked, kept in `SHARE_SCOPES`' order by the check. */
export const toggled = (
  scopes: readonly ShareScope[],
  scope: ShareScope,
): ShareScope[] =>
  scopes.includes(scope)
    ? scopes.filter((each) => each !== scope)
    : [...scopes, scope];
