import { newId } from "../worldCommands";
import type { ShareCall } from "./shareCommand";
import { failureText } from "./useSharedContainers";

/**
 * Asks World to install the direct-connection library (share-world D18): one
 * `world.command`, recorded in history. Answers why it didn't go through, or
 * null once World took it.
 */
export async function installDirectNet(
  call: ShareCall,
): Promise<string | null> {
  try {
    const reply = (await call("world.command", {
      id: newId(),
      entity: { kind: "share_net" },
      field: "install",
      value: "",
    })) as { state?: unknown; detail?: unknown } | null;
    if (reply?.state === "stored") return null;
    return typeof reply?.detail === "string"
      ? reply.detail
      : "World did not install it.";
  } catch (cause) {
    return failureText(cause, "World could not install it.");
  }
}
