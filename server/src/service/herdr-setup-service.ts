import { HerdrClient } from "../terminal/herdr-client";
import type { ServerConfig } from "../config/server-config";
import type { ConnectionManager } from "../connections/manager";
import type { ConnectionProfileService } from "../connections/profile-service";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import {
  createHerdrSetupHandlers,
  herdrSetupGuardForProfile,
} from "../http/herdr-setup";

/** Herdr setup and upgrade for the default connection's Herdr server. */
export function composeHerdrSetup({
  config,
  connectionManager,
  profiles,
}: {
  config: ServerConfig;
  connectionManager: ConnectionManager<LegacyConnectionRuntime>;
  profiles: () => ConnectionProfileService;
}) {
  function defaultConnectionProfile() {
    return profiles()
      .list()
      .find((profile) => profile.id === connectionManager.defaultId());
  }

  return createHerdrSetupHandlers({
    ping: () => {
      const runtime = connectionManager.defaultReadyRuntime();
      return runtime
        ? runtime.herdr.ping()
        : new HerdrClient(config.socketPath).ping();
    },
    guard: () => herdrSetupGuardForProfile(config, defaultConnectionProfile()),
    upgrade: {
      worldVersion: config.appVersion,
      server: () => {
        const profile = defaultConnectionProfile();
        if (profile?.type !== "local") return undefined;
        const client = () => new HerdrClient(profile.control_socket_path);
        return {
          socketPath: profile.control_socket_path,
          ping: () => client().ping(),
          call: (method, params, timeoutMs) =>
            client().call(method, params, timeoutMs),
        };
      },
    },
  });
}
