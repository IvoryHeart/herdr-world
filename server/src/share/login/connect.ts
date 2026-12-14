/**
 * The dialling side's connection of one login (openspec share-world, D14): a
 * plain TCP connection to the sharer's peer listener, upgraded to a
 * WebSocket. It goes straight to the address Tailscale gave for the sharer's
 * computer, whatever proxy this computer's environment names. What the other
 * side sends is bounded by the stream's window, and what it doesn't read by
 * `UNREAD_BYTES`.
 */
import { createHash } from "node:crypto";
import { connect as connectTcp, isIPv6, type Socket } from "node:net";
import type { Scheduler } from "../../service/ports";
import { REASON_HEADER, reasonWords } from "../peer/reasons";
import { clientFrame, frameReader, OPCODES } from "./frames";
import { type PeerStream, type PeerWire, STREAM_LIMITS } from "./stream";

/** The most of an answer's head World reads. */
const HEAD_BYTES = 8 * 1024;
const HEAD_END = "\r\n\r\n";
/** RFC 6455's fixed word: proves the other side speaks WebSocket. */
const ACCEPT_WORD = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

/** The most World keeps for a side that has stopped reading. */
const UNREAD_BYTES = 4 * STREAM_LIMITS.window;

/** Where the sharer's peer listener is now. */
type PeerPlace = { address: string; port: number; path: string };

/** Dials once; resolves when the stream runs, rejects when it can't. */
export type ConnectLogin = (
  to: PeerPlace,
  start: (wire: PeerWire) => PeerStream,
) => Promise<void>;

/** The other World answered and refused, for a reason this World can say. */
export class LoginRefused extends Error {}

const statusAndFields = (head: string) => {
  const [status = "", ...fields] = head.split("\r\n");
  return { status, fields: fields.map((field) => field.split(/:\s*/, 2)) };
};

/** Why an answer's head refuses, in this World's own words. */
function refusal(head: string): Error {
  const code = statusAndFields(head).fields.find(
    ([name]) => name?.toLowerCase() === REASON_HEADER,
  )?.[1];
  const why = reasonWords(code?.trim());
  return why
    ? new LoginRefused(why)
    : new Error("their World refused the login");
}

/** Whether an answer's head accepts this upgrade. */
function accepted(head: string, key: string): boolean {
  const { status, fields } = statusAndFields(head);
  const expected = createHash("sha1")
    .update(key + ACCEPT_WORD)
    .digest("base64");
  return (
    /^HTTP\/1\.1 101(?: |$)/.test(status) &&
    fields.some(
      ([name = "", value = ""]) =>
        name.toLowerCase() === "sec-websocket-accept" &&
        value.trim() === expected,
    )
  );
}

/** Sends one frame, or ends a connection whose other side stopped reading. */
function put(
  socket: Socket,
  opcode: Parameters<typeof clientFrame>[0],
  payload: Uint8Array,
): void {
  if (socket.writableLength > UNREAD_BYTES) socket.destroy();
  else socket.write(clientFrame(opcode, payload));
}

const wireOf = (socket: Socket, scheduler: Scheduler): PeerWire => ({
  bytes: (frame) => put(socket, OPCODES.binary, frame),
  words: (text) => put(socket, OPCODES.text, Buffer.from(text)),
  end(now) {
    if (now) return void socket.destroy();
    put(socket, OPCODES.close, Buffer.alloc(0));
    socket.end();
    // The other side may never close its own half.
    const timer = scheduler.schedule(
      () => socket.destroy(),
      STREAM_LIMITS.lingerMs,
    );
    socket.once("close", () => timer.cancel());
  },
});

/** Hands each frame to the stream, and answers the connection's own. */
function deliver(
  socket: Socket,
  stream: PeerStream,
  frames: ReturnType<ReturnType<typeof frameReader>["push"]>,
): void {
  for (const { opcode, payload } of frames)
    if (opcode === OPCODES.binary) stream.received(payload);
    else if (opcode === OPCODES.text) stream.received(payload.toString());
    else if (opcode === OPCODES.ping) put(socket, OPCODES.pong, payload);
    else if (opcode === OPCODES.close) socket.end();
}

/** The native connection; `timeoutMs` bounds the dial and the upgrade. */
export function connectLogin(
  scheduler: Scheduler,
  timeoutMs: number,
): ConnectLogin {
  return ({ address, port, path }, start) =>
    new Promise((resolve, reject) => {
      const key = Buffer.from(
        crypto.getRandomValues(new Uint8Array(16)),
      ).toString("base64");
      const socket = connectTcp({ host: address, port });
      const reader = frameReader();
      let head = Buffer.alloc(0);
      let stream: PeerStream | null = null;
      const timer = scheduler.schedule(
        () => socket.destroy(new Error("no answer in time")),
        timeoutMs,
      );

      const upgrade = (bytes: Buffer): Buffer | null => {
        head = Buffer.concat([head, bytes]);
        const end = head.indexOf(HEAD_END);
        if (end < 0 && head.length <= HEAD_BYTES) return null;
        if (end < 0) throw new Error("their World's answer was too long");
        const said = head.subarray(0, end).toString("latin1");
        if (!accepted(said, key)) throw refusal(said);
        timer.cancel();
        stream = start(wireOf(socket, scheduler));
        resolve();
        return head.subarray(end + HEAD_END.length);
      };
      socket.on("connect", () => {
        const host = isIPv6(address) ? `[${address}]` : address;
        socket.write(
          [
            `GET ${path} HTTP/1.1`,
            `Host: ${host}:${port}`,
            "Connection: Upgrade",
            "Upgrade: websocket",
            "Sec-WebSocket-Version: 13",
            `Sec-WebSocket-Key: ${key}`,
          ].join("\r\n") + HEAD_END,
        );
      });
      socket.on("data", (bytes: Buffer) => {
        try {
          const rest = stream ? bytes : upgrade(bytes);
          if (rest && stream) deliver(socket, stream, reader.push(rest));
        } catch (error) {
          socket.destroy(error instanceof Error ? error : undefined);
        }
      });
      // "close" follows and settles both.
      socket.on("error", reject);
      socket.on("close", () => {
        timer.cancel();
        stream?.closed();
        reject(new Error("the connection closed"));
      });
    });
}
