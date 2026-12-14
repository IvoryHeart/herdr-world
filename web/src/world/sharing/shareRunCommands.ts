import { launchParams, LAUNCH_TIMEOUT_MS } from "../agentProfiles";
import { worldRuntimeStore } from "../runtimeStore";
import { bridgeShareCall, type ShareCall } from "./shareCommand";
import { parseRunOutcome, type RunOutcome } from "./shareRunReply";
import { holdShareTaskPending, pendingKey } from "./shareTaskPending";
import type { PublishedShares } from "./sharePending";
import type { ShareTasksTarget } from "./shareTaskRowsModel";
import { failureText } from "./useSharedContainers";

/** What a run on a task is started with. */
type RunRequest = {
  /** The room of the shared container the run's terminal opens in. */
  workspaceId: string;
  /** The harness, by Herdr's id. */
  kind: string;
  label: string;
  prompt: string;
  /** Run as a helper on a task someone else owns. */
  help: boolean;
};

/** A run that started or may have, or why it did not. */
type RunStarted = { outcome: RunOutcome } | { why: string };

/**
 * Starts a run on a task over one `call`. The start names the container and
 * generation the task list showed; World claims the task's one run, starts
 * in the task's worktree with this World's own token, and refuses in its own
 * sentence (no token in the Vault, another run going, a harness that cannot
 * run there). The task shows "Starting…" until World publishes the claim.
 * @internal Tests inject the call.
 */
export function shareRunCommandsOver(
  call: ShareCall,
  source: PublishedShares = worldRuntimeStore,
) {
  return {
    start: async (
      target: ShareTasksTarget,
      task: { id: string },
      request: RunRequest,
    ): Promise<RunStarted> => {
      const held = holdShareTaskPending(
        pendingKey(target.connection_id, task.id),
        "Starting…",
        source,
      );
      try {
        const outcome = parseRunOutcome(
          await call(
            "world.launch",
            launchParams(
              {
                connectionId: target.connection_id,
                generation: target.generation,
                workspaceId: request.workspaceId,
              },
              {
                kind: request.kind,
                label: request.label,
                text: request.prompt,
                shareTask: { id: task.id, help: request.help },
              },
            ),
            LAUNCH_TIMEOUT_MS,
          ),
        );
        // A failed start gave the claim back; any other may have taken it.
        if (outcome.status === "failed") held.release();
        else held.published();
        return { outcome };
      } catch (cause) {
        held.release();
        return { why: failureText(cause, "World could not start the run.") };
      }
    },
  };
}

export const shareRunCommands = shareRunCommandsOver(bridgeShareCall);
export type ShareRunCommands = ReturnType<typeof shareRunCommandsOver>;
