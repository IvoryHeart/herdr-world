/**
 * One login's bytes between two Worlds (openspec share-world, D14): the same
 * code at both ends, between a direct stream to the other World and this
 * side's end of the login (`ByteEnd`: the container's sshd, or the person's
 * own `ssh`). World never looks inside the bytes; OpenSSH protects them from
 * one end to the other, inside the connection QUIC already encrypts.
 *
 * Neither side can fill the other's memory. QUIC's flow control does what
 * the WebSocket window did before: World reads at most one chunk from the
 * stream, and the next only once its own end took the last, so what the
 * other side sends beyond that waits in the stream's own bounded receive
 * window, and the other side's writes wait with it. The same holds the
 * other way: a write here resolves only as the other side takes the bytes.
 * A stream that does not start on both sides soon, or that carries nothing
 * for a while, ends.
 */
import type { Scheduler } from "../../service/ports";
import type { DirectStream } from "../net/direct-net";

/** @internal */
export const STREAM_LIMITS = {
  /** The most read from the stream, or written to it, at a time. */
  chunk: 32 * 1024,
  /** Both sides must have said something by then. */
  startMs: 15_000,
  /** OpenSSH asks for a sign of life every 10 seconds (`ssh-command.ts`). */
  idleMs: 90_000,
  /** How long the last bytes may take to reach the other side's end. */
  lingerMs: 2_000,
} as const;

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

export type LoginStream = {
  /** Ends the stream and this side's end at once. */
  stop(): void;
  /** Resolves once this side's end is gone. */
  ended: Promise<void>;
};

/** Carries one login until either side ends it; see the module note. */
export function carryLogin(ports: {
  stream: DirectStream;
  end: ByteEnd;
  scheduler: Scheduler;
  now(): number;
}): LoginStream {
  const { stream, end, scheduler, now } = ports;
  let over = false;
  let spoke = false;
  let heard = false;
  let lastAt = now();
  const timers = new Set<{ cancel(): void }>();

  const after = (delayMs: number, run: () => void) => {
    const timer = scheduler.schedule(() => {
      timers.delete(timer);
      if (!over) run();
    }, delayMs);
    timers.add(timer);
  };
  const stop = () => {
    if (over) return;
    over = true;
    for (const timer of timers) timer.cancel();
    end.stop();
    stream.abort();
  };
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

  async function send() {
    for (;;) {
      const bytes = await end.read();
      if (over) return;
      if (bytes === null) {
        // Its own end is over: what it said last still reaches the other side.
        await stream.finish();
        end.stop();
        after(STREAM_LIMITS.lingerMs, stop);
        return;
      }
      for (let at = 0; at < bytes.length; at += STREAM_LIMITS.chunk) {
        await stream.write(bytes.subarray(at, at + STREAM_LIMITS.chunk));
        if (over) return;
        spoke = true;
        lastAt = now();
      }
    }
  }
  async function receive() {
    for (;;) {
      const bytes = await stream.read(STREAM_LIMITS.chunk);
      if (over) return;
      // The other side finished, and its last bytes, such as a command's
      // exit status, were already taken.
      if (bytes === null) return stop();
      if (bytes.length === 0) continue;
      heard = true;
      lastAt = now();
      await end.write(bytes);
    }
  }
  void send().catch(stop);
  void receive().catch(stop);

  return { stop, ended: end.gone };
}
