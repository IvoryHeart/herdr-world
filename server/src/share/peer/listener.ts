/**
 * The one place another person's World can reach this one (openspec
 * share-world, D14): a listener of its own, on this computer's own Tailscale
 * address and no other, open only while a share of this World's is active,
 * and for a few minutes after a revoke, to say so.
 * The browser's listener, its Host and Origin rules and its CSP are not
 * involved. World checks every minute that the address is still this
 * computer's; signing out or stopping Tailscale closes the listener.
 */
import type { Scheduler } from "../../service/ports";
import type {
  IdentityAdapter,
  SelfIdentity,
  Verified,
} from "../identity/identity";
import type { ReadyLogin } from "../login/logins";
import { type PeerStream, type PeerWire, STREAM_LIMITS } from "../login/stream";
import type { PeerUpgrade } from "./handler";
import { PEER_LIMITS } from "./protocol";

const PEER_RECHECK_MS = 60_000;

/** Answers one request, or takes it over as a stream and answers nothing. */
export type PeerHandle = (
  request: Request,
  peerAddress: string | null,
  upgrade: PeerUpgrade,
) => Promise<Response | undefined>;

/** Opens one listener; port 0 lets the system choose. */
export type PeerServe = (options: {
  hostname: string;
  port: number;
  handle: PeerHandle;
}) => { port: number; stop(): Promise<void> };

/** The WebSocket of one login, as its stream uses it. */
const wireOf = (socket: Bun.ServerWebSocket<LoginSocket>): PeerWire => ({
  bytes: (frame) => void socket.sendBinary(frame),
  words: (text) => void socket.sendText(text),
  end: (now) => (now ? socket.terminate() : socket.close(1000)),
});

/** What a login's connection carries: how its stream starts, and the stream. */
type LoginSocket = { open: ReadyLogin["start"]; stream: PeerStream | null };

export const bunPeerServe: PeerServe = ({ hostname, port, handle }) => {
  const server = Bun.serve<LoginSocket>({
    hostname,
    port,
    // Never share the port with another process, which could take its calls.
    reusePort: false,
    maxRequestBodySize: PEER_LIMITS.requestBytes,
    idleTimeout: 10,
    fetch: (request, each) =>
      handle(request, each.requestIP(request)?.address ?? null, (open) => {
        const data: LoginSocket = { open, stream: null };
        return each.upgrade(request, { data });
      }),
    error: () => new Response(null, { status: 500 }),
    websocket: {
      maxPayloadLength: STREAM_LIMITS.frame,
      // A caller that reads nothing can't make World keep more than this.
      backpressureLimit: 4 * STREAM_LIMITS.window,
      closeOnBackpressureLimit: true,
      perMessageDeflate: false,
      open(socket) {
        socket.data.stream = socket.data.open(wireOf(socket));
      },
      message: (socket, message) => socket.data.stream?.received(message),
      close: (socket) => socket.data.stream?.closed(),
    },
  });
  if (server.port === undefined) throw new Error("no port was given");
  return { port: server.port, stop: () => server.stop(true) };
};

type Bound = {
  address: string;
  node: string;
  port: number;
  stop(): Promise<void>;
};

export function createPeerListener(ports: {
  identity: Pick<IdentityAdapter, "self">;
  serve: PeerServe;
  scheduler: Scheduler;
  handle: PeerHandle;
  /** The port this World's shares name, or null while nothing needs it. */
  wanted(): number | null;
  /** The listener closed: nothing it carried goes on. */
  closed(): void;
  /** Why it can't open changed. */
  changed(): void;
  log(message: string): void;
}) {
  let bound: Bound | null = null;
  let timer: { cancel(): void } | null = null;
  let stopped = false;
  let queue: Promise<unknown> = Promise.resolve();
  let problem: string | null = null;

  /** One change of the listener at a time, in the order asked. */
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  const close = async () => {
    const was = bound;
    if (!was) return;
    bound = null;
    ports.closed();
    await was.stop();
  };
  const tell = (why: string | null) => {
    if (why === problem) return;
    problem = why;
    if (why) ports.log(`Shares can't be reached: ${why}`);
    ports.changed();
  };
  const fail = async (why: string): Promise<Verified<never>> => {
    await close();
    tell(why);
    return { ok: false, why };
  };
  const still = (self: SelfIdentity, port: number) =>
    bound !== null &&
    self.node === bound.node &&
    self.addresses.includes(bound.address) &&
    (port === 0 || port === bound.port);

  async function open(
    port: number,
  ): Promise<Verified<{ node: string; port: number }>> {
    if (stopped) return { ok: false, why: "World is stopping." };
    const self = await ports.identity.self();
    if (!self.ok) return fail(self.why);
    if (!still(self.value, port) || !bound) {
      await close();
      const { node } = self.value;
      const [address] = self.value.addresses;
      if (!address) return fail("Tailscale gave this computer no address.");
      try {
        bound = {
          address,
          node,
          ...ports.serve({ hostname: address, port, handle: ports.handle }),
        };
      } catch {
        return fail(
          port === 0
            ? "World couldn't listen on this computer's Tailscale address."
            : "World couldn't listen where its shares say it is; another program may use that port.",
        );
      }
    }
    tell(null);
    return { ok: true, value: { node: bound.node, port: bound.port } };
  }

  const reconcile = () =>
    inTurn(async () => {
      const port = ports.wanted();
      if (port === null || stopped) {
        tell(null);
        await close();
      } else await open(port);
    });
  const schedule = () => {
    if (stopped) return;
    timer = ports.scheduler.schedule(
      () => reconcile().finally(schedule),
      PEER_RECHECK_MS,
    );
  };

  return {
    /** This computer's node while listening; null admits nobody. */
    node: () => bound?.node ?? null,
    /** Why it can't open, in plain words without an address; null when it can. */
    problem: () => problem,
    /** Opens it for a share about to be made, at the port shares already name. */
    ensure: () => inTurn(() => open(ports.wanted() ?? 0)),
    /** Opens or closes it to match the stored shares. */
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

export type PeerListener = ReturnType<typeof createPeerListener>;
