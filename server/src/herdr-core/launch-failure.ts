/**
 * What a launch tells the person when core's `terminal.run` failed
 * (`launchCore`): a fence that moved and core's own refusals start nothing;
 * a lost reply may have started the program. Every message passes through
 * `redactSecretEnv`, so a run's placeholder never reaches a reply.
 */
import { CoreUnsupportedError, CoreWriteUncertainError } from "./client";
import { CoreFenceError } from "./fence";
import { redactSecretEnv } from "./run-params";

export type CoreLaunchFailure = {
  status: "failed" | "uncertain";
  runtime: "herdr-core";
  message: string;
};

/** The outcome of a `terminal.run` that threw `error`. */
export function launchRunFailure(
  error: unknown,
  secretEnv: Record<string, string> | undefined,
): CoreLaunchFailure {
  const runtime = "herdr-core";
  if (error instanceof CoreFenceError)
    return {
      status: "failed",
      runtime,
      message:
        "The host's herdr-core changed before the agent was started; nothing was started.",
    };
  if (error instanceof CoreWriteUncertainError)
    return {
      status: "uncertain",
      runtime,
      message:
        "herdr-core did not answer: the agent may have started. Check the room before trying again.",
    };
  if (error instanceof CoreUnsupportedError)
    return {
      status: "failed",
      runtime,
      message: redactSecretEnv(error.message, secretEnv),
    };
  const detail = error instanceof Error ? error.message : String(error);
  return {
    status: "failed",
    runtime,
    message: redactSecretEnv(
      `herdr-core did not start it: ${detail}`,
      secretEnv,
    ),
  };
}
