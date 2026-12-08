#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Global package installation owns this handoff; local dependencies stay manual. */
/** @internal */
export function finishNpmInstall({
  env = process.env,
  platform = process.platform,
  run = spawnSync,
  warn = console.error,
} = {}) {
  if (
    env.npm_config_global !== "true" ||
    env.HERDR_WORLD_NO_SERVICE === "1" ||
    !["linux", "darwin"].includes(platform)
  )
    return;
  const result = run(
    process.execPath,
    [
      fileURLToPath(new URL("./herdr-world.mjs", import.meta.url)),
      "service",
      "install",
      "--automatic",
    ],
    { stdio: "inherit", env },
  );
  if (result.error || result.status !== 0) {
    warn(
      `World package installed, but automatic service setup failed${result.error ? ": " + result.error.message : " (exit " + result.status + ")"}. Run \`herdr-world service install\` to retry. Use \`herdr-world url\` for the login URL and token file.`,
    );
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  finishNpmInstall();
