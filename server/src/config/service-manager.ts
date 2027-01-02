import {
  chmodSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import {
  DEFAULT_SERVICE_ENV_FILE,
  GENERATED_MARKER,
  renderLaunchdService,
  renderSystemdService,
  renderWindowsTaskDefinition,
  resolveServicePaths,
  resolveServicePlatform,
  SERVICE_LABEL,
  type ServicePlatform,
  type ServicePaths,
} from "./service-definitions";
import { serviceStart, unchangedServiceDefinition } from "./service-start";
import { publishDataFile } from "./data-paths";
import { resolveLaunchdEnvironment } from "./launchd-environment";
import { worldEnv } from "./environment";
import {
  isWorldServiceDefinition,
  launchdServiceLabel,
  worldServiceDefinitions,
} from "./service-discovery";
import { stableServiceExecutable } from "./service-executable";
import { automaticServiceInstallAllowed } from "./service-install-admission";
import { describeListenerStartError } from "../connections/startup";
import {
  assertValidAuthPassword,
  assertValidAuthPin,
  loadOrCreateAuthToken,
} from "./auth-token";
import {
  browserUrlFor,
  getLanIPs,
  isAnyHost,
  loadServerTls,
  withLoginToken,
} from "./server-config";

import {
  parseServiceCommand,
  serviceHelp,
  type ParsedServiceCommand,
  type ServiceAction,
} from "./service-command";

export const SERVICE_COMMAND_CONTINUE = Symbol("service-command-continue");

export interface ServiceRuntime {
  platform: string;
  homeDir: string;
  appDataDir?: string;
  execPath: string;
  argv: string[];
  uid?: number;
  env?: Record<string, string | undefined>;
}

export type RunCommand = (
  argv: string[],
  options?: { quiet?: boolean },
) => number;

export interface ServiceCommandDependencies {
  runtime?: ServiceRuntime;
  runCommand?: RunCommand;
  captureCommand?: CaptureCommand;
  getLanIPs?: () => string[];
  log?: (message: string) => void;
  error?: (message: string) => void;
  /**
   * Whether a person reads the output in a terminal. Only then is the login
   * token printed: launchd, systemd, Homebrew and a service self-repair write
   * stdout to log files. Defaults to whether stdout is a TTY.
   */
  interactive?: boolean;
  /** Throws on a port another program holds: systemd binds after install. */
  checkListener?: ListenerCheck;
  /** Startup repair updates the definition without stopping its own systemd unit. */
  start?: boolean;
}
type ListenerCheck = (host: string, port: number, loaded?: boolean) => void;

export function defaultRunCommand(
  argv: string[],
  options: { quiet?: boolean } = {},
): number {
  const result = Bun.spawnSync(argv, {
    stdin: "inherit",
    stdout: options.quiet ? "ignore" : "inherit",
    stderr: options.quiet ? "ignore" : "inherit",
  });
  return result.exitCode ?? 1;
}

function ensureStandaloneBinary(runtime: ServiceRuntime): string {
  const invoked = runtime.argv[1] ?? "";
  const executable = basename(runtime.execPath).toLowerCase();
  if (
    executable === "bun" ||
    executable === "bun.exe" ||
    invoked.endsWith("src/index.ts")
  ) {
    throw new Error(
      "service install requires the standalone herdr-world binary",
    );
  }
  return stableServiceExecutable(runtime.execPath);
}

const WINDOWS_TASK_NOT_FOUND_EXIT_CODE = 3;
const WINDOWS_TASK_INACTIVE_EXIT_CODE = 4;
// launchctl print returns 113 (service not found), not a generic query failure.
const LAUNCHD_SERVICE_NOT_FOUND_EXIT_CODE = 113;

type WindowsTaskQuery =
  | { status: "exists"; active: boolean }
  | { status: "missing" }
  | { status: "error"; code: number };

function windowsTaskName(paths: { taskName?: string }): string {
  if (!paths.taskName) throw new Error("Windows service task name is missing");
  return paths.taskName;
}

function powershellLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

export function queryWindowsTask(
  taskName: string,
  runCommand: RunCommand,
): WindowsTaskQuery {
  const task = powershellLiteral(taskName);
  const script = `try { $taskInfo = Get-ScheduledTask -TaskName ${task} -ErrorAction Stop; if ($taskInfo.State -eq 'Running') { exit 0 }; exit ${WINDOWS_TASK_INACTIVE_EXIT_CODE} } catch { if ($_.FullyQualifiedErrorId -like 'CmdletizationQuery_NotFound_TaskName*') { exit ${WINDOWS_TASK_NOT_FOUND_EXIT_CODE} }; Write-Error $_; exit 1 }`;
  const code = runCommand([
    "powershell.exe",
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    script,
  ]);
  if (code === 0 || code === WINDOWS_TASK_INACTIVE_EXIT_CODE) {
    return { status: "exists", active: code === 0 };
  }
  if (code === WINDOWS_TASK_NOT_FOUND_EXIT_CODE) {
    return { status: "missing" };
  }
  return { status: "error", code };
}

export function registerWindowsTask(
  definitionPath: string,
  runCommand: RunCommand,
): number {
  return runCommand([
    "powershell.exe",
    "-NoProfile",
    "-NonInteractive",
    "-ExecutionPolicy",
    "Bypass",
    "-File",
    definitionPath,
  ]);
}

function waitForWindowsTaskStop(
  taskName: string,
  runCommand: RunCommand,
): number {
  const task = powershellLiteral(taskName);
  const script = `$deadline = (Get-Date).AddSeconds(15); while ((Get-Date) -lt $deadline) { try { $taskInfo = Get-ScheduledTask -TaskName ${task} -ErrorAction Stop } catch { if ($_.FullyQualifiedErrorId -like 'CmdletizationQuery_NotFound_TaskName*') { exit 0 }; Write-Error $_; exit 1 }; if ($taskInfo.State -ne 'Running') { exit 0 }; Start-Sleep -Milliseconds 100 }; Write-Error 'scheduled task did not stop within 15 seconds'; exit 1`;
  return runCommand([
    "powershell.exe",
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    script,
  ]);
}

export function restartWindowsTask(
  taskName: string,
  runCommand: RunCommand,
): number {
  runCommand(["schtasks.exe", "/End", "/TN", taskName], { quiet: true });
  const waitCode = waitForWindowsTaskStop(taskName, runCommand);
  if (waitCode !== 0) return waitCode;
  return runCommand(["schtasks.exe", "/Run", "/TN", taskName]);
}

function assertServiceDefinitionWritable(path: string, force: boolean) {
  if (existsSync(path)) {
    const existing = readFileSync(path, "utf8");
    if (!existing.includes(GENERATED_MARKER) && !force) {
      throw new Error(
        `${path} was not generated by herdr-world; rerun with --force to replace it`,
      );
    }
  }
}

function writeServiceDefinition(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  const temporaryPath = `${path}.tmp-${process.pid}`;
  try {
    writeFileSync(temporaryPath, content, { mode: 0o644 });
    renameSync(temporaryPath, path);
  } finally {
    rmSync(temporaryPath, { force: true });
  }
}

function ensureEnvironmentFile(path: string): boolean {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const created = !existsSync(path);
  if (created) publishDataFile(path, DEFAULT_SERVICE_ENV_FILE);
  chmodSync(path, 0o600);
  return created;
}

function decodeEnvironmentValue(rawValue: string): string {
  const quote = rawValue[0];
  return rawValue.length >= 2 &&
    (quote === "'" || quote === '"') &&
    rawValue.at(-1) === quote
    ? rawValue.slice(1, -1)
    : rawValue;
}

function readEnvironmentValue(
  contents: string,
  name: string,
): string | undefined {
  let value: string | undefined;
  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(
      new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=\\s*(.*?)\\s*$`),
    );
    if (!match) continue;
    value = decodeEnvironmentValue(match[1] ?? "");
  }
  return value;
}

function parseEnvironmentEntries(
  contents: string,
  path: string,
): Record<string, string> {
  const values: Record<string, string> = Object.create(null);
  for (const [index, line] of contents.split(/\r?\n/).entries()) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = line.match(
      /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/,
    );
    if (!match) {
      throw new Error(`invalid environment entry at ${path}:${index + 1}`);
    }
    values[match[1]] = decodeEnvironmentValue(match[2] ?? "");
  }
  return values;
}

/** Read the values a managed service will receive, without executing anything. */
export function parseServiceEnvironment(
  contents: string,
  path: string,
  platform: ServicePlatform,
  homeDir: string,
): Record<string, string> {
  if (platform !== "launchd") return parseEnvironmentEntries(contents, path);
  const values = resolveLaunchdEnvironment(contents, path, homeDir);
  // HOME is only a predefined expansion source, not a configured setting.
  if (!/^\s*(?:export\s+)?HOME\s*=/m.test(contents)) delete values.HOME;
  return values;
}

function loadServiceEnvironmentFile(path: string) {
  Object.assign(
    process.env,
    parseEnvironmentEntries(readFileSync(path, "utf8"), path),
  );
}

export interface ServiceAccess {
  host: string;
  port: number;
  token?: string;
  tokenPath?: string;
  usesFixedPassword: boolean;
  tls: boolean;
}

/** Validate the access settings of a service environment file. */
export function prepareServiceAccess(
  configPath: string,
  contents: string,
  platform: ServicePlatform,
  homeDir: string,
): ServiceAccess {
  const environment =
    platform === "launchd"
      ? resolveLaunchdEnvironment(contents, configPath, homeDir)
      : undefined;
  const readValue = (name: string) =>
    environment ? environment[name] : readEnvironmentValue(contents, name);
  const password = readValue("HERDR_WORLD_PASSWORD") ?? "";
  if (password) assertValidAuthPassword(password);
  const pin = readValue("HERDR_WORLD_PIN") ?? "";
  if (pin) assertValidAuthPin(pin);

  const host = readValue("HOST") ?? "127.0.0.1";
  const port = Number(readValue("PORT") ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65_535)
    throw new Error(`invalid PORT in ${configPath}`);
  const tls = Boolean(
    loadServerTls(
      readValue("HERDR_WORLD_TLS_CERT"),
      readValue("HERDR_WORLD_TLS_KEY"),
    ),
  );
  return {
    host,
    port,
    tls,
    usesFixedPassword: password.length > 0,
    tokenPath: serviceTokenPath(configPath, readValue("HERDR_WORLD_DATA_DIR")),
  };
}

/**
 * The generated login token of a service: in its data folder, beside its
 * environment file unless HERDR_WORLD_DATA_DIR moves it.
 */
export function serviceTokenPath(
  configPath: string,
  dataDir: string | undefined,
): string {
  return join(dataDir ? resolve(dataDir) : dirname(configPath), "auth-token");
}

function printServiceAccess(
  access: ServiceAccess,
  resolveLanIPs: () => string[],
  log: (message: string) => void,
  interactive: boolean,
) {
  if (access.usesFixedPassword) {
    log("Authentication: fixed password from the service config");
    log(`Open: ${browserUrlFor(access.host, access.port, access.tls)}`);
    return;
  }
  // Output that is not a terminal ends up in a log file; it never gets the
  // token, only where to find it.
  const token = interactive ? access.token : undefined;
  if (token) log(`Login token: ${token}`);
  log(`Token file: ${access.tokenPath}`);
  log(
    `Open: ${withLoginToken(browserUrlFor(access.host, access.port, access.tls), token)}`,
  );
  if (isAnyHost(access.host)) {
    for (const ip of resolveLanIPs()) {
      log(
        `LAN: ${withLoginToken(`${access.tls ? "https" : "http"}://${ip}:${access.port}`, token)}`,
      );
    }
  }
  if (!token) {
    log("Run `herdr-world url` in a terminal for a link that signs in.");
  }
}

/**
 * Service log files are owner-only, like the token file: create them before
 * the service manager does (with its default umask) and tighten older ones.
 */
function restrictServiceLogs(paths: ServicePaths) {
  for (const path of [paths.stdoutLog, paths.stderrLog]) {
    if (!path) continue;
    mkdirSync(dirname(path), { recursive: true });
    closeSync(openSync(path, "a", 0o600));
    chmodSync(path, 0o600);
  }
}

function assertListenerAvailable(
  host: string,
  port: number,
  previousJobLoaded = false,
): void {
  // launchctl bootout can return before the previous process releases its port.
  const deadline = Date.now() + (previousJobLoaded ? 5_000 : 0);
  for (;;) {
    try {
      const listener = Bun.listen({
        hostname: host,
        port,
        exclusive: true,
        socket: { data() {} },
      });
      listener.stop(true);
      return;
    } catch (cause) {
      const error = describeListenerStartError(cause, host, port);
      if (
        !error.message.startsWith("Cannot listen on ") ||
        Date.now() >= deadline
      ) {
        throw error;
      }
      Bun.sleepSync(100);
    }
  }
}

function installService(
  platform: ServicePlatform,
  runtime: ServiceRuntime,
  force: boolean,
  runCommand: RunCommand,
  resolveLanIPs: () => string[],
  log: (message: string) => void,
  interactive: boolean,
  checkListener: ListenerCheck | undefined,
  start = true,
): number {
  const binaryPath = ensureStandaloneBinary(runtime);
  if (platform === "launchd" && runtime.uid === undefined) {
    throw new Error("cannot determine the current user id for launchd");
  }
  const paths = resolveServicePaths(
    platform,
    runtime.homeDir,
    runtime.appDataDir,
  );
  if (platform === "windows-task") {
    const taskName = windowsTaskName(paths);
    const taskQuery = queryWindowsTask(taskName, runCommand);
    if (taskQuery.status === "error") return taskQuery.code;
    if (
      taskQuery.status === "exists" &&
      !existsSync(paths.definition) &&
      !force
    ) {
      throw new Error(
        `scheduled task ${taskName} already exists; rerun with --force to replace it`,
      );
    }
  }
  assertServiceDefinitionWritable(paths.definition, force);
  const previousDefinition = existsSync(paths.definition)
    ? readFileSync(paths.definition, "utf8")
    : undefined;
  const preserveDefinition =
    platform !== "windows-task" &&
    previousDefinition !== undefined &&
    !force &&
    !unchangedServiceDefinition(previousDefinition, platform, paths);
  if (preserveDefinition) {
    log(`Preserved edited service definition: ${paths.definition}`);
    const currentStart = serviceStart(previousDefinition, platform);
    if (currentStart.migrationHint) log(currentStart.migrationHint);
    if (!start) return 0;
  }

  // Validate effective configuration before changing files or stopping a job.
  const access = prepareServiceAccess(
    paths.config,
    existsSync(paths.config)
      ? readFileSync(paths.config, "utf8")
      : DEFAULT_SERVICE_ENV_FILE,
    platform,
    runtime.homeDir,
  );
  const environmentCreated = ensureEnvironmentFile(paths.config);
  if (!access.usesFixedPassword) {
    access.token = loadOrCreateAuthToken(access.tokenPath!);
  }
  restrictServiceLogs(paths);
  const unit = basename(paths.definition);
  const isActive = ["systemctl", "--user", "is-active", "--quiet", unit];
  if (
    start &&
    platform === "systemd" &&
    checkListener &&
    runCommand(isActive) !== 0
  )
    checkListener(access.host, access.port);
  const definition =
    platform === "systemd"
      ? renderSystemdService(binaryPath, paths.config)
      : platform === "launchd"
        ? renderLaunchdService(binaryPath, paths)
        : renderWindowsTaskDefinition(binaryPath, paths);
  if (!start && previousDefinition === definition) return 0;
  if (!preserveDefinition) writeServiceDefinition(paths.definition, definition);

  if (!start) {
    log(`Updated service definition without starting: ${paths.definition}`);
    if (platform !== "systemd") return 0;
    const code = runCommand(["systemctl", "--user", "daemon-reload"]);
    // Keep a failed startup repair retryable: disk must not claim migration
    // when the manager still holds the old command.
    if (code !== 0 && previousDefinition !== undefined)
      writeServiceDefinition(paths.definition, previousDefinition);
    return code;
  }
  let code: number;
  if (platform === "systemd") {
    code = runCommand(["systemctl", "--user", "daemon-reload"]);
    if (code === 0) {
      code = runCommand([
        "systemctl",
        "--user",
        "enable",
        "herdr-world.service",
      ]);
    }
    if (code === 0) {
      // `enable --now` does not restart an already-active service after its
      // definition changes. An explicit restart makes reinstall deterministic.
      code = runCommand([
        "systemctl",
        "--user",
        "restart",
        "herdr-world.service",
      ]);
    }
  } else if (platform === "launchd") {
    const domain = `gui/${runtime.uid}`;
    const service = `${domain}/${SERVICE_LABEL}`;
    const loaded =
      runCommand(["launchctl", "print", service], { quiet: true }) === 0;
    if (loaded) {
      code = runCommand(["launchctl", "bootout", service]);
    } else {
      code = 0;
    }
    if (code === 0) {
      // A successful bootstrap only registers the job; a bind failure may be
      // reported later by the child process. Reject an occupied port first.
      checkListener?.(access.host, access.port, loaded);
      code = runCommand(["launchctl", "bootstrap", domain, paths.definition]);
    }
  } else {
    code = registerWindowsTask(paths.definition, runCommand);
    if (code === 0) {
      code = restartWindowsTask(windowsTaskName(paths), runCommand);
    }
  }

  if (code === 0) {
    log(`Installed ${platform} service: ${paths.definition}`);
    log(
      environmentCreated
        ? `Created service config: ${paths.config}`
        : `Preserved service config: ${paths.config}`,
    );
    printServiceAccess(access, resolveLanIPs, log, interactive);
  }
  return code;
}

function uninstallService(
  platform: ServicePlatform,
  runtime: ServiceRuntime,
  paths: ServicePaths,
  runCommand: RunCommand,
  log: (message: string) => void,
): number {
  const definitionExists = existsSync(paths.definition);
  if (!definitionExists && platform !== "windows-task") {
    log(`No managed ${platform} service found: ${paths.definition}`);
    log(`Preserved service config: ${paths.config}`);
    return 0;
  }
  if (
    definitionExists &&
    !isWorldServiceDefinition(readFileSync(paths.definition, "utf8"))
  ) {
    throw new Error(
      `${paths.definition} was not generated by herdr-world and will not be removed`,
    );
  }
  if (platform === "systemd") {
    const stopCode = runCommand([
      "systemctl",
      "--user",
      "disable",
      "--now",
      basename(paths.definition),
    ]);
    if (stopCode !== 0) return stopCode;
    const backupPath = `${paths.definition}.uninstall-${process.pid}`;
    if (existsSync(backupPath))
      throw new Error(`service backup already exists: ${backupPath}`);
    renameSync(paths.definition, backupPath);
    try {
      const code = runCommand(["systemctl", "--user", "daemon-reload"]);
      if (code !== 0) return code;
      rmSync(backupPath);
    } finally {
      if (existsSync(backupPath)) renameSync(backupPath, paths.definition);
    }
  } else if (platform === "launchd") {
    if (runtime.uid === undefined) {
      throw new Error("cannot determine the current user id for launchd");
    }
    const service = `gui/${runtime.uid}/${launchdServiceLabel(readFileSync(paths.definition, "utf8"), paths.definition)}`;
    const queryCode = runCommand(["launchctl", "print", service], {
      quiet: true,
    });
    if (queryCode !== 0 && queryCode !== LAUNCHD_SERVICE_NOT_FOUND_EXIT_CODE)
      return queryCode;
    if (queryCode === 0) {
      const stopCode = runCommand(["launchctl", "bootout", service]);
      if (stopCode !== 0) return stopCode;
    }
    rmSync(paths.definition, { force: true });
  } else {
    const taskName = windowsTaskName(paths);
    const taskQuery = queryWindowsTask(taskName, runCommand);
    if (taskQuery.status === "error") return taskQuery.code;
    const taskExists = taskQuery.status === "exists";
    if (!definitionExists && !taskExists) {
      log(`No managed ${platform} service found: ${paths.definition}`);
      log(`Preserved service config: ${paths.config}`);
      return 0;
    }
    if (taskExists) {
      runCommand(["schtasks.exe", "/End", "/TN", taskName], {
        quiet: true,
      });
      const waitCode = waitForWindowsTaskStop(taskName, runCommand);
      if (waitCode !== 0) return waitCode;
      const deleteCode = runCommand([
        "schtasks.exe",
        "/Delete",
        "/TN",
        taskName,
        "/F",
      ]);
      if (deleteCode !== 0) {
        const afterDelete = queryWindowsTask(taskName, runCommand);
        if (afterDelete.status === "error") return afterDelete.code;
        if (afterDelete.status === "exists") return deleteCode;
      }
    }
    rmSync(paths.definition, { force: true });
  }
  log(`Removed ${platform} service: ${paths.definition}`);
  log(`Preserved service config: ${paths.config}`);
  return 0;
}

function runServiceAction(
  action: Exclude<ServiceAction, "install" | "uninstall">,
  platform: ServicePlatform,
  runtime: ServiceRuntime,
  paths: ServicePaths,
  runCommand: RunCommand,
): number {
  const serviceName = basename(paths.definition, ".plist");
  if (action === "reload") {
    if (!existsSync(paths.definition)) {
      throw new Error(
        `cannot reload missing ${platform} service: ${paths.definition}`,
      );
    }
    if (platform === "systemd") {
      const reloadCode = runCommand(["systemctl", "--user", "daemon-reload"]);
      if (reloadCode !== 0) return reloadCode;
      return runCommand(["systemctl", "--user", "restart", serviceName]);
    }
    if (platform === "windows-task") {
      const registerCode = registerWindowsTask(paths.definition, runCommand);
      return registerCode === 0
        ? restartWindowsTask(windowsTaskName(paths), runCommand)
        : registerCode;
    }
    if (runtime.uid === undefined) {
      throw new Error("cannot determine the current user id for launchd");
    }
    const domain = `gui/${runtime.uid}`;
    const service = `${domain}/${serviceName}`;
    const queryCode = runCommand(["launchctl", "print", service], {
      quiet: true,
    });
    if (queryCode !== 0 && queryCode !== LAUNCHD_SERVICE_NOT_FOUND_EXIT_CODE)
      return queryCode;
    if (queryCode === 0) {
      const bootoutCode = runCommand(["launchctl", "bootout", service]);
      if (bootoutCode !== 0) return bootoutCode;
    }
    return runCommand(["launchctl", "bootstrap", domain, paths.definition]);
  }
  if (platform === "systemd") {
    return runCommand(
      action === "status"
        ? ["systemctl", "--user", "--no-pager", "status", serviceName]
        : ["systemctl", "--user", "restart", serviceName],
    );
  }
  if (platform === "windows-task") {
    const taskName = windowsTaskName(paths);
    return action === "status"
      ? runCommand([
          "schtasks.exe",
          "/Query",
          "/TN",
          taskName,
          "/V",
          "/FO",
          "LIST",
        ])
      : restartWindowsTask(taskName, runCommand);
  }
  if (runtime.uid === undefined) {
    throw new Error("cannot determine the current user id for launchd");
  }
  const service = `gui/${runtime.uid}/${serviceName}`;
  return runCommand(
    action === "status"
      ? ["launchctl", "print", service]
      : ["launchctl", "kickstart", "-k", service],
  );
}

export type CaptureCommand = (argv: string[]) => {
  code: number;
  stdout: string;
};

export const defaultCaptureCommand: CaptureCommand = (argv) => {
  const result = Bun.spawnSync(argv, { stdout: "pipe", stderr: "ignore" });
  return { code: result.exitCode ?? 1, stdout: result.stdout.toString() };
};

/**
 * `launchctl print` succeeds for any loaded job, including one that crashed
 * or is throttled. The job's own state is its first one-tab `state =` line;
 * nested sections are indented further.
 */
export function launchdJobRunning(printed: string): boolean {
  return /^\tstate = (\S+)$/m.exec(printed)?.[1] === "running";
}

/**
 * Whether the service definition that `service` commands manage exists and
 * its manager runs the World-owned definition.
 */
export function worldServiceStatus(
  runtime: Pick<
    ServiceRuntime,
    "platform" | "homeDir" | "appDataDir" | "uid" | "execPath"
  >,
  runCommand: RunCommand = defaultRunCommand,
  captureCommand: CaptureCommand = defaultCaptureCommand,
) {
  const platform = resolveServicePlatform(runtime.platform);
  const paths = resolveServicePaths(
    platform,
    runtime.homeDir,
    runtime.appDataDir,
  );
  const installed = existsSync(paths.definition);
  const status = (active: boolean) => ({
    installed,
    active,
    definition: paths.definition,
    ...serviceStart(
      installed ? readFileSync(paths.definition, "utf8") : undefined,
      platform,
    ),
  });
  if (!installed) return status(false);
  if (platform === "systemd") {
    return status(
      runCommand(
        [
          "systemctl",
          "--user",
          "is-active",
          "--quiet",
          basename(paths.definition),
        ],
        { quiet: true },
      ) === 0,
    );
  }
  if (platform === "launchd") {
    if (runtime.uid === undefined) return status(false);
    const printed = captureCommand([
      "launchctl",
      "print",
      `gui/${runtime.uid}/${basename(paths.definition, ".plist")}`,
    ]);
    return status(printed.code === 0 && launchdJobRunning(printed.stdout));
  }
  const query = queryWindowsTask(windowsTaskName(paths), (argv, options) =>
    runCommand(argv, { ...options, quiet: true }),
  );
  return status(query.status === "exists" && query.active);
}

export function runServiceCommand(
  args: string[],
  dependencies: ServiceCommandDependencies = {},
): number | null | typeof SERVICE_COMMAND_CONTINUE {
  const log = dependencies.log ?? console.log;
  const error = dependencies.error ?? console.error;
  let command: ParsedServiceCommand | null;
  try {
    command = parseServiceCommand(args);
    if (!command) return null;
    if (command.action === "help") {
      log(serviceHelp());
      return 0;
    }
    if (command.action === "run") {
      if (command.configPath) loadServiceEnvironmentFile(command.configPath);
      if (command.configPath && worldEnv("RESTART_SUPERVISOR") === undefined) {
        process.env.HERDR_WORLD_RESTART_SUPERVISOR = "1";
      }
      return SERVICE_COMMAND_CONTINUE;
    }

    const runtime: ServiceRuntime = dependencies.runtime ?? {
      platform: process.platform,
      homeDir: homedir(),
      appDataDir: process.env.APPDATA,
      execPath: process.execPath,
      argv: process.argv,
      uid: process.getuid?.(),
      env: process.env,
    };
    const runCommand = dependencies.runCommand ?? defaultRunCommand;
    if (
      command.automatic &&
      !automaticServiceInstallAllowed(
        runtime,
        dependencies.captureCommand ?? defaultCaptureCommand,
        () =>
          worldServiceStatus(runtime, runCommand, dependencies.captureCommand),
        log,
      )
    ) {
      return 0;
    }
    const platform = resolveServicePlatform(runtime.platform);
    if (command.action === "install") {
      const code = installService(
        platform,
        runtime,
        command.force,
        runCommand,
        dependencies.getLanIPs ?? getLanIPs,
        log,
        dependencies.interactive ?? process.stdout.isTTY === true,
        dependencies.checkListener ??
          (runCommand === defaultRunCommand
            ? assertListenerAvailable
            : undefined),
        dependencies.start ??
          (!command.automatic ||
            !existsSync(
              resolveServicePaths(platform, runtime.homeDir, runtime.appDataDir)
                .definition,
            ) ||
            worldServiceStatus(runtime, runCommand, dependencies.captureCommand)
              .active),
      );
      if (code !== 0)
        error(
          `Service setup failed (exit ${code}); run \`herdr-world service install\` to retry.`,
        );
      return code;
    }
    if (command.action === "status") {
      if (command.json) {
        log(
          JSON.stringify(
            worldServiceStatus(
              runtime,
              runCommand,
              dependencies.captureCommand,
            ),
          ),
        );
        return 0;
      }
      const definition = resolveServicePaths(
        platform,
        runtime.homeDir,
        runtime.appDataDir,
      ).definition;
      const start = serviceStart(
        existsSync(definition) ? readFileSync(definition, "utf8") : undefined,
        platform,
      );
      log(
        `Service start: ${start.startMode}${start.startCommand ? ` (${start.startCommand})` : ""}`,
      );
      if (start.migrationHint) log(start.migrationHint);
    }
    const paths = resolveServicePaths(
      platform,
      runtime.homeDir,
      runtime.appDataDir,
    );
    if (command.action === "uninstall") {
      for (const definition of worldServiceDefinitions(platform, paths)) {
        const code = uninstallService(
          platform,
          runtime,
          { ...paths, definition },
          runCommand,
          log,
        );
        if (code !== 0) return code;
      }
      return 0;
    }
    return runServiceAction(
      command.action,
      platform,
      runtime,
      paths,
      runCommand,
    );
  } catch (cause) {
    error(`herdr-world service: ${(cause as Error).message}`);
    if (args.includes("--automatic"))
      error(
        "World is installed; run `herdr-world service install` to retry after resolving the reported problem.",
      );
    error("Run `herdr-world service --help` for usage.");
    return 1;
  }
}
