/**
 * The frames a run's model calls travel in between World and the relay in
 * the container (openspec share-world, D5 and D16;
 * `containers/pair-box/model-relay.mjs.txt` is the other side): payload
 * length (4 bytes), kind (1), request id (4), payload. Id 0 is the run
 * itself: World sends `start` (its description), `body` (its prompt) and
 * `end`; the relay sends `exit` once it ended. What comes from the container
 * is read as anything could be in it: the first wrong frame throws, and no
 * more than one whole frame is ever kept.
 */
export const KIND = {
  ready: 1,
  head: 2,
  body: 3,
  end: 4,
  abort: 5,
  start: 6,
  exit: 7,
} as const;
export type FrameKind = (typeof KIND)[keyof typeof KIND];

const HEAD_BYTES = 9;
/** The longest payload either side sends. */
export const MAX_PAYLOAD = 64 * 1024;
const KINDS: ReadonlySet<number> = new Set(Object.values(KIND));

export type BrokerFrame = { kind: FrameKind; id: number; payload: Buffer };

export function encodeFrame(
  kind: FrameKind,
  id: number,
  payload: Uint8Array = new Uint8Array(),
): Buffer {
  if (payload.length > MAX_PAYLOAD) throw new Error("the frame is too long");
  const head = Buffer.alloc(HEAD_BYTES);
  head.writeUInt32BE(payload.length, 0);
  head[4] = kind;
  head.writeUInt32BE(id, 5);
  return Buffer.concat([head, payload]);
}

/** Reads the relay's frames from its bytes as they come. */
export function brokerFrameReader() {
  let kept: Buffer = Buffer.alloc(0);
  return function* push(bytes: Uint8Array): Generator<BrokerFrame> {
    kept = Buffer.concat([kept, bytes]);
    while (kept.length >= HEAD_BYTES) {
      const length = kept.readUInt32BE(0);
      const kind = kept[4] ?? 0;
      if (length > MAX_PAYLOAD || !KINDS.has(kind))
        throw new Error("the container's model relay broke the rules");
      const size = HEAD_BYTES + length;
      if (kept.length < size) return;
      const frame = {
        kind: kind as FrameKind,
        id: kept.readUInt32BE(5),
        payload: kept.subarray(HEAD_BYTES, size),
      };
      kept = kept.subarray(size);
      yield frame;
    }
  };
}
