/**
 * The price settings through World (#1890): your own rates and the daily
 * price download are World settings (`usagePriceRates`,
 * `usagePriceRefresh`). The browser keeps no copy: it reads the published
 * status (`usage_prices`) and the stored settings (`ui_settings`) from the
 * replica and changes them with `world.command`, naming the value it showed.
 */

import { useMemo, useSyncExternalStore } from "react";
import {
  parseUsagePriceRatesSetting,
  parseUsagePriceRefresh,
  USAGE_PRICE_RATES_SETTING_KEY,
  USAGE_PRICE_REFRESH_SETTING_KEY,
  type UsagePriceRatesSetting,
  type UsagePriceRefresh,
} from "../../../../shared/usagePrices";
import { bridge } from "../../api";
import { worldRuntimeStore } from "../runtimeStore";
import { newId } from "../worldCommands";
export { useWorldUsagePrices } from "../runtimeHooks";

type Client = {
  call(method: string, params: unknown, timeoutMs?: number): Promise<unknown>;
};

const stored = (key: string) => worldRuntimeStore.get().uiSettings?.ui[key];

/** The stored own-rates setting, or null when Settings holds none yet. */
export function useStoredUsagePriceRates(): UsagePriceRatesSetting | null {
  const select = () => stored(USAGE_PRICE_RATES_SETTING_KEY);
  const value = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    select,
    select,
  );
  // A value World cannot read counts as none, as World itself takes it.
  return useMemo(() => parseUsagePriceRatesSetting(value), [value]);
}

/** The stored daily-download setting, or null when never set. */
export function useStoredUsagePriceRefresh(): UsagePriceRefresh | null {
  const select = () => stored(USAGE_PRICE_REFRESH_SETTING_KEY);
  const value = useSyncExternalStore(
    worldRuntimeStore.subscribe,
    select,
    select,
  );
  return parseUsagePriceRefresh(value);
}

/**
 * Change one price setting; the reason it was not stored, or null once
 * World stored it. Views follow World's next publication.
 */
async function setThroughWorld(
  key: string,
  expected: unknown,
  value: unknown,
  client: Client,
): Promise<string | null> {
  try {
    const reply = (await client.call(
      "world.command",
      {
        id: newId(),
        entity: { kind: "setting", key },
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

/**
 * Save your own rates whole. `expected` is the stored setting this page
 * showed (null before any save); World refuses when another view changed
 * them meanwhile.
 */
export function saveUsagePriceRates(
  expected: UsagePriceRatesSetting | null,
  value: UsagePriceRatesSetting,
  client: Client = bridge,
) {
  return setThroughWorld(
    USAGE_PRICE_RATES_SETTING_KEY,
    expected,
    value,
    client,
  );
}

/** Switch the daily price download on or off. */
export function setUsagePriceRefresh(
  expected: UsagePriceRefresh | null,
  value: UsagePriceRefresh,
  client: Client = bridge,
) {
  return setThroughWorld(
    USAGE_PRICE_REFRESH_SETTING_KEY,
    expected,
    value,
    client,
  );
}
