import { harnessReadiness } from "../agent/harness-readiness";
import { agentKinds } from "../agent/launch";
import { readHostColleges, tuiCollegeRunner } from "../agent/colleges";
import { CONNECTION_CHANGED_DURING_REQUEST } from "../connections/protocol";
import { shQuote } from "../utils/process-utils";
import type { RunProcessWithCodeTimeout } from "../workspace/file-types";
import type { ConnectionRpcContext } from "./context";

/** Capture the admitted host once; discovery must not retarget a replacement. */
export async function probeLauncher(
  rpc: ConnectionRpcContext,
  includeSkills: boolean,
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
  let cwd = "";
  const workspaceId = String(rpc.params?.workspace_id ?? "");
  if (includeSkills && workspaceId) {
    const listed = (await call("pane.list", {}).catch(() => null)) as {
      panes?: Record<string, unknown>[];
    } | null;
    current();
    const pane = listed?.panes?.find((p) => p.workspace_id === workspaceId);
    cwd = String(pane?.foreground_cwd || pane?.cwd || "");
  }
  current();
  const readiness = await harnessReadiness({ kinds, ...options });
  current();
  if (!includeSkills) return { kinds, readiness };
  // Each harness's own skills and servers, in this room (agent-university D5).
  const colleges = await readHostColleges(
    tuiCollegeRunner({
      ...(host ? { host } : {}),
      windows: options.windows,
      run,
    }),
    async () => readiness,
    cwd.startsWith("/") ? { cwd } : {},
  ).catch(() => []);
  current();
  return {
    kinds,
    readiness,
    colleges: colleges.map(({ harness, skills, servers }) => ({
      harness,
      skills,
      servers,
    })),
  };
}
