/**
 * Admits one call from another person's World (openspec share-world, D14).
 * In order, each step before the next and all before the body is read: the
 * path, headers only a proxy or browser sends, the rate, who owns the TCP
 * peer address, in a short time, and the stored grant. The grant is read again after the body
 * and wherever a change is about to be made, so a revoke in between wins.
 *
 * A login to the container (`share.login`) passes the same steps and then
 * becomes a stream instead of an answer; it has no body to read.
 *
 * Every refusal reads the same to the caller. Only the person a share was
 * made with, on the computer it is bound to, is told that it was revoked, or
 * gets a code from `reasons.ts` for why a call they may make went nowhere.
 */
import {
  parseShareNetwork,
  type ShareNetwork,
} from "../../../../shared/containerShare";
import { asRecord } from "../../containers/engine-call";
import { readJsonBody } from "../../http/json-body";
import {
  isLiveGrant,
  type ShareRecord,
  type SharesPort,
} from "../../storage/share-store";
import type { Scheduler } from "../../service/ports";
import { admitVerb, checkVerbResult, VerbRefusal } from "../../verbs/admission";
import { peerVerbs } from "../../verbs/peer";
import type { Actor } from "../../verbs/types";
import type {
  IdentityAdapter,
  PeerIdentity,
  Verified,
} from "../identity/identity";
import type { ReadyLogin, ShareLogins } from "../login/logins";
import { createAdmissionLimits } from "./admission-limits";
import {
  type AnsweredCall,
  LOGIN_CALL,
  type PeerCall,
  PEER_LIMITS,
  parsePeerPath,
} from "./protocol";
import { type PeerReason, REASON_HEADER } from "./reasons";
import type { PeerSessions } from "./sessions";

/** Why an admitted call is refused; only the person who was verified reads it. */
export class PeerRefusal extends Error {
  constructor(readonly reason: PeerReason) {
    super(reason);
    this.name = "PeerRefusal";
  }
}
/** The grant ended while a call was being answered. */
class GrantEnded extends Error {}

/** An admitted call, as the code that answers it sees it. */
export type AdmittedCall = {
  person: PeerIdentity;
  /** The share as stored now; throws once its grant no longer allows this call. */
  current(): ShareRecord;
};

/** What the person who accepts says of themselves; not yet checked further. */
export type AcceptParams = {
  member: unknown;
  loginKey: string | null;
  /** The network the person's invitation showed them; null from an older World. */
  network: ShareNetwork | null;
};

/** Turns the request into a stream; false when its connection can't. */
export type PeerUpgrade = (open: ReadyLogin["start"]) => boolean;

/** What answers each call, given a body already checked against its verb. */
export type PeerOperations = {
  "share.accept": (
    call: AdmittedCall,
    params: AcceptParams,
  ) => Promise<unknown>;
  "share.state": (call: AdmittedCall) => Promise<unknown>;
  "share.leave": (call: AdmittedCall) => Promise<unknown>;
  "asks.list": (
    call: AdmittedCall,
    params: { after?: string },
  ) => Promise<unknown>;
  "asks.answer": (
    call: AdmittedCall,
    params: { id: string; terms: number; answer: string },
  ) => Promise<unknown>;
  "asks.dismiss": (
    call: AdmittedCall,
    params: { id: string; terms: number },
  ) => Promise<unknown>;
};

export type PeerHandlerPorts = {
  now(): number;
  scheduler: Scheduler;
  identity: Pick<IdentityAdapter, "whois">;
  /** This computer's own node id: World never admits itself. */
  self(): string | null;
  shares: Pick<SharesPort, "get">;
  sessions: PeerSessions;
  operations: PeerOperations;
  logins: Pick<ShareLogins, "prepare">;
  log(message: string): void;
};

/** Whose act each call is; the registry's policy then decides. */
const CALL_ACTORS: Record<PeerCall, Extract<Actor, `remote_${string}`>> = {
  "share.accept": "remote_person",
  "share.state": "remote_world",
  "share.leave": "remote_person",
  "share.login": "remote_world",
  "asks.list": "remote_world",
  "asks.answer": "remote_person",
  "asks.dismiss": "remote_person",
};

/** Sent by a proxy, Tailscale Serve or Funnel, or a browser; never by a World. */
const FOREIGN_HEADERS = [
  "origin",
  "referer",
  "cookie",
  "forwarded",
  "via",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-real-ip",
  "tailscale-funnel-request",
  "tailscale-user-login",
  "sec-fetch-mode",
  "sec-fetch-site",
] as const;

const answer = (body: unknown, status: number) =>
  Response.json(body, {
    status,
    headers: { "cache-control": "no-store", connection: "close" },
  });
const refused = () => answer({ ok: false, error: "refused" }, 403);
const revoked = () =>
  answer({ ok: false, error: "This share was revoked.", revoked: true }, 410);
/** To the verified person only, never to anyone refused before that. */
const because = (reason: PeerReason, status: number) => {
  const reply = answer({ ok: false, error: "refused", reason }, status);
  reply.headers.set(REASON_HEADER, reason);
  return reply;
};
const tooMany = () => answer({ ok: false, error: "too many calls" }, 429);

/** Whether the share, as stored now, lets this person make this call. */
function allows(
  share: ShareRecord | null,
  person: PeerIdentity,
  call: PeerCall,
): share is ShareRecord {
  if (share?.role !== "owner" || share.grant.person !== person.login)
    return false;
  if (call !== "share.accept")
    return isLiveGrant(share) && share.grant.node === person.node;
  // Accepting again from the same computer answers the same, so a reply that
  // was lost can be asked for again; another computer never takes it over.
  return (
    share.state === "active" &&
    share.grant.generation === share.generation &&
    (share.grant.node === null || share.grant.node === person.node)
  );
}

const wasRevoked = (share: ShareRecord | null, person: PeerIdentity) =>
  share?.role === "owner" &&
  share.state === "revoked" &&
  share.grant.person === person.login &&
  share.grant.node === person.node;

/** The peer endpoint's one request handler; see the module note. */
export function createPeerHandler(ports: PeerHandlerPorts) {
  const limits = createAdmissionLimits(ports.now);

  async function run(
    request: Request,
    at: { uid: string; call: PeerCall },
    person: PeerIdentity,
    signal: AbortSignal,
    upgrade: PeerUpgrade,
  ): Promise<Response | undefined> {
    const { uid, call } = at;
    const first = ports.shares.get(uid);
    const current = () => {
      const share = ports.shares.get(uid);
      if (
        signal.aborted ||
        !allows(share, person, call) ||
        share.generation !== first?.generation
      )
        throw new GrantEnded();
      return share;
    };
    let params: unknown = {};
    if (call !== LOGIN_CALL)
      try {
        params = await readJsonBody(request, PEER_LIMITS.requestBytes);
      } catch {
        return answer({ ok: false, error: "That call isn't valid." }, 400);
      }
    // Its own channel's verbs only: no other verb can even be named here.
    const verb = peerVerbs.find(({ name }) => name === call);
    const granted = current();
    admitVerb(verb, params, {
      actor: CALL_ACTORS[call],
      authorized: () => true,
      capabilities: () => new Set(granted.grant.scopes),
      preconditions: () => allows(ports.shares.get(uid), person, call),
    });
    const admitted: AdmittedCall = { person, current };
    if (call === LOGIN_CALL) {
      const login = await ports.logins.prepare(admitted);
      try {
        current();
        if (upgrade(login.start)) return undefined;
      } catch (error) {
        login.cancel();
        throw error;
      }
      login.cancel();
      return answer({ ok: false, error: "That call isn't valid." }, 400);
    }
    const result = await dispatch(ports.operations, call, admitted, params);
    checkVerbResult(verb, result);
    return answer({ ok: true, result }, 200);
  }

  /** Who owns the address, or a refusal once the time for asking is up. */
  const identify = (address: string) =>
    new Promise<Verified<PeerIdentity>>((resolve, reject) => {
      const timer = ports.scheduler.schedule(
        () => resolve({ ok: false, why: "it wasn't identified in time." }),
        PEER_LIMITS.identifyMs,
      );
      ports.identity
        .whois(address, PEER_LIMITS.identifyMs)
        .then(resolve, reject)
        .finally(() => timer.cancel());
    });

  return async (
    request: Request,
    peerAddress: string | null | undefined,
    /** Absent where the connection can't become a stream. */
    upgrade: PeerUpgrade = () => false,
  ): Promise<Response | undefined> => {
    const at = parsePeerPath(new URL(request.url).pathname);
    if (
      !at ||
      (at.call === LOGIN_CALL
        ? request.method !== "GET" ||
          request.headers.get("upgrade")?.toLowerCase() !== "websocket"
        : request.method !== "POST") ||
      FOREIGN_HEADERS.some((name) => request.headers.has(name)) ||
      !peerAddress
    )
      return refused();
    // An IPv4 peer on a dual-stack socket is written as a mapped address.
    const address = peerAddress.replace(/^::ffff:(?=\d+\.)/i, "");
    const place = limits.enter(address);
    if (!place) return tooMany();
    let person: PeerIdentity | null = null;
    let admitted = false;
    try {
      const owner = await identify(address);
      if (!owner.ok) {
        ports.log(`A call from another World was refused: ${owner.why}`);
        return refused();
      }
      person = owner.value;
      const self = ports.self();
      if (self === null || person.node === self) return refused();
      const share = ports.shares.get(at.uid);
      if (wasRevoked(share, person)) return revoked();
      if (!allows(share, person, at.call)) return refused();
      if (!place.admit()) return tooMany();
      admitted = true;
      const session = ports.sessions.open(at.uid);
      try {
        return await untilEnded(
          run(request, at, person, session.signal, upgrade),
          session.signal,
        );
      } finally {
        session.close();
      }
    } catch (error) {
      // A session is also cut when the scopes change: only a revoke says so.
      if (error instanceof GrantEnded)
        return person && wasRevoked(ports.shares.get(at.uid), person)
          ? revoked()
          : refused();
      if (error instanceof PeerRefusal) return because(error.reason, 409);
      if (error instanceof VerbRefusal) return because("not_allowed", 403);
      ports.log(`A call from another World failed: ${String(error)}`);
      return admitted ? because("failed", 500) : refused();
    } finally {
      place.leave();
    }
  };
}

/** The work's outcome, or its end as soon as the session is cut. */
function untilEnded<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const end = () => reject(new GrantEnded());
    if (signal.aborted) end();
    signal.addEventListener("abort", end, { once: true });
    work
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", end));
  });
}

const termsField = (params: unknown): number => {
  const value: unknown =
    params && typeof params === "object" ? Reflect.get(params, "terms") : null;
  if (typeof value !== "number" || !Number.isSafeInteger(value))
    throw new VerbRefusal("missing terms");
  return value;
};

const textField = (params: unknown, name: string): string => {
  const value: unknown =
    params && typeof params === "object" ? Reflect.get(params, name) : null;
  if (typeof value !== "string") throw new VerbRefusal(`missing ${name}`);
  return value;
};

function dispatch(
  operations: PeerOperations,
  call: AnsweredCall,
  admitted: AdmittedCall,
  params: unknown,
): Promise<unknown> {
  switch (call) {
    case "share.accept": {
      const of = asRecord(params);
      return operations[call](admitted, {
        member: of?.member,
        loginKey: typeof of?.login_key === "string" ? of.login_key : null,
        network: parseShareNetwork(of?.network),
      });
    }
    case "asks.list": {
      const after = asRecord(params)?.after;
      return operations[call](
        admitted,
        typeof after === "string" ? { after } : {},
      );
    }
    case "asks.answer":
      return operations[call](admitted, {
        id: textField(params, "id"),
        terms: termsField(params),
        answer: textField(params, "answer"),
      });
    case "asks.dismiss":
      return operations[call](admitted, {
        id: textField(params, "id"),
        terms: termsField(params),
      });
    default:
      return operations[call](admitted);
  }
}
