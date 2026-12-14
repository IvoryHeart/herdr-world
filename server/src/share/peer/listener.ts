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
import { PEER_LIMITS } from "./protocol";

const PEER_RECHECK_MS = 60_000;

type Handle = (
  request: Request,
  peerAddress: string | null,
) => Promise<Response>;

/** Opens one listener; port 0 lets the system choose. */
export type PeerServe = (options: {
  hostname: string;
  port: number;
  handle: Handle;
}) => { port: number; stop(): Promise<void> };

export const bunPeerServe: PeerServe = ({ hostname, port, handle }) => {
  const server = Bun.serve({
    hostname,
    port,
    // Never share the port with another process, which could take its calls.
    reusePort: false,
    maxRequestBodySize: PEER_LIMITS.requestBytes,
    idleTimeout: 10,
    fetch: (request, each) =>
      handle(request, each.requestIP(request)?.address ?? null),
    error: () => new Response(null, { status: 500 }),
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
  handle: Handle;
  /** The port this World's shares name, or null while nothing needs it. */
  wanted(): number | null;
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
    bound = null;
    await was?.stop();
  };
  const fail = async (why: string): Promise<Verified<never>> => {
    await close();
    if (why !== problem) ports.log(`Shares can't be reached: ${why}`);
    problem = why;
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
            : `World couldn't listen on port ${port} of this computer's Tailscale address; another program may use it.`,
        );
      }
    }
    problem = null;
    return { ok: true, value: { node: bound.node, port: bound.port } };
  }

  const reconcile = () =>
    inTurn(async () => {
      const port = ports.wanted();
      if (port === null || stopped) {
        problem = null;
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
