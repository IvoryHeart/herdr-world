/**
 * How one World calls the other about a share (openspec share-world, D14).
 * World knows the other World only by its endpoint id; the connection is
 * made to that id, and its handshake proves the other side holds the key, so
 * nothing is sent to anyone else. Whatever comes back is the other person's
 * word: bounded and strictly read.
 */
import { asRecord } from "../../containers/engine-call";
import type { Scheduler } from "../../service/ports";
import type { DirectConnection, DirectStream } from "../net/direct-net";
import { type AnsweredCall, PEER_LIMITS, peerPath } from "./protocol";
import { reasonWords } from "./reasons";
import { readFrame, writeFrame } from "./wire";

/** Which World to call: the share and the endpoint it is pinned to. */
export type PeerTarget = { uid: string; endpoint: string };

export type PeerReply =
  | { kind: "ok"; result: unknown }
  /** Their World says this share was revoked, or that it didn't let this one in. */
  | { kind: "revoked" }
  /** Their World answered, and refused; `why` is always this World's words. */
  | { kind: "refused"; why: string }
  /** Nothing was learned: not reached, or not understood. */
  | { kind: "unreachable"; why: string };

/**
 * Runs work over one connection to an endpoint, with this World's endpoint
 * kept open meanwhile; rejects when it can't connect.
 */
export type PeerDial = <T>(
  endpoint: string,
  work: (connection: DirectConnection) => Promise<T>,
) => Promise<T>;

export type PeerCallPorts = { dial: PeerDial; scheduler: Scheduler };

const UNREACHED = "Their World couldn't be reached.";

/** One stream's work, or a rejection once the call's time is up. */
export function withinCall<T>(
  scheduler: Scheduler,
  stream: DirectStream,
  work: Promise<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = scheduler.schedule(() => {
      stream.abort();
      reject(new Error("no answer in time"));
    }, PEER_LIMITS.timeoutMs);
    work.then(resolve, reject).finally(() => timer.cancel());
  });
}

/** What a reply frame says, in this World's words. */
export function readReply(said: unknown): PeerReply {
  const reply = asRecord(said);
  const answer = asRecord(reply?.body);
  const status = reply?.status;
  if (status === 200 && answer?.ok === true)
    return { kind: "ok", result: answer.result };
  if (status === 410 && answer?.revoked === true) return { kind: "revoked" };
  if (answer?.ok === false)
    return {
      kind: "refused",
      why:
        status === 429
          ? "Their World is busy; try again in a moment."
          : (reasonWords(answer.reason) ?? "Their World refused."),
    };
  return { kind: "unreachable", why: UNREACHED };
}

/** Connect to the World a share is pinned to, then make one call. */
export async function callPeer(
  ports: PeerCallPorts,
  to: PeerTarget,
  call: AnsweredCall,
  params: object = {},
): Promise<PeerReply> {
  try {
    return await ports.dial(to.endpoint, async (connection) => {
      const stream = await connection.open();
      return withinCall(
        ports.scheduler,
        stream,
        (async () => {
          await writeFrame(stream, {
            path: peerPath(to.uid, call),
            body: params,
          });
          await stream.finish();
          return readReply(await readFrame(stream, PEER_LIMITS.replyBytes));
        })(),
      );
    });
  } catch {
    return { kind: "unreachable", why: UNREACHED };
  }
}
