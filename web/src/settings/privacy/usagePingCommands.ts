/**
 * The usage-ping choice through World (#1936). The choice is the World
 * setting `usagePing`; the browser keeps no copy: it reads the published
 * status (`usage_ping`) from the replica and changes the choice with
 * `world.command`, naming the choice it showed.
 */

import {
  USAGE_PING_SETTING_KEY,
  type UsagePingChoice,
} from "../../../../shared/usagePing";
import { bridge } from "../../api";
import { newId } from "../../world/worldCommands";
export { useWorldUsagePing } from "../../world/runtimeHooks";

type Client = {
  call(method: string, params: unknown, timeoutMs?: number): Promise<unknown>;
};

/**
 * Save a choice; the reason it was not stored, or null once World stored
 * it. Views follow World's next publication.
 */
export async function setUsagePing(
  expected: UsagePingChoice | null,
  value: UsagePingChoice,
  client: Client = bridge,
): Promise<string | null> {
  try {
    const reply = (await client.call(
      "world.command",
      {
        id: newId(),
        entity: { kind: "setting", key: USAGE_PING_SETTING_KEY },
        field: "value",
        expected,
        value,
      },
      30_000,
    )) as { state?: unknown; detail?: unknown } | null;
    if (reply?.state === "stored") return null;
    return typeof reply?.detail === "string"
      ? reply.detail
      : "World did not store the choice.";
  } catch (cause) {
    return cause instanceof Error ? cause.message : String(cause);
  }
}
