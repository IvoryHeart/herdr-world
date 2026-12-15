/**
 * The frames a shared container's connections to the internet travel in
 * between World and the egress relay inside it (openspec share-world, D11;
 * `containers/pair-box/egress-relay.mjs.txt` is the other side): payload
 * length (4 bytes), kind (1), connection id (4), payload. Everybody who may
 * log in to the container is the relay's own account, so what comes from
 * there is read as anything could be in it: the first wrong frame throws,
 * and no more than one whole frame is ever kept.
 *
 * Each side may have at most `WINDOW` bytes of one connection on the way;
 * the other side gives them back with `credit` once its socket took them.
 */
export const EGRESS_KIND = {
  /** The relay listens on the container's loopback: 2 bytes, the port. */
  ready: 1,
  /** A program asked for a host and port: `{"host":…,"port":…}`. */
  open: 2,
  /** World connected; the bytes may flow. */
  opened: 3,
  data: 4,
  /** No more bytes from this side. */
  end: 5,
  /** The connection is over, at once. */
  close: 6,
  /** World refused or could not connect; the payload says why. */
  refused: 7,
  /** Bytes the sender's socket took: 4 bytes, how many. */
  credit: 8,
} as const;
export type EgressKind = (typeof EGRESS_KIND)[keyof typeof EGRESS_KIND];

const HEAD_BYTES = 9;
/** The longest payload either side sends. */
export const EGRESS_MAX_PAYLOAD = 64 * 1024;
/** The most bytes of one connection on the way in either direction. */
export const EGRESS_WINDOW = 256 * 1024;
const KINDS: ReadonlySet<number> = new Set(Object.values(EGRESS_KIND));

export type EgressFrame = { kind: EgressKind; id: number; payload: Buffer };

export function encodeEgressFrame(
  kind: EgressKind,
  id: number,
  payload: Uint8Array = new Uint8Array(),
): Buffer {
  if (payload.length > EGRESS_MAX_PAYLOAD)
    throw new Error("the frame is too long");
  const head = Buffer.alloc(HEAD_BYTES);
  head.writeUInt32BE(payload.length, 0);
  head[4] = kind;
  head.writeUInt32BE(id, 5);
  return Buffer.concat([head, payload]);
}

export const creditPayload = (bytes: number): Buffer => {
  const payload = Buffer.alloc(4);
  payload.writeUInt32BE(bytes, 0);
  return payload;
};

/** Reads the relay's frames from its bytes as they come. */
export function egressFrameReader() {
  let kept: Buffer = Buffer.alloc(0);
  return function* push(bytes: Uint8Array): Generator<EgressFrame> {
    kept = kept.length ? Buffer.concat([kept, bytes]) : Buffer.from(bytes);
    while (kept.length >= HEAD_BYTES) {
      const length = kept.readUInt32BE(0);
      const kind = kept[4] ?? 0;
      if (length > EGRESS_MAX_PAYLOAD || !KINDS.has(kind))
        throw new Error("the container's egress relay broke the rules");
      const size = HEAD_BYTES + length;
      if (kept.length < size) return;
      const frame = {
        kind: kind as EgressKind,
        id: kept.readUInt32BE(5),
        payload: kept.subarray(HEAD_BYTES, size),
      };
      kept = kept.subarray(size);
      yield frame;
    }
  };
}
