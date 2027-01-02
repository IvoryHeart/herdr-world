import type {
  ConnectionManager,
  ConnectionRuntime,
  ConnectionRuntimeFactory,
} from "./manager";
import type { CoreConnectionSupport } from "./core-support";
import {
  isCoreProfile,
  isTmuxProfile,
  type ConnectionProfile,
  type CoreConnectionProfile,
  type TuiConnectionProfile,
} from "./profiles";
import type {
  ManagedConnectionProfile,
  TuiManagedProfile,
  ConnectionProfileListItem,
} from "./profile-service";
import { publicConnectionProfile } from "./profiles";
import { runtimeDescriptor } from "../../../shared/runtimeAbilities";
import type { RuntimeConnectionListItem } from "./profile-service";
import type { CoreConnectionListItem } from "./core-support";
import {
  ConnectionProbeError,
  retryableLocalSocketError,
} from "./profile-probe";
import { isSshAuthenticationFailure } from "../utils/auth-retry";
import { SshTunnelError } from "../terminal/ssh-tunnel";

export function profileRetryable(
  profile: ManagedConnectionProfile,
  error: unknown,
): boolean {
  return (
    (profile.type === "ssh" && isSshAuthenticationFailure(error)) ||
    (profile.type === "ssh" &&
      error instanceof SshTunnelError &&
      error.retryable) ||
    (error instanceof ConnectionProbeError && error.retryable) ||
    (isTmuxProfile(profile)
      ? profile.enabled
      : isCoreProfile(profile)
        ? (error as { retryable?: unknown } | null)?.retryable === true
        : profile.type === "local" && retryableLocalSocketError(error))
  );
}

export type ProfileRuntimeProvider = {
  kind: string;
  manager: ConnectionManager<ConnectionRuntime>;
  createRuntime(
    profile: ManagedConnectionProfile,
  ): ConnectionRuntimeFactory<ConnectionRuntime>;
  optIn?(
    profile: ManagedConnectionProfile,
    enabled: boolean,
  ): ConnectionProfile;
};

/** Provider registration owns profile schemas and factories; consumers route by ID. */
export function profileProvider(
  profile: ManagedConnectionProfile,
  args: {
    manager: ConnectionManager<ConnectionRuntime>;
    createRuntime(
      profile: TuiManagedProfile,
    ): ConnectionRuntimeFactory<ConnectionRuntime>;
    core?: CoreConnectionSupport<ConnectionRuntime>;
    providers?: readonly ProfileRuntimeProvider[];
  },
): ProfileRuntimeProvider {
  const kind = "runtime" in profile ? profile.runtime : "herdr";
  const registered = args.providers?.find((provider) => provider.kind === kind);
  if (registered) return registered;
  if (isCoreProfile(profile)) {
    const core = args.core;
    if (!core) throw new Error("herdr-core connections are not available");
    return {
      kind,
      manager: core.manager,
      createRuntime: (value) =>
        core.createRuntime(value as CoreConnectionProfile),
    };
  }
  if (kind !== "herdr")
    throw new Error(`Runtime provider is not registered: ${kind}`);
  return {
    kind,
    manager: args.manager,
    createRuntime: (value) => args.createRuntime(value as TuiManagedProfile),
  };
}

export function tuiCatalogue(
  manager: ConnectionManager<ConnectionRuntime>,
  entry: (id: string) => {
    profile: ManagedConnectionProfile;
    readOnly: boolean;
  },
): ConnectionProfileListItem[] {
  return manager.list().map((status) => {
    const found = entry(status.id);
    return {
      ...status,
      ...(publicConnectionProfile(
        found.profile,
        found.readOnly,
      ) as TuiConnectionProfile & { read_only: boolean }),
    };
  });
}

export function coreCatalogue(
  core: CoreConnectionSupport<ConnectionRuntime> | undefined,
  entry: (id: string) => {
    profile: ManagedConnectionProfile;
    readOnly: boolean;
  },
): CoreConnectionListItem[] {
  if (!core) return [];
  return core.manager.list().map((status) => {
    const found = entry(status.id);
    return {
      ...status,
      ...(publicConnectionProfile(
        found.profile,
        found.readOnly,
      ) as CoreConnectionProfile & { read_only: boolean }),
      observation: core.observation?.(status.id) ?? null,
    };
  });
}

export function runtimeCatalogue(
  ids: Iterable<string>,
  item: (id: string) => RuntimeConnectionListItem,
) {
  return [...ids].map((id) => {
    const row = item(id);
    return {
      ...row,
      support: runtimeDescriptor("runtime" in row ? row.runtime : undefined),
    };
  });
}
export function optedInProfile(
  profile: ConnectionProfile,
  provider: ProfileRuntimeProvider,
  enabled: unknown,
): ConnectionProfile {
  if (typeof enabled !== "boolean")
    throw new Error("Runtime and enabled flag required");
  if (!provider.optIn) throw new Error("This runtime has no opt-in setting");
  return provider.optIn(profile, enabled);
}
export async function testCoreProfile(
  core: CoreConnectionSupport<ConnectionRuntime> | undefined,
  profile: CoreConnectionProfile,
) {
  if (!core) throw new Error("herdr-core connections are not available");
  if (!core.test) throw new Error("herdr-core connections cannot be tested");
  return core.test(profile);
}
