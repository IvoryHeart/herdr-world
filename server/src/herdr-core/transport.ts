import { rmSync } from "node:fs";
import { sshReadCommandArgv } from "../terminal/ssh-command";
import {
  createSshTunnelManager,
  type SshTunnelConfig,
  type SshTunnelError,
} from "../terminal/ssh-tunnel";
import type { CoreConnectionProfile } from "../connections/profiles";
import { createSshProfileRuntimeConfig } from "../connections/ssh-profile-runtime";
import {
  runProcess,
  runProcessWithCodeTimeout,
  shQuote,
} from "../utils/process-utils";
import {
  defaultCoreStateDir,
  remoteCoreEndpointCommand,
  remoteCoreEndpointResult,
  resolveLocalCoreEndpoint,
} from "./endpoint";
import { CoreClient } from "./client";
import { CoreUnavailableError } from "./errors";
import type { CoreTransport } from "./runtime";
import { connectUnixStream } from "./stream";
import { windowsLocalCoreTransport, windowsSshCoreTransport } from "./windows";

/** @internal A local core: the lock is read again on every connect. */
export function localCoreTransport(stateDir: string): CoreTransport<string> {
  return {
    open: async (signal) => {
      signal.throwIfAborted();
      return resolveLocalCoreEndpoint(stateDir);
    },
    close: async () => {},
  };
}

/** @internal */
export type SshCoreTransportDependencies = {
  readRemote?: (
    argv: string[],
  ) => Promise<{ code: number; stdout: string; stderr?: string }>;
  createConfig?: (profile: CoreConnectionProfile) => SshTunnelConfig;
  createTunnel?: typeof createSshTunnelManager;
};

/** @internal
 * A Unix SSH core: a plain remote `cat` of the lock on every connect, then a
 * stream-local forward to exactly that socket. A changed path is a new
 * forward, because each connect builds its own.
 */
export function sshCoreTransport(
  profile: CoreConnectionProfile,
  options: {
    connectionId: string;
    onTunnelExit?: (error: SshTunnelError) => void;
  },
  dependencies: SshCoreTransportDependencies = {},
): CoreTransport<string> {
  const destination = profile.ssh_destination;
  if (profile.type !== "ssh" || profile.remote_platform || !destination)
    throw new Error("a Unix SSH core connection needs an SSH destination");
  const config = (
    dependencies.createConfig ??
    ((value: CoreConnectionProfile) =>
      createSshProfileRuntimeConfig({
        id: value.id,
        label: value.label,
        type: "ssh",
        ssh_destination: destination,
        remote_control_socket_path: "",
        remote_client_socket_path: "",
        auto_connect: value.auto_connect,
      }))
  )(profile);
  const readRemote =
    dependencies.readRemote ??
    ((argv: string[]) => runProcessWithCodeTimeout(argv, 20_000));
  let tunnel: ReturnType<typeof createSshTunnelManager> | null = null;
  return {
    open: async (signal) => {
      const command = `sh -c ${shQuote(
        remoteCoreEndpointCommand(profile.core_session, profile.core_state_dir),
      )}`;
      const result = await readRemote(
        sshReadCommandArgv(destination, command, [], "core.lock"),
      );
      signal.throwIfAborted();
      const remoteSocket = remoteCoreEndpointResult(
        result.code,
        result.stdout,
        result.stderr,
      );
      tunnel = (dependencies.createTunnel ?? createSshTunnelManager)({
        connectionId: options.connectionId,
        config: {
          ...config,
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

export function coreTransportForProfile(
  profile: CoreConnectionProfile,
  options: {
    connectionId: string;
    onTunnelExit?: (error: SshTunnelError) => void;
    platform?: NodeJS.Platform;
  },
): CoreTransport {
  if (profile.type === "ssh" && profile.remote_platform === "windows")
    return windowsSshCoreTransport(profile);
  if (profile.type === "ssh") return sshCoreTransport(profile, options);
  // Core on this Windows computer serves a named pipe, not a Unix socket.
  if ((options.platform ?? process.platform) === "win32")
    return windowsLocalCoreTransport(profile);
  return localCoreTransport(
    profile.core_state_dir || defaultCoreStateDir(profile.core_session),
  );
}

/**
 * Checks that a herdr-core connection answers: its endpoint, then `hello`.
 * Read-only: it never starts a core and sends no other call.
 */
export async function testCoreConnectionProfile(
  profile: CoreConnectionProfile,
  options: { timeoutMs?: number } = {},
): Promise<{ version: string; protocol: number }> {
  const transport = coreTransportForProfile(profile, {
    connectionId: profile.id,
  });
  const abort = new AbortController();
  try {
    const endpoint = await transport.open(abort.signal);
    const stream =
      typeof endpoint === "string"
        ? await connectUnixStream(endpoint, abort.signal).catch((error) => {
            throw new CoreUnavailableError("herdr-core is not running", {
              cause: error,
            });
          })
        : endpoint;
    const client = await CoreClient.open(stream, {
      timeoutMs: options.timeoutMs ?? 5_000,
    });
    client.close("connection test finished");
    return { version: client.hello.version, protocol: client.hello.generation };
  } finally {
    abort.abort();
    await transport.close();
  }
}
