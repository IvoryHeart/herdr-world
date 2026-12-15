/**
 * World's own SSH agent (openspec share-world, D11 and D14): the agent
 * protocol (draft-miller-ssh-agent) answered inside World's process, on a
 * Unix socket in a private folder. It holds one ed25519 key that never
 * leaves this process: it lists that key and signs with it, and refuses
 * every other request (adding, removing, locking, extensions), so nothing
 * that reaches the socket can put a key in or take one out.
 *
 * Only the person's own account can reach the socket (its folder is 0700).
 * A program of theirs that does can ask it to sign, as with any agent; the
 * key it signs with lets in only to share containers, through World.
 */
import { type KeyObject, sign } from "node:crypto";
import { createServer, type Server, type Socket } from "node:net";

const FAILURE = 5;
const REQUEST_IDENTITIES = 11;
const IDENTITIES_ANSWER = 12;
const SIGN_REQUEST = 13;
const SIGN_RESPONSE = 14;

/** OpenSSH's own agent takes no message longer than this. */
const MAX_MESSAGE_BYTES = 256 * 1024;
/** Connections answered at once; more are closed. */
const MAX_CONNECTIONS = 16;
const KEY_TYPE = "ssh-ed25519";

/** @internal One SSH wire string: its length, then its bytes. */
export function sshString(value: Uint8Array | string): Buffer {
  const bytes = typeof value === "string" ? Buffer.from(value) : value;
  const length = Buffer.alloc(4);
  length.writeUInt32BE(bytes.length);
  return Buffer.concat([length, bytes]);
}

/** The public key blob of an ed25519 key: its type and its 32 bytes. */
export const ed25519Blob = (publicKey: Uint8Array): Buffer =>
  Buffer.concat([sshString(KEY_TYPE), sshString(publicKey)]);

function frame(type: number, ...parts: Uint8Array[]): Buffer {
  const body = Buffer.concat([Buffer.from([type]), ...parts]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length);
  return Buffer.concat([length, body]);
}

/** Reads SSH wire strings from one message; null past its end. */
function reader(message: Buffer) {
  let at = 0;
  return {
    string(): Buffer | null {
      if (at + 4 > message.length) return null;
      const length = message.readUInt32BE(at);
      if (at + 4 + length > message.length) return null;
      const value = message.subarray(at + 4, at + 4 + length);
      at += 4 + length;
      return value;
    },
  };
}

export type AgentKey = {
  /** The key blob the agent lists. */
  blob: Buffer;
  /** Kept in this process only; never exported. */
  privateKey: KeyObject;
};

/** @internal The answer to one request message (its type byte first). */
export function answer(key: AgentKey, message: Buffer): Buffer {
  const type = message[0];
  if (type === REQUEST_IDENTITIES) {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(1);
    return frame(
      IDENTITIES_ANSWER,
      count,
      sshString(key.blob),
      sshString("herdr-world"),
    );
  }
  if (type === SIGN_REQUEST) {
    const read = reader(message.subarray(1));
    const blob = read.string();
    const data = read.string();
    if (!blob || !data || !blob.equals(key.blob)) return frame(FAILURE);
    const signature = sign(null, data, key.privateKey);
    return frame(
      SIGN_RESPONSE,
      sshString(Buffer.concat([sshString(KEY_TYPE), sshString(signature)])),
    );
  }
  return frame(FAILURE);
}

/** Answers one connection's requests in order; a broken message closes it. */
function serveConnection(socket: Socket, key: AgentKey): void {
  let pending = Buffer.alloc(0);
  socket.on("data", (chunk: Buffer) => {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 4) {
      const length = pending.readUInt32BE(0);
      if (length < 1 || length > MAX_MESSAGE_BYTES) {
        socket.destroy();
        return;
      }
      if (pending.length < 4 + length) return;
      const message = pending.subarray(4, 4 + length);
      pending = pending.subarray(4 + length);
      socket.write(answer(key, message));
    }
  });
  socket.on("error", () => socket.destroy());
}

export type RunningAgent = { close(): Promise<void> };

/** Listens on `path` and answers for `key` until closed. */
export function serveAgent(path: string, key: AgentKey): Promise<RunningAgent> {
  const sockets = new Set<Socket>();
  const server: Server = createServer((socket) => {
    if (sockets.size >= MAX_CONNECTIONS) {
      socket.destroy();
      return;
    }
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    serveConnection(socket, key);
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(path, () => {
      server.off("error", reject);
      resolve({
        close: () =>
          new Promise<void>((done) => {
            for (const socket of sockets) socket.destroy();
            server.close(() => done());
          }),
      });
    });
  });
}
