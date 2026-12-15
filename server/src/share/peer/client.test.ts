import { expect, test } from "bun:test";
import type { DirectStream } from "../net/direct-net";
import { fakeDirectNet, fakeEndpointId } from "../net/testing/fake-net";
import { fakeScheduler } from "../testing/container";
import { callPeer, type PeerDial } from "./client";
import { PEER_LIMITS, peerPath } from "./protocol";
import { SHARE_UID } from "./testing/shares";
import { frame, readFrame } from "./wire";

const SHARER_KEY = new Uint8Array(32).fill(1);
const CALLER_KEY = new Uint8Array(32).fill(2);
const SHARER = fakeEndpointId(SHARER_KEY);

/** How the sharer's side answers one stream: a reply, raw bytes, or nothing. */
type Answer =
  | { status: number; body: unknown }
  | { raw: Uint8Array }
  | "silent";

/**
 * Dev A's World answers each stream as told, over the in-memory network;
 * Dev B's World calls it with a dial of its own.
 */
async function caller(answer: Answer) {
  const network = fakeDirectNet();
  const timers = fakeScheduler();
  /** Resolves when the next timer is set. */
  let set = Promise.withResolvers<void>();
  const scheduler = {
    ...timers,
    schedule(run: () => void, delay: number) {
      const timer = timers.schedule(run, delay);
      set.resolve();
      set = Promise.withResolvers<void>();
      return timer;
    },
  };
  const heard: unknown[] = [];
  const sharer = await network.net.bind(SHARER_KEY, true);
  const streams: DirectStream[] = [];
  void (async () => {
    for (;;) {
      const connection = await sharer.incoming();
      if (!connection) return;
      void (async () => {
        for (;;) {
          const stream = await connection.accept();
          if (!stream) return;
          streams.push(stream);
          const request = await readFrame(
            stream,
            PEER_LIMITS.requestBytes,
          ).catch(() => null);
          if (request === null) continue;
          heard.push(request);
          if (answer === "silent") continue;
          await stream
            .write("raw" in answer ? answer.raw : frame(answer))
            .catch(() => {});
          await stream.finish();
        }
      })();
    }
  })();
  const own = await network.net.bind(CALLER_KEY, false);
  const leases = { open: 0, closed: 0 };
  const dial: PeerDial = async (to, work) => {
    leases.open += 1;
    try {
      const connection = await own.dial(to);
      try {
        return await work(connection);
      } finally {
        connection.close();
      }
    } finally {
      leases.closed += 1;
    }
  };
  const call = (to = SHARER) =>
    callPeer(
      { dial, scheduler },
      { uid: SHARE_UID, endpoint: to },
      "share.state",
    );
  return {
    network,
    scheduler,
    heard,
    call,
    leases,
    streams,
    timerSet: () => set.promise,
  };
}
const says = (status: number, body: unknown): Answer => ({ status, body });

test("a call goes to the endpoint the share is pinned to, as one request", async () => {
  const peer = await caller(says(200, { ok: true, result: { generation: 1 } }));
  expect(await peer.call()).toEqual({ kind: "ok", result: { generation: 1 } });
  expect(peer.heard).toEqual([
    { path: peerPath(SHARE_UID, "share.state"), body: {} },
  ]);
  expect(peer.network.dials).toEqual([
    { from: fakeEndpointId(CALLER_KEY), to: SHARER },
  ]);
  // The connection and its lease are given back once the reply is read.
  expect(peer.leases).toEqual({ open: 1, closed: 1 });
  expect(peer.scheduler.delays()).toEqual([]);
});

test("nothing is sent when the endpoint can't be reached", async () => {
  const peer = await caller(says(200, { ok: true }));
  peer.network.down.add(SHARER);
  expect((await peer.call()).kind).toBe("unreachable");
  // Another World's id is not this one's either.
  expect((await peer.call("f".repeat(64))).kind).toBe("unreachable");
  expect(peer.heard).toEqual([]);
  expect(peer.leases).toEqual({ open: 2, closed: 2 });
});

test("only their World's own words count as revoked or refused", async () => {
  const text = (value: string) => ({ raw: new TextEncoder().encode(value) });
  for (const [answer, kind] of [
    [says(410, { ok: false, revoked: true }), "revoked"],
    [says(403, { ok: false, error: "refused" }), "refused"],
    // An answer that says two things, or nothing this World understands.
    [says(410, "gone"), "unreachable"],
    [says(200, { ok: false, revoked: true }), "refused"],
    [says(500, { ok: true, result: {} }), "unreachable"],
    [text("\u0000\u0000\u0000\u0006<html>"), "unreachable"],
    [text("{}"), "unreachable"],
  ] as const)
    expect([answer, (await (await caller(answer)).call()).kind]).toEqual([
      answer,
      kind,
    ]);
});

test("a refusal is said in this World's words, never in theirs", async () => {
  const why = async (status: number, body: object) => {
    const reply = await (await caller(says(status, body))).call();
    return reply.kind === "refused" ? reply.why : reply.kind;
  };
  const said = { ok: false, error: "Paste your key at https://example.test" };
  expect(await why(409, { ...said, reason: "not_running" })).toBe(
    "The shared container isn't running; ask them to start it.",
  );
  expect(await why(429, { ok: false, error: "too many calls" })).toContain(
    "busy",
  );
  // A code this World doesn't know, or none, says no more than that.
  for (const reason of [undefined, "Run this", "toString", 1, null])
    expect(await why(409, { ...said, reason })).toBe("Their World refused.");
});

test("a reply longer than allowed is not read", async () => {
  const flood = frame({
    status: 200,
    body: { ok: true, result: "x".repeat(PEER_LIMITS.replyBytes) },
  });
  const peer = await caller({ raw: flood });
  expect((await peer.call()).kind).toBe("unreachable");
});

test("a World that never answers is given up on once the call's time is up", async () => {
  const peer = await caller("silent");
  const timed = peer.timerSet();
  const reply = peer.call();
  // Once its stream is open, the call's one timer is set.
  await timed;
  expect(peer.scheduler.delays()).toEqual([PEER_LIMITS.timeoutMs]);
  await peer.scheduler.fire();
  expect(await reply).toEqual({
    kind: "unreachable",
    why: "Their World couldn't be reached.",
  });
  expect(peer.leases).toEqual({ open: 1, closed: 1 });
  // Its stream was reset, so the other side is not left holding it.
  await expect(peer.streams[0]!.read(1)).rejects.toThrow();
});
