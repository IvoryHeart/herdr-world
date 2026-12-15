/**
 * This World's one endpoint for sharing (openspec share-world, D14), bound
 * with the World's own secret key and only while something needs it:
 *
 * - it listens (offers `herdr-world/share/1`) while one of this World's own
 *   shares is active or has an unused invitation, and for five minutes after
 *   the last is revoked, when it answers nothing but "revoked";
 * - it is bound without listening while a call, a join or a login of this
 *   World's own is in progress, and half a minute after, so the minute's
 *   checks don't bind it anew each time; a World that only received shares
 *   dials out and never accepts a connection.
 *
 * World checks every minute that it still matches what is stored. Every
 * incoming connection names its verified endpoint id; each stream on it is
 * one call (`../peer/handler.ts`).
 */
import type { Scheduler } from "../../service/ports";
import type { PeerDial } from "../peer/client";
import { PEER_LIMITS } from "../peer/protocol";
import type {
  DirectConnection,
  DirectEndpoint,
  DirectNet,
  DirectStream,
} from "./direct-net";

const RECHECK_MS = 60_000;
/** How long an endpoint bound only for calls stays after the last. */
const LINGER_MS = 30_000;

type Verified<T> = { ok: true; value: T } | { ok: false; why: string };

export type ShareEndpointPorts = {
  /** The network, once its library loaded; why not otherwise. */
  net(): Promise<Verified<DirectNet>>;
  /** This World's secret key, made and kept on first use. */
  key(): Promise<Verified<Uint8Array>>;
  scheduler: Scheduler;
  /** Whether other Worlds must be able to reach this one now. */
  wanted(): boolean;
  /** Answers one stream another World opened. */
  serve(stream: DirectStream, caller: string): Promise<void>;
  /** It stopped listening: nothing it admitted goes on. */
  closed(): void;
  /** Why it can't listen changed. */
  changed(): void;
  log(message: string): void;
};

export function createShareEndpoint(ports: ShareEndpointPorts) {
  let bound: DirectEndpoint | null = null;
  let listening = false;
  let uses = 0;
  let stopped = false;
  let problem: string | null = null;
  let timer: { cancel(): void } | null = null;
  let linger: { cancel(): void } | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  /** Connections other Worlds made to this one, while it listens. */
  const incoming = new Set<DirectConnection>();

  /** One change of the endpoint at a time, in the order asked. */
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const tell = (why: string | null) => {
    if (why === problem) return;
    problem = why;
    if (why) ports.log(`Shares can't be reached: ${why}`);
    ports.changed();
  };
  const unlisten = () => {
    if (!listening) return;
    listening = false;
    bound?.listen(false);
    for (const connection of incoming) connection.close();
    incoming.clear();
    ports.closed();
  };
  const close = async () => {
    linger?.cancel();
    linger = null;
    unlisten();
    const was = bound;
    bound = null;
    await was?.close();
  };

  /** Each stream of one incoming connection is one call. */
  async function streams(connection: DirectConnection) {
    for (;;) {
      const stream = await connection.accept();
      if (!stream) break;
      void ports.serve(stream, connection.remote).catch(() => stream.abort());
    }
    incoming.delete(connection);
  }
  async function acceptAll(endpoint: DirectEndpoint) {
    for (;;) {
      const connection = await endpoint.incoming();
      if (!connection) return;
      if (
        bound !== endpoint ||
        !listening ||
        incoming.size >= PEER_LIMITS.connections
      ) {
        connection.close();
        continue;
      }
      incoming.add(connection);
      void streams(connection);
    }
  }

  async function bind(listen: boolean): Promise<Verified<DirectEndpoint>> {
    if (stopped) return { ok: false, why: "World is stopping." };
    if (!bound) {
      const net = await ports.net();
      if (!net.ok) return net;
      const key = await ports.key();
      if (!key.ok) return key;
      try {
        bound = await net.value.bind(key.value, listen);
      } catch (error) {
        return {
          ok: false,
          why:
            error instanceof Error && error.message.endsWith(".")
              ? error.message
              : "World couldn't open its direct connection.",
        };
      }
      listening = listen;
      void acceptAll(bound);
    } else if (listen && !listening) {
      bound.listen(true);
      listening = true;
    }
    return { ok: true, value: bound };
  }

  /** Opens it for other Worlds now; answers this World's endpoint id. */
  const open = () =>
    inTurn(async (): Promise<Verified<{ endpoint: string }>> => {
      const made = await bind(true);
      if (!made.ok) {
        tell(made.why);
        return made;
      }
      tell(null);
      return { ok: true, value: { endpoint: made.value.id } };
    });

  const settle = async () => {
    if (stopped) return close();
    if (ports.wanted()) {
      const made = await bind(true);
      tell(made.ok ? null : made.why);
      return;
    }
    tell(null);
    unlisten();
    if (bound && uses === 0 && !linger) await close();
  };
  const reconcile = () => inTurn(settle);
  const schedule = () => {
    if (stopped) return;
    timer = ports.scheduler.schedule(
      () => reconcile().finally(schedule),
      RECHECK_MS,
    );
  };

  const release = () => {
    uses -= 1;
    if (uses > 0 || stopped) return;
    linger?.cancel();
    linger = ports.scheduler.schedule(() => {
      linger = null;
      void reconcile();
    }, LINGER_MS);
  };

  const dial: PeerDial = async (to, work) => {
    uses += 1;
    try {
      const made = await inTurn(() => bind(listening));
      if (!made.ok) throw new Error(made.why);
      const connection = await made.value.dial(to);
      try {
        return await work(connection);
      } finally {
        connection.close();
      }
    } finally {
      release();
    }
  };

  return {
    /** This World's endpoint id while bound; null admits nobody. */
    id: () => bound?.id ?? null,
    /** Why other Worlds can't reach this one now; null when they can. */
    problem: () => problem,
    open,
    dial,
    /** Listens, or stops, to match what is stored. */
    reconcile,
    /** Settles it now and then every minute; resolves after the first time. */
    start: () => reconcile().finally(schedule),
    async stop() {
      stopped = true;
      timer?.cancel();
      await inTurn(close);
    },
  };
}

export type ShareEndpoint = ReturnType<typeof createShareEndpoint>;
