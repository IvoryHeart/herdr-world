/**
 * The sharer's side of the way into a shared container (openspec
 * share-world, D14, task 3.1). An admitted call becomes one `sshd -i` login
 * in this World's own container, carried as bytes (`stream.ts`): the command
 * comes from this World's stored share alone, nothing in the call reaches
 * it, and OpenSSH inside still asks for the person's own key.
 *
 * Every login belongs to its share. Revoking it, lowering its scopes, a new
 * login key, the listener closing or World stopping ends them all at once
 * and kills their processes; a container that stops ends its own.
 */

import { shareLoginArgv } from "../../containers/share-container";
import {
  addShareLogin,
  type KeyRun,
  removeShareLogin,
} from "../../containers/share-keys";
import type { Scheduler } from "../../service/ports";
import type { ShareRecord } from "../../storage/share-store";
import { type AdmittedCall, PeerRefusal } from "../peer/handler";
import { createPeerSessions } from "../peer/sessions";
import type { StartLogin } from "./process";
import { carryLogin, type PeerStream, type PeerWire } from "./stream";

/**
 * @internal
 * Logins open at once in one share: the core's connection, and the short
 * scripts World runs beside it.
 */
export const LOGINS_PER_SHARE = 8;

/** A login that may start once the connection is there. */
export type ReadyLogin = {
  start(wire: PeerWire): PeerStream;
  /** It won't start after all. */
  cancel(): void;
};

/** The share's revision and login key a login was admitted under. */
type Admitted = { revision: number; key: string };

/** Nothing listens to a login that didn't start. */
const NO_STREAM: PeerStream = { received() {}, closed() {} };

export function createShareLogins(ports: {
  start: StartLogin;
  run: KeyRun;
  scheduler: Scheduler;
  now(): number;
  /**
   * Whether World still owes the share's container a stop (containment):
   * nobody logs in until it is done.
   */
  held(share: ShareRecord): boolean;
  log(message: string): void;
  /**
   * The engine's id of the share's container World's host names, if it knows
   * it: a login opens that container and never one made since (R2-C2).
   */
  instance?(share: ShareRecord): string | undefined;
}) {
  const sessions = createPeerSessions();
  const open = new Map<string, number>();
  /**
   * Logins admitted and waiting for their connection (the HTTP upgrade
   * becoming a WebSocket), by share: ending a share's logins ends these too.
   */
  const waiting = new Map<string, Set<() => void>>();
  const unwait = (uid: string, cancel: () => void) => {
    const each = waiting.get(uid);
    each?.delete(cancel);
    if (each?.size === 0) waiting.delete(uid);
  };
  const endWaiting = (uid?: string) => {
    for (const [each, cancels] of [...waiting])
      if (uid === undefined || each === uid)
        for (const cancel of [...cancels]) cancel();
  };
  const ending = new Set<Promise<void>>();

  /** Takes one of the share's places; returns how to give it back, once. */
  const takePlace = (uid: string) => {
    const held = open.get(uid) ?? 0;
    if (held >= LOGINS_PER_SHARE) throw new PeerRefusal("too_many_logins");
    open.set(uid, held + 1);
    let given = false;
    return () => {
      if (given) return;
      given = true;
      const left = (open.get(uid) ?? 1) - 1;
      if (left > 0) open.set(uid, left);
      else open.delete(uid);
    };
  };

  /**
   * Whether the share as stored now still lets in the login it admitted:
   * the same revision (so the same join, key and grant), and nothing owed.
   */
  const stillAdmits = (share: ShareRecord, admitted: Admitted) =>
    share.revision === admitted.revision &&
    share.grant.loginKey === admitted.key &&
    share.grant.scopes.includes("join") &&
    !ports.held(share);

  function start(
    call: AdmittedCall,
    admitted: Admitted,
    wire: PeerWire,
    release: () => void,
  ): PeerStream {
    try {
      // Read once more, right before the engine is asked: the grant may have
      // changed or ended since the call was admitted.
      const share = call.current();
      if (!stillAdmits(share, admitted))
        throw new Error("its grant changed before it started");
      const { uid, engine, shareId } = share;
      const end = ports.start(
        shareLoginArgv(engine, shareId, ports.instance?.(share)),
      );
      const session = sessions.open(uid);
      const { scheduler, now } = ports;
      const stream = carryLogin({ wire, end, scheduler, now });
      session.signal.addEventListener("abort", stream.stop, { once: true });
      const ended = stream.ended.finally(() => {
        session.close();
        release();
        ending.delete(ended);
      });
      ending.add(ended);
      return stream;
    } catch (error) {
      ports.log(`A login to a shared container didn't start: ${String(error)}`);
      release();
      wire.end(true);
      return NO_STREAM;
    }
  }

  return {
    /** Lets the person's key in, if it isn't yet, for a login about to start. */
    async prepare(call: AdmittedCall): Promise<ReadyLogin> {
      const share = call.current();
      const { loginKey } = share.grant;
      if (!loginKey) throw new PeerRefusal("no_login_key");
      if (ports.held(share)) throw new PeerRefusal("not_running");
      const release = takePlace(share.uid);
      let added = false;
      try {
        // Every time: a container that restarted has forgotten it.
        added = await addShareLogin(ports.run, share, share.uid, loginKey);
        if (!added) throw new PeerRefusal("not_running");
        if (call.current().grant.loginKey !== loginKey)
          throw new PeerRefusal("key_changed");
      } catch (error) {
        release();
        // The grant or its key ended meanwhile, so the key goes out again.
        if (added) await removeShareLogin(ports.run, share, share.uid);
        throw error;
      }
      const admitted = { revision: share.revision, key: loginKey };
      let over = false;
      const cancel = () => {
        over = true;
        unwait(share.uid, cancel);
        release();
      };
      let set = waiting.get(share.uid);
      if (!set) waiting.set(share.uid, (set = new Set()));
      set.add(cancel);
      return {
        start(wire) {
          // Ended while its connection was being made: nothing starts.
          if (over) {
            wire.end(true);
            return NO_STREAM;
          }
          unwait(share.uid, cancel);
          return start(call, admitted, wire, release);
        },
        cancel,
      };
    },
    /** Ends a share's logins at once; they are gone when `settled` resolves. */
    end(uid: string) {
      endWaiting(uid);
      sessions.end(uid);
    },
    endAll() {
      endWaiting();
      sessions.endAll();
    },
    /**
     * Ends a share's logins and takes its key out of the container; false
     * when the key couldn't be taken out. What the person left running in
     * the container runs on until the container stops.
     */
    async shutOut(share: ShareRecord): Promise<boolean> {
      endWaiting(share.uid);
      sessions.end(share.uid);
      if (!share.grant.loginKey) return true;
      return removeShareLogin(ports.run, share, share.uid);
    },
    /** Resolves once every ended login's process is gone. */
    settled: async () => void (await Promise.all(ending)),
  };
}

export type ShareLogins = ReturnType<typeof createShareLogins>;
