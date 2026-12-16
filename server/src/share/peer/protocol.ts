/**
 * What two people's Worlds say to each other about one share (openspec
 * share-world, D14). Each call is one stream of a direct connection: a
 * request frame naming `/peer/v1/<share>/<call>` with a small JSON body,
 * answered `{ ok: true, result }` or `{ ok: false, error }` with a status.
 * The path names the share and the call, so both are known before the body
 * is looked at. `share.login` alone carries a login's bytes after its reply
 * (`../login/stream.ts`).
 */
import { isShareUid } from "../../../../shared/shareGrants";

/** @internal Everything the other World may ask for; anything else does not exist. */
export const PEER_CALLS = [
  "share.join",
  "share.accept",
  "share.state",
  "share.leave",
  "share.login",
  "asks.list",
  "asks.answer",
  "asks.dismiss",
] as const;
export type PeerCall = (typeof PEER_CALLS)[number];
/** The call that becomes a stream of bytes instead of one answer. */
export const LOGIN_CALL = "share.login";
/** A call answered once, in JSON. */
export type AnsweredCall = Exclude<PeerCall, typeof LOGIN_CALL>;

export const PEER_LIMITS = {
  /** An answer's text at four bytes a character, and its envelope. */
  requestBytes: 20 * 1024,
  /** The longest answer list, with room for its questions. */
  replyBytes: 1024 * 1024,
  answerCharacters: 4_000,
  /** Admitted calls at once, and calls at once from one World. */
  inFlight: 8,
  inFlightPerCaller: 3,
  /** Calls not yet admitted by a grant, at once. */
  identifying: 12,
  /** A burst from one World, then one more each second. */
  burst: 30,
  refillMs: 1_000,
  /** Callers remembered for their rate; a stranger past this is refused. */
  callers: 256,
  /** Connections from other Worlds open at once. */
  connections: 64,
  timeoutMs: 15_000,
} as const;

/** How long an invitation, and a World waiting to be allowed in, stay good. */
export const INVITE_LIFETIME_MS = 24 * 60 * 60_000;

/** How much of one question crosses, and how much the other World keeps. */
export const LETTER_TEXT = {
  question: 4_000,
  options: 12,
  option: 400,
  name: 80,
} as const;

const PREFIX = "/peer/v1/";

export const peerPath = (uid: string, call: PeerCall): string =>
  `${PREFIX}${uid}/${call}`;

/** The share and call a path names, or null for any other path. */
export function parsePeerPath(
  pathname: unknown,
): { uid: string; call: PeerCall } | null {
  if (typeof pathname !== "string" || !pathname.startsWith(PREFIX)) return null;
  const [uid, name, ...rest] = pathname.slice(PREFIX.length).split("/");
  const call = PEER_CALLS.find((each) => each === name);
  return isShareUid(uid) && call && rest.length === 0 ? { uid, call } : null;
}
