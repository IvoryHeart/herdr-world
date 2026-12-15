/**
 * What two people's Worlds say to each other about one share (openspec
 * share-world, D14): a POST to `/peer/v1/<share>/<call>` with a small JSON
 * body, answered `{ ok: true, result }` or `{ ok: false, error }`. The path
 * names the share and the call, so both are known before the body is read.
 * `share.login` alone is a GET that becomes a WebSocket, whose messages are
 * one login's bytes (`../login/stream.ts`).
 */
import {
  parseShareNetwork,
  type ShareNetwork,
} from "../../../../shared/containerShare";
import { isShareUid, SHARE_UID } from "../../../../shared/shareGrants";
import { NODE_ID } from "../../storage/share-store";

/** @internal Everything the other World may ask for; anything else does not exist. */
export const PEER_CALLS = [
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
  /** Admitted calls at once, and calls at once from one address. */
  inFlight: 8,
  inFlightPerAddress: 3,
  /** Calls being identified at once, and how long each may take. */
  identifying: 12,
  identifyMs: 2_000,
  /** A burst from one address, then one more each second. */
  burst: 30,
  refillMs: 1_000,
  /** Addresses remembered for their rate; a stranger past this is refused. */
  addresses: 256,
  timeoutMs: 15_000,
} as const;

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
  pathname: string,
): { uid: string; call: PeerCall } | null {
  if (!pathname.startsWith(PREFIX)) return null;
  const [uid, name, ...rest] = pathname.slice(PREFIX.length).split("/");
  const call = PEER_CALLS.find((each) => each === name);
  return isShareUid(uid) && call && rest.length === 0 ? { uid, call } : null;
}

/**
 * What an invitation names: the share, the sharer's computer and the
 * container's outbound network, which the person sees before they accept
 * and which accepting checks still holds (D11). Not a secret.
 */
export type Invite = {
  uid: string;
  node: string;
  port: number;
  network: ShareNetwork;
};

const INVITE_PREFIX = "hw1";

export const formatInvite = ({ uid, node, port, network }: Invite): string =>
  [INVITE_PREFIX, uid, node, port, network].join(".");

/** An invitation as the person pasted it, or null. */
export function parseInvite(text: unknown): Invite | null {
  if (typeof text !== "string" || text.length > 200) return null;
  const [prefix, uid = "", node = "", digits = "", said = "", ...rest] = text
    .trim()
    .split(".");
  const port = /^[1-9]\d{0,4}$/.test(digits) ? Number(digits) : 0;
  const network = parseShareNetwork(said);
  return prefix === INVITE_PREFIX &&
    rest.length === 0 &&
    SHARE_UID.test(uid) &&
    NODE_ID.test(node) &&
    network &&
    port >= 1 &&
    port <= 65_535
    ? { uid, node, port, network }
    : null;
}
