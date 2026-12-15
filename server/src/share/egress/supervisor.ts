/**
 * Keeps World's egress relay open for every running shared container of
 * this computer that has internet access (openspec share-world, D11), and
 * for no other. It follows the engine's own list, read by the containers'
 * inventory: a container listed running with the `herdr-world.network`
 * label gets one relay, through the engine's `exec` as `box`; one that
 * stops, loses the label or whose share now says no network loses it.
 * A relay that ends is opened again at the next read.
 */
import { lookup } from "node:dns/promises";
import { connect as netConnect } from "node:net";
import { networkInterfaces } from "node:os";
import relayScript from "../../../../containers/pair-box/egress-relay.mjs.txt" with {
  type: "text",
};
import type { ContainerEngineId } from "../../../../shared/containerEngine";
import { EGRESS_PROXY_PORT } from "../../../../shared/containerShare";
import type { ContainerStatus } from "../../containers/placement";
import { shareExecArgv } from "../../containers/share-container";
import type { Scheduler } from "../../service/clock";
import type { StartLogin } from "../login/process";
import {
  type EgressConnect,
  type EgressPorts,
  type EgressSession,
  startEgress,
} from "./egress";

/** The image's own node, root's on its read-only root. */
const PAIR_BOX_NODE = "/usr/local/bin/node";

/**
 * @internal exported for its tests
 * The engine command that runs the relay in one container: the image's own
 * node, the relay's text as its program, the port as its one argument.
 */
export function egressRelayArgv(
  container: Pick<ContainerStatus, "engine" | "shareId" | "id">,
): string[] {
  return shareExecArgv(
    container.engine,
    container.shareId,
    [
      PAIR_BOX_NODE,
      "--input-type=module",
      "-e",
      relayScript,
      String(EGRESS_PROXY_PORT),
    ],
    true,
    container.id,
  );
}

export type EgressSupervisorPorts = Omit<
  EgressPorts,
  "relay" | "allowed" | "scheduler" | "log"
> & {
  start: StartLogin;
  /** Whether the container's share, if it has one, still allows internet access. */
  allowed(engine: ContainerEngineId, shareId: string): boolean;
  scheduler: Scheduler;
  log(message: string): void;
};

export function createEgressSupervisor(ports: EgressSupervisorPorts) {
  /** Open relays by the engine and the container's own id. */
  const open = new Map<string, EgressSession>();
  let stopped = false;

  const keyOf = ({ engine, id }: Pick<ContainerStatus, "engine" | "id">) =>
    `${engine}:${id}`;

  function begin(container: ContainerStatus) {
    const key = keyOf(container);
    const allowed = () =>
      !stopped && ports.allowed(container.engine, container.shareId);
    let session: EgressSession;
    try {
      session = startEgress({
        ...ports,
        relay: ports.start(egressRelayArgv(container)),
        allowed,
      });
    } catch (error) {
      ports.log(
        `World couldn't open ${container.name}'s internet access: ${String(error)}`,
      );
      return;
    }
    open.set(key, session);
    void session.ready.then((port) => {
      if (port === null && !stopped)
        ports.log(`${container.name}'s internet access didn't start.`);
    });
    void session.gone.finally(() => {
      if (open.get(key) === session) open.delete(key);
    });
  }

  return {
    /** Follows the engine's list: one relay per running container with internet access. */
    reconcile(containers: readonly ContainerStatus[]) {
      if (stopped) return;
      const wanted = new Map(
        containers
          .filter(
            (container) =>
              container.state === "running" &&
              container.network === "internet" &&
              ports.allowed(container.engine, container.shareId),
          )
          .map((container) => [keyOf(container), container]),
      );
      for (const [key, session] of open)
        if (!wanted.has(key)) {
          open.delete(key);
          session.stop();
        }
      for (const [key, container] of wanted)
        if (!open.has(key)) begin(container);
    },
    /** The containers with a relay open now, by engine and id. */
    openKeys: (): string[] => [...open.keys()],
    async stop() {
      stopped = true;
      const sessions = [...open.values()];
      open.clear();
      for (const session of sessions) session.stop();
      await Promise.all(sessions.map((session) => session.gone));
    },
  };
}

/** Every address a name has, as this computer's resolver answers. */
export const resolveAll = async (name: string): Promise<string[]> =>
  (await lookup(name, { all: true, verbatim: true })).map(
    ({ address }) => address,
  );

/** The addresses this computer's own interfaces hold now. */
export const ownAddresses = (): string[] =>
  Object.values(networkInterfaces())
    .flat()
    .flatMap((entry) => (entry ? [entry.address] : []));

/** A TCP connection to one checked address, with Node's own socket. */
export const tcpConnect: EgressConnect = (address, port, events) =>
  new Promise((resolve, reject) => {
    const socket = netConnect({ host: address, port });
    let made = false;
    socket.once("connect", () => {
      made = true;
      socket.on("data", (bytes: Buffer) => events.data(bytes));
      socket.on("end", () => events.end());
      resolve({
        write: (bytes) =>
          new Promise((done, fail) =>
            socket.write(bytes, (error) => (error ? fail(error) : done())),
          ),
        end: () => socket.end(),
        destroy: () => socket.destroy(),
        pause: () => socket.pause(),
        resume: () => socket.resume(),
      });
    });
    socket.on("error", (error) => {
      if (!made) reject(error);
    });
    socket.on("close", () => {
      if (made) events.close();
    });
  });
