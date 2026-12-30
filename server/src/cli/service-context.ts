import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { findAuthToken } from "../config/auth-token";
import { VaultUnavailableError } from "../vault/vault";
import { assertSafeDataPath, dataRoot } from "../config/data-paths";
import { worldEnv } from "../config/environment";
import {
  browserUrlFor,
  getLanIPs,
  herdrConfigDir,
  isAnyHost,
  resolveHerdrSocketPaths,
  withLoginToken,
} from "../config/server-config";
import {
  DEFAULT_SERVICE_ENV_FILE,
  resolveServicePaths,
  resolveServicePlatform,
  type ServicePaths,
  type ServicePlatform,
} from "../config/service-definitions";
import {
  parseServiceEnvironment,
  prepareServiceAccess,
  serviceTokenPath,
  worldServiceStatus,
  runServiceCommand,
} from "../config/service-manager";
import type { CliContext, CliRuntime } from "./command";

/** Where the managed service's environment file lives, read but not parsed. */
export interface ServiceConfigFile {
  platform: ServicePlatform;
  paths: ServicePaths;
  /** World-owned paths; never an upstream or legacy product directory. */
  legacyPaths: ServicePaths;
  /** The World environment file. */
  configPath: string;
  configExists: boolean;
  /** File contents, or the default template when the file does not exist. */
  contents: string;
  homeDir: string;
}

/** The managed service's configuration as the service process will see it. */
export interface ServiceSetup extends ServiceConfigFile {
  env: Record<string, string>;
  /** The data folder: the CLI's own HERDR_WORLD_DATA_DIR, then the service's. */
  dataRoot?: string;
}

/**
 * The private data directory of the runtime's user, never the test runner's:
 * the CLI's own HERDR_WORLD_DATA_DIR, then the service environment's.
 */
export function runtimeDataRoot(
  runtime: CliRuntime,
  serviceEnv: Record<string, string> = {},
): string {
  return dataRoot(runtime.homeDir, runtime.platform, runtime.appDataDir, {
    HERDR_WORLD_DATA_DIR:
      worldEnv("DATA_DIR", runtime.env) ?? worldEnv("DATA_DIR", serviceEnv),
  });
}

export function connectionRegistryPath(
  runtime: CliRuntime,
  env: Record<string, string>,
): string {
  return (
    worldEnv("CONNECTIONS_PATH", runtime.env) ??
    worldEnv("CONNECTIONS_PATH", env) ??
    join(runtimeDataRoot(runtime, env), "connections.json")
  );
}

/** Herdr sockets the service resolves from its environment file. */
export function serviceHerdrSockets(
  runtime: CliRuntime,
  env: Record<string, string>,
) {
  return resolveHerdrSocketPaths({
    socketPath: env.HERDR_SOCKET_PATH,
    clientSocketPath: env.HERDR_CLIENT_SOCKET_PATH,
    sshHost: env.HERDR_SSH_HOST,
    session: env.HERDR_SESSION,
    herdrDir: herdrConfigDir(
      runtime.platform,
      runtime.appDataDir,
      runtime.homeDir,
      { XDG_CONFIG_HOME: env.XDG_CONFIG_HOME ?? runtime.env.XDG_CONFIG_HOME },
    ),
  });
}

export function serviceRuntime(runtime: CliRuntime) {
  return {
    platform: runtime.platform,
    homeDir: runtime.homeDir,
    appDataDir: runtime.appDataDir,
    execPath: runtime.execPath,
    argv: runtime.argv,
    uid: runtime.uid,
    env: runtime.env,
  };
}

/**
 * Locate and read the environment file without parsing it, so commands that
 * repair a broken file still work. Throws only for unsupported platforms and
 * unreadable or unsafe paths.
 */
export function locateServiceConfig(runtime: CliRuntime): ServiceConfigFile {
  const platform = resolveServicePlatform(runtime.platform);
  const paths = resolveServicePaths(
    platform,
    runtime.homeDir,
    runtime.appDataDir,
  );
  const configPath = paths.config;
  assertSafeDataPath(configPath);
  const configExists = existsSync(configPath);
  return {
    platform,
    paths,
    legacyPaths: paths,
    configPath,
    configExists,
    contents: configExists
      ? readFileSync(configPath, "utf8")
      : DEFAULT_SERVICE_ENV_FILE,
    homeDir: runtime.homeDir,
  };
}

/** Also throws when the env file has entries the service could not load. */
export function readServiceSetup(runtime: CliRuntime): ServiceSetup {
  const file = locateServiceConfig(runtime);
  const env = parseServiceEnvironment(
    file.contents,
    file.configPath,
    file.platform,
    file.homeDir,
  );
  return { ...file, env, dataRoot: runtimeDataRoot(runtime, env) };
}

export interface ServiceAccessInfo {
  host: string;
  port: number;
  tls: boolean;
  auth: "password" | "token";
  /** Present when the generated token exists and is valid. */
  token?: string;
  /** Why the token can't be read: invalid, or World's vault is locked. */
  tokenError?: string;
  /** The token is in World's vault, which is locked or can't be opened. */
  tokenInVault?: boolean;
  tokenPath: string;
  pinEnabled: boolean;
}

/**
 * The World-owned generated token, in the data folder the CLI resolves
 * (runtimeDataRoot); no upstream credential fallback.
 */
export function generatedTokenPath(setup: ServiceSetup): string {
  return setup.dataRoot
    ? join(setup.dataRoot, "auth-token")
    : serviceTokenPath(setup.configPath, worldEnv("DATA_DIR", setup.env));
}

/** Where a World started by hand listens by default (server-config.ts). */
const HAND_STARTED_HOST = "127.0.0.1";

/** Validated access settings plus the existing token; never creates one. */
export function readServiceAccess(setup: ServiceSetup): ServiceAccessInfo {
  const access = prepareServiceAccess(
    setup.configPath,
    setup.contents,
    setup.platform,
    setup.homeDir,
  );
  const tokenPath = generatedTokenPath(setup);
  let token: string | undefined;
  let tokenError: string | undefined;
  let tokenInVault = false;
  if (!access.usesFixedPassword) {
    // Report rather than throw, so `auth rotate` can replace a broken token.
    try {
      token = findAuthToken(tokenPath);
    } catch (error) {
      tokenError = (error as Error).message;
      tokenInVault = error instanceof VaultUnavailableError;
    }
  }
  return {
    // Without a service file, a World here was started by hand, and a
    // hand-started World listens only on this computer unless --host says
    // otherwise; the service template's all-interfaces HOST is not its own.
    host: setup.configExists ? access.host : HAND_STARTED_HOST,
    port: access.port,
    tls: access.tls,
    auth: access.usesFixedPassword ? "password" : "token",
    token,
    tokenError,
    ...(tokenInVault ? { tokenInVault } : {}),
    tokenPath,
    pinEnabled: Boolean(worldEnv("PIN", setup.env)),
  };
}

export interface AccessUrls {
  local: string;
  lan: string[];
}

/** Login URLs for this machine and, on wildcard binds, every LAN address. */
export function accessUrls(
  access: ServiceAccessInfo,
  lanIPs: () => string[] = getLanIPs,
): AccessUrls {
  const withToken = (url: string) =>
    access.auth === "token" ? withLoginToken(url, access.token) : url;
  return {
    local: withToken(browserUrlFor(access.host, access.port, access.tls)),
    lan: isAnyHost(access.host)
      ? lanIPs().map((ip) =>
          withToken(browserUrlFor(ip, access.port, access.tls)),
        )
      : [],
  };
}

export function serviceStatus(context: CliContext) {
  return worldServiceStatus(
    context.runtime,
    context.runCommand,
    context.captureCommand,
  );
}

/**
 * Restart the managed service when it is running so a configuration change
 * takes effect. Returns the exit code, or null when nothing was running.
 */
export function restartRunningService(context: CliContext): number | null {
  const status = serviceStatus(context);
  if (!status.installed || !status.active) return null;
  const code = runServiceCommand(["service", "restart"], {
    runtime: serviceRuntime(context.runtime),
    runCommand: context.runCommand,
    log: context.log,
    error: context.error,
  });
  return typeof code === "number" ? code : 1;
}

/** Stop before an offline catalogue edit; start only after ownership is released. */
export function changeConnectionServiceState(
  context: CliContext,
  action: "stop" | "start",
): number {
  const setup = readServiceSetup(context.runtime);
  const { definition, taskName } = setup.paths;
  if (setup.platform === "systemd")
    return context.runCommand([
      "systemctl",
      "--user",
      action,
      basename(definition),
    ]);
  if (setup.platform === "windows-task") {
    if (!taskName) throw new Error("cannot determine the World task name");
    return context.runCommand([
      "schtasks.exe",
      action === "stop" ? "/End" : "/Run",
      "/TN",
      taskName,
    ]);
  }
  if (context.runtime.uid === undefined)
    throw new Error("cannot determine the current user id for launchd");
  const domain = `gui/${context.runtime.uid}`;
  return context.runCommand(
    action === "stop"
      ? ["launchctl", "bootout", `${domain}/${basename(definition, ".plist")}`]
      : ["launchctl", "bootstrap", domain, definition],
  );
}

/** The address a local client uses to reach the configured listener. */
export function probeUrl(
  access: Pick<ServiceAccessInfo, "host" | "port" | "tls">,
) {
  const host = isAnyHost(access.host)
    ? access.host === "::"
      ? "[::1]"
      : "127.0.0.1"
    : access.host.includes(":") && !access.host.startsWith("[")
      ? `[${access.host}]`
      : access.host;
  return `${access.tls ? "https" : "http"}://${host}:${access.port}/healthz`;
}

export type ListenerProbe = (
  access: Pick<ServiceAccessInfo, "host" | "port" | "tls">,
) => Promise<boolean>;

/** Whether a Herdr World listener answers its unauthenticated health check. */
export const probeListener: ListenerProbe = async (access) => {
  try {
    const response = await fetch(probeUrl(access), {
      redirect: "manual",
      signal: AbortSignal.timeout(2_000),
      // Health checks only identify the listener; self-signed local
      // certificates are common, and no credentials are sent.
      tls: { rejectUnauthorized: false },
    });
    const body = await response.text();
    return response.status === 200 && body === "Ok";
  } catch {
    return false;
  }
};
