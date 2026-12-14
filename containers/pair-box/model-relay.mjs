#!/usr/local/bin/node
/**
 * The model relay of one run in a shared container (openspec share-world,
 * D5): the container has no network, so this program listens on the
 * container's own loopback and carries each HTTP request over its standard
 * input and output to the World that started it, which alone decides about
 * it, holds the credential and calls the model provider. It knows no
 * secret, host or path. It runs as box like everything else here, so World
 * trusts nothing it says.
 *
 * Frames, both ways: payload length (4 bytes), kind (1), request id (4),
 * payload. The other side is server/src/share/broker/frames.ts.
 */
import { Buffer } from "node:buffer";
import { once } from "node:events";
import { createServer } from "node:http";
import process from "node:process";

const KIND = { ready: 1, head: 2, body: 3, end: 4, abort: 5 };
const HEAD_BYTES = 9;
const MAX_PAYLOAD = 64 * 1024;
/** The most kept for a program that stopped reading its answer. */
const MAX_UNREAD = 16 * 1024 * 1024;

const answers = new Map();
let lastId = 0;

const gone = () => process.exit(0);
process.stdout.on("error", gone);

function send(kind, id, payload = Buffer.alloc(0)) {
  const head = Buffer.alloc(HEAD_BYTES);
  head.writeUInt32BE(payload.length, 0);
  head[4] = kind;
  head.writeUInt32BE(id, 5);
  return process.stdout.write(Buffer.concat([head, payload]));
}

async function carry(request, response) {
  const id = ++lastId;
  answers.set(id, response);
  response.on("error", () => {});
  response.on("close", () => {
    // The program went away before its answer was whole.
    if (answers.delete(id)) send(KIND.abort, id);
  });
  const { method, url: target, rawHeaders } = request;
  const headers = [];
  for (let at = 0; at < rawHeaders.length; at += 2)
    headers.push([rawHeaders[at], rawHeaders[at + 1]]);
  send(KIND.head, id, Buffer.from(JSON.stringify({ method, target, headers })));
  for await (const chunk of request)
    for (let at = 0; at < chunk.length; at += MAX_PAYLOAD)
      if (!send(KIND.body, id, chunk.subarray(at, at + MAX_PAYLOAD)))
        await once(process.stdout, "drain");
  send(KIND.end, id);
}

function answer(kind, id, payload) {
  const response = answers.get(id);
  if (!response) return;
  if (kind === KIND.head) {
    const { status, headers } = JSON.parse(payload.toString());
    response.writeHead(status, headers.flat());
    response.flushHeaders();
  } else if (kind === KIND.body) {
    response.write(payload);
    if (response.writableLength > MAX_UNREAD) response.destroy();
  } else if (kind === KIND.end) {
    answers.delete(id);
    response.end();
  } else if (kind === KIND.abort) {
    answers.delete(id);
    response.destroy();
  }
}

let kept = Buffer.alloc(0);
process.stdin.on("data", (bytes) => {
  kept = kept.length ? Buffer.concat([kept, bytes]) : bytes;
  while (kept.length >= HEAD_BYTES) {
    const size = HEAD_BYTES + kept.readUInt32BE(0);
    if (kept.length < size) return;
    const id = kept.readUInt32BE(5);
    try {
      answer(kept[4], id, kept.subarray(HEAD_BYTES, size));
    } catch {
      answers.get(id)?.destroy();
    }
    kept = kept.subarray(size);
  }
});
// World ended the run's access, or is gone: so is this.
process.stdin.on("end", gone);
process.stdin.on("error", gone);

const server = createServer((request, response) => {
  carry(request, response).catch(() => response.destroy());
});
server.maxConnections = 64;
server.listen(0, "127.0.0.1", () => {
  const port = Buffer.alloc(2);
  port.writeUInt16BE(server.address().port);
  send(KIND.ready, 0, port);
});
