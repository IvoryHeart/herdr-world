import { describe, expect, test } from "bun:test";
import { parseInvite, SHARE_SCOPES } from "../../../../shared/shareGrants";
import type { ShareChange, SharesPort } from "../../storage/share-store";
import { VERBS } from "../../verbs/registry";
import { createIncomingShareCalls } from "../grants/incoming";
import { newInvitation, newInvitePerson } from "../grants/invitation";
import { changeOf } from "../grants/share-record";
import { createShareLogins, LOGINS_PER_SHARE } from "../login/logins";
import type { DirectStream } from "../net/direct-net";
import { fakeScheduler } from "../testing/container";
import {
  createPeerHandler,
  type PeerHandlerPorts,
  type PeerOperations,
  PeerRefusal,
  type PeerUpgrade,
} from "./handler";
import {
  INVITE_LIFETIME_MS,
  LOGIN_CALL,
  PEER_CALLS,
  PEER_LIMITS,
  type PeerCall,
  peerPath,
} from "./protocol";
import { createPeerSessions } from "./sessions";
import {
  acceptedShare,
  DEV_A,
  DEV_B,
  DEV_C,
  memoryShares,
  revokeShare,
  SHARE_UID,
} from "./testing/shares";
import { frame, readFrame } from "./wire";

const EVERY = [...SHARE_SCOPES];
const DEV_B_MEMBER = { world: "worlddevb", name: "Dev B" };
const BODIES: Record<PeerCall, object | undefined> = {
  "share.join": { secret: "a".repeat(52), member: DEV_B_MEMBER },
  "share.accept": { member: DEV_B_MEMBER },
  "share.state": {},
  "share.leave": {},
  "share.login": undefined,
  "asks.list": {},
  "asks.answer": { id: "q-1", terms: 1, answer: "Yes" },
  "asks.dismiss": { id: "q-1", terms: 1 },
};
/** The calls a World let in makes; joining is only for an open invitation. */
const LIVE_CALLS = PEER_CALLS.filter((name) => name !== "share.join");

type PeerHandlerLogins = PeerHandlerPorts["logins"];

/** Dev A's share offered with an open invitation, and its one-time secret. */
function invited(at = 0) {
  const made = newInvitation(
    { uid: SHARE_UID, endpoint: DEV_A, network: "none" },
    at,
  );
  const share: ShareChange = acceptedShare({
    person: newInvitePerson(),
    state: "offered",
    node: null,
    invite: made.record,
  });
  return { share, secret: parseInvite(made.link)!.secret };
}

/** Dev A's peer endpoint, with operations that record calls. */
function endpoint(
  options: {
    share?: ShareChange | null;
    self?: string | null;
    operations?: Partial<PeerOperations>;
    upgrade?: boolean | PeerUpgrade;
    /** The real logins, made over this endpoint's store. */
    logins?: (shares: SharesPort) => PeerHandlerLogins;
  } = {},
) {
  const clock = { now: 0 };
  const shares = memoryShares(
    ...(options.share === null ? [] : [options.share ?? acceptedShare()]),
  );
  const sessions = createPeerSessions();
  const ran: PeerCall[] = [];
  const logs: string[] = [];
  const logins = { cancelled: 0 };
  const noted = (call: PeerCall) => async () => {
    ran.push(call);
    return {};
  };
  // Joining is the real operation: the secret is checked against the store.
  const incoming = createIncomingShareCalls({
    shares,
    history: { begin: async () => async () => {} },
    now: () => clock.now,
    logins: { shutOut: async () => true },
    containment: {
      due: () => false,
      owe: async () => {},
      end: async () => {},
    } as never,
    person: async () => ({ world: "worlddeva", name: "Dev A" }),
    hostKey: async () => null,
    publish: () => {},
  });
  const handler = createPeerHandler({
    now: () => clock.now,
    self: () => (options.self === undefined ? DEV_A : options.self),
    shares,
    sessions,
    logins: options.logins?.(shares) ?? {
      async prepare() {
        ran.push("share.login");
        return {
          start: () => {},
          cancel: () => void logins.cancelled++,
        };
      },
    },
    operations: {
      "share.join": async (call, params) => {
        ran.push("share.join");
        return incoming["share.join"](call, params);
      },
      "share.accept": noted("share.accept"),
      "share.state": noted("share.state"),
      "share.leave": noted("share.leave"),
      "asks.list": noted("asks.list"),
      "asks.answer": noted("asks.answer"),
      "asks.dismiss": noted("asks.dismiss"),
      ...options.operations,
    },
    log: (message) => logs.push(message),
  });
  /** A login that became a stream answers 101 here. */
  const call = async (
    name: PeerCall,
    init: { uid?: string; caller?: string; body?: unknown } = {},
  ) => {
    const { uid = SHARE_UID, caller = DEV_B } = init;
    const body = "body" in init ? init.body : BODIES[name];
    const reply = await handler.respond(
      { path: peerPath(uid, name), ...(body === undefined ? {} : { body }) },
      caller,
      typeof options.upgrade === "function"
        ? options.upgrade
        : async () => options.upgrade !== false,
    );
    return reply ?? { status: 101, body: {} };
  };
  return { call, handler, shares, sessions, ran, logs, clock, logins };
}
/** What each call answers when it went well. */
const went = (name: PeerCall) => (name === LOGIN_CALL ? 101 : 200);

const UNIFORM = { ok: false, error: "refused" };

describe("who is admitted", () => {
  test("the World the share is pinned to, with a live grant, reaches each call", async () => {
    for (const name of LIVE_CALLS) {
      const peer = endpoint({ share: acceptedShare({ scopes: EVERY }) });
      const reply = await peer.call(name);
      expect([name, reply.status]).toEqual([name, went(name)]);
      expect(peer.ran).toEqual([name]);
    }
  });

  test("everyone else gets one answer, and nothing runs", async () => {
    const cases: Record<string, [Parameters<typeof endpoint>[0], string?]> = {
      "another World": [{}, DEV_C],
      "this World itself": [{ self: DEV_B }],
      "this World's endpoint unknown": [{ self: null }],
      "no such share": [{ share: null }],
      "a share this World only received": [
        { share: { ...acceptedShare(), role: "recipient" } },
      ],
      "a grant of an older generation": [
        { share: { ...acceptedShare(), generation: 2 } },
      ],
      "an offer nobody joined": [{ share: invited().share }],
    };
    for (const [why, [options, caller]] of Object.entries(cases)) {
      const peer = endpoint(options);
      for (const name of LIVE_CALLS) {
        const reply = await peer.call(name, { caller });
        expect([why, name, reply.status, reply.body]).toEqual([
          why,
          name,
          403,
          UNIFORM,
        ]);
      }
      expect(peer.ran).toEqual([]);
    }
  });

  test("only these calls exist: no other path, verb or shape answers", async () => {
    const peer = endpoint();
    for (const path of [
      "/",
      "/ws",
      "/api/world/ask-peers",
      `/peer/v1/${SHARE_UID}/world.command`,
      `/peer/v1/${SHARE_UID}/world.containers.start`,
      `/peer/v1/${SHARE_UID}/asks.list/more`,
      "/peer/v1/s-short/asks.list",
      undefined,
      7,
    ])
      expect([
        path,
        (await peer.handler.respond({ path, body: {} }, DEV_B))?.status,
      ]).toEqual([path, 403]);
    for (const request of [null, "asks.list", [], 1])
      expect((await peer.handler.respond(request, DEV_B))?.status).toBe(403);
    // A login has no body at all.
    expect((await peer.call("share.login", { body: {} })).status).toBe(403);
    expect(peer.ran).toEqual([]);
  });

  test("no verb outside the peer channel allows a remote actor, but the recorded answer's delivery", () => {
    expect(
      VERBS.filter(
        ({ channel, policy }) =>
          channel !== "peer" &&
          (policy.remote_world !== "deny" || policy.remote_person !== "deny"),
      ).map(({ channel, name }) => `${channel}:${name}`),
    ).toEqual(["effect:world.ask.deliver-answer"]);
    expect(
      VERBS.filter(({ channel }) => channel === "peer").map(({ name }) => name),
    ).toEqual([...PEER_CALLS]);
  });
});

describe("joining with an invitation", () => {
  test("the right secret, once and in time, makes the World wait and uses the invitation up", async () => {
    const { share, secret } = invited();
    const peer = endpoint({ share });
    peer.clock.now = 5;
    const body = { secret, member: DEV_B_MEMBER };
    const reply = await peer.call("share.join", { body });
    expect(reply.status).toBe(200);
    expect(peer.shares.get(SHARE_UID)?.grant).toMatchObject({
      state: "offered",
      invite: null,
      pending: {
        endpoint: DEV_B,
        member: DEV_B_MEMBER,
        askedAt: 5,
        refused: false,
      },
    });
    // Used: neither that World again nor another may join with it.
    for (const caller of [DEV_B, DEV_C])
      expect((await peer.call("share.join", { body, caller })).status).toBe(
        403,
      );
    expect(peer.shares.get(SHARE_UID)?.grant.pending?.endpoint).toBe(DEV_B);
  });

  test("a wrong secret, or one out of date, is refused like anyone, and uses nothing up", async () => {
    const { share, secret } = invited();
    const peer = endpoint({ share });
    const wrong = await peer.call("share.join", {
      body: { secret: "b".repeat(52), member: DEV_B_MEMBER },
    });
    expect([wrong.status, wrong.body]).toEqual([403, UNIFORM]);
    expect(peer.shares.get(SHARE_UID)?.grant.invite).not.toBeNull();
    peer.clock.now = INVITE_LIFETIME_MS;
    const late = await peer.call("share.join", {
      body: { secret, member: DEV_B_MEMBER },
    });
    expect([late.status, late.body]).toEqual([403, UNIFORM]);
    expect(peer.shares.get(SHARE_UID)?.grant.pending).toBeNull();
  });

  test("an offer with no invitation, or one a World already waits on, can't be joined", async () => {
    const { share, secret } = invited();
    const none = endpoint({
      share: { ...share, grant: { ...share.grant, invite: null } },
    });
    const body = { secret, member: DEV_B_MEMBER };
    expect((await none.call("share.join", { body })).status).toBe(403);
    expect(none.ran).toEqual([]);
    // A live grant is never joined again either.
    expect((await endpoint().call("share.join", { body })).status).toBe(403);
  });

  test("the World waiting may ask how it stands, or give up; nothing else", async () => {
    const { share, secret } = invited();
    const peer = endpoint({ share });
    await peer.call("share.join", { body: { secret, member: DEV_B_MEMBER } });
    peer.ran.length = 0;
    for (const name of LIVE_CALLS) {
      const allowed = name === "share.state" || name === "share.leave";
      expect([name, (await peer.call(name)).status]).toEqual([
        name,
        allowed ? 200 : 403,
      ]);
    }
    expect(peer.ran).toEqual(["share.state", "share.leave"]);
    // Another World may not stand in for it.
    expect((await peer.call("share.state", { caller: DEV_C })).status).toBe(
      403,
    );
  });

  test("a World refused, or left waiting a day, is told so; another is not", async () => {
    const { share, secret } = invited();
    const peer = endpoint({ share });
    await peer.call("share.join", { body: { secret, member: DEV_B_MEMBER } });
    peer.clock.now = INVITE_LIFETIME_MS;
    const late = await peer.call("share.state");
    expect([late.status, late.body]).toMatchObject([410, { revoked: true }]);
    expect((await peer.call("share.state", { caller: DEV_C })).body).toEqual(
      UNIFORM,
    );
    peer.clock.now = 0;
    const stored = peer.shares.get(SHARE_UID)!;
    await peer.shares.put(stored.revision, {
      ...changeOf(stored),
      grant: {
        ...stored.grant,
        pending: { ...stored.grant.pending!, refused: true },
      },
    });
    expect((await peer.call("share.state")).status).toBe(410);
    expect(peer.ran).toEqual(["share.join"]);
  });
});

describe("what an admitted World may do", () => {
  test("a call outside the grant's scopes is refused", async () => {
    const peer = endpoint({ share: acceptedShare({ scopes: ["join"] }) });
    expect((await peer.call("share.state")).status).toBe(200);
    for (const name of ["asks.list", "asks.answer", "asks.dismiss"] as const)
      expect((await peer.call(name)).body).toEqual({
        ok: false,
        error: "refused",
        reason: "not_allowed",
      });
    expect(peer.ran).toEqual(["share.state"]);
  });

  test("only join opens a login: no other scope, alone or together, reaches the container", async () => {
    const others = EVERY.filter((scope) => scope !== "join");
    for (const scopes of [others, ...others.map((scope) => [scope])]) {
      const peer = endpoint({ share: acceptedShare({ scopes }) });
      expect([scopes, (await peer.call("share.login")).status]).toEqual([
        scopes,
        403,
      ]);
      expect(peer.ran).toEqual([]);
    }
  });

  test("a login whose stream can't carry it gives its place back", async () => {
    const peer = endpoint({
      share: acceptedShare({ scopes: ["join"] }),
      upgrade: false,
    });
    expect((await peer.call("share.login")).status).toBe(400);
    expect(peer.logins.cancelled).toBe(1);
  });

  test("saying its name again works only from the World pinned", async () => {
    expect((await endpoint().call("share.accept")).status).toBe(200);
    expect(
      (await endpoint().call("share.accept", { caller: DEV_C })).status,
    ).toBe(403);
  });

  test("a body that is not exactly the call's is refused", async () => {
    const peer = endpoint();
    for (const body of [
      "",
      "not json",
      [],
      { id: "q-1" },
      { id: 1, answer: "Yes" },
      { id: "q-1", terms: 1, answer: "" },
      { id: "q-1", terms: 1, answer: "Yes", all_from_asker: true },
      { id: "q-1", terms: 1, answer: "x".repeat(4_001) },
    ])
      expect((await peer.call("asks.answer", { body })).status).toBeOneOf([
        400, 403,
      ]);
    expect(peer.ran).toEqual([]);
  });

  test("a refusal says which of the known reasons it is, and an unexpected error says nothing of itself", async () => {
    const plain = endpoint({
      operations: {
        "asks.list": async () => {
          throw new PeerRefusal("question_closed");
        },
      },
    });
    expect((await plain.call("asks.list")).body).toEqual({
      ok: false,
      error: "refused",
      reason: "question_closed",
    });
    const broken = endpoint({
      operations: {
        "asks.list": async () => {
          throw new Error("synthetic internal detail");
        },
      },
    });
    const reply = await broken.call("asks.list");
    expect([reply.status, JSON.stringify(reply.body)]).toEqual([
      500,
      JSON.stringify({ ok: false, error: "refused", reason: "failed" }),
    ]);
    expect(broken.logs.join()).toContain("synthetic internal detail");
  });
});

describe("revoke", () => {
  test("the World pinned is told so; another is not", async () => {
    const mine = endpoint();
    await revokeShare(mine.shares);
    for (const name of PEER_CALLS) {
      const reply = await mine.call(name);
      expect([name, reply.status]).toEqual([name, 410]);
      expect(reply.body).toMatchObject({ revoked: true });
    }
    expect(mine.ran).toEqual([]);
    const other = endpoint();
    await revokeShare(other.shares);
    expect((await other.call("share.state", { caller: DEV_C })).body).toEqual(
      UNIFORM,
    );
  });

  test("a call that is waiting is cut at once, and can change nothing after", async () => {
    const started = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const late = Promise.withResolvers<unknown>();
    const peer = endpoint({
      operations: {
        "asks.answer": async (call) => {
          started.resolve();
          await release.promise;
          try {
            call.current();
            late.resolve("changed something");
          } catch (error) {
            late.resolve(error);
            throw error;
          }
          return {};
        },
      },
    });
    const reply = peer.call("asks.answer");
    await started.promise;
    await revokeShare(peer.shares);
    expect(peer.sessions.end(SHARE_UID)).toBe(1);
    // Answered while the work is still held: the cut does not wait for it.
    expect((await reply).status).toBe(410);
    release.resolve();
    expect(await late.promise).toBeInstanceOf(Error);
    expect(peer.sessions.end(SHARE_UID)).toBe(0);
  });
});

describe("how much one World may call", () => {
  test("a burst is bounded per World, and refills with time", async () => {
    const peer = endpoint();
    for (let n = 0; n < PEER_LIMITS.burst; n++)
      expect((await peer.call("share.state")).status).toBe(200);
    expect((await peer.call("share.state")).status).toBe(429);
    // Another World has an allowance of its own.
    expect((await peer.call("share.state", { caller: DEV_C })).status).toBe(
      403,
    );
    peer.clock.now += PEER_LIMITS.refillMs;
    expect((await peer.call("share.state")).status).toBe(200);
    expect((await peer.call("share.state")).status).toBe(429);
  });

  test("calls at once are bounded per World and in all, and free again after", async () => {
    const release = Promise.withResolvers<void>();
    const shares = Array.from(
      { length: PEER_LIMITS.inFlight },
      (_, n) => `s-${String(n).padStart(26, "a")}`,
    );
    const callers = shares.map(
      (_, n) => `d${n.toString(16).padStart(63, "0")}`,
    );
    const peer = endpoint({
      operations: {
        "share.state": async () => {
          await release.promise;
          return {};
        },
      },
    });
    for (const [n, uid] of shares.entries())
      await peer.shares.put(0, {
        ...acceptedShare(),
        uid,
        grant: {
          ...acceptedShare().grant,
          person: callers[n]!,
          node: callers[n]!,
        },
      });
    const from = (n: number) =>
      peer.call("share.state", { uid: shares[n], caller: callers[n] });
    const held: ReturnType<typeof from>[] = [];
    for (let n = 0; n < PEER_LIMITS.inFlightPerCaller; n++) held.push(from(0));
    expect((await from(0)).status).toBe(429);
    for (let n = held.length; n < PEER_LIMITS.inFlight; n++)
      held.push(from(n - PEER_LIMITS.inFlightPerCaller + 1));
    const full = await peer.call("share.state");
    expect(full.status).toBe(429);
    release.resolve();
    expect((await Promise.all(held)).map(({ status }) => status)).toEqual(
      held.map(() => 200),
    );
    expect((await peer.call("share.state")).status).toBe(200);
  });

  test("a World nobody let in never takes an admitted call's place", async () => {
    const release = Promise.withResolvers<void>();
    const peer = endpoint({
      operations: {
        "share.state": async () => {
          await release.promise;
          return {};
        },
      },
    });
    const held = Array.from({ length: PEER_LIMITS.inFlightPerCaller }, () =>
      peer.call("share.state"),
    );
    // Strangers are refused for who they are, at once, however many.
    for (let n = 0; n < PEER_LIMITS.identifying * 2; n++)
      expect(
        (
          await peer.call("share.state", {
            caller: `e${n.toString(16).padStart(63, "0")}`,
          })
        ).status,
      ).toBe(403);
    release.resolve();
    for (const reply of await Promise.all(held)) expect(reply.status).toBe(200);
  });

  test("Worlds remembered are bounded; rested ones make room", async () => {
    const peer = endpoint();
    const from = (n: number) =>
      peer.call("share.state", {
        caller: `e${n.toString(16).padStart(63, "0")}`,
      });
    for (let n = 0; n < PEER_LIMITS.callers; n++)
      expect((await from(n)).status).toBe(403);
    expect((await from(PEER_LIMITS.callers)).status).toBe(429);
    peer.clock.now += PEER_LIMITS.refillMs;
    expect((await from(PEER_LIMITS.callers)).status).toBe(403);
  });
});

/** A stream the test plays the other side of: frames in, what was written out. */
function playedStream(incoming: Uint8Array[]) {
  const written: Uint8Array[] = [];
  const done = { finished: false, aborted: false };
  const gate = { wait: null as Promise<void> | null };
  const stream: DirectStream = {
    async read(limit) {
      if (gate.wait) await gate.wait;
      const first = incoming[0];
      if (!first) return null;
      const part = first.subarray(0, limit);
      if (part.length === first.length) incoming.shift();
      else incoming[0] = first.subarray(part.length);
      return part;
    },
    write: async (bytes) => void written.push(bytes),
    finish: async () => {
      done.finished = true;
    },
    abort: () => {
      done.aborted = true;
    },
  };
  /** The reply frame written, read back. */
  const reply = async () => {
    const bytes = new Uint8Array(written.flatMap((each) => [...each]));
    return readFrame(playedStream([bytes]).stream, PEER_LIMITS.replyBytes);
  };
  return { stream, written, done, gate, reply };
}

describe("a call on its stream", () => {
  test("one request frame gets one reply frame, and the stream is finished", async () => {
    const peer = endpoint();
    const played = playedStream([
      frame({ path: peerPath(SHARE_UID, "share.state"), body: {} }),
    ]);
    await peer.handler.serve(played.stream, DEV_B);
    expect(await played.reply()).toEqual({
      status: 200,
      body: { ok: true, result: {} },
    });
    expect(played.done).toEqual({ finished: true, aborted: false });
  });

  test("a frame too long, cut off or not JSON is not answered, and runs nothing", async () => {
    const long = new Uint8Array(4);
    new DataView(long.buffer).setUint32(0, PEER_LIMITS.requestBytes + 1);
    const cut = frame({ path: "/" }).subarray(0, 6);
    const notJson = frame({}).slice();
    notJson.set(new TextEncoder().encode("{{"), 4);
    for (const bytes of [long, cut, notJson, new Uint8Array(0)]) {
      const peer = endpoint();
      const played = playedStream([bytes]);
      await peer.handler.serve(played.stream, DEV_B);
      expect(played.written).toEqual([]);
      expect(played.done.aborted).toBe(true);
      expect(peer.ran).toEqual([]);
    }
  });

  test("a grant that ends while the request arrives stops the call", async () => {
    const peer = endpoint();
    const sent = Promise.withResolvers<void>();
    const played = playedStream([
      frame({
        path: peerPath(SHARE_UID, "asks.answer"),
        body: BODIES["asks.answer"],
      }),
    ]);
    played.gate.wait = sent.promise;
    const served = peer.handler.serve(played.stream, DEV_B);
    await revokeShare(peer.shares);
    sent.resolve();
    await served;
    expect(await played.reply()).toMatchObject({ status: 410 });
    expect(peer.ran).toEqual([]);
  });

  test("a login's reply is sent, then the login starts on the same stream", async () => {
    const begun: DirectStream[] = [];
    const peer = endpoint({
      share: acceptedShare({ scopes: ["join"] }),
      logins: () => ({
        async prepare() {
          return { start: (stream) => void begun.push(stream), cancel() {} };
        },
      }),
    });
    const played = playedStream([
      frame({ path: peerPath(SHARE_UID, "share.login") }),
    ]);
    await peer.handler.serve(played.stream, DEV_B);
    expect(await played.reply()).toEqual({ status: 200, body: { ok: true } });
    expect(begun).toEqual([played.stream]);
    expect(played.done).toEqual({ finished: false, aborted: false });
  });
});

describe("a login is let in only as admitted, up to the moment it starts (R2-A4)", () => {
  const KEY =
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEB";
  const NEW_KEY = KEY.replace(/AEB$/, "AEC");
  /** The real logins; the engine and `sshd` stand in, and each start counts. */
  function gated() {
    const starts: string[][] = [];
    /** Each admitted login's start, held where its reply would be sent. */
    const held: Parameters<PeerUpgrade>[0][] = [];
    const logins = createShareLogins({
      start: (argv) => {
        starts.push([...argv]);
        return {
          read: () => new Promise(() => {}),
          write: async () => {},
          stop: () => {},
          gone: Promise.resolve(),
        };
      },
      run: async () => ({ code: 0, stdout: "", stderr: "" }),
      scheduler: fakeScheduler(),
      now: () => 0,
      held: () => false,
      log: () => {},
    });
    const peer = endpoint({
      share: acceptedShare({ scopes: ["join"], loginKey: KEY }),
      upgrade: async (open) => (held.push(open), true),
      logins: () => logins,
    });
    const stream = () => playedStream([]);
    const change = async (grant: Partial<ShareChange["grant"]>) => {
      const share = peer.shares.get(SHARE_UID)!;
      await peer.shares.put(share.revision, {
        ...changeOf(share),
        grant: { ...share.grant, ...grant },
      });
    };
    return { peer, logins, starts, held, stream, change };
  }

  for (const [what, act] of [
    ["join taken away", (g) => g.change({ scopes: ["ask"] })],
    ["a new login key", (g) => g.change({ loginKey: NEW_KEY })],
    ["the same grant stored again", (g) => g.change({})],
    ["the share revoked", (g) => revokeShare(g.peer.shares, SHARE_UID)],
  ] as [string, (g: ReturnType<typeof gated>) => Promise<unknown>][]) {
    test(`${what} while its reply is sent: nothing starts, and its stream is reset`, async () => {
      const g = gated();
      expect((await g.peer.call("share.login")).status).toBe(101);
      await act(g);
      const played = g.stream();
      g.held[0]!.start(played.stream);
      expect(g.starts).toEqual([]);
      expect(played.done.aborted).toBe(true);
    });
  }

  test("its share's logins ended while its reply is sent: nothing starts, and every place is reusable", async () => {
    const g = gated();
    const fill = async () => {
      for (let at = 0; at < LOGINS_PER_SHARE; at += 1)
        expect((await g.peer.call("share.login")).status).toBe(101);
      // Every place is taken by a login still waiting to start.
      expect((await g.peer.call("share.login")).status).toBe(409);
      return g.held.splice(0);
    };
    const waiting = await fill();
    g.logins.end(SHARE_UID);
    const reset = waiting.map((open) => {
      const played = g.stream();
      open.start(played.stream);
      return played.done.aborted;
    });
    expect(g.starts).toEqual([]);
    expect(reset).toEqual(waiting.map(() => true));
    // Their places are free again: as many logins are admitted, and start.
    for (const open of await fill()) open.start(g.stream().stream);
    expect(g.starts).toHaveLength(LOGINS_PER_SHARE);
    g.logins.endAll();
  });
});
