/**
 * Admits one call from another person's World (openspec share-world, D14).
 * Each call is one stream of a direct connection, whose QUIC handshake
 * verified the caller's endpoint id: that id is who they are, never a header
 * or an address. In order, each step before the next: the path, the rate
 * and admission limits for that World, its identity against the share's
 * pinned World (or, to join, the share's open invitation), and the stored
 * grant; then the body; and the grant again wherever a change is about to
 * be made, so a revoke in between wins.
 *
 * A login to the container (`share.login`) passes the same steps and then
 * carries bytes instead of one answer; it has no body.
 *
 * Every refusal reads the same to the caller. Only the World a share is
 * pinned to (or that waits to be allowed in) is told that it was revoked or
 * refused, or gets a code from `reasons.ts` for why a call went nowhere.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import {
  parseShareNetwork,
  type ShareNetwork,
} from "../../../../shared/containerShare";
import { asRecord } from "../../containers/engine-call";
import {
  isLiveGrant,
  type ShareRecord,
  type SharesPort,
} from "../../storage/share-store";
import { admitVerb, checkVerbResult, VerbRefusal } from "../../verbs/admission";
import { peerVerbs } from "../../verbs/peer";
import type { Actor } from "../../verbs/types";
import type { ReadyLogin, ShareLogins } from "../login/logins";
import type { DirectStream } from "../net/direct-net";
import { createAdmissionLimits } from "./admission-limits";
import {
  type AnsweredCall,
  INVITE_LIFETIME_MS,
  LOGIN_CALL,
  PEER_LIMITS,
  type PeerCall,
  parsePeerPath,
} from "./protocol";
import { type PeerReason } from "./reasons";
import type { PeerSessions } from "./sessions";
import { type PeerAnswer, readFrame, writeFrame } from "./wire";

/** Why an admitted call is refused; only the World that was verified reads it. */
export class PeerRefusal extends Error {
  constructor(readonly reason: PeerReason) {
    super(reason);
    this.name = "PeerRefusal";
  }
}
/** The grant ended while a call was being answered. */
class GrantEnded extends Error {}
/** Refused with the one answer everyone gets, such as a wrong invitation. */
export class NotAdmitted extends Error {}

/** Who is calling: the verified endpoint id of their World. */
export type PeerCaller = { endpoint: string };

/** An admitted call, as the code that answers it sees it. */
export type AdmittedCall = {
  caller: PeerCaller;
  /** The share as stored now; throws once its grant no longer allows this call. */
  current(): ShareRecord;
};

/** What the person who joins says of themselves; not yet checked further. */
export type JoinParams = {
  secret: string;
  member: unknown;
  loginKey: string | null;
  network: ShareNetwork | null;
};

/** What an allowed World says of itself again: its name and login key. */
export type AcceptParams = { member: unknown; loginKey: string | null };

/** Starts a login on the call's own stream, once its reply was sent. */
export type PeerUpgrade = (login: ReadyLogin) => Promise<boolean>;

/** What answers each call, given a body already checked against its verb. */
export type PeerOperations = {
  "share.join": (call: AdmittedCall, params: JoinParams) => Promise<unknown>;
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
  /** This World's own endpoint id: World never admits itself. */
  self(): string | null;
  shares: Pick<SharesPort, "get">;
  sessions: PeerSessions;
  operations: PeerOperations;
  logins: Pick<ShareLogins, "prepare">;
  log(message: string): void;
};

/** Whose act each call is; the registry's policy then decides. */
const CALL_ACTORS: Record<PeerCall, Extract<Actor, `remote_${string}`>> = {
  "share.join": "remote_person",
  "share.accept": "remote_person",
  "share.state": "remote_world",
  "share.leave": "remote_person",
  "share.login": "remote_world",
  "asks.list": "remote_world",
  "asks.answer": "remote_person",
  "asks.dismiss": "remote_person",
};

const answer = (body: Record<string, unknown>, status: number): PeerAnswer => ({
  status,
  body,
});
const refused = () => answer({ ok: false, error: "refused" }, 403);
const revoked = () =>
  answer({ ok: false, error: "This share was revoked.", revoked: true }, 410);
/** To the verified World only, never to anyone refused before that. */
const because = (reason: PeerReason, status: number) =>
  answer({ ok: false, error: "refused", reason }, status);
const tooMany = () => answer({ ok: false, error: "too many calls" }, 429);

/** The SHA-256 of an invitation's secret, as the sharer's World keeps it. */
export const inviteDigest = (secret: string): string =>
  createHash("sha256").update(secret).digest("hex");

/** Whether a secret is the one an unused, unexpired invitation was made with. */
export function opensInvitation(
  share: ShareRecord,
  secret: string,
  now: number,
): boolean {
  const { invite } = share.grant;
  if (!invite || invite.expiresAt <= now) return false;
  const said = Buffer.from(inviteDigest(secret), "hex");
  return timingSafeEqual(said, Buffer.from(invite.hash, "hex"));
}

/** Whether this World waits to be allowed in, and may still. */
export const waitsToJoin = (
  share: ShareRecord,
  endpoint: string,
  now: number,
): boolean => {
  const { pending } = share.grant;
  return (
    pending?.endpoint === endpoint &&
    !pending.refused &&
    pending.askedAt + INVITE_LIFETIME_MS > now
  );
};

/** Whether the share, as stored now, lets this World make this call. */
function allows(
  share: ShareRecord | null,
  caller: string,
  call: PeerCall,
  now: number,
): share is ShareRecord {
  if (share?.role !== "owner" || share.state !== "active") return false;
  const offered =
    share.grant.state === "offered" &&
    share.grant.generation === share.generation;
  if (call === "share.join")
    return (
      offered &&
      share.grant.pending === null &&
      share.grant.invite !== null &&
      share.grant.invite.expiresAt > now
    );
  if (isLiveGrant(share) && share.grant.node === caller) return true;
  // A World waiting to be allowed in may ask how it stands, or give up.
  return (
    offered &&
    (call === "share.state" || call === "share.leave") &&
    waitsToJoin(share, caller, now)
  );
}

/** Whether this World is told that the share ended, or that it was not let in. */
const wasRevoked = (share: ShareRecord | null, caller: string, now: number) => {
  if (share?.role !== "owner") return false;
  if (share.state === "revoked" && share.grant.node === caller) return true;
  const { pending } = share.grant;
  return pending?.endpoint === caller && !waitsToJoin(share, caller, now);
};

/** The peer endpoint's one request handler; see the module note. */
export function createPeerHandler(ports: PeerHandlerPorts) {
  const limits = createAdmissionLimits(ports.now);

  async function run(
    params: unknown,
    at: { uid: string; call: PeerCall },
    caller: string,
    signal: AbortSignal,
    upgrade: PeerUpgrade,
  ): Promise<PeerAnswer | undefined> {
    const { uid, call } = at;
    const first = ports.shares.get(uid);
    const current = () => {
      const share = ports.shares.get(uid);
      if (
        signal.aborted ||
        !allows(share, caller, call, ports.now()) ||
        share.generation !== first?.generation
      )
        throw new GrantEnded();
      return share;
    };
    // Its own channel's verbs only: no other verb can even be named here.
    const verb = peerVerbs.find(({ name }) => name === call);
    const granted = current();
    admitVerb(verb, params, {
      actor: CALL_ACTORS[call],
      authorized: () => true,
      capabilities: () => new Set(granted.grant.scopes),
      preconditions: () =>
        allows(ports.shares.get(uid), caller, call, ports.now()),
    });
    const admitted: AdmittedCall = { caller: { endpoint: caller }, current };
    if (call === LOGIN_CALL) {
      const login = await ports.logins.prepare(admitted);
      try {
        current();
        if (await upgrade(login)) return undefined;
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

  /** One request: its answer, or undefined once it became a login. */
  async function respond(
    request: unknown,
    caller: string,
    upgrade: PeerUpgrade = async () => false,
  ): Promise<PeerAnswer | undefined> {
    const said = asRecord(request);
    const at = parsePeerPath(said?.path);
    const params = said?.body ?? {};
    if (!at || (at.call === LOGIN_CALL && said?.body !== undefined))
      return refused();
    const place = limits.enter(caller);
    if (!place) return tooMany();
    let admitted = false;
    try {
      const self = ports.self();
      if (self === null || caller === self) return refused();
      const share = ports.shares.get(at.uid);
      if (wasRevoked(share, caller, ports.now())) return revoked();
      if (!allows(share, caller, at.call, ports.now())) return refused();
      if (!place.admit()) return tooMany();
      admitted = true;
      const session = ports.sessions.open(at.uid);
      try {
        return await untilEnded(
          run(params, at, caller, session.signal, upgrade),
          session.signal,
        );
      } finally {
        session.close();
      }
    } catch (error) {
      // A session is also cut when the scopes change: only a revoke says so.
      if (error instanceof GrantEnded)
        return wasRevoked(ports.shares.get(at.uid), caller, ports.now())
          ? revoked()
          : refused();
      if (error instanceof NotAdmitted) return refused();
      if (error instanceof PeerRefusal) return because(error.reason, 409);
      if (error instanceof VerbRefusal) return because("not_allowed", 403);
      ports.log(`A call from another World failed: ${String(error)}`);
      return admitted ? because("failed", 500) : refused();
    } finally {
      place.leave();
    }
  }

  /** Answers one stream: its request frame, then a reply frame or a login. */
  async function serve(stream: DirectStream, caller: string): Promise<void> {
    let request: unknown;
    try {
      request = await readFrame(stream, PEER_LIMITS.requestBytes);
    } catch {
      stream.abort();
      return;
    }
    try {
      const reply = await respond(request, caller, async (login) => {
        await writeFrame(stream, answer({ ok: true }, 200));
        login.start(stream);
        return true;
      });
      if (!reply) return;
      await writeFrame(stream, reply);
      await stream.finish();
    } catch {
      stream.abort();
    }
  }

  return { respond, serve };
}

export type PeerHandler = ReturnType<typeof createPeerHandler>;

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
  const of = asRecord(params);
  const loginKey = typeof of?.login_key === "string" ? of.login_key : null;
  switch (call) {
    case "share.join":
      return operations[call](admitted, {
        secret: textField(params, "secret"),
        member: of?.member,
        loginKey,
        network: parseShareNetwork(of?.network),
      });
    case "share.accept":
      return operations[call](admitted, { member: of?.member, loginKey });
    case "asks.list": {
      const after = of?.after;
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
