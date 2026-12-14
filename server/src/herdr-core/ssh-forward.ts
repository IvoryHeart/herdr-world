/**
 * The shared flow of every Unix core World reaches over SSH: read the core's
 * lock with one plain remote command, then forward exactly that socket. A
 * person's own SSH host and a share container differ only in their route.
 */
import { rmSync } from "node:fs";
import { createSshProfileRuntimeConfig } from "../connections/ssh-profile-runtime";
import { sshReadCommandArgv } from "../terminal/ssh-command";
import {
  createSshTunnelManager,
  type SshTunnelConfig,
  type SshTunnelError,
} from "../terminal/ssh-tunnel";
import {
  runProcess,
  runProcessWithCodeTimeout,
  shQuote,
} from "../utils/process-utils";
import {
  remoteCoreEndpointCommand,
  remoteCoreEndpointResult,
} from "./endpoint";
import type { CoreTransport } from "./runtime";

/** Test seams for the remote read and the tunnel. */
export type ForwardedCoreDependencies = {
  readRemote?: (argv: string[]) => Promise<{ code: number; stdout: string }>;
  createTunnel?: typeof createSshTunnelManager;
};

/**
 * The SSH options World derives for one route: the socket forward's, and a
 * remote command's (which may also clear every forward).
 */
export type RouteSshOptions = {
  tunnel: readonly string[];
  command: readonly string[];
};

const NO_ROUTE_OPTIONS: RouteSshOptions = { tunnel: [], command: [] };

/** How one SSH-reached core is found and forwarded. */
export type ForwardedCoreRoute = {
  destination: string;
  session: string;
  stateDir: string;
  config: SshTunnelConfig;
  /**
   * Runs before every connect and returns the SSH options World derives for
   * this route (none for a person's own SSH host).
   */
  prepare?: (config: SshTunnelConfig) => Promise<RouteSshOptions>;
};

/** The runtime directory and tunnel settings of an SSH destination. */
export function sshRouteConfig(
  id: string,
  label: string,
  destination: string,
  autoConnect: boolean,
): SshTunnelConfig {
  return createSshProfileRuntimeConfig({
    id,
    label,
    type: "ssh",
    ssh_destination: destination,
    remote_control_socket_path: "",
    remote_client_socket_path: "",
    auto_connect: autoConnect,
  });
}

/**
 * The private folder the known-hosts file of a container another person
 * shares is in: the one every SSH route of World's has, swept after a crash.
 */
export function sharedRouteFolder(uid: string): string {
  const folder = sshRouteConfig(uid, uid, uid, false).ownedRuntimeDirectory;
  if (!folder) throw new Error("a shared route needs its own folder");
  return folder;
}

/**
 * A Unix core over SSH: a plain remote `cat` of the lock on every connect,
 * then a stream-local forward to exactly that socket. A changed path is a
 * new forward, because each connect builds its own.
 */
export function forwardedCoreTransport(
  route: ForwardedCoreRoute,
  options: {
    connectionId: string;
    onTunnelExit?: (error: SshTunnelError) => void;
  },
  dependencies: ForwardedCoreDependencies = {},
): CoreTransport<string> {
  const { destination, config } = route;
  const readRemote =
    dependencies.readRemote ??
    ((argv: string[]) => runProcessWithCodeTimeout(argv, 20_000));
  let tunnel: ReturnType<typeof createSshTunnelManager> | null = null;
  return {
    open: async (signal) => {
      const sshOptions = (await route.prepare?.(config)) ?? NO_ROUTE_OPTIONS;
      signal.throwIfAborted();
      const command = `sh -c ${shQuote(
        remoteCoreEndpointCommand(route.session, route.stateDir),
      )}`;
      const result = await readRemote(
        sshReadCommandArgv(
          destination,
          command,
          sshOptions.command,
          "core.lock",
        ),
      );
      signal.throwIfAborted();
      const remoteSocket = remoteCoreEndpointResult(result.code, result.stdout);
      tunnel = (dependencies.createTunnel ?? createSshTunnelManager)({
        connectionId: options.connectionId,
        config: {
          ...config,
          sshOptions: sshOptions.tunnel,
          remoteSocketPath: remoteSocket,
          hasExplicitSocketPath: true,
          remoteClientSocketPath: undefined,
          hasExplicitClientSocketPath: true,
        },
        runProcess,
        onUnexpectedExit: options.onTunnelExit,
      });
      await tunnel.startAutoSshTunnel();
      signal.throwIfAborted();
      return config.socketPath;
    },
    close: async () => {
      if (tunnel) await tunnel.cleanupAutoSshTunnel();
      else if (config.ownedRuntimeDirectory)
        rmSync(config.ownedRuntimeDirectory, { recursive: true, force: true });
    },
  };
}
