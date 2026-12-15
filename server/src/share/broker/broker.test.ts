/**
 * What a run in a shared container can and can't get from its model broker
 * (openspec share-world, D5). The token is made up and the provider stands in
 * on loopback; nothing here calls a real one.
 */
import { afterEach, describe, expect, test } from "bun:test";
import { claudeSharedRun } from "../harness/claude";
import type { SharedRunToken } from "../harness/types";
import { fakeScheduler } from "../testing/container";
import {
  BROKER_LIMITS,
  type BrokerPorts,
  type SendModelCall,
  sendModelCall,
  startRunBroker,
} from "./broker";
import { encodeFrame, KIND, MAX_PAYLOAD } from "./frames";
import { fakeProvider } from "./testing/provider";
import { handRelay, realRelay } from "./testing/relay";

const TOKEN = "synthetic-token-not-real-0123456789";
const PLACEHOLDER = "world-run-placeholder";
const access = claudeSharedRun.model;
const CALL = "/v1/messages?beta=true";

const ends: (() => unknown)[] = [];
afterEach(async () => {
  for (const end of ends.splice(0)) await end();
});

type Sent = Parameters<SendModelCall>;
function ports(relay: BrokerPorts["relay"], patch: Partial<BrokerPorts> = {}) {
  const sent: Sent[] = [];
  const scheduler = fakeScheduler();
  const state = {
    token: { kind: "oauth", value: TOKEN } as SharedRunToken | undefined,
    allowed: true,
    respond: async (): Promise<Response> => Response.json({ ok: true }),
  };
  const made: BrokerPorts = {
    access,
    relay,
    scheduler,
    token: () => state.token,
    allowed: () => state.allowed,
    newPlaceholder: () => PLACEHOLDER,
    send(...args) {
      sent.push(args);
      return state.respond();
    },
    ...patch,
  };
  return { made, sent, scheduler, state };
}

/** A broker whose relay the test speaks for. */
async function started(patch: Partial<BrokerPorts> = {}) {
  const relay = handRelay();
  const rest = ports(relay.end, patch);
  relay.ready();
  const broker = await startRunBroker(rest.made);
  ends.push(broker.end);
  let id = 0;
  return {
    ...rest,
    relay,
    broker,
    /** One whole request and its answer. */
    async call({
      target = CALL,
      method = "POST",
      headers = [["Authorization", `Bearer ${PLACEHOLDER}`]],
      body = JSON.stringify({ model: "claude-test", max_tokens: 16 }),
    } = {}) {
      id += 1;
      relay.ask(id, { target, method, headers });
      relay.say(KIND.body, id, body);
      relay.say(KIND.end, id);
      return relay.answer(id);
    },
  };
}

describe("a model call", () => {
  test("goes to the adapter's address with the person's credential in the placeholder's place", async () => {
    const world = await started();
    expect(world.broker.address).toBe("http://127.0.0.1:8080");
    const answer = await world.call({
      headers: [
        ["Authorization", `Bearer ${PLACEHOLDER}`],
        ["Anthropic-Version", "2023-06-01"],
        ["X-Stainless-Lang", "js"],
        ["X-Api-Key", "another"],
        ["Host", "elsewhere.example"],
        ["Cookie", "a=b"],
        ["X-Forwarded-For", "192.0.2.1"],
      ],
      body: '{"model":"claude-m"}',
    });
    expect(answer).toMatchObject({
      cut: false,
      status: 200,
      body: '{"ok":true}',
    });
    const [[url, request]] = world.sent as [Sent];
    expect(url).toBe("https://api.anthropic.com/v1/messages?beta=true");
    expect([...request.headers].sort()).toEqual([
      ["accept-encoding", "identity"],
      ["anthropic-version", "2023-06-01"],
      ["authorization", `Bearer ${TOKEN}`],
      ["x-stainless-lang", "js"],
    ]);
    expect(Buffer.from(request.body).toString()).toBe('{"model":"claude-m"}');
  });

  test("carries an API key in its own header, never as the other kind", async () => {
    const world = await started({
      token: () => ({ kind: "api_key", value: TOKEN }),
    });
    expect((await world.call()).status).toBe(401);
    const answer = await world.call({ headers: [["x-api-key", PLACEHOLDER]] });
    expect(answer.status).toBe(200);
    expect([...world.sent[0]![1].headers]).toContainEqual(["x-api-key", TOKEN]);
    expect(world.sent[0]![1].headers.has("authorization")).toBe(false);
  });

  test("without this run's placeholder, once, goes nowhere", async () => {
    const world = await started();
    const given = ["Authorization", `Bearer ${PLACEHOLDER}`];
    for (const headers of [
      [],
      [["Authorization", "Bearer world-run-another"]],
      [["Authorization", PLACEHOLDER]],
      [["Authorization", `Bearer ${TOKEN}`]],
      [["X-Api-Key", PLACEHOLDER]],
      [given, given],
    ])
      expect((await world.call({ headers })).status).toBe(401);
    expect(world.sent).toEqual([]);
  });

  test("to anything the adapter doesn't list goes nowhere", async () => {
    const world = await started();
    for (const [method, target] of [
      ["GET", CALL],
      ["POST", "/v1/files"],
      ["POST", "/v1/messages/batches"],
      ["POST", "/v1/messages/"],
      ["POST", "/v1/messages?beta=true&x=1"],
      ["POST", "/v1/../v1/messages"],
      ["POST", "//elsewhere.example/v1/messages"],
      ["POST", "https://elsewhere.example/v1/messages"],
      ["POST", "@elsewhere.example/v1/messages"],
      ["CONNECT", "elsewhere.example:443"],
    ])
      expect((await world.call({ method, target })).status).toBe(403);
    expect(world.sent).toEqual([]);
  });

  test("after the share ended, or without the token it started with, goes nowhere", async () => {
    const world = await started();
    world.state.allowed = false;
    const answer = await world.call();
    expect(answer).toMatchObject({ status: 403 });
    expect(answer.body).toContain("access to its model has ended");
    world.state.allowed = true;
    world.state.token = undefined;
    expect((await world.call()).status).toBe(403);
    world.state.token = { kind: "api_key", value: TOKEN };
    expect((await world.call()).status).toBe(403);
    expect(world.sent).toEqual([]);
  });
});

describe("an answer", () => {
  test("holds only the listed headers and never the credential", async () => {
    const world = await started();
    world.state.respond = async () =>
      new Response(`you sent ${TOKEN}`, {
        status: 400,
        headers: {
          "content-type": "text/plain",
          "request-id": "r1",
          "retry-after": TOKEN,
          "anthropic-ratelimit-tokens-remaining": "5",
          "anthropic-organization-id": "org",
          "set-cookie": "a=b",
        },
      });
    const answer = await world.call();
    expect(answer.status).toBe(400);
    expect(answer.body).toBe("you sent [redacted]");
    expect(answer.headers!.map(([name]) => name).sort()).toEqual([
      "anthropic-ratelimit-tokens-remaining",
      "content-type",
      "request-id",
    ]);
  });

  test("that sends the call elsewhere is refused, and a failure says nothing of what was sent", async () => {
    const world = await started();
    world.state.respond = async () =>
      new Response(null, {
        status: 307,
        headers: { location: "https://elsewhere.example/" },
      });
    const moved = await world.call();
    expect(moved.status).toBe(502);
    expect(JSON.stringify(moved)).not.toContain("elsewhere.example");
    world.state.respond = async () => {
      throw new Error(`could not send ${TOKEN}`);
    };
    const failed = await world.call();
    expect(failed.status).toBe(502);
    expect(JSON.stringify(failed)).not.toContain(TOKEN);
    expect(world.sent).toHaveLength(2);
  });

  test("that stays silent is cut, before or after it began", async () => {
    const world = await started();
    const begun = Promise.withResolvers<void>();
    world.state.respond = async () => {
      begun.resolve();
      return new Promise<Response>(() => {});
    };
    const never = world.call();
    await begun.promise;
    expect(world.scheduler.delays()).toContain(BROKER_LIMITS.answerIdleMs);
    await world.scheduler.fire(BROKER_LIMITS.answerIdleMs);
    expect((await never).status).toBe(504);
    world.state.respond = async () =>
      new Response(
        new ReadableStream({
          start: (stream) => stream.enqueue(Buffer.from("begun")),
        }),
      );
    const half = world.call();
    while (
      !world.relay.answers.some(({ payload }) =>
        payload.equals(Buffer.from("begun")),
      )
    )
      await world.relay.next();
    await world.scheduler.fire(BROKER_LIMITS.answerIdleMs);
    expect(await half).toMatchObject({ cut: true, status: 200, body: "begun" });
    expect(world.sent.every(([, { signal }]) => signal.aborted)).toBe(true);
  });
});

test("the real sender follows no redirect, so a credential reaches one address only", async () => {
  const elsewhere: Request[] = [];
  const other = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) => {
      elsewhere.push(request);
      return new Response();
    },
  });
  const provider = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: () => Response.redirect(other.url.href, 307),
  });
  ends.push(
    () => other.stop(true),
    () => provider.stop(true),
  );
  const answer = await sendModelCall(new URL(CALL, provider.url).href, {
    method: "POST",
    headers: new Headers({ authorization: `Bearer ${TOKEN}` }),
    body: Buffer.from("{}"),
    signal: new AbortController().signal,
  });
  expect(answer.status).toBe(307);
  expect(elsewhere).toEqual([]);
});

describe("the bounds", () => {
  test("one body, and all unfinished ones together, can't pass their size", async () => {
    const world = await started();
    const { relay } = world;
    const headers = [["authorization", `Bearer ${PLACEHOLDER}`]];
    const piece = Buffer.alloc(MAX_PAYLOAD);
    const fill = (id: number, bytes: number) => {
      for (let sent = 0; sent < bytes; sent += piece.length)
        relay.say(KIND.body, id, piece);
    };
    relay.ask(101, { target: CALL, headers });
    fill(101, BROKER_LIMITS.bodyBytes);
    relay.say(KIND.body, 101, "x");
    expect((await relay.answer(101)).status).toBe(413);
    // What is refused is no longer held: two whole ones fit, and no more.
    for (const id of [102, 103, 104]) relay.ask(id, { target: CALL, headers });
    fill(102, BROKER_LIMITS.bodyBytes);
    fill(103, BROKER_LIMITS.bodyBytes);
    relay.say(KIND.body, 104, "x");
    expect((await relay.answer(104)).status).toBe(413);
    expect(world.sent).toEqual([]);
  });

  test("a body in many tiny pieces, empty ones among them, arrives whole", async () => {
    const world = await started();
    world.relay.ask(1, {
      target: CALL,
      method: "POST",
      headers: [["Authorization", `Bearer ${PLACEHOLDER}`]],
    });
    const body = JSON.stringify({
      model: "claude-m",
      text: "0123456789".repeat(200),
    });
    for (const piece of body) {
      world.relay.say(KIND.body, 1, piece);
      world.relay.say(KIND.body, 1, "");
    }
    world.relay.say(KIND.end, 1);
    expect((await world.relay.answer(1)).status).toBe(200);
    expect(Buffer.from(world.sent[0]![1].body).toString()).toBe(body);
  });

  test("requests at once, in all, and left unfinished are bounded", async () => {
    const world = await started();
    const { relay } = world;
    const headers = [["authorization", `Bearer ${PLACEHOLDER}`]];
    for (let id = 100_001; id <= 100_000 + BROKER_LIMITS.atOnce; id += 1)
      relay.ask(id, { target: CALL, headers });
    expect((await world.call()).status).toBe(429);
    // They never finish their bodies.
    await world.scheduler.fire(BROKER_LIMITS.bodyIdleMs);
    expect((await relay.answer(100_001)).status).toBe(504);
    let made = BROKER_LIMITS.atOnce;
    for (; made < BROKER_LIMITS.perRun; made += 1) {
      // A minute passes as often as the rate needs.
      if (made % BROKER_LIMITS.callsPerMinute === 0)
        await world.scheduler.fire(60_000);
      if ((await world.call()).status !== 200) throw new Error("refused early");
    }
    await world.scheduler.fire(60_000);
    expect((await world.call()).status).toBe(403);
    expect(world.sent).toHaveLength(
      BROKER_LIMITS.perRun - BROKER_LIMITS.atOnce,
    );
  });

  test("a relay that breaks the rules ends the run's access", async () => {
    const wrong: ((relay: ReturnType<typeof handRelay>) => void)[] = [
      (relay) =>
        relay.raw(Uint8Array.of(0xff, 0xff, 0xff, 0xff, 2, 0, 0, 0, 1)),
      (relay) => relay.raw(Uint8Array.of(0, 0, 0, 0, 9, 0, 0, 0, 1)),
      (relay) => relay.say(KIND.head, 1, "not json"),
      (relay) => relay.say(KIND.head, 1, '{"method":"POST"}'),
      (relay) => relay.ready(),
      (relay) => relay.end.stop(),
    ];
    for (const act of wrong) {
      const { relay, broker } = await started();
      act(relay);
      await broker.ended;
      expect(relay.stopped()).toBe(true);
    }
    expect(() =>
      encodeFrame(KIND.body, 1, Buffer.alloc(MAX_PAYLOAD + 1)),
    ).toThrow();
  });
});

describe("its life", () => {
  test("a relay that never listens, or says something else first, starts nothing", async () => {
    const silent = handRelay();
    const { made, scheduler } = ports(silent.end);
    const waiting = startRunBroker(made);
    expect(scheduler.delays()).toEqual([BROKER_LIMITS.readyMs]);
    await scheduler.fire();
    expect(waiting).rejects.toThrow("didn't start");
    expect(silent.stopped()).toBe(true);
    const noisy = handRelay();
    noisy.raw(Buffer.from("Welcome to the shared container!\n"));
    expect(startRunBroker(ports(noisy.end).made)).rejects.toThrow();
  });

  test("without a credential, or with an address that is more than an origin, nothing starts", async () => {
    const relay = handRelay();
    relay.ready();
    expect(
      startRunBroker(ports(relay.end, { token: () => undefined }).made),
    ).rejects.toThrow("no credential");
    expect(
      startRunBroker(
        ports(relay.end, {
          access: { ...access, origin: `${access.origin}/v1` },
        }).made,
      ),
    ).rejects.toThrow("origin");
  });

  test("ending it cuts every call and leaves no timer", async () => {
    const world = await started();
    const begun = Promise.withResolvers<void>();
    world.state.respond = async () => {
      begun.resolve();
      return new Promise<Response>(() => {});
    };
    void world.call();
    await begun.promise;
    world.broker.end();
    await world.broker.ended;
    expect(world.sent[0]![1].signal.aborted).toBe(true);
    expect(world.scheduler.delays()).toEqual([]);
    expect(world.relay.stopped()).toBe(true);
  });
});

describe("with the image's own relay", () => {
  const real = async () => {
    const provider = fakeProvider(access.origin);
    const { made } = ports(realRelay(), { send: provider.send });
    const broker = await startRunBroker(made);
    ends.push(provider.stop, broker.end);
    const ask = (init: RequestInit = {}, target = CALL) =>
      fetch(broker.address + target, {
        method: "POST",
        headers: { authorization: `Bearer ${PLACEHOLDER}` },
        body: JSON.stringify({ model: "claude-m", stream: true }),
        ...init,
      });
    return { provider, broker, ask, relay: made.relay };
  };

  test("an answer streams: its first words arrive before the rest exist", async () => {
    const { provider, ask } = await real();
    const read = Promise.withResolvers<void>();
    provider.state.hold = () => read.promise;
    const response = await ask();
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const body = response.body!.getReader();
    const first = Buffer.from((await body.read()).value!).toString();
    expect(first).toContain("message_start");
    expect(first).not.toContain(provider.state.text);
    read.resolve();
    let rest = "";
    for (let next = await body.read(); !next.done; next = await body.read())
      rest += Buffer.from(next.value).toString();
    expect(rest).toContain(provider.state.text);
    expect(rest).toContain("message_stop");
    expect(provider.seen[0]!.headers.get("authorization")).toBe(
      `Bearer ${TOKEN}`,
    );
  });

  test("a large body arrives whole, several calls go on at once, and refusals reach the program", async () => {
    const { provider, ask } = await real();
    const body = JSON.stringify({
      model: "claude-m",
      text: "é".repeat(700_000),
    });
    const answers = await Promise.all([ask({ body }), ask({ body }), ask()]);
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200]);
    for (const answer of answers) await answer.text();
    expect(provider.seen.filter((each) => each.body === body)).toHaveLength(2);
    expect((await ask({}, "/v1/files")).status).toBe(403);
    expect((await ask({ headers: {} })).status).toBe(401);
    expect(provider.seen).toHaveLength(3);
  });

  test("its end closes the relay, and the placeholder opens nothing any more", async () => {
    const { broker, ask, relay } = await real();
    broker.end();
    await relay.gone;
    expect(ask()).rejects.toThrow();
  });
});

describe("the run's allowance (R2-A1)", () => {
  const asking = (model: string, most?: number) =>
    JSON.stringify({
      model,
      ...(most === undefined ? {} : { max_tokens: most }),
    });

  test("only the adapter's models, and only a call World can read, go on", async () => {
    const world = await started();
    expect((await world.call({ body: asking("other-model", 10) })).status).toBe(
      403,
    );
    for (const body of ["not json", "{}", asking("claude-m", -1), "[1]"])
      expect((await world.call({ body })).status).toBe(400);
    expect(
      (
        await world.call({
          body: asking("claude-m"),
          target: "/v1/messages/count_tokens",
        })
      ).status,
    ).toBe(200);
    expect(world.sent).toHaveLength(1);
  });

  test("the output its calls ask for stops at the run's allowance", async () => {
    const world = await started();
    const half = BROKER_LIMITS.outputTokens / 2;
    expect((await world.call({ body: asking("claude-m", half) })).status).toBe(
      200,
    );
    expect((await world.call({ body: asking("claude-m", half) })).status).toBe(
      200,
    );
    const over = await world.call({ body: asking("claude-m", 1) });
    expect(over.status).toBe(403);
    expect(over.body).toContain("allowance");
    // A count asks for no output and still goes.
    expect((await world.call({ body: asking("claude-m") })).status).toBe(200);
    expect(world.sent).toHaveLength(3);
  });

  test("calls in one minute are bounded, and a minute later they go again", async () => {
    const world = await started();
    for (let made = 0; made < BROKER_LIMITS.callsPerMinute; made += 1)
      expect((await world.call()).status).toBe(200);
    const fast = await world.call();
    expect(fast.status).toBe(429);
    expect(world.sent).toHaveLength(BROKER_LIMITS.callsPerMinute);
    await world.scheduler.fire(60_000);
    expect((await world.call()).status).toBe(200);
  });

  test("however long the run goes on, its access ends at its time limit", async () => {
    const world = await started();
    expect(world.scheduler.delays()).toContain(BROKER_LIMITS.runtimeMs);
    await world.scheduler.fire(BROKER_LIMITS.runtimeMs);
    await world.broker.ended;
    expect(world.relay.stopped()).toBe(true);
    expect(world.scheduler.delays()).toEqual([]);
  });
});

describe("the run itself (D16)", () => {
  test("the run starts once through the relay, and its exit is heard", async () => {
    const world = await started();
    expect(world.broker.view).toBe("/tmp/pair-box-view-AbC123/view.sock");
    await world.broker.start({
      argv: ["/usr/local/bin/claude", "-p"],
      env: { A: "1" },
      cwd: "/workspace/repo",
      stdin: "Say hello",
    });
    const own = world.relay.answers.filter(({ id }) => id === 0);
    expect(own.map(({ kind }) => kind)).toEqual([
      KIND.start,
      KIND.body,
      KIND.end,
    ]);
    expect(JSON.parse(own[0]!.payload.toString())).toEqual({
      argv: ["/usr/local/bin/claude", "-p"],
      env: { A: "1" },
      cwd: "/workspace/repo",
    });
    expect(own[1]!.payload.toString()).toBe("Say hello");
    expect(
      world.broker.start({ argv: ["x"], env: {}, stdin: "" }),
    ).rejects.toThrow();
    const status = Buffer.alloc(4);
    status.writeInt32BE(3);
    world.relay.say(KIND.exit, 0, status);
    expect(await world.broker.exited).toBe(3);
    // Anything else about the run from the container ends its access.
    world.relay.say(KIND.start, 0, "{}");
    await world.broker.ended;
  });

  test("a relay whose view isn't the image's own starts nothing", async () => {
    for (const said of [
      { port: 8080, view: "/workspace/view.sock" },
      { port: 0, view: "/tmp/pair-box-view-AbC123/view.sock" },
      { port: 8080 },
    ]) {
      const relay = handRelay();
      const { made } = ports(relay.end);
      relay.say(KIND.ready, 0, JSON.stringify(said));
      expect(startRunBroker(made)).rejects.toThrow();
      await relay.end.gone;
    }
  });
});
