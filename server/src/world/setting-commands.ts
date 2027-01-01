/**
 * World commands for World's own settings (openspec world-one-object, step
 * 2, and Spaces' manual agent order, step 9.2): an explicit change of "Group
 * runtimes" or of the agent order names the setting, the value the caller
 * saw and the value asked for. Settings are World's own store, so the
 * commit is the observation: the command is recorded in the World ledger's
 * change history before the setting is written, settles as `stored` (or
 * `failed`) when the settings write returns, is published under a new
 * revision, and its one record then holds the value before, the value after
 * and the outcome. A choice only sets a value, so it
 * is accepted even when the value the caller saw is no longer current; the
 * record keeps both.
 *
 * Regrouping because the topology changed is not a command and leaves no
 * history: the grouping is derived (shared/hostGrouping.ts).
 */

import {
  parseRuntimeGrouping,
  RUNTIME_GROUPING_SETTING_KEY,
  type RuntimeGrouping,
} from "../../../shared/hostGrouping";
import {
  NETWORK_ACCESS_SETTING_KEY,
  parseNetworkAccessSetting,
} from "../../../shared/networkAccess";
import {
  AGENT_ORDER_SETTING_KEY,
  parseAgentOrderSetting,
} from "../../../shared/worldAgentOrder";
import {
  CHAT_NATIVE_SENDS_SETTING_KEY,
  parseChatNativeSends,
  type ChatNativeSends,
} from "../../../shared/worldShares";
import {
  parseUsagePriceRatesSetting,
  parseUsagePriceRefresh,
  USAGE_PRICE_RATES_SETTING_KEY,
  USAGE_PRICE_REFRESH_SETTING_KEY,
  type UsagePriceRatesSetting,
  type UsagePriceRefresh,
} from "../../../shared/usagePrices";
import {
  parseUsagePingChoice,
  USAGE_PING_SETTING_KEY,
  type UsagePingChoice,
} from "../../../shared/usagePing";

type SettingCommandOf<Key extends string, Value> = {
  id: string;
  entity: { kind: "setting"; key: Key };
  field: "value";
  /** The value the caller saw; null when it saw none. */
  expected: Value | null;
  value: Value;
};

export type SettingCommandInput =
  | SettingCommandOf<typeof RUNTIME_GROUPING_SETTING_KEY, RuntimeGrouping>
  | SettingCommandOf<typeof AGENT_ORDER_SETTING_KEY, string[]>
  | SettingCommandOf<typeof NETWORK_ACCESS_SETTING_KEY, boolean>
  | SettingCommandOf<
      typeof USAGE_PRICE_RATES_SETTING_KEY,
      UsagePriceRatesSetting
    >
  | SettingCommandOf<typeof USAGE_PRICE_REFRESH_SETTING_KEY, UsagePriceRefresh>
  | SettingCommandOf<typeof USAGE_PING_SETTING_KEY, UsagePingChoice>
  | SettingCommandOf<typeof CHAT_NATIVE_SENDS_SETTING_KEY, ChatNativeSends>;

/** Each setting a command may change, with its value's parser. */
const SETTINGS: Record<
  SettingCommandInput["entity"]["key"],
  (value: unknown) => SettingCommandInput["value"] | null
> = {
  [RUNTIME_GROUPING_SETTING_KEY]: parseRuntimeGrouping,
  [AGENT_ORDER_SETTING_KEY]: parseAgentOrderSetting,
  [NETWORK_ACCESS_SETTING_KEY]: parseNetworkAccessSetting,
  // Usage prices (#1890): your own rates and the daily price download.
  [USAGE_PRICE_RATES_SETTING_KEY]: parseUsagePriceRatesSetting,
  [USAGE_PRICE_REFRESH_SETTING_KEY]: parseUsagePriceRefresh,
  // The opt-in usage ping (#1936): on, off or ask later.
  [USAGE_PING_SETTING_KEY]: parseUsagePingChoice,
  // Where a harness's own send-file call lands in Chat (#1983).
  [CHAT_NATIVE_SENDS_SETTING_KEY]: parseChatNativeSends,
};

const ORDER_CHANGED = "The agent order changed since you looked; look again.";
const RATES_CHANGED = "Your own prices changed since you looked; look again.";
const SETTING_CHANGED = "The setting changed since; look again.";

/** A setting's value as its command takes it, or null when it is none. */
export const settingValue = (
  key: SettingCommandInput["entity"]["key"],
  value: unknown,
) => SETTINGS[key](value);

/** Whether two setting values are the same value. */
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * `accepted` is recorded before the setting is written; `stored`, `failed`
 * or `uncertain` replaces it in place once the write settles.
 */
type SettingCommandState = "accepted" | "stored" | "failed" | "uncertain";

export type SettingCommandRecord = SettingCommandInput & {
  state: SettingCommandState;
  /** The value the settings held when the change was written. */
  before: unknown;
  /** The value the settings hold after it; absent when the write failed. */
  observed?: unknown;
  detail?: string;
  at: number;
};

const ID_LIMIT = 64;

/** A world.command for a setting, or null when it names another entity. */
export function parseSettingCommand(
  params: unknown,
): SettingCommandInput | null {
  const input = (params ?? {}) as Record<string, unknown>;
  const entity = (input.entity ?? {}) as Record<string, unknown>;
  if (entity.kind !== "setting") return null;
  const id =
    typeof input.id === "string" &&
    input.id.length > 0 &&
    input.id.length <= ID_LIMIT
      ? input.id
      : null;
  const key = entity.key as SettingCommandInput["entity"]["key"];
  const parse = Object.hasOwn(SETTINGS, String(key)) ? SETTINGS[key] : null;
  const value = parse?.(input.value) ?? null;
  const expected =
    input.expected === null ? null : (parse?.(input.expected) ?? null);
  if (
    !id ||
    !parse ||
    input.field !== "value" ||
    value === null ||
    (input.expected !== null && expected === null)
  )
    throw new Error("invalid World setting command");
  return {
    id,
    entity: { kind: "setting", key },
    field: "value",
    expected,
    value,
  } as SettingCommandInput;
}

const NAMES: Record<RuntimeGrouping, string> = {
  machine: "by machine",
  runtime: "by runtime",
};
const named = (value: unknown) => {
  const grouping = parseRuntimeGrouping(value);
  return grouping ? NAMES[grouping] : "unset";
};

const USAGE_PING_NAMES: Record<UsagePingChoice, string> = {
  on: "on",
  off: "off",
  later: "ask later",
};

/** What a setting command changes, as its history line names it. */
function changeOf(record: SettingCommandRecord) {
  if (record.entity.key === AGENT_ORDER_SETTING_KEY) {
    const count = (record.value as string[]).length;
    return `Agent order (${count} agent${count === 1 ? "" : "s"})`;
  }
  if (record.entity.key === NETWORK_ACCESS_SETTING_KEY)
    return `Let devices on my network connect ${record.value ? "on" : "off"}`;
  if (record.entity.key === USAGE_PRICE_RATES_SETTING_KEY) {
    const count = Object.keys(
      (record.value as UsagePriceRatesSetting).models,
    ).length;
    return `Own prices (${count} model${count === 1 ? "" : "s"})`;
  }
  if (record.entity.key === USAGE_PRICE_REFRESH_SETTING_KEY)
    return `Daily price download ${record.value as UsagePriceRefresh}`;
  if (record.entity.key === USAGE_PING_SETTING_KEY)
    return `Usage ping ${USAGE_PING_NAMES[record.value as UsagePingChoice]}`;
  if (record.entity.key === CHAT_NATIVE_SENDS_SETTING_KEY)
    return record.value === "chat"
      ? "Files your agents send: show in Chat"
      : "Files your agents send: wait for Share to Chat";
  return `Group runtimes ${named(record.before)} → ${NAMES[record.value as RuntimeGrouping]}`;
}

/** The change history line for a setting command. */
export function settingCommandSummary(record: SettingCommandRecord) {
  const change = changeOf(record);
  const reason = record.detail ? `: ${record.detail}` : "";
  switch (record.state) {
    case "accepted":
      return `Changing ${change}`;
    case "stored":
      return change;
    case "failed":
      return `${change} failed${reason}`;
    case "uncertain":
      return `${change} uncertain${reason}`;
  }
}

const NOT_RECORDED = "World could not record the change, so it made none";
const INTERRUPTED = "World stopped before the change settled";

/**
 * Record, then commit: the command's one history record is written as
 * `accepted` before the setting is, and replaced in place by its outcome. A
 * command whose acceptance cannot be recorded changes nothing. An outcome
 * that cannot be recorded (or a restart between the write and its record)
 * leaves the record `accepted`; the next command, or the next start
 * (`recover`), settles it first: from the outcome still held, or after a
 * restart from the value the settings hold. Commands run one at a time.
 */
export function createSettingCommands(deps: {
  now(): number;
  /** The value the settings hold now. */
  read(key: string): Promise<unknown>;
  /** Write the setting; resolves with the value before and after. */
  write(
    key: string,
    value: SettingCommandInput["value"],
  ): Promise<{ before: unknown; value: unknown }>;
  /** Publish World's own values under a new revision to every browser. */
  publish(): void;
  /** Create, or replace in place, the command's one history record. */
  record(record: SettingCommandRecord): Promise<void>;
  /** History records still `accepted`. */
  unsettled(): readonly SettingCommandRecord[];
  log(message: string): void;
}) {
  /** Outcomes known here whose record is not written yet, by command ID. */
  const outcomes = new Map<string, SettingCommandRecord>();
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(run: () => Promise<T>) => {
    const next = queue.then(run);
    queue = next.catch(() => undefined);
    return next;
  };

  async function settle() {
    for (const accepted of deps.unsettled()) {
      let outcome = outcomes.get(accepted.id);
      if (!outcome) {
        const current = await deps.read(accepted.entity.key);
        outcome = same(current, accepted.value)
          ? { ...accepted, state: "stored", observed: current }
          : {
              ...accepted,
              state: "uncertain",
              observed: current ?? null,
              detail: INTERRUPTED,
            };
      }
      try {
        await deps.record(outcome);
        outcomes.delete(accepted.id);
      } catch (error) {
        outcomes.set(accepted.id, outcome);
        deps.log(`World setting history not settled: ${error}`);
      }
    }
  }

  async function submit(
    input: SettingCommandInput,
    exact = false,
  ): Promise<SettingCommandRecord> {
    await settle().catch((error) =>
      deps.log(`World setting history not settled: ${error}`),
    );
    const at = deps.now();
    let before: unknown;
    try {
      before = (await deps.read(input.entity.key)) ?? null;
    } catch {
      before = input.expected;
    }
    const accepted: SettingCommandRecord = {
      ...input,
      state: "accepted",
      before,
      at,
    };
    // An order is written whole, so one based on an order that has changed
    // since would undo the other change: World refuses it unrecorded, as it
    // refuses an undo of a setting changed since (world-one-object 13.1).
    // Your own prices are written whole too; a hand-edited value World
    // cannot read counts as none, as views show it.
    const order = input.entity.key === AGENT_ORDER_SETTING_KEY;
    const rates = input.entity.key === USAGE_PRICE_RATES_SETTING_KEY;
    const shown = rates ? parseUsagePriceRatesSetting(before) : before;
    if ((order || rates || exact) && !same(shown, input.expected))
      return {
        ...accepted,
        state: "failed",
        detail: order ? ORDER_CHANGED : rates ? RATES_CHANGED : SETTING_CHANGED,
      };
    try {
      await deps.record(accepted);
    } catch (error) {
      deps.log(`World setting history not recorded: ${error}`);
      return { ...accepted, state: "failed", detail: NOT_RECORDED };
    }
    let outcome: SettingCommandRecord;
    try {
      const written = await deps.write(input.entity.key, input.value);
      outcome = {
        ...accepted,
        state: "stored",
        before: written.before ?? null,
        observed: written.value,
      };
    } catch (error) {
      outcome = {
        ...accepted,
        state: "failed",
        detail: error instanceof Error ? error.message : String(error),
      };
    }
    if (outcome.state === "stored") deps.publish();
    try {
      await deps.record(outcome);
    } catch (error) {
      outcomes.set(outcome.id, outcome);
      deps.log(`World setting history not settled: ${error}`);
    }
    return outcome;
  }

  return {
    /** `exact`: refused unless the setting still holds `expected`. */
    submit: (input: SettingCommandInput, exact?: boolean) =>
      serial(() => submit(input, exact)),
    /** Settle records a restart left `accepted`. */
    recover: () => serial(settle),
  };
}

export type SettingCommands = ReturnType<typeof createSettingCommands>;
