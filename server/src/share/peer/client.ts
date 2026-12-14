/**
 * How the person a share was made with reaches the sharer's World (openspec
 * share-world, D14). World knows only the sharer's login and their
 * computer's node id; before every call Tailscale says where that computer is
 * and whose it is, and nothing is sent unless both still match. Whatever
 * comes back is the other person's word: bounded and strictly read.
 */
import { request } from "node:http";
import { parseJsonObject } from "../../containers/engine-call";
import type { IdentityAdapter, Verified } from "../identity/identity";
import { type AnsweredCall, PEER_LIMITS, peerPath } from "./protocol";
import { reasonWords } from "./reasons";

/** Which World to call: the share and the computer it was accepted from. */
export type PeerTarget = {
  uid: string;
  person: string;
  node: string;
  port: number;
};

export type PeerReply =
  | { kind: "ok"; result: unknown }
  /** Their World says this share was revoked. */
  | { kind: "revoked" }
  /** Their World answered, and refused; `why` is always this World's words. */
  | { kind: "refused"; why: string }
  /** Nothing was learned: not verified, not reached, or not understood. */
  | { kind: "unreachable"; why: string };

/** One direct POST of a JSON body; resolves with the status and text. */
export type PeerSend = (to: {
  address: string;
  port: number;
  path: string;
  body: string;
}) => Promise<{ status: number; text: string }>;

/**
 * Sent with `node:http`, not `fetch`: Bun's `fetch` follows `HTTP_PROXY`,
 * which would hand the call to a proxy and lose the tailnet address the
 * other World checks.
 */
export const sendToPeer: PeerSend = ({ address, port, path, body }) =>
  new Promise((resolve, reject) => {
    const outgoing = request(
      {
        host: address,
        port,
        path,
        method: "POST",
        agent: false,
        headers: {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(body),
        },
        signal: AbortSignal.timeout(PEER_LIMITS.timeoutMs),
      },
      (reply) => {
        const chunks: Buffer[] = [];
        let size = 0;
        reply.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > PEER_LIMITS.replyBytes)
            outgoing.destroy(new Error("the answer was too large"));
          else chunks.push(chunk);
        });
        reply.on("error", reject);
        reply.on("aborted", () => reject(new Error("the answer was cut off")));
        reply.on("end", () =>
          resolve({
            status: reply.statusCode ?? 0,
            text: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      },
    );
    outgoing.on("error", reject);
    outgoing.end(body);
  });

const UNREACHED = "Their World couldn't be reached.";

/** Where the sharer's computer is now, once its owner was verified again. */
export async function findPeer(
  identity: Pick<IdentityAdapter, "locate">,
  to: Pick<PeerTarget, "node" | "person">,
): Promise<Verified<{ address: string }>> {
  const found = await identity.locate(to.node);
  if (!found.ok) return found;
  return found.value.login === to.person
    ? { ok: true, value: { address: found.value.address } }
    : { ok: false, why: `That computer doesn't belong to ${to.person}.` };
}

/** Verify whose computer it is, then make one call. */
export async function callPeer(
  ports: { identity: Pick<IdentityAdapter, "locate">; send: PeerSend },
  to: PeerTarget,
  call: AnsweredCall,
  params: object = {},
): Promise<PeerReply> {
  const found = await findPeer(ports.identity, to);
  if (!found.ok) return { kind: "unreachable", why: found.why };
  let reply: { status: number; text: string };
  try {
    reply = await ports.send({
      address: found.value.address,
      port: to.port,
      path: peerPath(to.uid, call),
      body: JSON.stringify(params),
    });
  } catch {
    return { kind: "unreachable", why: UNREACHED };
  }
  const answer = parseJsonObject(reply.text);
  if (reply.status === 200 && answer?.ok === true)
    return { kind: "ok", result: answer.result };
  if (reply.status === 410 && answer?.revoked === true)
    return { kind: "revoked" };
  if (answer?.ok === false)
    return {
      kind: "refused",
      why:
        reply.status === 429
          ? "Their World is busy; try again in a moment."
          : (reasonWords(answer.reason) ?? "Their World refused."),
    };
  return { kind: "unreachable", why: UNREACHED };
}
