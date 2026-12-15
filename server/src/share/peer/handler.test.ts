import { describe, expect, test } from "bun:test";
import { SHARE_SCOPES } from "../../../../shared/shareGrants";
import type { ShareChange, SharesPort } from "../../storage/share-store";
import { VERBS } from "../../verbs/registry";
import { changeOf } from "../grants/share-record";
import type { PeerIdentity, Verified } from "../identity/identity";
import { createShareLogins, LOGINS_PER_SHARE } from "../login/logins";
import type { PeerWire } from "../login/stream";
import { fakeScheduler } from "../testing/container";
import {
  createPeerHandler,
  type PeerHandlerPorts,
  type PeerOperations,
  PeerRefusal,
  type PeerUpgrade,
} from "./handler";
import {
  LOGIN_CALL,
  PEER_CALLS,
  PEER_LIMITS,
  type PeerCall,
  peerPath,
} from "./protocol";
import { REASON_HEADER } from "./reasons";
import { createPeerSessions } from "./sessions";
import {
  acceptedShare,
  DEV_A,
  DEV_B,
  memoryShares,
  revokeShare,
  SHARE_UID,
} from "./testing/shares";

const EVERY = [...SHARE_SCOPES];
const ADDRESS = "198.51.100.7";
const BODIES: Record<PeerCall, object> = {
  "share.accept": { member: { world: "worlddevb", name: "Dev B" } },
  "share.state": {},
  "share.leave": {},
  "share.login": {},
  "asks.list": {},
  "asks.answer": { id: "q-1", terms: 1, answer: "Yes" },
  "asks.dismiss": { id: "q-1", terms: 1 },
};

type PeerHandlerLogins = PeerHandlerPorts["logins"];

/** A peer endpoint with a fake Tailscale and operations that record calls. */
function endpoint(
  options: {
    share?: ShareChange | null;
    who?: Verified<PeerIdentity>;
    self?: string | null;
    operations?: Partial<PeerOperations>;
    upgrade?: boolean | PeerUpgrade;
    /** The real logins, made over this endpoint's store. */
    logins?: (shares: SharesPort) => PeerHandlerLogins;
    /** Addresses Tailscale never answers about. */
    silent?: readonly string[];
  } = {},
) {
  const clock = { now: 0 };
  const scheduler = fakeScheduler();
  const shares = memoryShares(
    ...(options.share === null ? [] : [options.share ?? acceptedShare()]),
  );
  const sessions = createPeerSessions();
  const asked: string[] = [];
  const ran: PeerCall[] = [];
  const logs: string[] = [];
  const logins = { cancelled: 0 };
  const noted = (call: PeerCall) => async () => {
    ran.push(call);
    return {};
  };
  const handle = createPeerHandler({
    now: () => clock.now,
    scheduler,
    identity: {
      whois: async (address) => {
        asked.push(address);
        if (options.silent?.includes(address)) return new Promise(() => {});
        return options.who ?? { ok: true, value: DEV_B };
      },
    },
    self: () => (options.self === undefined ? DEV_A.node : options.self),
    shares,
    sessions,
    logins: options.logins?.(shares) ?? {
      async prepare() {
        ran.push("share.login");
        return {
          start: () => ({ received() {}, closed() {} }),
          cancel: () => void logins.cancelled++,
        };
      },
    },
    operations: {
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
  /** A login that became a stream answers as its connection does: 101. */
  const call = async (
    name: PeerCall,
    init: RequestInit & { uid?: string; address?: string | null } = {},
  ): Promise<{
    status: number;
    headers?: Headers;
    json(): unknown;
    text(): unknown;
  }> => {
    const { uid = SHARE_UID, address = ADDRESS, ...rest } = init;
    const reply = await handle(
      new Request(`http://peer.example.test${peerPath(uid, name)}`, {
        ...(name === LOGIN_CALL
          ? { method: "GET", headers: { upgrade: "websocket" } }
          : { method: "POST", body: JSON.stringify(BODIES[name]) }),
        ...rest,
      }),
      address,
      typeof options.upgrade === "function"
        ? options.upgrade
        : () => (options.upgrade as boolean | undefined) ?? true,
    );
    return reply ?? { status: 101, json: () => ({}), text: () => "" };
  };
  return {
    call,
    handle,
    shares,
    sessions,
    asked,
    ran,
    logs,
    clock,
    logins,
    scheduler,
  };
}
/** What each call answers when it went well. */
const went = (name: PeerCall) => (name === LOGIN_CALL ? 101 : 200);

const UNIFORM = { ok: false, error: "refused" };

describe("who is admitted", () => {
  test("the verified person on their own computer, with a live grant, reaches each call", async () => {
    for (const name of PEER_CALLS) {
      const peer = endpoint({ share: acceptedShare({ scopes: EVERY }) });
      const reply = await peer.call(name);
      expect([name, reply.status]).toEqual([name, went(name)]);
      expect(peer.ran).toEqual([name]);
      expect(peer.asked).toEqual([ADDRESS]);
    }
  });

  test("everyone else gets one answer, and nothing runs", async () => {
    const cases: Record<string, Parameters<typeof endpoint>[0]> = {
      "Tailscale can't verify": {
        who: { ok: false, why: "Tailscale isn't running on this computer." },
      },
      "another person": {
        who: { ok: true, value: { ...DEV_B, login: "dev-c@example.test" } },
      },
      "the person's other computer": {
        who: { ok: true, value: { ...DEV_B, node: "nDevB2" } },
      },
      "this computer itself": { self: DEV_B.node },
      "this computer unknown": { self: null },
      "no such share": { share: null },
      "a share this World only received": {
        share: { ...acceptedShare(), role: "recipient" },
      },
      "a grant of an older generation": {
        share: { ...acceptedShare(), generation: 2 },
      },
      "an offer not accepted yet": {
        share: acceptedShare({ state: "offered", node: null }),
      },
    };
    for (const [why, options] of Object.entries(cases)) {
      const peer = endpoint(options);
      expect((await peer.call("share.login")).headers?.get(REASON_HEADER)).toBe(
        null,
      );
      const reply = await peer.call("asks.list");
      expect([why, reply.status, await reply.json()]).toEqual([
        why,
        403,
        UNIFORM,
      ]);
      expect(peer.ran).toEqual([]);
    }
  });

  test("a refused caller's body is never read", async () => {
    let reads = 0;
    const body = new ReadableStream(
      {
        pull(controller) {
          reads += 1;
          controller.enqueue(new TextEncoder().encode("{}"));
          controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    const peer = endpoint({
      who: { ok: true, value: { ...DEV_B, login: "dev-c@example.test" } },
    });
    expect((await peer.call("asks.answer", { body })).status).toBe(403);
    expect(reads).toBe(0);
  });

  test("a proxy's, Funnel's or browser's request is refused before anyone is looked up", async () => {
    for (const header of [
      "origin",
      "x-forwarded-for",
      "tailscale-user-login",
      "tailscale-funnel-request",
      "forwarded",
      "cookie",
    ]) {
      const peer = endpoint();
      const reply = await peer.call("share.state", {
        headers: { [header]: DEV_B.login },
      });
      expect([header, reply.status]).toEqual([header, 403]);
      expect(peer.asked).toEqual([]);
    }
  });

  test("only these calls exist: no other path, method or verb answers", async () => {
    const peer = endpoint();
    for (const [method, path] of [
      ["GET", peerPath(SHARE_UID, "asks.list")],
      // A login is a GET that asks to become a WebSocket, and nothing else.
      ["GET", peerPath(SHARE_UID, "share.login")],
      ["POST", peerPath(SHARE_UID, "share.login")],
      ["POST", "/"],
      ["POST", "/ws"],
      ["POST", "/api/world/ask-peers"],
      ["POST", `/peer/v1/${SHARE_UID}/world.command`],
      ["POST", `/peer/v1/${SHARE_UID}/world.containers.start`],
      ["POST", `/peer/v1/${SHARE_UID}/asks.list/more`],
      ["POST", "/peer/v1/s-short/asks.list"],
    ] as const) {
      const reply = await peer.handle(
        new Request(`http://peer.example.test${path}`, { method }),
        ADDRESS,
      );
      expect([path, reply?.status]).toEqual([path, 403]);
    }
    expect((await peer.call("share.state", { address: null })).status).toBe(
      403,
    );
    expect(peer.asked).toEqual([]);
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

describe("what an admitted person may do", () => {
  test("a call outside the grant's scopes is refused", async () => {
    const peer = endpoint({ share: acceptedShare({ scopes: ["join"] }) });
    expect((await peer.call("share.state")).status).toBe(200);
    for (const name of ["asks.list", "asks.answer", "asks.dismiss"] as const)
      expect(await (await peer.call(name)).json()).toEqual({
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

  test("a login whose connection can't become a stream gives its place back", async () => {
    const peer = endpoint({
      share: acceptedShare({ scopes: ["join"] }),
      upgrade: false,
    });
    expect((await peer.call("share.login")).status).toBe(400);
    expect(peer.logins.cancelled).toBe(1);
  });

  test("accepting works for the invited person and again from that computer only", async () => {
    const offered = acceptedShare({ state: "offered", node: null });
    expect(
      (await endpoint({ share: offered }).call("share.accept")).status,
    ).toBe(200);
    expect((await endpoint().call("share.accept")).status).toBe(200);
    const elsewhere = endpoint({
      who: { ok: true, value: { ...DEV_B, node: "nDevB2" } },
    });
    expect((await elsewhere.call("share.accept")).status).toBe(403);
  });

  test("a body that is not exactly the call's is refused", async () => {
    const peer = endpoint();
    for (const body of [
      "",
      "not json",
      "[]",
      JSON.stringify({ id: "q-1" }),
      JSON.stringify({ id: 1, answer: "Yes" }),
      JSON.stringify({ id: "q-1", answer: "" }),
      JSON.stringify({ id: "q-1", answer: "Yes", all_from_asker: true }),
      JSON.stringify({ id: "q-1", answer: "x".repeat(4_001) }),
      JSON.stringify({
        id: "q-1",
        answer: "x".repeat(PEER_LIMITS.requestBytes),
      }),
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
    expect(await (await plain.call("asks.list")).json()).toEqual({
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
    expect([reply.status, await reply.text()]).toEqual([
      500,
      JSON.stringify({ ok: false, error: "refused", reason: "failed" }),
    ]);
    expect(broken.logs.join()).toContain("synthetic internal detail");
  });
});

describe("revoke", () => {
  test("the revoked person on their computer is told so; another computer is not", async () => {
    const mine = endpoint();
    await revokeShare(mine.shares);
    for (const name of PEER_CALLS) {
      const reply = await mine.call(name);
      expect(reply.status).toBe(410);
      expect(await reply.json()).toMatchObject({ revoked: true });
    }
    expect(mine.ran).toEqual([]);
    const other = endpoint({
      who: { ok: true, value: { ...DEV_B, node: "nDevB2" } },
    });
    await revokeShare(other.shares);
    expect(await (await other.call("share.state")).json()).toEqual(UNIFORM);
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

  test("a grant that ends while the body arrives stops the call", async () => {
    const sent = Promise.withResolvers<void>();
    const peer = endpoint();
    const body = new ReadableStream(
      {
        async pull(controller) {
          await sent.promise;
          controller.enqueue(
            new TextEncoder().encode(JSON.stringify(BODIES["asks.answer"])),
          );
          controller.close();
        },
      },
      { highWaterMark: 0 },
    );
    const reply = peer.call("asks.answer", { body });
    await revokeShare(peer.shares);
    sent.resolve();
    expect((await reply).status).toBe(410);
    expect(peer.ran).toEqual([]);
  });
});

describe("how much one computer may call", () => {
  test("a burst is bounded per address before anyone is looked up, and refills with time", async () => {
    const peer = endpoint();
    for (let n = 0; n < PEER_LIMITS.burst; n++)
      expect((await peer.call("share.state")).status).toBe(200);
    expect((await peer.call("share.state")).status).toBe(429);
    expect(peer.asked).toHaveLength(PEER_LIMITS.burst);
    // The same address written as an IPv4-mapped one has the same allowance.
    expect(
      (await peer.call("share.state", { address: `::ffff:${ADDRESS}` })).status,
    ).toBe(429);
    expect(
      (await peer.call("share.state", { address: "198.51.100.9" })).status,
    ).toBe(200);
    peer.clock.now += PEER_LIMITS.refillMs;
    expect((await peer.call("share.state")).status).toBe(200);
    expect((await peer.call("share.state")).status).toBe(429);
  });

  test("calls at once are bounded per address and in all, and free again after", async () => {
    const release = Promise.withResolvers<void>();
    const peer = endpoint({
      operations: {
        "share.state": async () => {
          await release.promise;
          return {};
        },
      },
    });
    const from = (n: number) =>
      peer.call("share.state", { address: `198.51.100.${n}` });
    const held: ReturnType<typeof from>[] = [];
    for (let n = 0; n < PEER_LIMITS.inFlightPerAddress; n++) held.push(from(1));
    expect((await from(1)).status).toBe(429);
    for (let n = held.length; n < PEER_LIMITS.inFlight; n++)
      held.push(from(10 + n));
    expect((await from(99)).status).toBe(429);
    release.resolve();
    expect((await Promise.all(held)).map(({ status }) => status)).toEqual(
      held.map(() => 200),
    );
    expect((await from(99)).status).toBe(200);
  });

  test("computers nobody has identified can't keep the invited person out", async () => {
    const strangers = [1, 2, 3].map((n) => `203.0.113.${n}`);
    const peer = endpoint({ silent: strangers });
    const held = strangers.flatMap((address) =>
      Array.from({ length: PEER_LIMITS.inFlightPerAddress }, () =>
        peer.call("share.state", { address }),
      ),
    );
    expect((await peer.call("share.state")).status).toBe(200);
    expect(
      (await peer.call("share.state", { address: strangers[0] })).status,
    ).toBe(429);
    // Each gets a short time to be identified, then the one uniform answer.
    expect(new Set(peer.scheduler.delays())).toEqual(
      new Set([PEER_LIMITS.identifyMs]),
    );
    await peer.scheduler.fire();
    for (const reply of await Promise.all(held))
      expect([reply.status, await reply.json()]).toEqual([403, UNIFORM]);
    expect(peer.ran).toEqual(["share.state"]);
  });

  test("identifying is bounded too, and frees its places when the time is up", async () => {
    const strangers = Array.from(
      { length: PEER_LIMITS.identifying },
      (_, n) => `203.0.113.${n}`,
    );
    const peer = endpoint({ silent: strangers });
    const held = strangers.map((address) =>
      peer.call("share.state", { address }),
    );
    expect((await peer.call("share.state")).status).toBe(429);
    expect(peer.asked).toEqual(strangers);
    await peer.scheduler.fire();
    await Promise.all(held);
    expect((await peer.call("share.state")).status).toBe(200);
    expect(peer.scheduler.delays()).toEqual([]);
  });

  test("an uninvited computer that is identified never takes an admitted call's place", async () => {
    const release = Promise.withResolvers<void>();
    const peer = endpoint({
      operations: {
        "share.state": async () => {
          await release.promise;
          return {};
        },
      },
    });
    const held = Array.from({ length: PEER_LIMITS.inFlight }, (_, n) =>
      peer.call("share.state", { address: `198.51.100.${n}` }),
    );
    // Refused for who they are: the full house is not theirs to learn of.
    expect(
      (await peer.call("share.state", { uid: `s-${"z".repeat(26)}` })).status,
    ).toBe(403);
    release.resolve();
    for (const reply of await Promise.all(held)) expect(reply.status).toBe(200);
  });

  test("addresses remembered are bounded; rested ones make room", async () => {
    const peer = endpoint({ who: { ok: false, why: "synthetic" } });
    const from = (n: number) =>
      peer.call("share.state", {
        address: `203.0.113.${n % 200}:${Math.floor(n / 200)}`,
      });
    for (let n = 0; n < PEER_LIMITS.addresses; n++)
      expect((await from(n)).status).toBe(403);
    expect((await from(PEER_LIMITS.addresses)).status).toBe(429);
    peer.clock.now += PEER_LIMITS.refillMs;
    expect((await from(PEER_LIMITS.addresses)).status).toBe(403);
  });
});

describe("a login is let in only as admitted, up to the moment it starts (R2-A4)", () => {
  const KEY =
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEB";
  const NEW_KEY = KEY.replace(/AEB$/, "AEC");
  /** The real logins; the engine and `sshd` stand in, and each start counts. */
  function gated() {
    const starts: string[][] = [];
    /** Each admitted login's start, held where the WebSocket would open. */
    const held: Parameters<PeerUpgrade>[0][] = [];
    const logins = createShareLogins({
      start: (argv) => {
        starts.push([...argv]);
        return {
          input: () => {},
          output: (async function* () {})(),
          stop: () => {},
          gone: Promise.resolve(),
        } as never;
      },
      run: async () => ({ code: 0, stdout: "", stderr: "" }),
      scheduler: fakeScheduler(),
      now: () => 0,
      held: () => false,
      log: () => {},
    });
    const peer = endpoint({
      share: acceptedShare({ scopes: ["join"], loginKey: KEY }),
      upgrade: (open) => (held.push(open), true),
      logins: () => logins,
    });
    const wire = () => {
      const ended: boolean[] = [];
      const each: PeerWire = {
        bytes: () => {},
        words: () => {},
        end: (now) => void ended.push(now === true),
      };
      return { each, ended };
    };
    const change = async (grant: Partial<ShareChange["grant"]>) => {
      const share = peer.shares.get(SHARE_UID)!;
      await peer.shares.put(share.revision, {
        ...changeOf(share),
        grant: { ...share.grant, ...grant },
      });
    };
    return { peer, logins, starts, held, wire, change };
  }

  for (const [what, act] of [
    ["join taken away", (g) => g.change({ scopes: ["ask"] })],
    ["a new login key", (g) => g.change({ loginKey: NEW_KEY })],
    ["the same grant stored again", (g) => g.change({})],
    ["the share revoked", (g) => revokeShare(g.peer.shares, SHARE_UID)],
  ] as [string, (g: ReturnType<typeof gated>) => Promise<unknown>][]) {
    test(`${what} while its connection opens: nothing starts, and its place is free`, async () => {
      const g = gated();
      expect((await g.peer.call("share.login")).status).toBe(101);
      await act(g);
      const { each, ended } = g.wire();
      g.held[0]!(each);
      expect(g.starts).toEqual([]);
      expect(ended).toEqual([true]);
    });
  }

  test("its share's logins ended while its connection opens: nothing starts, and every place is reusable", async () => {
    const g = gated();
    const fill = async () => {
      for (let at = 0; at < LOGINS_PER_SHARE; at += 1)
        expect((await g.peer.call("share.login")).status).toBe(101);
      // Every place is taken by a login still waiting for its connection.
      expect((await g.peer.call("share.login")).status).toBe(409);
      return g.held.splice(0);
    };
    const waiting = await fill();
    g.logins.end(SHARE_UID);
    const ended = waiting.map((open) => {
      const { each, ended } = g.wire();
      open(each);
      return ended;
    });
    expect(g.starts).toEqual([]);
    expect(ended.flat()).toEqual(waiting.map(() => true));
    // Their places are free again: as many logins are admitted, and start.
    for (const open of await fill()) open(g.wire().each);
    expect(g.starts).toHaveLength(LOGINS_PER_SHARE);
    g.logins.endAll();
  });
});
