import { expect, test } from "bun:test";
import type { PeerIdentity, Verified } from "../identity/identity";
import { callPeer, type PeerSend, sendToPeer } from "./client";
import { PEER_LIMITS } from "./protocol";
import { DEV_A, SHARE_UID } from "./testing/shares";

const TO = {
  uid: SHARE_UID,
  person: DEV_A.login,
  node: DEV_A.node,
  port: 4100,
};
const FOUND: Verified<PeerIdentity & { address: string }> = {
  ok: true,
  value: { ...DEV_A, address: "198.51.100.1" },
};

function caller(
  reply: Awaited<ReturnType<PeerSend>> | Error,
  found: typeof FOUND = FOUND,
) {
  const sent: Parameters<PeerSend>[0][] = [];
  return {
    sent,
    call: () =>
      callPeer(
        {
          identity: { locate: async () => found },
          send: async (to) => {
            sent.push(to);
            if (reply instanceof Error) throw reply;
            return reply;
          },
        },
        TO,
        "share.state",
      ),
  };
}
const says = (status: number, body: unknown) => ({
  status,
  text: typeof body === "string" ? body : JSON.stringify(body),
});

test("a call goes to where the sharer's computer is now", async () => {
  const peer = caller(says(200, { ok: true, result: { generation: 1 } }));
  expect(await peer.call()).toEqual({ kind: "ok", result: { generation: 1 } });
  expect(peer.sent).toEqual([
    {
      address: "198.51.100.1",
      port: 4100,
      path: `/peer/v1/${SHARE_UID}/share.state`,
      body: "{}",
    },
  ]);
});

test("nothing is sent to a computer that can't be verified or is another person's", async () => {
  for (const found of [
    { ok: false, why: "Tailscale isn't running." } as const,
    {
      ok: true,
      value: { ...FOUND.value, login: "dev-c@example.test" },
    } as const,
  ]) {
    const peer = caller(says(200, { ok: true }), found);
    expect((await peer.call()).kind).toBe("unreachable");
    expect(peer.sent).toEqual([]);
  }
});

test("only their World's own words count as revoked or refused", async () => {
  for (const [reply, kind] of [
    [says(410, { ok: false, revoked: true }), "revoked"],
    [says(403, { ok: false, error: "refused" }), "refused"],
    // Another program on that port, or an answer that says two things.
    [says(410, "gone"), "unreachable"],
    [says(200, { ok: false, revoked: true }), "refused"],
    [says(500, { ok: true, result: {} }), "unreachable"],
    [says(200, "<html>"), "unreachable"],
    [new Error("ECONNREFUSED"), "unreachable"],
  ] as const)
    expect((await caller(reply).call()).kind).toBe(kind);
});

test("a refusal is said in this World's words, never in theirs", async () => {
  const why = async (status: number, body: object) => {
    const reply = await caller(says(status, body)).call();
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

test("the native call goes straight there whatever proxy is set, and stops at a flood", async () => {
  const proxied: string[] = [];
  const proxy = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) => {
      proxied.push(request.url);
      return new Response("proxy");
    },
  });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async (request) =>
      new URL(request.url).pathname === "/flood"
        ? new Response("x".repeat(PEER_LIMITS.replyBytes + 1))
        : new Response(await request.text()),
  });
  const before = process.env.HTTP_PROXY;
  process.env.HTTP_PROXY = `http://127.0.0.1:${proxy.port}`;
  try {
    const to = { address: "127.0.0.1", port: server.port ?? 0, body: "{}" };
    expect(await sendToPeer({ ...to, path: "/" })).toEqual({
      status: 200,
      text: "{}",
    });
    const flood = await sendToPeer({ ...to, path: "/flood" }).then(
      () => "read",
      () => "stopped",
    );
    expect(flood).toBe("stopped");
    expect(proxied).toEqual([]);
  } finally {
    if (before === undefined) delete process.env.HTTP_PROXY;
    else process.env.HTTP_PROXY = before;
    await Promise.all([proxy.stop(true), server.stop(true)]);
  }
});
