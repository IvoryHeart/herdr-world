import {
  type HarnessReadiness,
  harnessReadiness,
} from "../agent/harness-readiness";
import { harnessId } from "../../../shared/harnessRegistry";
import { unknownHarnessReadiness } from "../../../shared/harnessReadiness";
import { agentKinds } from "../agent/launch";
import { CONNECTION_CHANGED_DURING_REQUEST } from "../connections/protocol";
import { shQuote } from "../utils/process-utils";
import type { RunProcessWithCodeTimeout } from "../workspace/file-types";
import type { ConnectionRpcContext } from "./context";

/** Capture the admitted host once; discovery must not retarget a replacement. */
export async function probeLauncher(
  rpc: ConnectionRpcContext,
  run: RunProcessWithCodeTimeout,
) {
  const current = () => {
    if (!rpc.requestIsCurrent())
      throw new Error(CONNECTION_CHANGED_DURING_REQUEST);
  };
  current();
  const { connection } = rpc;
  const { tui } = connection;
  const host = connection.sshHost();
  const options = {
    host,
    windows: host
      ? connection.remotePlatform === "windows"
      : process.platform === "win32",
    run,
    shQuote,
  };
  const call = (method: string, params: Record<string, unknown>) =>
    tui.call(method, params, 10_000);
  const kinds = await agentKinds(call);
  current();
  const readiness = await publishedReadiness(rpc, kinds, () =>
    harnessReadiness({ kinds, ...options }),
  );
  current();
  return { kinds, readiness };
}

/**
 * Readiness for a launcher's kinds from World's own read of the host's
 * harnesses, taken again now: the same answer World publishes in
 * `world.snapshot`, so the New agent dialog and the University never
 * disagree. Without World's harness watch (narrow services), the probe.
 */
export async function publishedReadiness(
  rpc: Pick<ConnectionRpcContext, "services" | "connectionId">,
  kinds: readonly string[],
  probe: () => Promise<HarnessReadiness[]>,
): Promise<HarnessReadiness[]> {
  const read = rpc.connectionId
    ? await rpc.services.hostHarnesses?.()?.fresh(rpc.connectionId)
    : null;
  if (!read) return probe();
  const rows = new Map(read.harnesses.map((row) => [row.harness, row]));
  const observedAt = rpc.services.clock.now();
  return kinds.map((kind) => {
    const row = rows.get(harnessId(kind))?.readiness;
    return row
      ? { ...row, kind }
      : unknownHarnessReadiness(kind, "missing-section", observedAt);
  });
}
