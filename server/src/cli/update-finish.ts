import { unchangedServiceDefinition } from "../config/service-start";
import { ownsServiceExecutable } from "../config/service-executable";
import { runServiceCommand } from "../config/service-manager";
import { serviceRuntime } from "./service-context";
import { existsSync, readFileSync } from "node:fs";
import {
  handOffHomebrewService,
  type HandoffDeps,
  homebrewKeg,
  systemHandoffDeps,
} from "../config/homebrew-handoff";
import {
  resolveServicePaths,
  resolveServicePlatform,
} from "../config/service-definitions";
import type { RunProcessWithCodeTimeout } from "../http/update";
import { type CliContext, EXIT_FAILURE, EXIT_OK } from "./command";
import { restartRunningService, serviceStatus } from "./service-context";

// Covers a verified download, a live handoff and a plugin rebuild.
const HERDR_UPGRADE_TIMEOUT_MS = 10 * 60_000;

/** Restart the managed service only when its definition runs this executable. */
export function restartServiceUsing(
  context: CliContext,
  executable: string,
): number {
  if (context.runtime.env.HERDR_WORLD_NO_SERVICE === "1") {
    context.log("Skipped World service restart (HERDR_WORLD_NO_SERVICE=1).");
    return EXIT_OK;
  }
  let status: ReturnType<typeof serviceStatus>;
  try {
    status = serviceStatus(context);
  } catch (error) {
    context.log(`The service was not restarted: ${(error as Error).message}`);
    context.log(
      "Restart any running herdr-world process to use the new version.",
    );
    return EXIT_OK;
  }
  if (!status.installed) {
    context.log("No managed service is installed; it was not restarted.");
    context.log(
      "Restart any running herdr-world process to use the new version.",
    );
    return EXIT_OK;
  }
  let definition: string;
  try {
    definition = readFileSync(status.definition, "utf8");
  } catch (error) {
    context.error(
      `The service was not restarted: could not read ${status.definition}: ${(error as Error).message}`,
    );
    return EXIT_FAILURE;
  }
  if (!ownsServiceExecutable(executable, definition)) {
    context.log(
      `The managed service runs a different executable (${status.definition}); it was not restarted.`,
    );
    if (status.migrationHint) context.log(status.migrationHint);
    return EXIT_OK;
  }
  if (context.runtime.platform === "win32") {
    return restartRunningService(context) ?? EXIT_OK;
  }
  const platform = resolveServicePlatform(context.runtime.platform);
  const paths = resolveServicePaths(
    platform,
    context.runtime.homeDir,
    context.runtime.appDataDir,
  );
  if (!unchangedServiceDefinition(definition, platform, paths)) {
    context.log(`Preserved edited service definition: ${status.definition}`);
    if (status.migrationHint) context.log(status.migrationHint);
    return EXIT_OK;
  }
  const code = runServiceCommand(["service", "install", "--automatic"], {
    runtime: serviceRuntime(context.runtime),
    runCommand: context.runCommand,
    captureCommand: context.captureCommand,
    log: context.log,
    error: context.error,
  });
  if (code === 0 && status.active) context.log("Restarted the service.");
  else if (code !== 0)
    context.log(
      "The managed service restart failed; run `herdr-world service install` to retry.",
    );
  return typeof code === "number" ? code : EXIT_FAILURE;
}

/** Complete a World replacement without resolving or downloading another release. */
export async function finishUpdate(
  context: CliContext,
  runProcess: RunProcessWithCodeTimeout,
  skipHerdr = false,
  handoff?: HandoffDeps,
): Promise<number> {
  if (skipHerdr) {
    context.log(
      "Skipped Herdr and its integration/plugin upgrades (HERDR_WORLD_SKIP_HERDR=1).",
    );
  } else {
    // The new release declares its verified Herdr; let it bring Herdr, the
    // harness integrations and the plugin up to date as a separate step.
    // A Herdr problem leaves the World update in place.
    context.log("Upgrading Herdr for this release...");
    const herdr = await runProcess(
      [context.runtime.execPath, "herdr", "upgrade"],
      HERDR_UPGRADE_TIMEOUT_MS,
    ).catch((error: unknown) => ({
      code: EXIT_FAILURE,
      stdout: "",
      stderr: `Herdr upgrade failed: ${(error as Error).message}`,
    }));
    for (const line of `${herdr.stdout}\n${herdr.stderr}`.split("\n"))
      if (line.trim()) context.log(line.trimEnd());
    if (herdr.code !== 0) {
      context.log(
        "Herdr was not fully upgraded; run `herdr-world herdr upgrade` to retry.",
      );
    }
  }
  // Run the newly installed release so its embedded skill and tap are used.
  const integrations = await runProcess(
    [context.runtime.execPath, "integration", "sync"],
    60_000,
  ).catch((error: unknown) => ({
    code: EXIT_FAILURE,
    stdout: "",
    stderr: `World integration setup failed: ${(error as Error).message}`,
  }));
  for (const line of `${integrations.stdout}\n${integrations.stderr}`.split(
    "\n",
  ))
    if (line.trim()) context.log(line.trimEnd());
  if (integrations.code !== 0)
    context.log(
      "World integrations were not fully installed; run `herdr-world integration sync` to retry.",
    );
  if (context.runtime.env.HERDR_WORLD_NO_SERVICE === "1")
    return restartServiceUsing(context, context.runtime.execPath);
  const keg = homebrewKeg(context.runtime.execPath);
  if (keg && !serviceDefinitionVisible(context)) {
    // Homebrew's post-install sandbox hides the home folder (and so the
    // service definition); hand off through the process table instead.
    const result = await handOffHomebrewService(
      keg,
      handoff ?? systemHandoffDeps(context.runtime.platform, context.log),
    );
    if (result === "restarted") context.log("Restarted the service.");
    if (result === "none") {
      context.log("No running World service was found; nothing to restart.");
      context.log(
        "Restart any running herdr-world process to use the new version.",
      );
    }
    return EXIT_OK;
  }
  return restartServiceUsing(context, context.runtime.execPath);
}

function serviceDefinitionVisible(context: CliContext): boolean {
  try {
    const platform = resolveServicePlatform(context.runtime.platform);
    return existsSync(
      resolveServicePaths(
        platform,
        context.runtime.homeDir,
        context.runtime.appDataDir,
      ).definition,
    );
  } catch {
    return false;
  }
}
