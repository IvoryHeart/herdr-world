import { systemScheduler, type Scheduler } from "../service/clock";
import type { RuntimeAgentWrites } from "../adapters/runtime-ports";
import type { ReadyRuntimeLease } from "../connections/manager";
import type { CoreConnectionRuntime } from "./runtime";
import { CoreOperationFence } from "./fence";
import { deliverCore } from "./delivery";
import { launchCore, type CoreLaunchDeps } from "./operations";

/** Typed direct-core verbs only. All identities remain on the original lease. */
export function coreAgentWrites(
  lease: ReadyRuntimeLease<CoreConnectionRuntime>,
  launch: CoreLaunchDeps,
  scheduler: Scheduler = systemScheduler,
): RuntimeAgentWrites {
  return {
    async sendAgent({ target, text, recipient }, options) {
      const record = lease.runtime.core.terminal(target);
      if (!record || !lease.runtime.core.epoch)
        return { status: "refused", message: "unknown target" };
      if (!recipient)
        return {
          status: "refused",
          message:
            "World cannot verify the original recipient; read the target again",
        };
      const token = recipient;
      const result = await deliverCore(
        lease,
        target,
        token,
        { kind: "message", text },
        {
          timeoutMs: options?.timeoutMs,
          guard: () => {
            try {
              options?.beforeSend?.();
              return true;
            } catch {
              return false;
            }
          },
        },
      );
      if (result.status === "refused" && result.reason === "waiting")
        return {
          ...result,
          message:
            "blocked: read the target and ask the owner; no permission override",
        };
      return result;
    },
    async startAgent(request, options) {
      const result = await launchCore(
        lease,
        {
          workspaceId: request.workspace_id,
          kind: request.harness,
          label: request.name ?? request.harness,
          text: request.task,
          agentName: request.name,
          cwd: request.cwd,
          taskAtLaunch: true,
          beforeSend: options?.beforeSend,
        },
        launch,
      );
      return {
        ...result,
        status: result.status === "failed" ? "refused" : result.status,
      };
    },
    async waitAgent(request, options) {
      const fence = CoreOperationFence.admit(lease, request.target, null, {
        foreground: false,
      });
      options?.beforeSend?.();
      if (request.until === "output") {
        const result = await lease.runtime.waitOutput(
          fence,
          request.output!,
          request.timeout_ms,
        );
        if (result.reason === "timeout")
          return { status: result.status ?? "unknown", timed_out: true };
        if (result.reason !== "output")
          throw new Error(
            `output wait ended: ${result.reason} (${result.status ?? "unknown"}); read the target and ask the owner if blocked`,
          );
        return { status: "output" };
      }
      // The ordered runtime subscription owns status. Subscribe before checking
      // the current value so no change can fall into a check/subscribe gap.
      return new Promise((resolve, reject) => {
        let stop = () => {};
        let finished = false;
        const signal = lease.runtime.signal;
        const finish = (error?: unknown, timed_out = false) => {
          if (finished) return;
          finished = true;
          stop();
          timer.cancel();
          signal.removeEventListener("abort", check);
          options?.signal?.removeEventListener("abort", check);
          const record = lease.runtime.core.terminal(request.target);
          const status =
            (record?.status as { state?: string } | undefined)?.state ??
            "unknown";
          if (error) reject(error);
          else resolve({ status, ...(timed_out ? { timed_out: true } : {}) });
        };
        const check = () => {
          try {
            if (signal.aborted || options?.signal?.aborted)
              throw new Error("not actionable: wait cancelled");
            fence.check("publication", "program");
            const status = (
              lease.runtime.core.terminal(request.target)?.status as
                | { state?: string }
                | undefined
            )?.state;
            if (
              request.until === "done"
                ? status === "done"
                : ["idle", "done", "blocked", "error"].includes(status ?? "")
            )
              finish();
          } catch (error) {
            finish(error);
          }
        };
        const timer = scheduler.schedule(() => {
          try {
            fence.check("publication", "program");
            finish(undefined, true);
          } catch (error) {
            finish(error);
          }
        }, request.timeout_ms);
        stop = lease.runtime.watch(check);
        signal.addEventListener("abort", check, { once: true });
        options?.signal?.addEventListener("abort", check, { once: true });
        check();
      });
    },
  };
}
