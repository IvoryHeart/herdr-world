/**
 * One run's access to its model (openspec share-world, D5). World, on the
 * computer of the person who started the run, makes the model calls itself:
 * the relay in the container hands each request over as frames, this module
 * checks it, puts the person's own credential where the run's placeholder
 * was, sends it to the one address the harness's adapter names and hands the
 * answer back as it comes. The credential is read from the Vault for each
 * call and never goes the other way.
 *
 * Everything from the container is untrusted: what it may ask, how much it
 * may send, how many calls it makes at once and in all, and how long nothing
 * may happen are bounded here. The broker ends with its run, and with it the
 * placeholder is worth nothing.
 */
import { PAIR_BOX } from "../../containers/share-container";
import type { Scheduler } from "../../service/clock";
import type { ModelAccess, SharedRunToken } from "../harness/types";
import type { ByteEnd } from "../login/stream";
import {
  type BrokerFrame,
  brokerFrameReader,
  encodeFrame,
  type FrameKind,
  KIND,
  MAX_PAYLOAD,
} from "./frames";
import {
  carriesPlaceholder,
  incomingHeaders,
  isAllowedModel,
  isListedCall,
  outgoingHeaders,
  parseAskedCall,
} from "./policy";
import { redactor } from "./redact";

/** @internal exported for its tests */
export const BROKER_LIMITS = {
  /** The relay must be listening by then; it may take a login first. */
  readyMs: 30_000,
  /** One request's body, and every unfinished one's together. */
  bodyBytes: 32 * 1024 * 1024,
  heldBytes: 64 * 1024 * 1024,
  /** Requests going on at once. */
  atOnce: 8,
  /** Requests in the whole run that carried its placeholder. */
  perRun: 2_000,
  /** Nothing more of a request's body for this long. */
  bodyIdleMs: 60_000,
  /** Nothing from the model for this long: a long answer sends signs of life. */
  answerIdleMs: 10 * 60_000,
  /**
   * The run's allowance (R2-A1): the output tokens its calls may ask for in
   * all (each call's own maximum counts in full), how many calls it may
   * start in any one minute, and how long it may have access at all.
   */
  outputTokens: 8_000_000,
  callsPerMinute: 60,
  runtimeMs: 8 * 60 * 60_000,
} as const;

/** Sends one request to the model's provider; it must follow no redirect. */
export type SendModelCall = (
  url: string,
  request: {
    method: string;
    headers: Headers;
    body: Uint8Array<ArrayBuffer>;
    signal: AbortSignal;
  },
) => Promise<Response>;

export const sendModelCall: SendModelCall = (url, request) =>
  fetch(url, {
    ...request,
    redirect: "manual",
    // `BROKER_LIMITS.answerIdleMs` is the limit, not Bun's own.
    timeout: false,
  } as RequestInit);

export type BrokerPorts = {
  access: ModelAccess;
  /** This World's own credential now, or undefined once it was taken away. */
  token(): SharedRunToken | undefined;
  /** Whether the run may still use it: the share and its container stand. */
  allowed(): boolean;
  /** The relay's standard input and output. */
  relay: ByteEnd;
  send: SendModelCall;
  scheduler: Scheduler;
  newPlaceholder(): string;
};

/** The run World starts through the relay, once the broker is there (D16). */
type RunStart = {
  argv: readonly string[];
  env: Record<string, string>;
  cwd?: string;
  /** Its standard input: the prompt. */
  stdin: string;
};

type Call = {
  abort: AbortController;
  asked: NonNullable<ReturnType<typeof parseAskedCall>>;
  /** One growing buffer: many tiny frames cost no more than their bytes. */
  body: Buffer<ArrayBuffer>;
  size: number;
  /** Its body is whole and it was sent on. */
  sent: boolean;
  /** Its answer began, so it can only be cut now. */
  began: boolean;
  quiet: { cancel(): void };
};

export type RunBroker = {
  /** Where the harness finds the relay, and what stands for the credential. */
  address: string;
  placeholder: string;
  kind: SharedRunToken["kind"];
  /** The relay's read-only view of the run, which its terminal shows. */
  view: string;
  /** Starts the run under the relay's account; once. */
  start(run: RunStart): Promise<void>;
  /** The run's exit status, once the relay says it ended. */
  exited: Promise<number>;
  /** Ends the run's access at once; more than once is fine. */
  end(): void;
  /** Resolves once it ended, whoever ended it. */
  ended: Promise<void>;
};

/** What the relay says once it listens: its port and its view's socket. */
function readyOf(payload: Buffer): { port: number; view: string } | null {
  try {
    const { port, view } = JSON.parse(payload.toString()) ?? {};
    return Number.isInteger(port) &&
      port > 0 &&
      port < 65_536 &&
      typeof view === "string" &&
      PAIR_BOX.runViewPath.test(view)
      ? { port, view }
      : null;
  } catch {
    return null;
  }
}

const refusalBody = (message: string) =>
  JSON.stringify({ type: "error", error: { type: "world_refused", message } });

/**
 * Starts the broker and resolves once the relay listens. Rejects when it
 * doesn't; nothing of it is left then.
 */
export async function startRunBroker(ports: BrokerPorts): Promise<RunBroker> {
  const { access, relay, scheduler } = ports;
  if (new URL(access.origin).origin !== access.origin)
    throw new Error("a model's address must be an origin");
  const kind = ports.token()?.kind;
  if (!kind) throw new Error("there is no credential for this run");
  const placeholder = ports.newPlaceholder();
  const calls = new Map<number, Call>();
  const over = Promise.withResolvers<void>();
  const ready = Promise.withResolvers<{ port: number; view: string }>();
  const exit = Promise.withResolvers<number>();
  let ended = false;
  let made = 0;
  let held = 0;
  let listening = false;
  let started = false;
  /** Output tokens the run's calls asked for so far. */
  let asked = 0;
  /** Calls begun in the last minute: each counts until a minute after it. */
  let recent = 0;
  const minute = new Set<{ cancel(): void }>();
  let lifetime: { cancel(): void } | null = null;
  /** Frames leave in order, each once the one before it was taken. */
  let writing: Promise<void> = Promise.resolve();

  const end = () => {
    if (ended) return;
    ended = true;
    starting.cancel();
    lifetime?.cancel();
    for (const each of minute) each.cancel();
    for (const id of [...calls.keys()]) forget(id)?.abort.abort();
    relay.stop();
    ready.reject(new Error("the container's model relay didn't start"));
    exit.resolve(-1);
    over.resolve();
  };
  const starting = scheduler.schedule(end, BROKER_LIMITS.readyMs);

  const write = (frame: FrameKind, id: number, payload?: Uint8Array) =>
    (writing = writing
      .then(() =>
        ended ? undefined : relay.write(encodeFrame(frame, id, payload)),
      )
      .catch(end));
  async function body(id: number, bytes: Uint8Array) {
    for (let at = 0; at < bytes.length; at += MAX_PAYLOAD)
      await write(KIND.body, id, bytes.subarray(at, at + MAX_PAYLOAD));
  }
  const head = (id: number, status: number, headers: [string, string][]) =>
    write(KIND.head, id, Buffer.from(JSON.stringify({ status, headers })));
  async function refuse(id: number, status: number, message: string) {
    await head(id, status, [["content-type", "application/json"]]);
    await body(id, Buffer.from(refusalBody(message)));
    await write(KIND.end, id);
  }

  /** Takes a call out of the books. */
  function forget(id: number): Call | undefined {
    const call = calls.get(id);
    if (!call) return undefined;
    calls.delete(id);
    call.quiet.cancel();
    held -= call.size;
    return call;
  }
  const drop = (id: number, status: number, message: string) => {
    const call = forget(id);
    call?.abort.abort();
    return call?.began ? write(KIND.abort, id) : refuse(id, status, message);
  };
  const watch = (id: number, call: Call, delayMs: number) => {
    call.quiet.cancel();
    call.quiet = scheduler.schedule(() => {
      if (calls.get(id) === call)
        void drop(id, 504, "Nothing happened for too long.");
    }, delayMs);
  };

  function open(id: number, payload: Buffer): Promise<void> | void {
    if (calls.has(id)) return end();
    const asked = parseAskedCall(payload);
    if (!asked) return end();
    if (!carriesPlaceholder(access, kind!, placeholder, asked))
      return refuse(id, 401, "This isn't the run World started.");
    if (!isListedCall(access, asked))
      return refuse(id, 403, "World passes on only a run's model calls.");
    if (made >= BROKER_LIMITS.perRun)
      return refuse(id, 403, "This run made as many model calls as it may.");
    if (calls.size >= BROKER_LIMITS.atOnce)
      return refuse(id, 429, "This run has too many model calls going.");
    if (recent >= BROKER_LIMITS.callsPerMinute)
      return refuse(id, 429, "This run made too many model calls this minute.");
    recent += 1;
    const counted = scheduler.schedule(() => {
      recent -= 1;
      minute.delete(counted);
    }, 60_000);
    minute.add(counted);
    made += 1;
    const call: Call = {
      abort: new AbortController(),
      asked,
      body: Buffer.alloc(0),
      size: 0,
      sent: false,
      began: false,
      quiet: { cancel() {} },
    };
    calls.set(id, call);
    watch(id, call, BROKER_LIMITS.bodyIdleMs);
  }

  function more(id: number, payload: Buffer): Promise<void> | void {
    const call = calls.get(id);
    // The rest of a request World already refused.
    if (!call || call.sent) return;
    if (
      call.size + payload.length > BROKER_LIMITS.bodyBytes ||
      held + payload.length > BROKER_LIMITS.heldBytes
    )
      return drop(id, 413, "That model call is too large.");
    const size = call.size + payload.length;
    if (size > call.body.length) {
      const grown = Buffer.alloc(
        Math.min(BROKER_LIMITS.bodyBytes, Math.max(size, 2 * call.body.length)),
      );
      call.body.copy(grown, 0, 0, call.size);
      call.body = grown;
    }
    payload.copy(call.body, call.size);
    call.size = size;
    held += payload.length;
    watch(id, call, BROKER_LIMITS.bodyIdleMs);
  }

  async function forward(id: number, call: Call): Promise<void> {
    const token = ports.allowed() ? ports.token() : undefined;
    if (!token || token.kind !== kind)
      return drop(id, 403, "This run's access to its model has ended.");
    const response = await ports.send(access.origin + call.asked.target, {
      method: call.asked.method,
      headers: outgoingHeaders(access, token, call.asked),
      body: call.body.subarray(0, call.size),
      signal: call.abort.signal,
    });
    const going = () => calls.get(id) === call;
    if (going()) held -= call.size;
    call.body = Buffer.alloc(0);
    call.size = 0;
    if (!going()) return void response.body?.cancel().catch(() => {});
    if (response.status >= 300 && response.status < 400) {
      void response.body?.cancel().catch(() => {});
      return drop(id, 502, "The model's provider sent the call elsewhere.");
    }
    call.began = true;
    await head(
      id,
      response.status,
      incomingHeaders(access, token, response.headers),
    );
    const clean = redactor(token.value);
    for await (const bytes of response.body ?? []) {
      if (!going()) return;
      watch(id, call, BROKER_LIMITS.answerIdleMs);
      await body(id, clean.push(bytes));
    }
    if (!going()) return;
    await body(id, clean.end());
    forget(id);
    await write(KIND.end, id);
  }

  function whole(id: number): Promise<void> | void {
    const call = calls.get(id);
    if (!call || call.sent) return;
    call.sent = true;
    // What the call asks of the model counts before it goes anywhere.
    const metered = access.meter.read(call.body.subarray(0, call.size));
    if (!metered) return drop(id, 400, "World couldn't read that model call.");
    if (!isAllowedModel(access, metered.model))
      return drop(id, 403, "World passes on only the models a run may use.");
    if (asked + metered.outputTokens > BROKER_LIMITS.outputTokens)
      return drop(id, 403, "This run used up its allowance of model output.");
    asked += metered.outputTokens;
    watch(id, call, BROKER_LIMITS.answerIdleMs);
    // Its own errors may name what was sent, so none of their words is kept.
    void forward(id, call).catch(() => {
      if (calls.get(id) !== call) return;
      void drop(id, 502, "World couldn't reach the model's provider.");
    });
  }

  function take({ kind: frame, id, payload }: BrokerFrame) {
    if (!listening) {
      const said = frame === KIND.ready ? readyOf(payload) : null;
      if (!said) return end();
      listening = true;
      starting.cancel();
      return ready.resolve(said);
    }
    if (id === 0)
      return frame === KIND.exit && payload.length === 4
        ? exit.resolve(payload.readInt32BE(0))
        : end();
    if (frame === KIND.head) return open(id, payload);
    if (frame === KIND.body) return more(id, payload);
    if (frame === KIND.end) return whole(id);
    if (frame === KIND.abort) return void forget(id)?.abort.abort();
    return end();
  }

  async function listen() {
    const frames = brokerFrameReader();
    for (;;) {
      const bytes = await relay.read();
      if (bytes === null || ended) return;
      // A refusal is taken before more is read, so a relay that asks and
      // never reads fills nothing here.
      for (const frame of frames(bytes)) await take(frame);
    }
  }
  void listen().then(end, end);

  const { port, view } = await ready.promise;
  // However long the run goes on, its access ends by then.
  lifetime = scheduler.schedule(end, BROKER_LIMITS.runtimeMs);
  return {
    address: `http://127.0.0.1:${port}`,
    placeholder,
    kind,
    view,
    async start(run) {
      if (started || ended) throw new Error("the run was started already");
      started = true;
      const description = Buffer.from(
        JSON.stringify({
          argv: run.argv,
          env: run.env,
          ...(run.cwd ? { cwd: run.cwd } : {}),
        }),
      );
      await write(KIND.start, 0, description);
      await body(0, Buffer.from(run.stdin));
      await write(KIND.end, 0);
      if (ended) throw new Error("the run's access ended");
    },
    exited: exit.promise,
    end,
    ended: over.promise,
  };
}
