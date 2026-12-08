import { existsSync, readFileSync } from "node:fs";
import {
  resolveServicePaths,
  resolveServicePlatform,
  SERVICE_LABEL,
} from "./service-definitions";
import { ownsServiceExecutable } from "./service-executable";
import type { CaptureCommand, ServiceRuntime } from "./service-manager";

/** Automatic installers may create an unused identity or replace their active service. */
export function automaticServiceInstallAllowed(
  runtime: ServiceRuntime,
  capture: CaptureCommand,
  status: () => { active: boolean },
  log: (message: string) => void,
): boolean {
  if (
    runtime.env?.HERDR_WORLD_NO_SERVICE === "1" ||
    !["linux", "darwin"].includes(runtime.platform)
  ) {
    log(
      "Skipped automatic World service setup (HERDR_WORLD_NO_SERVICE=1 or unsupported platform).",
    );
    return false;
  }
  const platform = resolveServicePlatform(runtime.platform);
  const paths = resolveServicePaths(
    platform,
    runtime.homeDir,
    runtime.appDataDir,
  );
  if (existsSync(paths.definition)) {
    if (
      !ownsServiceExecutable(
        runtime.execPath,
        readFileSync(paths.definition, "utf8"),
      )
    ) {
      throw new Error(
        "automatic setup refused a service not owned by this installation; inspect `herdr-world service status` before choosing an installation",
      );
    }
    if (!status().active) {
      log(
        "The managed service is not running; automatic setup left it stopped. Run `herdr-world service install` to enable and start it.",
      );
      return false;
    }
    return true;
  }
  // Refuse loaded jobs without our definition and inherited systemd user units.
  const query =
    platform === "systemd"
      ? capture([
          "systemctl",
          "--user",
          "show",
          "herdr-world.service",
          "--property=LoadState",
          "--value",
        ])
      : capture(["launchctl", "print", `gui/${runtime.uid}/${SERVICE_LABEL}`]);
  const missing =
    platform === "systemd"
      ? query.code === 0 && query.stdout.trim() === "not-found"
      : query.code === 113;
  if (!missing)
    throw new Error(
      "automatic setup could not establish an unused service identity; inspect `herdr-world service status` and the user service manager before retrying",
    );
  return true;
}
