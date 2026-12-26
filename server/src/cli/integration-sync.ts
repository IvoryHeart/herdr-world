import { statSync } from "node:fs";
import { type CliContext, EXIT_FAILURE, EXIT_OK } from "./command";
import {
  installedMessage,
  installFolder,
  type WorldIntegrationInstall,
} from "./integration";
import {
  integrationFolders,
  evidence,
  WORLD_HARNESSES,
} from "./integration-paths";
import { integrationDisabled } from "./integration-preferences";

/** Discover by existing harness config roots, without launching a harness or service. */
export function syncWorldIntegrations(
  context: CliContext,
  selector?: string,
): number {
  if (context.runtime.env.HERDR_WORLD_SKIP_INTEGRATIONS === "1") {
    context.log(
      "Skipped World's harness integrations (HERDR_WORLD_SKIP_INTEGRATIONS=1).",
    );
    return EXIT_OK;
  }
  let found = false;
  let code = EXIT_OK;
  const installed = new Map<string, WorldIntegrationInstall>();
  for (const harness of WORLD_HARNESSES) {
    for (const paths of integrationFolders(
      harness,
      context.runtime,
      selector,
    )) {
      try {
        try {
          if (!statSync(paths.config).isDirectory()) continue;
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
          throw error;
        }
        found = true;
        if (integrationDisabled(paths.preference, context.runtime)) {
          context.log(
            `${harness}: skipped (previously uninstalled; run \`herdr-world integration install ${harness}\` to reenable).`,
          );
          continue;
        }
        // Shared readers still get an individual report, but only one file write.
        let action = installed.get(paths.file);
        if (!action) {
          action = installFolder(harness, context.runtime, paths);
          installed.set(paths.file, action);
        }
        context.log(
          `${harness}: ${installedMessage(action)}. Remove: herdr-world integration uninstall ${harness}${evidence(paths)}`,
        );
      } catch (error) {
        context.error(
          `${harness}: World integration failed: ${(error as Error).message}`,
        );
        code = EXIT_FAILURE;
      }
    }
  }
  if (selector && !found) {
    context.error(
      "Unknown folder. Run integration status to list discovered folders.",
    );
    return EXIT_FAILURE;
  }
  if (!found)
    context.log(
      "No supported harness configuration folders found; no World integrations installed.",
    );
  return code;
}
