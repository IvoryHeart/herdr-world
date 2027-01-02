/**
 * "Files your agents send" through World (#1983): whether a file a
 * verified agent sends lands in Chat right away or waits for Share to Chat
 * is the World setting `chatNativeSends`. The browser keeps no copy: it
 * reads the stored setting from the replica (`ui_settings`) and changes it
 * with `world.command`, naming the value it showed.
 */

import { useSyncExternalStore } from "react";
import {
  CHAT_NATIVE_SENDS_SETTING_KEY,
  parseChatNativeSends,
  type ChatNativeSends,
} from "../../../../shared/worldShares";
import { bridge } from "../../api";
import { worldRuntimeStore } from "../../world/runtimeStore";
import { newId } from "../../world/worldCommands";

type Client = {
  call(method: string, params: unknown, timeoutMs?: number): Promise<unknown>;
};

/** The stored choice, or null while World holds none (the default). */
export function useStoredChatNativeSends(): ChatNativeSends | null {
  const select = () =>
    worldRuntimeStore.get().uiSettings?.ui[CHAT_NATIVE_SENDS_SETTING_KEY];
  return parseChatNativeSends(
    useSyncExternalStore(worldRuntimeStore.subscribe, select, select),
  );
}

/**
 * Change the choice; the reason it was not stored, or null once World
 * stored it. `expected` is the stored value this page showed: World
 * refuses when another view changed it meanwhile.
 */
export async function setChatNativeSends(
  expected: ChatNativeSends | null,
  value: ChatNativeSends,
  client: Client = bridge,
): Promise<string | null> {
  try {
    const reply = (await client.call(
      "world.command",
      {
        id: newId(),
        entity: { kind: "setting", key: CHAT_NATIVE_SENDS_SETTING_KEY },
        field: "value",
        expected,
        value,
      },
      30_000,
    )) as { state?: unknown; detail?: unknown } | null;
    if (reply?.state === "stored") return null;
    return typeof reply?.detail === "string"
      ? reply.detail
      : "World did not store the setting.";
  } catch (cause) {
    return cause instanceof Error ? cause.message : String(cause);
  }
}
