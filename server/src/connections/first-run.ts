import type { ServerConfig } from "../config/server-config";
import type { Logger } from "../utils/logger";
import { sanitizeConnectionError } from "./manager";
import { startupConnectionSettings } from "./profile-creation";
import { loadConnectionProfileBootstrap } from "./profile-service";
import { STARTUP_DEFAULT_CONNECTION_ID } from "./types";
import {
  discoverLocalCoreConnection,
  type LocalDiscoveryOptions,
} from "./local-discovery";
import {
  CONNECTION_PROFILE_FILE_VERSION,
  type PersistedConnectionRegistry,
} from "./profiles";

/** Initialize only fresh connection state; saved and explicit choices win. */
export async function initializeConnectionProfiles(
  args: Parameters<typeof loadConnectionProfileBootstrap>[0] & {
    discovery?: LocalDiscoveryOptions;
  },
) {
  return args.store.withOwnership(async () => {
    const bootstrap = loadConnectionProfileBootstrap(args);
    if (bootstrap.persistedRegistry || bootstrap.explicitStartupOverride)
      return bootstrap;
    const profile = discoverLocalCoreConnection(args.discovery);
    if (!profile) return bootstrap;
    const registry: PersistedConnectionRegistry = {
      version: CONNECTION_PROFILE_FILE_VERSION,
      default_connection_id: profile.id,
      profiles: [profile],
    };
    await args.store.save(registry);
    return {
      defaultConnectionId: profile.id,
      explicitStartupOverride: false,
      persistedRegistry: registry,
      registrations: [{ profile, readOnly: false }],
    };
  });
}

/**
 * The service's connection profiles at start. An unreadable registry is
 * preserved untouched: only the startup profile runs, read-only.
 */
export async function bootstrapConnectionProfiles(
  config: ServerConfig,
  store: Parameters<typeof initializeConnectionProfiles>[0]["store"],
  logger: Pick<Logger, "error">,
) {
  const { startupDefaultProfile, explicitStartupOverride } =
    startupConnectionSettings(config);
  try {
    return await initializeConnectionProfiles({
      store,
      startupProfile: startupDefaultProfile,
      explicitStartupOverride,
    });
  } catch (error) {
    const registryLoadError = sanitizeConnectionError(error);
    logger.error("invalid connection registry preserved", {
      error: registryLoadError,
      profile_mutations: "disabled",
    });
    return {
      defaultConnectionId: STARTUP_DEFAULT_CONNECTION_ID,
      explicitStartupOverride,
      persistedRegistry: null,
      registryLoadError,
      registrations: [
        { profile: startupDefaultProfile, readOnly: true as const },
      ],
    };
  }
}
