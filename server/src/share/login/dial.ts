/**
 * The joining side's way to one login (openspec share-world, D14): a stream
 * on a direct connection to the sharer's World, whose handshake proved it is
 * the World the share is pinned to. The stream starts with a request frame
 * naming the share's login; the sharer's World answers with one reply frame,
 * and from then on the stream carries the login's bytes.
 */
import type { Scheduler } from "../../service/ports";
import type { DirectStream } from "../net/direct-net";
import {
  type PeerDial,
  type PeerTarget,
  readReply,
  withinCall,
} from "../peer/client";
import { LOGIN_CALL, peerPath } from "../peer/protocol";
import { readFrame, writeFrame } from "../peer/wire";
import type { LoginStream } from "./stream";

/** The most a login's reply frame may hold; the login's bytes follow it. */
const REPLY_BYTES = 4 * 1024;

/** The other World answered and refused, for a reason this World can say. */
export class LoginRefused extends Error {}

/** Dials one login; resolves once it ended, rejects when it didn't start. */
export type ConnectLogin = (
  to: PeerTarget,
  carry: (stream: DirectStream) => LoginStream,
) => Promise<void>;

export const connectLogin =
  (ports: { dial: PeerDial; scheduler: Scheduler }): ConnectLogin =>
  (to, carry) =>
    ports.dial(to.endpoint, async (connection) => {
      const stream = await connection.open();
      const reply = await withinCall(
        ports.scheduler,
        stream,
        (async () => {
          await writeFrame(stream, { path: peerPath(to.uid, LOGIN_CALL) });
          return readReply(await readFrame(stream, REPLY_BYTES));
        })(),
      );
      if (reply.kind !== "ok") {
        stream.abort();
        throw reply.kind === "refused"
          ? new LoginRefused(reply.why)
          : new Error(
              reply.kind === "revoked"
                ? "the share was revoked"
                : "their World refused the login",
            );
      }
      // The connection stays while the login runs.
      await carry(stream).ended;
    });
