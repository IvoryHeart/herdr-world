import { spawn } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import {
  renderLaunchdService,
  renderSystemdService,
  resolveServicePaths,
  resolveServicePlatform,
} from "./service-definitions";
import {
  ownsServiceExecutable,
  stableServiceExecutable,
} from "./service-executable";
import { runServiceCommand, type RunCommand } from "./service-manager";
import { unchangedServiceDefinition } from "./service-start";

/**
 * After a binary-only update, migrate this installation's untouched service
 * before taking the listener/data lock. Also repairs Homebrew's old keg paths.
 * systemd can reload without restarting this process. launchd must re-register
 * the job: a detached installer survives bootout of the current job.
 */
export async function repairGeneratedService(options: {
  execPath: string;
  platform: string;
  homeDir: string;
  supervised: boolean;
  env?: Record<string, string | undefined>;
  log: (message: string) => void;
  install?: (execPath: string) => Promise<number>;
  runCommand?: RunCommand;
}): Promise<number | null> {
  if (
    !options.supervised ||
    options.env?.HERDR_WORLD_NO_SERVICE === "1" ||
    !["linux", "darwin"].includes(options.platform)
  )
    return null;
  const platform = resolveServicePlatform(options.platform);
  const paths = resolveServicePaths(platform, options.homeDir);
  let executable: string;
  let definition: string;
  let desired: string;
  try {
    executable = realpathSync(options.execPath);
    definition = readFileSync(paths.definition, "utf8");
    const stable = stableServiceExecutable(executable);
    desired =
      platform === "systemd"
        ? renderSystemdService(stable, paths.config)
        : renderLaunchdService(stable, paths);
  } catch {
    return null;
  }
  if (
    definition === desired ||
    !ownsServiceExecutable(executable, definition) ||
    !unchangedServiceDefinition(definition, platform, paths)
  )
    return null;

  options.log(
    "Repairing the generated service to use the stable executable and service run.",
  );
  if (options.install) return options.install(executable);
  if (platform === "systemd") {
    // Restarting here would kill the installer with the unit's control group.
    // daemon-reload makes the new command effective on the next supervisor start.
    const code = runServiceCommand(["service", "install", "--automatic"], {
      runtime: { ...options, argv: [executable], execPath: executable },
      start: false,
      runCommand: options.runCommand,
      log: options.log,
      error: options.log,
      interactive: false,
    });
    return typeof code === "number" ? code : 1;
  }
  return new Promise<number>((done) => {
    const child = spawn(executable, ["service", "install", "--automatic"], {
      detached: true,
      stdio: "inherit",
    });
    child.on("error", () => done(1));
    child.on("exit", (code) => done(code ?? 1));
  });
}
