import type { CoreConnectionProfile } from "../connections/profiles";
import { defaultCoreStateDir, resolveLocalCoreEndpoint } from "./endpoint";
import type { CoreTransport } from "./runtime";
import { windowsLocalCoreTransport, windowsSshCoreTransport } from "./windows";
import type { SshTunnelConfig, SshTunnelError } from "../terminal/ssh-tunnel";
import { containerCoreTransport } from "./container-transport";
import type { WorldKeys } from "../share/keys/world-keys";
import type { SharedRoutes } from "./share-route";
import {
  type ForwardedCoreDependencies,
  forwardedCoreTransport,
  sshRouteConfig,
} from "./ssh-forward";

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
export type SshCoreTransportDependencies = ForwardedCoreDependencies & {
  createConfig?: (profile: CoreConnectionProfile) => SshTunnelConfig;
};

/** @internal A Unix core on a person's own SSH host (their OpenSSH config decides how). */
export function sshCoreTransport(
  profile: CoreConnectionProfile,
  options: {
    connectionId: string;
    onTunnelExit?: (error: SshTunnelError) => void;
  },
  dependencies: SshCoreTransportDependencies = {},
): CoreTransport<string> {
  if (
    profile.type !== "ssh" ||
    profile.remote_platform ||
    !profile.ssh_destination
  )
    throw new Error("a Unix SSH core connection needs an SSH destination");
  const destination = profile.ssh_destination;
  const config = (
    dependencies.createConfig ??
    ((value: CoreConnectionProfile) =>
      sshRouteConfig(value.id, value.label, destination, value.auto_connect))
  )(profile);
  return forwardedCoreTransport(
    {
      destination,
      session: profile.core_session,
      stateDir: profile.core_state_dir,
      config,
    },
    options,
    dependencies,
  );
}

/** The transport for a core profile: this computer, an SSH host or a share container. */
export function coreTransportForProfile(
  profile: CoreConnectionProfile,
  options: {
    connectionId: string;
    onTunnelExit?: (error: SshTunnelError) => void;
    platform?: NodeJS.Platform;
    /** The ways into containers other people share with this World. */
    routes?: SharedRoutes;
    /** World's own SSH key and agent, for its own share containers. */
    keys?: WorldKeys;
  },
): CoreTransport {
  if (profile.type === "container")
    return containerCoreTransport(profile, options, {
      ...(options.routes ? { routes: options.routes } : {}),
      ...(options.keys ? { keys: options.keys } : {}),
    });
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
