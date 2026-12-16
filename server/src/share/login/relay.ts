/**
 * Where the recipient's own `ssh` finds one shared container (openspec
 * share-world, D14): a port the system chooses on this computer's loopback
 * address, held by World only while the share may be opened. Each connection
 * to it becomes one login at the sharer's World, dialled afresh. It opens
 * nothing by itself: the container still asks for the person's own SSH key,
 * and `ssh` still checks the pinned host key through it.
 */
import { createServer, type Socket } from "node:net";
import type { Scheduler } from "../../service/ports";
import type { DirectStream } from "../net/direct-net";
import { type ByteEnd, carryLogin, type LoginStream } from "./stream";

/** Logins this World has open at once in one share. */
const CONNECTIONS = 8;

/** Reaches the sharer's World for one login, or rejects with the reason. */
export type DialLogin = (
  carry: (stream: DirectStream) => LoginStream,
) => Promise<void>;

/** A local connection as a stream's end: read and written as it is taken. */
function socketEnd(socket: Socket): ByteEnd {
  const bytes: AsyncIterator<Buffer> = socket.iterator({
    destroyOnReturn: false,
  });
  return {
    read: async () => {
      const next = await bytes.next();
      return next.done ? null : next.value;
    },
    write: (chunk) =>
      new Promise((resolve, reject) =>
        socket.write(chunk, (error) => (error ? reject(error) : resolve())),
      ),
    stop: () => void socket.destroy(),
    gone: new Promise((resolve) => socket.once("close", () => resolve())),
  };
}

export type LoginRelay = {
  port: number;
  /** Ends every login through it at once and stops listening. */
  close(): Promise<void>;
};

/** Opens one share's relay. */
export function openLoginRelay(ports: {
  dial: DialLogin;
  scheduler: Scheduler;
  now(): number;
  /** A login that couldn't be carried, in plain words. */
  refused(why: string): void;
}): Promise<LoginRelay> {
  const { scheduler, now } = ports;
  const sockets = new Set<Socket>();
  const server = createServer({ pauseOnConnect: true }, (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    // Its close follows and ends the stream.
    socket.on("error", () => {});
    ports
      .dial((stream) =>
        carryLogin({ stream, end: socketEnd(socket), scheduler, now }),
      )
      .catch((error) => {
        socket.destroy();
        ports.refused(error instanceof Error ? error.message : String(error));
      });
  });
  server.maxConnections = CONNECTIONS;
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen({ host: "127.0.0.1", port: 0, exclusive: true }, () => {
      const address = server.address();
      if (!address || typeof address === "string")
        return reject(new Error("no local port was given"));
      resolve({
        port: address.port,
        close: () =>
          new Promise((done) => {
            server.close(() => done());
            for (const socket of sockets) socket.destroy();
          }),
      });
    });
  });
}
