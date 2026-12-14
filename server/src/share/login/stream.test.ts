import { expect, test } from "bun:test";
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

/** One side of a login whose end and connection the test plays. */
function side() {
  const gone = Promise.withResolvers<void>();
  const clock = { now: 0 };
  const scheduler = fakeScheduler();
  const reads: PromiseWithResolvers<Uint8Array | null>[] = [];
  const writes: { bytes: Uint8Array; taken: () => void }[] = [];
  const wire: (Uint8Array | string)[] = [];
  const ended: boolean[] = [];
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
  const stream = carryLogin({
    wire: {
      bytes: (frame) => void wire.push(frame),
      words: (text) => void wire.push(text),
      end: (now) => void ended.push(now),
    },
    end,
    scheduler,
    now: () => clock.now,
  });
  const say = async (bytes: Uint8Array | null) => {
    reads.at(-1)?.resolve(bytes);
    await settle();
  };
  const sent = () =>
    wire.reduce(
      (sum, each) => sum + (typeof each === "string" ? 0 : each.length),
      0,
    );
  return { stream, say, sent, reads, writes, wire, ended, clock, scheduler };
}
const bytes = (length: number) => new Uint8Array(length);
const cost = (length: number) => length + STREAM_LIMITS.frameCost;

test("bytes go out in bounded frames, and no more than a window of them before room is given back", async () => {
  const one = side();
  await one.say(bytes(3 * STREAM_LIMITS.window));
  expect(one.sent()).toBeLessThanOrEqual(STREAM_LIMITS.window);
  const frames = one.wire.length;
  expect(one.wire[0]).toHaveLength(STREAM_LIMITS.frame);
  // Nothing more is read from this side's end while it waits.
  expect(one.reads).toHaveLength(1);
  one.stream.received(String(cost(STREAM_LIMITS.frame)));
  await settle();
  expect(one.wire).toHaveLength(frames + 1);
  expect(one.ended).toEqual([]);
});

test("room is given back only once this side's end took the bytes, in order", async () => {
  const one = side();
  one.stream.received(bytes(10));
  one.stream.received(bytes(20));
  await settle();
  expect(one.writes.map((write) => write.bytes.length)).toEqual([10]);
  expect(one.wire).toEqual([]);
  one.writes[0]?.taken();
  await settle();
  expect(one.wire).toEqual([String(cost(10))]);
  expect(one.writes.map((write) => write.bytes.length)).toEqual([10, 20]);
});

test("a side that breaks the rules is cut at once", async () => {
  const frames = Math.ceil(STREAM_LIMITS.window / cost(1)) + 1;
  const broken: Record<string, (one: ReturnType<typeof side>) => void> = {
    "past the window": ({ stream }) => {
      for (let n = 0; n <= STREAM_LIMITS.window / STREAM_LIMITS.frame; n++)
        stream.received(bytes(STREAM_LIMITS.frame));
    },
    "many tiny frames": ({ stream }) => {
      for (let n = 0; n < frames; n++) stream.received(bytes(1));
    },
    "an empty frame": ({ stream }) => stream.received(bytes(0)),
    "more room than was used": ({ stream }) => stream.received("1"),
    "words that aren't a number": ({ stream }) => stream.received("-5"),
    "no room at all": ({ stream }) => stream.received("0"),
  };
  for (const [why, breakRules] of Object.entries(broken)) {
    const one = side();
    breakRules(one);
    expect([why, one.ended]).toEqual([why, [true]]);
    await one.stream.ended;
    expect(one.scheduler.delays()).toEqual([]);
  }
});

test("a login that doesn't start, or goes quiet, ends; one that talks goes on", async () => {
  const silent = side();
  await silent.say(bytes(5));
  // Only one side ever spoke.
  await silent.scheduler.fire();
  expect(silent.ended).toEqual([true]);

  const busy = side();
  await busy.say(bytes(5));
  busy.stream.received(bytes(5));
  busy.clock.now = STREAM_LIMITS.idleMs - 1;
  await busy.scheduler.fire();
  expect(busy.ended).toEqual([]);
  expect(busy.scheduler.delays()).toEqual([1]);
  busy.clock.now = STREAM_LIMITS.idleMs;
  await busy.scheduler.fire();
  expect(busy.ended).toEqual([true]);
});

test("this side's end closing sends what it said last; the other's last bytes still arrive", async () => {
  const over = side();
  await over.say(bytes(3));
  await over.say(null);
  expect([over.sent(), over.ended]).toEqual([3, [false]]);

  const left = side();
  left.stream.received(bytes(4));
  left.stream.closed();
  await settle();
  expect(left.ended).toEqual([]);
  left.writes[0]?.taken();
  await left.stream.ended;
  expect(left.ended).toEqual([true]);

  // An end that never takes them is not waited for.
  const stuck = side();
  stuck.stream.received(bytes(4));
  stuck.stream.closed();
  await stuck.scheduler.fire();
  await stuck.stream.ended;
});
