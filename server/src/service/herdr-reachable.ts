import { sanitizeConnectionError } from "../connections/manager";
import type { LegacyConnectionRuntime } from "../connections/runtime";
import type { serverLogger } from "../utils/logger";

/**
 * Log whether the default Herdr connection answers once connections start.
 * Stopping the runtime fails the ping, so stop can wait for it; a failure
 * while stopping is not reported.
 */
export async function logHerdrReachable(
  runtime: LegacyConnectionRuntime | null,
  logger: Pick<typeof serverLogger, "info" | "warn">,
  stopping: () => boolean,
): Promise<void> {
  await runtime?.herdr
    .ping()
    .then((ping) =>
      logger.info("Herdr reachable", {
        connection: runtime.identity.id,
        version: ping.version,
        protocol: ping.protocol,
      }),
    )
    .catch((error) => {
      if (stopping()) return;
      logger.warn("Herdr not reachable yet", {
        connection: runtime.identity.id,
        error: sanitizeConnectionError(error),
        action: "run `herdr-world herdr setup`; RPCs retry per request",
      });
    });
}
