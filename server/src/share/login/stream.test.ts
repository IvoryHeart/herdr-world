import { expect, test } from "bun:test";
import type { DirectStream } from "../net/direct-net";
import { fakeScheduler } from "../testing/container";
import { type ByteEnd, carryLogin, STREAM_LIMITS } from "./stream";

/** Lets every promise already settled run on; nothing here waits for I/O. */
const settle = () =>
  new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });

/** One side of a login whose end and direct stream the test plays. */
function side() {
  const gone = Promise.withResolvers<void>();
  const clock = { now: 0 };
  const scheduler = fakeScheduler();
  const reads: PromiseWithResolvers<Uint8Array | null>[] = [];
  const writes: { bytes: Uint8Array; taken: () => void }[] = [];
  /** What the stream was asked: reads (with their limit) and writes. */
  const pulls: {
    limit: number;
    give: PromiseWithResolvers<Uint8Array | null>;
  }[] = [];
  const pushes: { bytes: Uint8Array; sent: () => void }[] = [];
  const done = { finished: false, aborted: false };
  const end: ByteEnd = {
    read() {
      const next = Promise.withResolvers<Uint8Array | null>();
      reads.push(next);
      return next.promise;
    },
    write: (bytes) =>
      new Promise((taken) => void writes.push({ bytes, taken })),
    stop: () => gone.resolve(),
    gone: gone.promise,
  };
  const stream: DirectStream = {
    read(limit) {
      const give = Promise.withResolvers<Uint8Array | null>();
      pulls.push({ limit, give });
      return give.promise;
    },
    write: (bytes) => new Promise((sent) => void pushes.push({ bytes, sent })),
    finish: async () => {
      done.finished = true;
    },
    abort: () => {
      done.aborted = true;
      for (const { give } of pulls) give.reject(new Error("reset"));
    },
  };
  const login = carryLogin({ stream, end, scheduler, now: () => clock.now });
  /** This side's end says something. */
  const say = async (bytes: Uint8Array | null) => {
    reads.at(-1)?.resolve(bytes);
    await settle();
  };
  /** The other side's bytes arrive on the stream. */
  const hear = async (bytes: Uint8Array | null) => {
    pulls.at(-1)?.give.resolve(bytes);
    await settle();
  };
  return {
    login,
    say,
    hear,
    reads,
    writes,
    pulls,
    pushes,
    done,
    clock,
    scheduler,
  };
}
const bytes = (length: number) => new Uint8Array(length);

test("bytes go out in bounded chunks, each only once the stream took the last", async () => {
  const one = side();
  await one.say(bytes(3 * STREAM_LIMITS.chunk));
  expect(one.pushes.map(({ bytes }) => bytes.length)).toEqual([
    STREAM_LIMITS.chunk,
  ]);
  // Nothing more is read from this side's end while the stream holds it back.
  expect(one.reads).toHaveLength(1);
  one.pushes[0]?.sent();
  await settle();
  expect(one.pushes).toHaveLength(2);
  expect(one.done).toEqual({ finished: false, aborted: false });
});

test("the stream is read a chunk at a time, and again only once this side's end took it", async () => {
  const one = side();
  expect(one.pulls.map(({ limit }) => limit)).toEqual([STREAM_LIMITS.chunk]);
  await one.hear(bytes(10));
  expect(one.writes.map(({ bytes }) => bytes.length)).toEqual([10]);
  expect(one.pulls).toHaveLength(1);
  one.writes[0]?.taken();
  await settle();
  expect(one.pulls).toHaveLength(2);
});

test("a login that doesn't start, or goes quiet, ends; one that talks goes on", async () => {
  const silent = side();
  await silent.say(bytes(5));
  silent.pushes[0]?.sent();
  await settle();
  // Only one side ever spoke.
  await silent.scheduler.fire();
  expect(silent.done.aborted).toBe(true);
  await silent.login.ended;

  const busy = side();
  await busy.say(bytes(5));
  busy.pushes[0]?.sent();
  await busy.hear(bytes(5));
  busy.writes[0]?.taken();
  busy.clock.now = STREAM_LIMITS.idleMs - 1;
  await busy.scheduler.fire();
  expect(busy.done.aborted).toBe(false);
  expect(busy.scheduler.delays()).toEqual([1]);
  busy.clock.now = STREAM_LIMITS.idleMs;
  await busy.scheduler.fire();
  expect(busy.done.aborted).toBe(true);
});

test("this side's end closing finishes the stream after what it said last; the other side finishing ends it", async () => {
  const over = side();
  await over.say(bytes(3));
  over.pushes[0]?.sent();
  await settle();
  await over.say(null);
  expect(over.done).toEqual({ finished: true, aborted: false });
  await over.login.ended;
  // The other side may never answer: it is cut a moment later.
  await over.scheduler.fire();
  expect(over.done.aborted).toBe(true);

  const left = side();
  await left.hear(bytes(4));
  left.writes[0]?.taken();
  await settle();
  await left.hear(null);
  expect(left.done.aborted).toBe(true);
  await left.login.ended;
});

test("a stream reset ends this side's end at once", async () => {
  const one = side();
  one.pulls[0]?.give.reject(new Error("reset"));
  await one.login.ended;
  expect(one.done.aborted).toBe(true);
});
