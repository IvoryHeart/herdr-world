/**
 * How a call crosses a direct stream (openspec share-world, D14): a frame is
 * four bytes of length, big-endian, then that much JSON. A call is one
 * request frame `{path, body}` and one reply frame `{status, body}`; a login
 * is a request frame `{path}`, a reply frame, and then the login's bytes.
 * Every frame has a cap, checked from its length before any of it is read.
 */
import type { DirectStream } from "../net/direct-net";

const HEAD = 4;

/** A frame was longer than allowed, or cut off, or not JSON. */
class FrameError extends Error {}

/** Reads exactly `size` bytes; null when the stream ended first. */
async function readExactly(
  stream: DirectStream,
  size: number,
): Promise<Uint8Array | null> {
  const into = new Uint8Array(size);
  let at = 0;
  while (at < size) {
    const part = await stream.read(size - at);
    if (part === null) return null;
    into.set(part, at);
    at += part.length;
  }
  return into;
}

/** The next frame's JSON, at most `limit` bytes of it. */
export async function readFrame(
  stream: DirectStream,
  limit: number,
): Promise<unknown> {
  const head = await readExactly(stream, HEAD);
  if (!head) throw new FrameError("the stream ended before a frame");
  const size = new DataView(head.buffer).getUint32(0);
  if (size > limit) throw new FrameError("the frame was too long");
  const body = await readExactly(stream, size);
  if (!body) throw new FrameError("the frame was cut off");
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    throw new FrameError("the frame wasn't JSON");
  }
}

/** One frame of JSON. */
/** @internal */
export function frame(value: unknown): Uint8Array {
  const body = new TextEncoder().encode(JSON.stringify(value));
  const out = new Uint8Array(HEAD + body.length);
  new DataView(out.buffer).setUint32(0, body.length);
  out.set(body, HEAD);
  return out;
}

export const writeFrame = (stream: DirectStream, value: unknown) =>
  stream.write(frame(value));

/** A reply as the sharer's World sends it: an HTTP-like status and a body. */
export type PeerAnswer = { status: number; body: Record<string, unknown> };
