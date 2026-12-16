/**
 * One shared container's internet access (openspec share-world, D11): World,
 * on the sharer's computer, is the far end of the egress relay inside the
 * container. Each connection a program there asks for is checked here
 * (`policy.ts`), looked up and connected by World, and its bytes carried
 * both ways under a window, so neither side can fill the other's memory.
 *
 * Everything from the container is untrusted: how many connections it opens,
 * how long a frame is, how many bytes it has on the way and whether the
 * share still allows it are checked on every frame.
 */
import type { Scheduler } from "../../service/clock";
import type { ByteEnd } from "../login/stream";
import {
  creditPayload,
  EGRESS_KIND,
  EGRESS_MAX_PAYLOAD,
  EGRESS_WINDOW,
  type EgressFrame,
  type EgressKind,
  egressFrameReader,
  encodeEgressFrame,
} from "./frames";
import { vetHost } from "./policy";

/** @internal exported for its tests */
export const EGRESS_LIMITS = {
  /** The relay must be listening by then. */
  readyMs: 30_000,
  /** Connections open at once in one container. */
  atOnce: 64,
  /** How long one connection may take to be made. */
  connectMs: 10_000,
  /** The longest `open` request. */
  openBytes: 512,
} as const;

/** @internal What a connection World made tells the session. */
export type EgressSocketEvents = {
  data(bytes: Uint8Array): void;
  end(): void;
  close(): void;
};

/** @internal One connection World made to the internet. */
export type EgressSocket = {
  /** Resolves once the socket took the bytes. */
  write(bytes: Uint8Array): Promise<void>;
  end(): void;
  destroy(): void;
  pause(): void;
  resume(): void;
};

/** Connects to one checked address; rejects when it can't. */
export type EgressConnect = (
  address: string,
  port: number,
  events: EgressSocketEvents,
) => Promise<EgressSocket>;

export type EgressPorts = {
  /** The relay's standard input and output. */
  relay: ByteEnd;
  /** Every address of a name, as this computer's resolver answers. */
  resolve(name: string): Promise<readonly string[]>;
  /** The addresses this computer's own interfaces hold now. */
  ownAddresses(): readonly string[];
  connect: EgressConnect;
  /** Whether the share still allows internet access; asked for every connection. */
  allowed(): boolean;
  scheduler: Scheduler;
  log(message: string): void;
};

type Link = {
  socket: EgressSocket | null;
  /** Bytes sent to the relay it has not given back. */
  outstanding: number;
  /** Bytes the relay sent that the socket has not taken. */
  inbound: number;
  paused: boolean;
};

const NOT_ALLOWED = "This share has no internet access now.";

/** Parses an `open` frame: a host and a port, nothing else. */
function asked(payload: Buffer): { host: string; port: number } | null {
  if (payload.length > EGRESS_LIMITS.openBytes) return null;
  try {
    const value: unknown = JSON.parse(payload.toString("utf8"));
    if (!value || typeof value !== "object") return null;
    const host: unknown = Reflect.get(value, "host");
    const port: unknown = Reflect.get(value, "port");
    return typeof host === "string" &&
      host.length <= 255 &&
      Number.isInteger(port) &&
      (port as number) >= 1 &&
      (port as number) <= 65_535
      ? { host, port: port as number }
      : null;
  } catch {
    return null;
  }
}

export type EgressSession = {
  /** Resolves to the port the relay listens on, or null if it never does. */
  ready: Promise<number | null>;
  /** Ends the relay and every connection. */
  stop(): void;
  /** Resolves once the relay is gone. */
  gone: Promise<void>;
};

export function startEgress(ports: EgressPorts): EgressSession {
  const links = new Map<number, Link>();
  let stopped = false;
  let writing: Promise<void> = Promise.resolve();
  let markReady: (port: number | null) => void = () => {};
  const ready = new Promise<number | null>((resolve) => {
    markReady = resolve;
  });
  const readyTimer = ports.scheduler.schedule(() => {
    markReady(null);
    stop();
  }, EGRESS_LIMITS.readyMs);
  readyTimer.unref?.();

  function send(kind: EgressKind, id: number, payload?: Uint8Array) {
    if (stopped) return;
    const frame = encodeEgressFrame(kind, id, payload);
    writing = writing.then(() => ports.relay.write(frame)).catch(() => stop());
  }

  function drop(id: number, tell: boolean) {
    const link = links.get(id);
    if (!link) return;
    links.delete(id);
    link.socket?.destroy();
    if (tell) send(EGRESS_KIND.close, id);
  }

  function refuse(id: number, why: string) {
    links.delete(id);
    send(EGRESS_KIND.refused, id, Buffer.from(why));
  }

  async function connectTo(
    id: number,
    addresses: readonly string[],
    port: number,
  ): Promise<EgressSocket | null> {
    const events: EgressSocketEvents = {
      data(bytes) {
        const link = links.get(id);
        if (!link) return;
        for (let at = 0; at < bytes.length; at += EGRESS_MAX_PAYLOAD) {
          const part = bytes.subarray(at, at + EGRESS_MAX_PAYLOAD);
          link.outstanding += part.length;
          send(EGRESS_KIND.data, id, part);
        }
        if (link.outstanding >= EGRESS_WINDOW && !link.paused) {
          link.paused = true;
          link.socket?.pause();
        }
      },
      end: () => links.has(id) && send(EGRESS_KIND.end, id),
      close: () => drop(id, true),
    };
    for (const address of addresses) {
      let timer: { cancel(): void } | null = null;
      const late = new Promise<null>((resolve) => {
        timer = ports.scheduler.schedule(
          () => resolve(null),
          EGRESS_LIMITS.connectMs,
        );
      });
      const attempt = ports.connect(address, port, events).catch(() => null);
      const socket = await Promise.race([attempt, late]);
      (timer as { cancel(): void } | null)?.cancel();
      if (socket) return socket;
      // One that connects after its time is up is not kept.
      void attempt.then((late) => late?.destroy());
    }
    return null;
  }

  async function open(id: number, payload: Buffer) {
    if (links.has(id)) return drop(id, true);
    const to = asked(payload);
    if (!to) return refuse(id, "That isn't a host and port.");
    if (links.size >= EGRESS_LIMITS.atOnce)
      return refuse(id, "Too many connections are open at once.");
    if (!ports.allowed()) return refuse(id, NOT_ALLOWED);
    const link: Link = {
      socket: null,
      outstanding: 0,
      inbound: 0,
      paused: false,
    };
    links.set(id, link);
    const vetted = await vetHost(to.host, ports);
    if (links.get(id) !== link) return;
    if (!vetted.ok) return refuse(id, vetted.why);
    // Asked again: the share may have changed while the name was looked up.
    if (!ports.allowed()) return refuse(id, NOT_ALLOWED);
    const socket = await connectTo(id, vetted.addresses, to.port);
    if (links.get(id) !== link || stopped) {
      socket?.destroy();
      return;
    }
    if (!socket) return refuse(id, `World couldn't connect to ${to.host}.`);
    link.socket = socket;
    send(EGRESS_KIND.opened, id);
  }

  function received({ kind, id, payload }: EgressFrame) {
    if (kind === EGRESS_KIND.ready && id === 0 && payload.length === 2) {
      readyTimer.cancel();
      markReady(payload.readUInt16BE(0));
      return;
    }
    if (kind === EGRESS_KIND.open) {
      void open(id, payload).catch((error) => {
        ports.log(`A shared container's connection failed: ${String(error)}`);
        refuse(id, "World couldn't make that connection.");
      });
      return;
    }
    const link = links.get(id);
    if (!link) return;
    if (kind === EGRESS_KIND.data) {
      const { socket } = link;
      link.inbound += payload.length;
      // Past its window, or before World connected: the relay broke the rules.
      if (!socket || link.inbound > EGRESS_WINDOW) return drop(id, true);
      const bytes = Buffer.from(payload);
      socket.write(bytes).then(
        () => {
          link.inbound -= bytes.length;
          if (links.get(id) === link)
            send(EGRESS_KIND.credit, id, creditPayload(bytes.length));
        },
        () => drop(id, true),
      );
    } else if (kind === EGRESS_KIND.credit && payload.length === 4) {
      link.outstanding = Math.max(
        0,
        link.outstanding - payload.readUInt32BE(0),
      );
      if (link.paused && link.outstanding < EGRESS_WINDOW) {
        link.paused = false;
        link.socket?.resume();
      }
    } else if (kind === EGRESS_KIND.end) link.socket?.end();
    else if (kind === EGRESS_KIND.close) drop(id, false);
  }

  function stop() {
    if (stopped) return;
    stopped = true;
    readyTimer.cancel();
    markReady(null);
    for (const id of [...links.keys()]) drop(id, false);
    ports.relay.stop();
  }

  void (async () => {
    const read = egressFrameReader();
    try {
      for (;;) {
        const bytes = await ports.relay.read();
        if (bytes === null || stopped) break;
        for (const frame of read(bytes)) received(frame);
      }
    } catch (error) {
      ports.log(
        `A shared container's egress relay was ended: ${String(error)}`,
      );
    }
    stop();
  })();

  return { ready, stop, gone: ports.relay.gone };
}
