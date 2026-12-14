/**
 * One login's bytes between two Worlds (openspec share-world, D14): the same
 * code at both ends, between a connection to the other World (`PeerWire`) and
 * this side's end of the login (`ByteEnd`: the container's sshd, or the
 * person's own `ssh`). World never looks inside the bytes; OpenSSH protects
 * them from one end to the other.
 *
 * Neither side can fill the other's memory. Bytes travel in frames, and a
 * side may have at most one window of them on the way: the other gives the
 * room back in words once its own end took them. Each frame also costs a
 * fixed amount, so many tiny ones are bounded too. A side that sends past the
 * window, or gives back more than it was sent, has broken the rules and the
 * stream ends. A stream that does not start on both sides soon, or that
 * carries nothing for a while, ends too.
 */
import type { Scheduler } from "../../service/ports";

export const STREAM_LIMITS = {
  /** The most one side has on the way, in bytes and frame costs. */
  window: 256 * 1024,
  /** The longest frame. */
  frame: 32 * 1024,
  /** What a frame costs beside its bytes. */
  frameCost: 64,
  /** Both sides must have said something by then. */
  startMs: 15_000,
  /** OpenSSH asks for a sign of life every 10 seconds (`ssh-command.ts`). */
  idleMs: 90_000,
  /** How long the last bytes may take to reach this side's end. */
  lingerMs: 2_000,
} as const;

/** The connection to the other World, as one stream uses it. */
export type PeerWire = {
  bytes(frame: Uint8Array): void;
  words(text: string): void;
  /** Ends it: after what was sent, or, `now`, at once. */
  end(now: boolean): void;
};

/** What the connection tells the stream. */
export type PeerStream = {
  received(message: string | Uint8Array): void;
  /** The connection is gone. */
  closed(): void;
};

/** This side's end of the login. */
export type ByteEnd = {
  /** The next bytes, read only when asked; null at the end. */
  read(): Promise<Uint8Array | null>;
  /** Resolves once the bytes were taken. */
  write(bytes: Uint8Array): Promise<void>;
  /** Ends it at once; more than once is fine. */
  stop(): void;
  /** Resolves once nothing of it is left. */
  gone: Promise<void>;
};

const cost = (frame: Uint8Array) => frame.length + STREAM_LIMITS.frameCost;
/** Room given back: a whole number of at most seven digits. */
const ROOM = /^[1-9]\d{0,6}$/;

export type LoginStream = PeerStream & {
  /** Ends the stream, its connection and this side's end at once. */
  stop(): void;
  /** Resolves once this side's end is gone. */
  ended: Promise<void>;
};

/** Carries one login until either side ends it; see the module note. */
export function carryLogin(ports: {
  wire: PeerWire;
  end: ByteEnd;
  scheduler: Scheduler;
  now(): number;
}): LoginStream {
  const { wire, end, scheduler, now } = ports;
  let over = false;
  /** Sent and not yet given back; received and not yet taken. */
  let sent = 0;
  let held = 0;
  let spoke = false;
  let heard = false;
  let lastAt = now();
  let taken: Promise<void> = Promise.resolve();
  let room = Promise.withResolvers<void>();
  const timers = new Set<{ cancel(): void }>();

  const after = (delayMs: number, run: () => void) => {
    const timer = scheduler.schedule(() => {
      timers.delete(timer);
      if (!over) run();
    }, delayMs);
    timers.add(timer);
  };
  const finish = (immediately: boolean) => {
    if (over) return;
    over = true;
    for (const timer of timers) timer.cancel();
    room.resolve();
    end.stop();
    wire.end(immediately);
  };
  const stop = () => finish(true);
  const watchIdle = (delayMs: number) =>
    after(delayMs, () => {
      const quiet = now() - lastAt;
      // A clock set back only makes this wait again.
      if (quiet >= STREAM_LIMITS.idleMs) stop();
      else watchIdle(STREAM_LIMITS.idleMs - Math.max(0, quiet));
    });
  after(STREAM_LIMITS.startMs, () => {
    if (!spoke || !heard) stop();
  });
  watchIdle(STREAM_LIMITS.idleMs);

  async function sendFrame(frame: Uint8Array) {
    while (!over && sent + cost(frame) > STREAM_LIMITS.window) {
      room = Promise.withResolvers();
      await room.promise;
    }
    if (over) return;
    sent += cost(frame);
    spoke = true;
    lastAt = now();
    wire.bytes(frame);
  }
  async function send() {
    for (;;) {
      const bytes = await end.read();
      if (bytes === null || over) return;
      for (let at = 0; at < bytes.length; at += STREAM_LIMITS.frame)
        await sendFrame(bytes.subarray(at, at + STREAM_LIMITS.frame));
    }
  }
  // Its own end is over: what it said last still reaches the other side.
  void send().then(() => finish(false), stop);

  return {
    received(message) {
      if (over) return;
      if (typeof message === "string") {
        const given = ROOM.test(message) ? Number(message) : 0;
        if (given === 0 || given > sent) return stop();
        sent -= given;
        room.resolve();
        return;
      }
      held += cost(message);
      if (message.length === 0 || held > STREAM_LIMITS.window) return stop();
      heard = true;
      lastAt = now();
      taken = taken
        .then(() => (over ? undefined : end.write(message)))
        .then(() => {
          held -= cost(message);
          if (!over) wire.words(String(cost(message)));
        }, stop);
    },
    closed() {
      if (over) return;
      // The last bytes, such as a command's exit status, still count.
      after(STREAM_LIMITS.lingerMs, stop);
      void taken.then(stop);
    },
    stop,
    ended: end.gone,
  };
}
