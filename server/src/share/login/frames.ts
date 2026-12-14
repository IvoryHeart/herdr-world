/**
 * The WebSocket frames (RFC 6455) a login's stream is made of, as the side
 * that dials writes and reads them. World reads them itself because the
 * sharer's World is another person's: Bun's own client keeps a message of up
 * to 128 MB before it hands it over, and here nothing longer than one frame
 * of the stream is ever kept.
 */
import { STREAM_LIMITS } from "./stream";

const FIN = 0x80;
const MASKED = 0x80;
export const OPCODES = {
  text: 1,
  binary: 2,
  close: 8,
  ping: 9,
  pong: 10,
} as const;
type Opcode = (typeof OPCODES)[keyof typeof OPCODES];
type Frame = { opcode: Opcode; payload: Buffer };

/** The longest payload of anything but a binary frame. */
const SHORT = 125;

const broken = (): never => {
  throw new Error("the other World broke the stream's rules");
};

/** One whole masked frame, as a client must send it. */
export function clientFrame(opcode: Opcode, payload: Uint8Array): Buffer {
  const { length } = payload;
  if (length > STREAM_LIMITS.frame) return broken();
  const head = Buffer.alloc(length > SHORT ? 4 : 2);
  head[0] = FIN | opcode;
  if (length > SHORT) {
    head[1] = MASKED | 126;
    head.writeUInt16BE(length, 2);
  } else head[1] = MASKED | length;
  const mask = crypto.getRandomValues(new Uint8Array(4));
  const body = Buffer.from(payload);
  for (let at = 0; at < length; at += 1)
    body[at] = (body[at] ?? 0) ^ (mask[at & 3] ?? 0);
  return Buffer.concat([head, mask, body]);
}

/** Reads a server's frames from its bytes as they come; throws at the first wrong one. */
export function frameReader() {
  let kept: Buffer = Buffer.alloc(0);
  /** The next whole frame and its size on the wire, or null until it is here. */
  const next = (): { frame: Frame; size: number } | null => {
    const [first, second] = kept;
    if (first === undefined || second === undefined) return null;
    const opcode = Object.values(OPCODES).find(
      (each) => first === (FIN | each),
    );
    // Split, compressed, masked and unknown frames are never sent here.
    if (opcode === undefined || second > 126) return broken();
    const long = second === 126;
    if (long && (opcode !== OPCODES.binary || kept.length < 4))
      return opcode === OPCODES.binary ? null : broken();
    const start = long ? 4 : 2;
    const length = long ? kept.readUInt16BE(2) : second;
    if (length > STREAM_LIMITS.frame) return broken();
    const size = start + length;
    return kept.length < size
      ? null
      : { frame: { opcode, payload: kept.subarray(start, size) }, size };
  };
  return {
    push(bytes: Buffer): Frame[] {
      kept = kept.length ? Buffer.concat([kept, bytes]) : bytes;
      const frames: Frame[] = [];
      for (let found = next(); found; found = next()) {
        frames.push(found.frame);
        kept = kept.subarray(found.size);
      }
      return frames;
    },
  };
}
