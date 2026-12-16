/**
 * Direct connections in memory, for unit tests (openspec share-world, D14):
 * endpoints find each other by id alone, as through iroh's discovery, every
 * connection names the verified id of the other side, and each stream is a
 * pair of bounded pipes whose writer waits while the reader holds a window's
 * worth, as QUIC's flow control makes it. An endpoint's id is the SHA-256 of
 * its key here; iroh's is the ed25519 public key.
 */
import { createHash } from "node:crypto";
import type {
  DirectConnection,
  DirectEndpoint,
  DirectNet,
  DirectStream,
} from "../direct-net";

/** What one side may have unread before its writer waits. */
const WINDOW = 256 * 1024;

/** One direction of a stream. */
function pipe() {
  const chunks: Uint8Array[] = [];
  let held = 0;
  let finished = false;
  let aborted = false;
  let wake = Promise.withResolvers<void>();
  const notify = () => {
    wake.resolve();
    wake = Promise.withResolvers<void>();
  };
  return {
    async write(bytes: Uint8Array) {
      if (aborted || finished) throw new Error("the stream ended");
      while (held >= WINDOW && !aborted) await wake.promise;
      if (aborted) throw new Error("the stream ended");
      chunks.push(Uint8Array.from(bytes));
      held += bytes.length;
      notify();
    },
    async read(limit: number): Promise<Uint8Array | null> {
      for (;;) {
        if (aborted) throw new Error("the stream was reset");
        const first = chunks[0];
        if (first) {
          const part = first.subarray(0, limit);
          if (part.length === first.length) chunks.shift();
          else chunks[0] = first.subarray(part.length);
          held -= part.length;
          notify();
          return part;
        }
        if (finished) return null;
        await wake.promise;
      }
    },
    finish() {
      finished = true;
      notify();
    },
    abort() {
      aborted = true;
      notify();
    },
    held: () => held,
  };
}

type Pipe = ReturnType<typeof pipe>;

const streamOf = (inbound: Pipe, outbound: Pipe): DirectStream => ({
  read: (limit) => inbound.read(limit),
  write: (bytes) => outbound.write(bytes),
  finish: async () => outbound.finish(),
  abort() {
    inbound.abort();
    outbound.abort();
  },
});

/** A queue that hands items to whoever waits, or null once closed. */
function queue<T>() {
  const items: T[] = [];
  const waiting: ((item: T | null) => void)[] = [];
  let closed = false;
  return {
    push(item: T) {
      if (closed) return false;
      const taker = waiting.shift();
      if (taker) taker(item);
      else items.push(item);
      return true;
    },
    next(): Promise<T | null> {
      const item = items.shift();
      if (item !== undefined) return Promise.resolve(item);
      if (closed) return Promise.resolve(null);
      return new Promise((resolve) => waiting.push(resolve));
    },
    close() {
      closed = true;
      for (const taker of waiting.splice(0)) taker(null);
    },
  };
}

export const fakeEndpointId = (secretKey: Uint8Array): string =>
  createHash("sha256").update(secretKey).digest("hex");

/** One side of a connection; `pair` makes both. */
function connectionPair(a: string, b: string) {
  const toA = queue<DirectStream>();
  const toB = queue<DirectStream>();
  const streams = new Set<DirectStream>();
  let open = true;
  const end = () => {
    if (!open) return;
    open = false;
    toA.close();
    toB.close();
    for (const stream of streams) stream.abort();
  };
  const side = (
    remote: string,
    mine: typeof toA,
    theirs: typeof toA,
  ): DirectConnection => ({
    remote,
    async open() {
      if (!open) throw new Error("the connection closed");
      const there = pipe();
      const back = pipe();
      const local = streamOf(back, there);
      const far = streamOf(there, back);
      streams.add(local);
      streams.add(far);
      theirs.push(far);
      return local;
    },
    accept: () => mine.next(),
    close: end,
  });
  return { a: side(b, toA, toB), b: side(a, toB, toA), end };
}

/** A network of in-memory endpoints; `down` keeps an id from being reached. */
export function fakeDirectNet() {
  const bound = new Map<
    string,
    {
      listening: boolean;
      incoming: ReturnType<typeof queue<DirectConnection>>;
      ends: Set<() => void>;
    }
  >();
  /** Ids no dial reaches now, as if offline. */
  const down = new Set<string>();
  /** Every connection made: who dialled whom. */
  const dials: { from: string; to: string }[] = [];
  let binds = 0;

  const net: DirectNet = {
    async bind(secretKey, listening) {
      const id = fakeEndpointId(secretKey);
      // A second endpoint with a key already bound only dials, as a test's own caller.
      const again = bound.has(id);
      if (again && listening) throw new Error("that key is already bound");
      binds += 1;
      const incoming = queue<DirectConnection>();
      const mine = new Set<() => void>();
      const self = { listening, incoming, ends: mine };
      if (!again) bound.set(id, self);
      const endpoint: DirectEndpoint = {
        id,
        incoming: () => incoming.next(),
        async dial(to) {
          const there = bound.get(to);
          if (!there?.listening || down.has(to) || down.has(id))
            throw new Error("that endpoint couldn't be reached");
          const pair = connectionPair(id, to);
          dials.push({ from: id, to });
          mine.add(pair.end);
          there.ends.add(pair.end);
          there.incoming.push(pair.b);
          return pair.a;
        },
        listen(on) {
          self.listening = on;
        },
        async close() {
          if (bound.get(id) === self) bound.delete(id);
          incoming.close();
          for (const end of mine) end();
        },
      };
      return endpoint;
    },
  };
  return {
    net,
    down,
    dials,
    /** Whether an endpoint with this id is bound now. */
    isBound: (id: string) => bound.has(id),
    isListening: (id: string) => bound.get(id)?.listening === true,
    binds: () => binds,
  };
}

export type FakeDirectNet = ReturnType<typeof fakeDirectNet>;
