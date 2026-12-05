import { harnessReadiness } from "../agent/harness-readiness";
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
  const readiness = await harnessReadiness({ kinds, ...options });
  current();
  return { kinds, readiness };
}
