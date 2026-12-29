import { statSync } from "node:fs";
import { type CliContext, EXIT_FAILURE, EXIT_OK } from "./command";
import {
  installedMessage,
  installFolder,
  type WorldIntegrationInstall,
} from "./integration";
import { HERDR_APP, syncHerdrApp } from "./integration-herdr-app";
import {
  integrationFolders,
  evidence,
  WORLD_HARNESSES,
} from "./integration-paths";
import { integrationDisabled } from "./integration-preferences";

/** Discover by existing harness config roots, without launching a harness or service. */
export async function syncWorldIntegrations(
  context: CliContext,
  selector?: string,
): Promise<number> {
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
        if (integrationDisabled(paths, context.runtime)) {
          context.log(
            `${harness}: skipped (previously uninstalled; run \`herdr-world integration install ${harness}\` to reenable).`,
          );
          continue;
        }
        // Shared readers still get an individual report, but only one file write.
        let action = installed.get(paths.file);
        if (!action) {
          action = installFolder(harness, context.runtime, paths, "sync");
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
  // A chosen folder is a harness's: the Herdr app has none to choose.
  if (!selector)
    try {
      const view = await syncHerdrApp(context.runtime);
      if (view) {
        found = true;
        context.log(
          `${HERDR_APP}: ${installedMessage(view)}. Remove: herdr-world integration uninstall ${HERDR_APP}`,
        );
      }
    } catch (error) {
      context.error(
        `${HERDR_APP}: World's view failed: ${(error as Error).message}`,
      );
      code = EXIT_FAILURE;
    }
  if (selector && !found) {
    context.error(
      "Unknown folder. Run integration status to list discovered folders, and pass its path or the key shown there.",
    );
    return EXIT_FAILURE;
  }
  if (!found)
    context.log(
      "No supported harness configuration folders found; no World integrations installed.",
    );
  return code;
}
