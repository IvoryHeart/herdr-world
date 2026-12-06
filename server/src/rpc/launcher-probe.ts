import {
  type HarnessReadiness,
  harnessReadiness,
} from "../agent/harness-readiness";
import { unknownHarnessReadiness } from "../../../shared/harnessReadiness";
import { hostHarnessKinds } from "../agent/host-harnesses";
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
  const catalog = await publishedCatalog(
    rpc,
    rpc.route.generation,
    async () => hostHarnessKinds(await agentKinds(call)),
    (kinds) => harnessReadiness({ kinds, ...options }),
    current,
  );
  current();
  return catalog;
}

/**
 * A launcher's harnesses and their readiness: World's published rows for
 * this host, read again now at this generation, so the New agent dialog, the
 * University and every other view list the same harnesses with the same
 * answer (the registry's and every kind the runtime reports). Without World's
 * harness watch (narrow services), or when its read is of another
 * generation, the same union (`kinds`) probed here.
 */
export async function publishedCatalog(
  rpc: Pick<ConnectionRpcContext, "services" | "connectionId">,
  generation: number,
  kinds: () => Promise<string[]>,
  probe: (kinds: string[]) => Promise<HarnessReadiness[]>,
  current: () => void = () => {},
): Promise<{ kinds: string[]; readiness: HarnessReadiness[] }> {
  const read = rpc.connectionId
    ? await rpc.services.hostHarnesses?.()?.fresh(rpc.connectionId)
    : null;
  current();
  if (read && read.generation === generation && read.harnesses.length)
    return {
      kinds: read.harnesses.map((row) => row.harness),
      readiness: read.harnesses.map((row) =>
        row.readiness
          ? { ...row.readiness, kind: row.harness }
          : unknownHarnessReadiness(
              row.harness,
              "missing-section",
              rpc.services.clock.now(),
            ),
      ),
    };
  const listed = await kinds();
  current();
  return { kinds: listed, readiness: await probe(listed) };
}
