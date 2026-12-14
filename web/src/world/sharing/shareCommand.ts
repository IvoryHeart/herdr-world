import { bridge } from "../../api";
import { newId } from "../worldCommands";
import { parseShareReply, type ShareReply } from "./shareReply";
import { failureText } from "./useSharedContainers";

/** How a share command reaches World: the bridge, or a test's own call. */
export type ShareCall = (
  method: string,
  params: Record<string, unknown>,
  timeoutMs?: number,
) => Promise<unknown>;

export const bridgeShareCall: ShareCall = (method, params, timeoutMs) =>
  bridge.call(method, params, timeoutMs ?? 60_000);

/** What `sendShareCommand` clears when the command is answered. */
type Held = { release(): void; published(): void };

/** The command a share view sends: what it names, changes and showed. */
type ShareCommand = {
  entity: Record<string, unknown>;
  field: string;
  /** The revision of the entity as the view showed it. */
  expected: string;
  value: unknown;
};

/** A stored reply, or why the command did not go through. */
export type ShareSent = { reply: ShareReply } | { why: string };

/**
 * Sends one share `world.command` and answers with the service's reply when
 * it stored the change, or its own sentence when it refused or failed. The
 * pending words clear at once on a refusal or failure, and when World
 * publishes the result after a stored one.
 */
export async function sendShare(
  call: ShareCall,
  held: Held,
  command: ShareCommand,
): Promise<ShareSent> {
  try {
    const reply = parseShareReply(
      await call("world.command", { id: newId(), ...command }),
    );
    if (reply.state === "stored") {
      held.published();
      return { reply };
    }
    held.release();
    return { why: reply.detail ?? "World did not make the change." };
  } catch (cause) {
    held.release();
    return { why: failureText(cause, "World could not make the change.") };
  }
}

/**
 * Sends one share command (a task or a driver) and answers why it did not go
 * through, in the service's own sentence, or null when it was stored.
 */
export async function sendShareCommand(
  call: ShareCall,
  held: Held,
  command: ShareCommand,
): Promise<string | null> {
  const sent = await sendShare(call, held, command);
  return "why" in sent ? sent.why : null;
}
