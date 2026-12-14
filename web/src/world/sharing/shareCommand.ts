import { bridge } from "../../api";
import { newId } from "../worldCommands";
import { parseShareReply } from "./shareReply";
import { failureText } from "./useSharedContainers";

/** How a share command reaches World: the bridge, or a test's own call. */
export type ShareCall = (
  method: string,
  params: Record<string, unknown>,
) => Promise<unknown>;

export const bridgeShareCall: ShareCall = (method, params) =>
  bridge.call(method, params, 60_000);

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

/**
 * Sends one share `world.command` (a task or a driver) and answers why it
 * did not go through, in the service's own sentence, or null when it was
 * stored. The pending words clear at once on a refusal or failure, and when
 * World publishes the result after a stored one.
 */
export async function sendShareCommand(
  call: ShareCall,
  held: Held,
  command: ShareCommand,
): Promise<string | null> {
  try {
    const reply = parseShareReply(
      await call("world.command", { id: newId(), ...command }),
    );
    if (reply.state === "stored") {
      held.published();
      return null;
    }
    held.release();
    return reply.detail ?? "World did not make the change.";
  } catch (cause) {
    held.release();
    return failureText(cause, "World could not make the change.");
  }
}
