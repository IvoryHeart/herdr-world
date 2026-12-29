import { clock } from "../../clock";
import { useEffect } from "react";
import type {
  UsageEntity,
  UsageTotal,
  WorldUsageSnapshot,
} from "../../../../shared/usage";
import { USAGE_SUBSCRIBER_NOTE } from "../../../../shared/usageHarnesses";
import {
  USAGE_UNPRICED_NOTE,
  usagePriceText,
  type UsagePriceStatus,
} from "../../../../shared/usagePrices";
import { formatOfficeUsage } from "../officeObservability";
import {
  usageComputers,
  usageConnectionState,
  usageGeneration,
} from "../../../../shared/usageComputers";
import { useHostGrouping } from "../useHostGroups";
import {
  townHostPartial,
  townUsageCounted,
  townUsagePrice,
  townUsageStore,
  useTownCurrentUsage,
  type TownCurrentUsage,
  type TownUsagePrice,
  type TownUsageStore,
  type TownUsageWindow,
} from "./townPlaceUsage";

/**
 * Town's expenses boards (#213): the city billboard by the town center and a
 * building's expenses on its reception board. A read model over the service's
 * harness usage (`world.usage.get`, docs/usage.md) with its honesty rules:
 *
 * - Totals are the service's own projections, one rollup level per figure.
 *   A host's total is its host rollup and its rooms are workspace rollups;
 *   levels are never added together. Usage tied to no room is computed from
 *   the counted entities, as the service counts a total.
 * - Stale, missing and unavailable entities are left out of totals; the
 *   board says stale numbers were left out.
 * - A null estimated cost stays null and says why: no price table, or models
 *   missing from it. It is never $0. With some models unpriced, the estimate
 *   covers the priced ones and says "some models unpriced" (#1918).
 * - A host with no readable harness has no data, which is never shown as 0.
 * - A read kept through failed refreshes, or from before the UTC day turned,
 *   is stale and shows no figures (`townUsageCurrent`).
 */

/** One figure: tokens, and the estimate with why it is null when it is. */
export type TownExpenseTotal = {
  tokens: number;
  /** Estimated from the operator's price table; null when unpriced. */
  costUsd: number | null;
  price: TownUsagePrice;
  /** Usage records counted; 0 means none recorded, not measured zero cost. */
  records: number;
};

/** What the figures leave out, said on the board. */
export type TownExpenseCoverage = {
  /** A harness was read only in part, or the read was cut short. */
  partial: boolean;
  /** Some numbers are stale and are not in the totals. */
  stale: boolean;
  /** Hosts with no readable harness: no data, not zero. */
  noDataHosts: number;
  refreshingHosts?: number;
  /** Detail is bounded separately; totals still include all collected rows. */
  detailsLimited?: boolean;
  testData?: boolean;
};

export type TownExpenseRoom = {
  workspaceId: string;
  generation: number;
  total: TownExpenseTotal;
};

type Waiting = { status: "loading" | "unavailable" | "stale" | "no-data" };

export type TownCityExpenses =
  | Waiting
  | {
      status: "ready";
      window: TownUsageWindow;
      total: TownExpenseTotal;
      /** Usage the service could not tie to a pane. */
      unattributed: TownExpenseTotal;
      coverage: TownExpenseCoverage;
    };

export type TownHostExpenses =
  | Waiting
  | {
      status: "ready";
      window: TownUsageWindow;
      total: TownExpenseTotal;
      /** The host's rooms by spend, most first, at most `TOWN_TOP_ROOMS`. */
      rooms: TownExpenseRoom[];
      /** Rooms with usage beyond the ones listed. */
      moreRooms: number;
      /** The host's usage the service could not tie to a room. */
      unattributed: TownExpenseTotal;
      coverage: TownExpenseCoverage;
    };

/** A reception's expenses list its three costliest rooms. */
export const TOWN_TOP_ROOMS = 3;

function figure(
  total: UsageTotal,
  counted: readonly UsageEntity[],
  tableVersion?: string | null,
) {
  return {
    tokens: total.total_tokens,
    costUsd: total.estimated_cost_usd,
    price: townUsagePrice(
      total.estimated_cost_usd,
      counted,
      tableVersion,
      total.unpriced_records,
    ),
    records: total.records,
  } satisfies TownExpenseTotal;
}

/** Counted entities as one total, by the service's rule (totals.ts). */
function entityFigure(entities: readonly UsageEntity[]): TownExpenseTotal {
  const counted = entities.filter(townUsageCounted);
  let tokens = 0;
  let cost = 0;
  let unpriced = 0;
  for (const entity of counted) {
    tokens += entity.total_tokens;
    if (entity.estimated_cost_usd === null) unpriced++;
    else cost += entity.estimated_cost_usd;
  }
  const costUsd = counted.length > unpriced ? cost : null;
  return {
    tokens,
    costUsd,
    price: townUsagePrice(costUsd, counted, undefined, unpriced),
    records: counted.length,
  };
}

type UsageComputers = ReturnType<typeof usageComputers>;

/** A single reception desk, or a usage read before the host list arrives. */
function connectionCoverage(
  snapshot: WorldUsageSnapshot,
  sources: WorldUsageSnapshot["sources"],
) {
  const states = new Map<string, ReturnType<typeof usageConnectionState>>();
  for (const {
    connection_id: id,
    connection_generation: generation,
  } of sources) {
    const key = JSON.stringify([id, generation]);
    if (!states.has(key))
      states.set(key, usageConnectionState(snapshot, id, generation));
  }
  return [...states.values()].map((state) => ({
    loading: state === "loading",
    missing: state === "no-data",
    partial: false,
  }));
}

function coverage(
  snapshot: WorldUsageSnapshot,
  owns: (target: {
    connection_id: string;
    connection_generation: number;
  }) => boolean,
  computers?: UsageComputers,
): TownExpenseCoverage {
  const sources = snapshot.sources.filter(owns);
  const entities = snapshot.entities.filter(owns);
  const hosts = computers?.length
    ? computers
    : connectionCoverage(snapshot, sources);
  const noDataHosts = hosts.filter((row) => row.missing).length;
  const refreshingHosts = hosts.filter((row) => row.loading).length;
  return {
    partial:
      snapshot.truncated ||
      hosts.some((row) => row.partial) ||
      sources.some((s) => s.state === "partial") ||
      entities.some((e) => e.state === "partial"),
    stale:
      sources.some((s) => s.state === "stale") ||
      entities.some((e) => e.state === "stale"),
    noDataHosts,
    ...(refreshingHosts ? { refreshingHosts } : {}),
    ...(snapshot.details_truncated ? { detailsLimited: true } : {}),
    ...(snapshot.incarnation === "town-economy-preview" ||
    snapshot.incarnation === "town-scale"
      ? { testData: true }
      : {}),
  };
}

const waiting = (state: TownCurrentUsage): Waiting | null => {
  if (state.status === "ready") return null;
  if (state.status === "failed") return { status: "unavailable" };
  if (state.status === "stale") return { status: "stale" };
  return { status: "loading" };
};

/** @internal Pure city totals for useCityExpenses and its fixture checks. */
export function townCityExpenses(
  state: TownCurrentUsage,
  computers?: UsageComputers,
): TownCityExpenses {
  const pending = waiting(state);
  if (pending || state.status !== "ready") return pending!;
  const { snapshot } = state;
  if (
    !snapshot.sources.some(
      (s) => s.state === "available" || s.state === "partial",
    )
  )
    return {
      status: snapshot.sources.some((s) => s.refreshing)
        ? "loading"
        : "no-data",
    };
  const counted = snapshot.entities.filter(townUsageCounted);
  return {
    status: "ready",
    window: snapshot.window.kind,
    total: figure(snapshot.total, counted, snapshot.price_table_version),
    unattributed: figure(
      snapshot.unattributed,
      counted.filter((e) => !e.pane_id),
      snapshot.price_table_version,
    ),
    coverage: coverage(snapshot, () => true, computers),
  };
}

/** City notices and the Hosts panel use the same computer boundaries. */
export function useCityExpenses(state: TownCurrentUsage) {
  const grouping = useHostGrouping();
  const computers =
    state.status === "ready" && grouping
      ? usageComputers(state.snapshot, grouping)
      : [];
  return { expenses: townCityExpenses(state, computers), computers };
}

export function townExpenseHosts(computers: UsageComputers) {
  return computers.map(
    ({ id, label, tokens, records, costUsd, unpriced, loading, missing }) => ({
      id,
      label,
      detail: records
        ? `${formatOfficeUsage(tokens)} tokens${costUsd === null ? "" : ` · ${townUsd(costUsd)} est.${unpriced ? `, ${townPriceNote("unpriced")}` : ""}`}`
        : loading
          ? "Updating…"
          : missing
            ? "No data"
            : "None recorded",
    }),
  );
}

const spend = (a: TownExpenseRoom, b: TownExpenseRoom, byCost: boolean) =>
  (byCost ? b.total.costUsd! - a.total.costUsd! : 0) ||
  b.total.tokens - a.total.tokens;

/** One host's expenses, for its reception board. */
export function townHostExpenses(
  state: TownCurrentUsage,
  connectionId: string,
): TownHostExpenses {
  const pending = waiting(state);
  if (pending || state.status !== "ready") return pending!;
  const { snapshot } = state;
  const generation = usageGeneration(snapshot, connectionId);
  if (generation === null) return { status: "no-data" };
  const status = usageConnectionState(snapshot, connectionId, generation);
  if (status !== "ready") return { status };
  const owns = (target: {
    connection_id: string;
    connection_generation: number;
  }) =>
    target.connection_id === connectionId &&
    target.connection_generation === generation;
  const entities = snapshot.entities.filter(owns);
  const counted = entities.filter(townUsageCounted);
  const host = snapshot.rollups.find(
    (rollup) => rollup.level === "host" && owns(rollup),
  );
  const rooms: TownExpenseRoom[] = snapshot.rollups
    .filter(
      (rollup) =>
        rollup.level === "workspace" &&
        rollup.workspace_id !== null &&
        rollup.records > 0 &&
        owns(rollup),
    )
    .map((rollup) => ({
      workspaceId: rollup.workspace_id!,
      generation: rollup.connection_generation,
      total: figure(
        rollup,
        counted.filter((e) => e.workspace_id === rollup.workspace_id),
        snapshot.price_table_version,
      ),
    }));
  // By cost when every room is priced, else by tokens: a null cost is not
  // the cheapest.
  const byCost = rooms.every((room) => room.total.price === "priced");
  rooms.sort((a, b) => spend(a, b, byCost));
  return {
    status: "ready",
    window: snapshot.window.kind,
    total: host
      ? figure(host, counted, snapshot.price_table_version)
      : entityFigure([]),
    rooms: rooms.slice(0, TOWN_TOP_ROOMS),
    moreRooms: Math.max(0, rooms.length - TOWN_TOP_ROOMS),
    unattributed: host?.unattributed
      ? figure(
          host.unattributed,
          counted.filter((e) => !e.workspace_id),
          snapshot.price_table_version,
        )
      : entityFigure(entities.filter((e) => !e.workspace_id)),
    coverage: {
      ...coverage(snapshot, owns),
      partial:
        snapshot.truncated ||
        townHostPartial(snapshot, connectionId, generation) ||
        entities.some((e) => e.state === "partial"),
    },
  };
}

/** "$3.40": an estimate in US dollars, as the price table states rates. */
export function townUsd(value: number) {
  if (value > 0 && value < 0.01) return "<$0.01";
  return `$${value.toLocaleString("en-US", {
    minimumFractionDigits: value >= 1000 ? 0 : 2,
    maximumFractionDigits: value >= 1000 ? 0 : 2,
  })}`;
}

/** Why a figure has no cost. */
export const townPriceNote = (price: Exclude<TownUsagePrice, "priced">) =>
  price === "no-table" ? "no price table" : USAGE_UNPRICED_NOTE;

/**
 * "$3.40 est.", "$3.40 est., some models unpriced" when the estimate leaves
 * some models out (#1918), or why there is no cost; null when nothing was
 * recorded. The usage CLI says the same (`USAGE_UNPRICED_NOTE`).
 */
export function townCostText(total: TownExpenseTotal) {
  if (!total.records) return null;
  const note = total.price === "priced" ? null : townPriceNote(total.price);
  if (total.costUsd === null) return note ?? townPriceNote("unpriced");
  return `${townUsd(total.costUsd)} est.${note ? `, ${note}` : ""}`;
}

/**
 * A cost in few characters, for a folded sign or a room's row: "$3.40", or
 * "$3.40+" when the estimate leaves some models out, since the true cost is
 * at least that (#1918); null when there is no estimate. Its full words are
 * `townCostText`.
 */
export function townShortCost(total: TownExpenseTotal) {
  if (total.costUsd === null || total.price === "no-table") return null;
  return `${townUsd(total.costUsd)}${total.price === "unpriced" ? "+" : ""}`;
}

/** "1.2M tokens · $3.40 est.", or "none recorded" for no records. */
export function townExpenseText(total: TownExpenseTotal) {
  const cost = townCostText(total);
  return cost === null
    ? "none recorded"
    : `${formatOfficeUsage(total.tokens)} tokens · ${cost}`;
}

/** The notes under Board's facts (#787): what its totals leave out. */
export function townCoverageNotes(
  coverage: TownExpenseCoverage,
  unattributed: TownExpenseTotal,
) {
  const notes: string[] = [];
  if (coverage.testData) notes.push("TEST DATA · synthetic economy");
  if (unattributed.records)
    notes.push(
      `${formatOfficeUsage(unattributed.tokens)} unattributed (included)`,
    );
  if (coverage.partial) notes.push("partial");
  if (coverage.detailsLimited)
    notes.push("detail list limited; totals include all collected usage");
  if (coverage.stale) notes.push("stale data left out");
  if (coverage.refreshingHosts) notes.push("updating host usage");
  if (coverage.noDataHosts)
    notes.push(
      `no data from ${coverage.noDataHosts} ${coverage.noDataHosts === 1 ? "host" : "hosts"}`,
    );
  return notes;
}

/**
 * One thing a figure leaves out or includes: a few words for the board's one
 * caveat line (null when it only needs explaining) and the full explanation
 * for its tooltip.
 */
export type TownExpenseCaveat = {
  short: string | null;
  label: string;
  detail: string;
  explain: string;
};

const PARTIAL_EXPLAIN =
  "Partial: a harness was read only in part, or the read was cut short, so the figures may be low.";

/** A place's partial read, as on the expense boards. */
export const TOWN_PARTIAL_CAVEAT: TownExpenseCaveat = {
  short: "partial",
  label: "Partial",
  detail: "Some usage may be missing",
  explain: PARTIAL_EXPLAIN,
};

/**
 * What a board's totals leave out or include. `scope` names what usage was
 * not tied to: the city's unattributed usage has no pane, a host's no room.
 */
export function townCoverageCaveats(
  coverage: TownExpenseCoverage,
  unattributed: TownExpenseTotal,
  scope: "pane" | "room",
) {
  const caveats: TownExpenseCaveat[] = [];
  if (coverage.testData)
    caveats.push({
      short: "TEST DATA",
      label: "Preview",
      detail: "Sample figures",
      explain:
        "Test data: a synthetic economy for this preview, not your harness logs.",
    });
  if (coverage.partial) caveats.push(TOWN_PARTIAL_CAVEAT);
  if (coverage.stale)
    caveats.push({
      short: "stale left out",
      label: "Stale",
      detail: "Old counts excluded",
      explain:
        "Stale data left out: numbers that could not be refreshed are not in the totals.",
    });
  if (coverage.refreshingHosts)
    caveats.push({
      short: "updating",
      label: "Updating",
      detail: "Waiting for host logs",
      explain: "Waiting for host logs.",
    });
  if (coverage.noDataHosts) {
    const hosts = `${coverage.noDataHosts} ${coverage.noDataHosts === 1 ? "host" : "hosts"}`;
    caveats.push({
      short: `${hosts} missing`,
      label: "Missing",
      detail: `No data from ${hosts}`,
      explain: `No data from ${hosts}: harness logs could not be read there. Missing, not zero.`,
    });
  }
  if (unattributed.records)
    caveats.push({
      short: null,
      label: scope === "pane" ? "Not tied to an agent" : "Not tied to a room",
      detail: `${formatOfficeUsage(unattributed.tokens)} already counted`,
      explain: `${formatOfficeUsage(unattributed.tokens)} tokens unattributed: usage not tied to ${
        scope === "pane" ? "an agent's pane" : "one of its rooms"
      }. Already included in the total, not another charge.`,
    });
  if (coverage.detailsLimited)
    caveats.push({
      short: null,
      label: "Some entries hidden",
      detail: "Still in the total",
      explain:
        "Detail list limited: fewer entries were listed, but the totals include all collected usage.",
    });
  return caveats;
}

/**
 * What the city's dollars are priced with (#1890), as World publishes it:
 * the list and its date, your own rates, a failed download and the note for
 * subscribers on a flat plan. A failed download also says so on the board.
 */
export function townPriceCaveat(status: UsagePriceStatus): TownExpenseCaveat {
  const failed = status.refresh === "on" && Boolean(status.failure);
  const explain = `${usagePriceText(status)}. ${USAGE_SUBSCRIBER_NOTE}`;
  return {
    short: failed ? "prices not updated" : null,
    label: failed ? "Prices not updated" : "Prices",
    detail: explain,
    explain,
  };
}

/** The board's one caveat line: a few words each, or "" for none. */
export const townCaveatLine = (caveats: readonly TownExpenseCaveat[]) =>
  caveats.flatMap((caveat) => (caveat.short ? [caveat.short] : [])).join(" · ");

export const TOWN_WINDOW_LABEL: Record<TownUsageWindow, string> = {
  today: "Today",
  "7d": "7 days",
};

/** Boards re-read usage about once a minute while shown, and on focus. */
export const TOWN_EXPENSES_REFRESH_MS = 60_000;

/**
 * A window's usage as it may be shown now, read when the board mounts,
 * every minute while it is shown and when the page regains focus; never
 * while the page is hidden. The store holds requests to one per 30 seconds,
 * the service's interval.
 */
export function useTownExpensesUsage(store: TownUsageStore = townUsageStore()) {
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "hidden") store.request();
    };
    refresh();
    const timer = clock.setInterval(refresh, TOWN_EXPENSES_REFRESH_MS);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clock.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [store]);
  return useTownCurrentUsage(store);
}
