/**
 * The direct route over iroh (openspec share-world, D14): `DirectNet` built
 * from the bindings `library.ts` loaded at run time, so nothing of iroh is
 * bundled with World; this file imports its types only. The bindings take
 * and give bytes as `Array<number>`, turned into `Uint8Array` here and
 * nowhere else.
 *
 * An endpoint uses n0's defaults: its discovery finds the other side by id
 * alone, and a connection may pass through n0's public relay while a direct
 * path is found. Either way QUIC encrypts it from one World to the other,
 * and the handshake verifies the other side's key, which is its id.
 */
import type { Scheduler } from "../../service/ports";
import {
  type DirectConnection,
  type DirectEndpoint,
  type DirectNet,
  type DirectStream,
  SHARE_ALPN,
} from "./direct-net";
import type { IrohBindings } from "./library";

type Iroh = IrohBindings;
type BiStream = InstanceType<Iroh["BiStream"]>;
type Connection = InstanceType<Iroh["Connection"]>;

const ALPN = Array.from(new TextEncoder().encode(SHARE_ALPN));

/** How long a handshake, a dial or going online may take. */
const HANDSHAKE_MS = 15_000;
/** Incoming handshakes at once; more are refused. */
const HANDSHAKES = 16;
/** Streams the other side may open at once on one connection. */
const STREAMS_PER_CONNECTION = 4n;

const bytes = (values: readonly number[]) => Uint8Array.from(values);
const ignore = () => {};

/** Settles with the work, or rejects once `ms` passed. */
function within<T>(
  scheduler: Scheduler,
  ms: number,
  work: Promise<T>,
  why: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = scheduler.schedule(() => reject(new Error(why)), ms);
    work.then(resolve, reject).finally(() => timer.cancel());
  });
}

const streamOf = (bi: BiStream): DirectStream => {
  let aborted = false;
  return {
    async read(limit) {
      const part = await bi.recv.read(limit);
      return part.length === 0 ? null : bytes(part);
    },
    write: (chunk) => bi.send.writeAll(Array.from(chunk)),
    finish: () => bi.send.finish(),
    abort() {
      if (aborted) return;
      aborted = true;
      bi.send.reset(0n).catch(ignore);
      bi.recv.stop(0n).catch(ignore);
    },
  };
};

const connectionOf = (connection: Connection): DirectConnection => ({
  remote: connection.remoteId().toString(),
  open: async () => streamOf(await connection.openBi()),
  accept: () =>
    connection.acceptBi().then(
      (bi) => streamOf(bi),
      () => null,
    ),
  close: () => connection.close(0n, []),
});

/** `DirectNet` over the loaded bindings. */
export function irohNet(iroh: Iroh, scheduler: Scheduler): DirectNet {
  return {
    async bind(secretKey, listening) {
      const endpoint = await iroh.Endpoint.bind({
        secretKey: Array.from(secretKey),
        alpns: listening ? [ALPN] : [],
      });
      try {
        await within(
          scheduler,
          HANDSHAKE_MS,
          endpoint.online(),
          "World couldn't reach the network for direct connections.",
        );
      } catch (error) {
        await endpoint.close().catch(ignore);
        throw error;
      }
      const ready: DirectConnection[] = [];
      const waiting: ((connection: DirectConnection | null) => void)[] = [];
      let closed = false;
      let handshakes = 0;
      const hand = (connection: DirectConnection | null) => {
        const taker = waiting.shift();
        if (taker) taker(connection);
        else if (connection) ready.push(connection);
      };
      /** Each incoming connection, handshaken apart so one slow one holds nothing up. */
      const acceptAll = async () => {
        while (!closed) {
          const incoming = await endpoint.acceptNext().catch(() => null);
          if (!incoming) break;
          if (handshakes >= HANDSHAKES) {
            incoming.refuse().catch(ignore);
            continue;
          }
          handshakes += 1;
          within(
            scheduler,
            HANDSHAKE_MS,
            incoming.accept().then((accepting) => accepting.connect()),
            "a handshake took too long",
          )
            .then((connection) => {
              connection.setMaxConcurrentBiStreams(STREAMS_PER_CONNECTION);
              if (closed) connection.close(0n, []);
              else hand(connectionOf(connection));
            }, ignore)
            .finally(() => {
              handshakes -= 1;
            });
        }
        closed = true;
        for (const taker of waiting.splice(0)) taker(null);
      };
      void acceptAll();
      const self: DirectEndpoint = {
        id: endpoint.id().toString(),
        incoming() {
          const connection = ready.shift();
          if (connection) return Promise.resolve(connection);
          if (closed) return Promise.resolve(null);
          return new Promise((resolve) => waiting.push(resolve));
        },
        async dial(to) {
          const address = new iroh.EndpointAddr(iroh.EndpointId.fromString(to));
          const connection = await within(
            scheduler,
            HANDSHAKE_MS,
            endpoint.connect(address, ALPN),
            "Their World couldn't be reached.",
          );
          // The handshake proved the key; a different one is not who was dialled.
          if (connection.remoteId().toString() !== to) {
            connection.close(0n, []);
            throw new Error("Another World answered.");
          }
          return connectionOf(connection);
        },
        listen(on) {
          endpoint.setAlpns(on ? [ALPN] : []);
        },
        async close() {
          closed = true;
          for (const taker of waiting.splice(0)) taker(null);
          for (const connection of ready.splice(0)) connection.close();
          await endpoint.close().catch(ignore);
        },
      };
      return self;
    },
  };
}
