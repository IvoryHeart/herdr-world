/** Fakes for the egress session's ports: the relay's pipe and World's sockets. */
import type { ByteEnd } from "../../login/stream";
import type { EgressConnect, EgressSocketEvents } from "../egress";
import {
  type EgressFrame,
  type EgressKind,
  egressFrameReader,
  encodeEgressFrame,
} from "../frames";

/** The relay's end, driven by the test: frames in, World's frames out. */
export function fakeRelay() {
  const incoming: (Uint8Array | null)[] = [];
  let wake: (() => void) | null = null;
  const written: EgressFrame[] = [];
  const waiting: {
    want: (frame: EgressFrame) => boolean;
    done(frame: EgressFrame): void;
  }[] = [];
  const read = egressFrameReader();
  let stopped = false;
  let markGone: () => void = () => {};
  const gone = new Promise<void>((resolve) => {
    markGone = resolve;
  });
  const end: ByteEnd = {
    async read() {
      while (!incoming.length) {
        if (stopped) return null;
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
      return incoming.shift() ?? null;
    },
    async write(bytes) {
      for (const frame of read(bytes)) {
        written.push(frame);
        const at = waiting.findIndex(({ want }) => want(frame));
        if (at >= 0) waiting.splice(at, 1)[0]?.done(frame);
      }
    },
    stop() {
      stopped = true;
      wake?.();
      markGone();
    },
    gone,
  };
  const push = (bytes: Uint8Array | null) => {
    incoming.push(bytes);
    wake?.();
    wake = null;
  };
  return {
    end,
    written,
    get stopped() {
      return stopped;
    },
    send(kind: EgressKind, id: number, payload?: Uint8Array) {
      push(encodeEgressFrame(kind, id, payload));
    },
    raw: (bytes: Uint8Array) => push(bytes),
    /** The next frame World writes that `want` accepts. */
    next(want: (frame: EgressFrame) => boolean): Promise<EgressFrame> {
      const found = written.find(want);
      if (found) {
        written.splice(written.indexOf(found), 1);
        return Promise.resolve(found);
      }
      return new Promise((done) =>
        waiting.push({
          want,
          done: (frame) => {
            written.splice(written.indexOf(frame), 1);
            done(frame);
          },
        }),
      );
    },
  };
}

/** One connection World made, as the test sees it. */
export type FakeSocket = {
  address: string;
  port: number;
  received: Uint8Array[];
  events: EgressSocketEvents;
  ended: boolean;
  destroyed: boolean;
  /** While true, writes are not taken (a socket that stopped reading). */
  stuck: boolean;
  /** Resolves once what it received makes `done` hold. */
  receivedUntil(done: (text: string) => boolean): Promise<string>;
};

/** World's connections, made in memory: every connection the test allows succeeds. */
export function fakeInternet() {
  const sockets: FakeSocket[] = [];
  const tried: string[] = [];
  let made: ((socket: FakeSocket) => void) | null = null;
  const connect: EgressConnect = async (address, port, events) => {
    tried.push(`${address}:${port}`);
    const waiting: (() => void)[] = [];
    const text = () => Buffer.concat(socket.received).toString("latin1");
    const socket: FakeSocket = {
      address,
      port,
      received: [],
      events,
      ended: false,
      destroyed: false,
      stuck: false,
      async receivedUntil(done) {
        while (!done(text()))
          await new Promise<void>((resolve) => waiting.push(resolve));
        return text();
      },
    };
    sockets.push(socket);
    made?.(socket);
    return {
      write: (bytes) => {
        socket.received.push(bytes);
        for (const wake of waiting.splice(0)) wake();
        return socket.stuck ? new Promise(() => {}) : Promise.resolve();
      },
      end: () => {
        socket.ended = true;
      },
      destroy: () => {
        socket.destroyed = true;
      },
      pause: () => {},
      resume: () => {},
    };
  };
  return {
    connect,
    sockets,
    tried,
    /** The next connection World makes. */
    nextSocket: () =>
      new Promise<FakeSocket>((resolve) => {
        made = resolve;
      }),
  };
}
