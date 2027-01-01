import {
  foregroundInputRefusal,
  foregroundIsShell,
} from "../adapters/agent-input";
import type { CoreClient } from "./client";
import type { CoreOperationFence } from "./fence";
import type { CoreConnectionRuntime } from "./runtime";
import type { CoreTerminalRecord } from "./client";

/**
 * What a terminal has in front, asked of core right before World types
 * (runtime.ts): agent text and keys never reach a shell, and a project
 * task's line reaches nothing but the terminal's own shell.
 */
export async function inspectInput(current: CoreClient, address: string) {
  try {
    return await current.getTerminal(address);
  } catch (error) {
    throw new Error(
      "agent_input_unavailable: The terminal could not be checked. Try again shortly. Nothing was sent.",
      { cause: error },
    );
  }
}

export function checkInput(record: CoreTerminalRecord) {
  const reason = foregroundInputRefusal(record.foreground);
  if (reason) throw new Error(`agent_not_ready: ${reason}`);
}

/**
 * Types the line if the terminal's own shell is in front and `ready` accepts
 * core's record of it; else false. A shell in front alone does not mean it is
 * idle: a script it runs without job control is in front as that same shell.
 */
export async function typeShellLine(
  current: CoreClient,
  fence: CoreOperationFence<CoreConnectionRuntime>,
  line: string,
  ready: (record: CoreTerminalRecord) => boolean,
  options: { cancel: AbortSignal; timeoutMs?: number },
): Promise<boolean> {
  const { address } = fence.occupant!;
  const record = await inspectInput(current, address);
  fence.check("dispatch");
  const front = record.foreground as { pid?: number } | undefined;
  if (
    record.state !== "live" ||
    typeof record.pid !== "number" ||
    front?.pid !== record.pid ||
    !foregroundIsShell(front) ||
    !ready(record)
  )
    return false;
  await current.sendText(address, line, { ...options, force: true });
  return true;
}
