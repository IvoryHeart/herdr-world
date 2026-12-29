import { publishedAtWork } from "../../../shared/agentStatus";
import {
  usageLimitExpired,
  type UsageAtWork,
  type UsageContext,
  type UsageEntity,
  type UsageLimit,
  type UsageSource,
  type UsageState,
  type WorldUsageSnapshot,
} from "../../../shared/usage";
import type { ConnectionStatus } from "../connections/types";
import type { WorldSnapshotResult } from "../world/snapshot";
import type { OfficeObservabilitySnapshot } from "../world/observability";
import type { RuntimeUsage } from "./host";
import { estimateUsage, tokenTotal, type UsagePrices } from "./totals";
import { usageDigest } from "./host";
import { USAGE_TOKEN_HARNESSES } from "../../../shared/usageHarnesses";
import { joinUsageSpans } from "../../../shared/usageSpans";
import type { Scheduler } from "../service/ports";
import { usageScope } from "./lifetime";
import { codexIdsFromTitle } from "../agent/session-resolver";
import { normalizeAgentName } from "../agent/chat-harnesses";
import { boundUsageDetails, summarizeUsage } from "./summary";
import { contextWindowTokens } from "./context-window";

import type { RuntimeReader } from "../adapters/runtime-ports";
import {
  USAGE_ACCOUNT_HARNESSES,
  type AccountLimitRead,
  type UsageAccountHarness,
} from "./account";
import type { LimitObservation } from "./projection";

/**
 * A harness's own login is asked for its limits at most this often per
 * connection, and only while a view or the CLI reads usage.
 */
const USAGE_ACCOUNT_READ_MS = 5 * 60_000;
/** After a refusal, a missing login or a failure, wait this long instead. */
const USAGE_ACCOUNT_RETRY_MS = 15 * 60_000;
/**
 * Why a host has no current reading when its harness's login cannot be used.
 * A `signed-out` or `sign-in` answer also sets the limit's `needs_sign_in`;
 * the words "Needs a sign-in" come from that flag (`usageLimitReason`).
 */
const ACCOUNT_REASONS: Record<
  UsageAccountHarness,
  Partial<Record<"signed-out" | "sign-in" | "store", string>>
> = {
  claude: {
    "signed-out":
      "Claude Code is not signed in to a subscription on this host.",
    "sign-in":
      "Claude Code's sign-in on this host has expired; sign in again, or start Claude Code once to renew it.",
  },
  codex: {
    "signed-out": "Codex is not signed in with ChatGPT on this host.",
    "sign-in":
      "Codex's sign-in on this host was refused; sign in again, or start Codex once to renew it.",
    store:
      "Codex keeps its sign-in in the system keyring (or in memory only) on this host, which World does not read; its limits come from Codex's session logs.",
  },
};
type FolderRef = { key: string; label: string };
type AccountEntry = {
  asked: number;
  state: AccountLimitRead["state"] | null;
  answers: Map<string, Login>;
};
const limitKey = (harness: string, folder?: FolderRef) =>
  harness + "/" + (folder?.key ?? "");
type Login = {
  folder?: FolderRef;
  /** The last answer, and when it was asked for (null before the first). */
  state: AccountLimitRead["state"] | null;
  settled: number;
  /** The newest numbers read, for the generation that read them. */
  reading: { generation: number; limit: LimitObservation } | null;
};

type UsageRuntime = {
  operations: RuntimeReader;
  usage(
    agents: Record<string, unknown>[],
    now: number,
    isCurrent: () => boolean,
    signal: AbortSignal,
    accounts?: UsageAccountHarness[],
  ): Promise<RuntimeUsage>;
};
type Lease = {
  generation: number;
  runtime: UsageRuntime;
  isCurrent(): boolean;
};
type Cached = {
  generation: number;
  checked: number;
  success: Map<string, number>;
  topology: string;
  value: RuntimeUsage;
  stale: Set<string>;
  /** Harnesses whose limits were kept from an earlier read after this one failed. */
  limitsStale: Set<string>;
};
type Options = {
  incarnation: string;
  connections: {
    list(): ConnectionStatus[];
    readyRuntimeLease(id: string): Lease | null;
  };
  topology(): Promise<WorldSnapshotResult>;
  /** The price book's table and status (price-book.ts). */
  prices(): Promise<UsagePrices | null>;
  telemetry(): Promise<OfficeObservabilitySnapshot>;
  now(): number;
  scheduler: Scheduler;
  waitMs?: number;
  collectionMs?: number;
  /** Equal only for connections known to read the same transcript host. */
  hostScope?(id: string): string;
};
const rowKey = (r: RuntimeUsage["rows"][number]) =>
  JSON.stringify([r.session_key, r.day, r.model]);
const topologyKey = (agents: Record<string, unknown>[]) =>
  usageDigest(
    JSON.stringify(
      agents
        .map((a) =>
          JSON.stringify([
            a.agent,
            a.agent_session,
            a.terminal_id,
            normalizeAgentName(String(a.agent ?? "")) === "codex"
              ? codexIdsFromTitle(String(a.terminal_title ?? ""))
              : null,
            a.pane_id,
            a.tab_id,
            a.workspace_id,
          ]),
        )
        .sort(),
    ),
  );
/** At most this many bounded collections run back to back in one refresh. */
const BACKFILL_PASSES = 8;
const logsRead = (value: RuntimeUsage | undefined) =>
  (value?.sources ?? []).reduce((sum, s) => sum + (s.logs?.read ?? 0), 0);
/**
 * Whether a refresh should read again at once: the week still has logs
 * left unread, and this read covered more logs than the one before it (no
 * progress means a bound or a changing log stops it; the next read retries).
 */
function usageBackfillProgressed(
  before: RuntimeUsage | undefined,
  after: RuntimeUsage,
) {
  return (
    after.sources.some((s) => (s.logs?.skipped ?? 0) > 0) &&
    logsRead(after) > logsRead(before)
  );
}
const unavailable = (): RuntimeUsage => ({
  rows: [],
  bindings: [],
  unsupported: [],
  truncated: false,
  sources: USAGE_TOKEN_HARNESSES.map((harness) => ({
    harness,
    state: "unavailable",
  })),
});

/**
 * Who is at work, by host: each host's count as World published it in its
 * snapshot (`coverage.at_work`), never a count of the usage read's own; a
 * stale host has none (#1691).
 */
export function usageAtWork(topology: WorldSnapshotResult): UsageAtWork[] {
  return topology.connections.map((c) => ({
    connection_id: c.connection_id,
    connection_generation: c.generation,
    at_work: publishedAtWork([
      { atWork: c.snapshot?.coverage?.at_work, stale: c.stale },
    ]),
  }));
}

export class WorldUsageService {
  #cache = new Map<string, Cached>();
  #accounts = new Map<string, Map<UsageAccountHarness, AccountEntry>>();
  #pending = new Map<
    string,
    { generation: number; abort(): void; task: Promise<void> }
  >();
  #draining = new Set<Promise<void>>();
  #closed = false;
  /** The account limits the last read composed, and when. */
  #limits: { at: number; limits: UsageLimit[] } | null = null;
  #limitsRead = new Set<() => void>();
  constructor(private options: Options) {}

  /**
   * The account limits World last read, for the Observatory's sections
   * (towns-per-host 3.2); null before the first read. Reads stay on demand.
   */
  lastLimits(): { at: number; limits: readonly UsageLimit[] } | null {
    return this.#limits;
  }

  /** Call `listener` after each read composes its limits; returns a stop. */
  onLimits(listener: () => void): () => void {
    this.#limitsRead.add(listener);
    return () => this.#limitsRead.delete(listener);
  }

  async close() {
    this.#closed = true;
    for (const pending of this.#pending.values()) pending.abort();
    await Promise.allSettled(this.#draining);
    this.#cache.clear();
  }

  connectionStatus(
    status: Pick<ConnectionStatus, "id" | "generation" | "state">,
  ) {
    const pending = this.#pending.get(status.id);
    if (
      pending &&
      (pending.generation !== status.generation || status.state !== "ready")
    )
      pending.abort();
  }

  #accountScope(id: string) {
    return this.options.hostScope?.(id) ?? id;
  }

  async #host(
    id: string,
    lease: Lease,
    agents: Record<string, unknown>[],
    now: number,
  ) {
    if (this.#closed) return;
    let old = this.#cache.get(id);
    if (old && old.generation !== lease.generation) {
      this.#cache.delete(id);
      old = undefined;
    }
    if (
      old &&
      now - old.checked < 30_000 &&
      Math.floor(now / 86_400_000) === Math.floor(old.checked / 86_400_000)
    )
      return;
    const existing = this.#pending.get(id);
    if (existing?.generation === lease.generation) {
      await existing.task;
      return;
    }
    existing?.abort();
    // Which harnesses' own logins this refresh asks, marked asked up front so
    // a failed or abandoned read still counts against the schedule. Only the
    // first backfill pass asks them. Connections known to read the same host
    // share one schedule and one reading.
    const scope = this.#accountScope(id);
    const schedule =
      this.#accounts.get(scope) ?? new Map<UsageAccountHarness, AccountEntry>();
    this.#accounts.set(scope, schedule);
    const accounts = USAGE_ACCOUNT_HARNESSES.filter((harness) => {
      const entry = schedule.get(harness);
      if (
        entry &&
        now - entry.asked <
          (entry.state === "read"
            ? USAGE_ACCOUNT_READ_MS
            : USAGE_ACCOUNT_RETRY_MS) &&
        now >= entry.asked
      )
        return false;
      schedule.set(harness, {
        asked: now,
        state: entry?.state ?? null,
        answers: entry?.answers ?? new Map(),
      });
      return true;
    });
    // One refresh keeps reading while it makes progress through the week: a
    // pass that leaves the window's logs unread but read more of them than
    // the last starts another bounded pass, at most BACKFILL_PASSES, so a
    // busy week is covered within one refresh rather than one parsing
    // allowance per 30-second read. Each pass keeps every collector bound.
    const stop = new AbortController();
    const task = (async () => {
      let previous = old;
      for (let pass = 1; pass <= BACKFILL_PASSES; pass++) {
        const owner = usageScope(
          stop.signal,
          this.options.collectionMs ?? 20_000,
        );
        let entry: Cached | null;
        try {
          entry = await this.#pass(
            id,
            lease,
            agents,
            pass === 1 ? now : this.options.now(),
            previous,
            owner.signal,
            pass === 1 ? accounts : [],
          );
        } finally {
          owner.dispose();
        }
        if (!entry || !usageBackfillProgressed(previous?.value, entry.value))
          return;
        previous = entry;
      }
    })();
    this.#pending.set(id, {
      generation: lease.generation,
      task,
      abort: () => stop.abort(),
    });
    this.#draining.add(task);
    try {
      await task;
    } finally {
      if (this.#pending.get(id)?.task === task) this.#pending.delete(id);
      this.#draining.delete(task);
    }
  }

  /** One bounded collection of a host, committed to the cache unless it was
   * cancelled or retired: the committed entry when the read succeeded. */
  async #pass(
    id: string,
    lease: Lease,
    agents: Record<string, unknown>[],
    now: number,
    old: Cached | undefined,
    signal: AbortSignal,
    accounts: UsageAccountHarness[],
  ): Promise<Cached | null> {
    const scope = this.#accountScope(id);
    const schedule =
      this.#accounts.get(scope) ?? new Map<UsageAccountHarness, AccountEntry>();
    let value: RuntimeUsage;
    try {
      value = await lease.runtime.usage(
        agents,
        now,
        () => !this.#closed && lease.isCurrent(),
        signal,
        accounts,
      );
      if (value.bindings.length) {
        // One native post-read inventory checks all claims, including new or
        // previously unlinked agents. A failed/changed inventory is unattributed.
        try {
          const current = (await lease.runtime.operations.listAgents(
            {},
            { timeoutMs: 8000, signal },
          )) as { agents?: Record<string, unknown>[] };
          value.truncated ||=
            Array.isArray(current.agents) && current.agents.length > 128;
          if (
            !Array.isArray(current.agents) ||
            current.agents.length > 128 ||
            topologyKey(agents) !== topologyKey(current.agents)
          )
            value.bindings = [];
        } catch {
          value.bindings = [];
        }
      }
    } catch {
      value = unavailable();
    }
    if (this.#closed || !lease.isCurrent()) return null;
    const failed = signal.aborted;
    if (failed) value = unavailable();
    const success = new Map(old?.success);
    for (const source of value.sources)
      if (
        (source.state === "available" || source.state === "partial") &&
        value.rows.some((r) => r.harness === source.harness)
      )
        success.set(source.harness, now);
    const stale = new Set<string>();
    const keys = new Set(value.rows.map(rowKey));
    for (const row of old?.value.rows ?? []) {
      if (
        !keys.has(rowKey(row)) &&
        Date.parse(row.day) >=
          Math.floor(now / 86_400_000) * 86_400_000 - 6 * 86_400_000
      ) {
        value.rows.push(row);
        stale.add(rowKey(row));
      }
    }
    // Retention and admission limits bound the service cache as well as replies.
    value.rows = value.rows.slice(0, 1024);
    // Account reads: record each asked harness's answer (an unanswered one
    // failed), then let its newest numbers compete with the host's own
    // observations on every read until a newer reading replaces them.
    for (const harness of accounts) {
      const entry = schedule.get(harness);
      if (!entry) continue;
      const answers =
        value.accounts?.filter((a) => a.harness === harness) ?? [];
      const next = new Map<string, Login>();
      for (const answer of answers) {
        const key = limitKey(harness, answer.folder);
        let reading = entry.answers.get(key)?.reading ?? null;
        if (answer.state === "read")
          reading = { generation: lease.generation, limit: answer.limit };
        if (answer.state === "signed-out" || answer.state === "sign-in")
          reading = null;
        next.set(key, {
          state: answer.state,
          reading,
          settled: now,
          folder: answer.folder,
        });
      }
      if (!answers.length)
        for (const [key, login] of entry.answers)
          next.set(key, { ...login, state: "failed", settled: now });
      entry.answers = next;
      entry.state =
        answers.length && answers.every((a) => a.state === "read")
          ? "read"
          : "failed";
    }
    // Numbers kept from an earlier account reading whose latest refresh did
    // not read are stale until a newer observation supersedes them.
    const limitsStale = new Set<string>();
    for (const [harness, batch] of schedule)
      for (const [key, entry] of batch.answers) {
        // A connection of its own scope may have reconnected elsewhere.
        if (
          !entry.reading ||
          (scope === id && entry.reading.generation !== lease.generation)
        )
          continue;
        const reading = entry.reading.limit;
        const current = value.limits?.find(
          (l) => limitKey(l.harness, l.folder) === key,
        );
        if (current && current.at >= reading.at) continue;
        value.limits = [
          ...(value.limits ?? []).filter(
            (l) => limitKey(l.harness, l.folder) !== key,
          ),
          {
            harness,
            ...reading,
            ...(entry.folder ? { folder: entry.folder } : {}),
          },
        ];
        if (entry.state !== "read") limitsStale.add(key);
      }
    // A failed or partial read cannot establish a newer observation, so it
    // keeps the newer cached limits as stale rather than older numbers.
    for (const cachedLimit of old?.value.limits ?? []) {
      const harness = cachedLimit.harness;
      const key = limitKey(harness, cachedLimit.folder);
      const readLimit = value.limits?.find(
        (l) => limitKey(l.harness, l.folder) === key,
      );
      if (
        cachedLimit &&
        (!readLimit || readLimit.at < cachedLimit.at) &&
        value.sources.some(
          (s) =>
            s.harness === harness &&
            (s.state === "unavailable" || s.state === "partial"),
        )
      ) {
        value.limits = [
          ...(value.limits ?? []).filter(
            (l) => limitKey(l.harness, l.folder) !== key,
          ),
          cachedLimit,
        ];
        limitsStale.add(key);
      }
    }
    if (this.#closed || (!failed && signal.aborted) || !lease.isCurrent())
      return null;
    const entry: Cached = {
      generation: lease.generation,
      checked: now,
      success,
      topology: topologyKey(agents),
      value,
      stale,
      limitsStale,
    };
    this.#cache.set(id, entry);
    return failed ? null : entry;
  }

  async get(
    params: Record<string, unknown> = {},
    boundDetails = true,
  ): Promise<WorldUsageSnapshot> {
    if (this.#closed) throw new Error("World usage is closed");
    if (
      params.window !== undefined &&
      params.window !== "today" &&
      params.window !== "7d"
    )
      throw new Error("Usage window must be today or 7d");
    const now = this.options.now(),
      kind = params.window === "7d" ? "7d" : "today";
    const from =
      Math.floor(now / 86_400_000) * 86_400_000 -
      (kind === "7d" ? 6 : 0) * 86_400_000;
    const statuses = this.options.connections.list();
    for (const status of statuses) this.connectionStatus(status);
    const keep = new Set(statuses.map((s) => s.id));
    for (const [id, pending] of this.#pending)
      if (!keep.has(id)) pending.abort();
    for (const id of this.#cache.keys())
      if (!keep.has(id)) this.#cache.delete(id);
    const scopes = new Set([...keep].map((id) => this.#accountScope(id)));
    for (const scope of this.#accounts.keys())
      if (!scopes.has(scope)) this.#accounts.delete(scope);
    const topology = await this.options.topology();
    const selected = statuses.slice(0, 16);
    const atWork = usageAtWork(topology);
    const agentsFor = (id: string, generation: number) => {
      const host = topology.connections.find(
        (c) =>
          c.connection_id === id &&
          c.generation === generation &&
          c.snapshot_generation === generation &&
          !c.stale &&
          c.actionable,
      );
      return host?.snapshot?.agents ?? [];
    };
    // At most four host collectors run at once, on demand, never by a timer;
    // a host's backfill passes run inside its one refresh.
    const refresh = (async () => {
      for (let i = 0; i < selected.length; i += 4)
        await Promise.all(
          selected.slice(i, i + 4).map(async (status) => {
            const lease = this.options.connections.readyRuntimeLease(status.id);
            if (lease?.isCurrent())
              await this.#host(
                status.id,
                lease,
                agentsFor(status.id, lease.generation),
                now,
              );
          }),
        );
    })();
    let timer: ReturnType<Scheduler["schedule"]> | undefined;
    try {
      await Promise.race([
        refresh,
        new Promise<void>((resolve) => {
          timer = this.options.scheduler.schedule(
            resolve,
            this.options.waitMs ?? 2000,
          );
        }),
      ]);
    } finally {
      timer?.cancel();
    }
    // Background failures must not become unhandled promises or raw-error logs.
    void refresh.catch(() => {});
    const prices = await this.options.prices();
    const table = prices?.table ?? null;
    const telemetry = await this.options.telemetry();
    let entities: UsageEntity[] = [];
    const deduplication = new Map<string, string>();
    const sources: UsageSource[] = [],
      limits: UsageLimit[] = [],
      contexts: UsageContext[] = [];
    let truncated = statuses.length > 16;
    for (const status of selected) {
      const cached = this.#cache.get(status.id);
      const lease = this.options.connections.readyRuntimeLease(status.id);
      const fresh =
        !!cached &&
        lease?.generation === cached.generation &&
        lease.isCurrent() &&
        now - cached.checked < 60_000;
      const value = cached?.value ?? unavailable();
      truncated ||= value.truncated;
      for (const source of value.sources)
        sources.push({
          connection_id: status.id,
          connection_generation: cached?.generation ?? status.generation,
          harness: source.harness,
          state: !fresh && cached ? "stale" : source.state,
          checked_at: cached?.checked ?? now,
          last_success_at: cached?.success.get(source.harness) ?? null,
          refreshing: this.#pending.has(status.id),
          ...(source.logs ? { logs: { ...source.logs } } : {}),
        });
      for (const harness of value.unsupported.slice(0, 16))
        sources.push({
          connection_id: status.id,
          connection_generation: status.generation,
          harness,
          state: "unsupported",
          checked_at: now,
          last_success_at: null,
          refreshing: false,
        });
      const generation = cached?.generation ?? status.generation;
      for (const harness of ["codex", "claude"] as const) {
        const batch = this.#accounts
          .get(this.#accountScope(status.id))
          ?.get(harness);
        const observations = (value.limits ?? []).filter(
          (l) => l.harness === harness,
        );
        const keys = new Set([
          ...(batch?.answers.keys() ?? []),
          ...observations.map((l) => limitKey(harness, l.folder)),
        ]);
        if (!keys.size) keys.add(limitKey(harness));
        for (const key of keys) {
          const limit = observations.find(
            (l) => limitKey(harness, l.folder) === key,
          );
          const login = batch?.answers.get(key);
          const folder = limit?.folder ?? login?.folder;
          // A login World cannot use explains a reading that is not current.
          // A sign-in the login asked for outranks every observation made
          // before it, whatever its source; a newer one shows the harness
          // itself read its limits since.
          const outcome =
            login?.state === "signed-out" ||
            login?.state === "sign-in" ||
            login?.state === "store"
              ? login.state
              : null;
          const reason = outcome
            ? (ACCOUNT_REASONS[harness][outcome] ?? null)
            : null;
          const needsSignIn = outcome === "signed-out" || outcome === "sign-in";
          // Only a reading observed before the answer needs that sign-in; a
          // newer one that goes stale later (host offline, expired) does not
          // revive it.
          const signIn = !!limit && needsSignIn && limit.at <= login!.settled;
          const state =
            limit &&
            (!fresh ||
            signIn ||
            cached.limitsStale.has(key) ||
            usageLimitExpired(
              limit.at,
              limit.windows,
              now,
              limit.reached ?? null,
            )
              ? "stale"
              : "available");
          limits.push(
            limit
              ? {
                  connection_id: status.id,
                  connection_generation: generation,
                  ...(folder ? { folder } : {}),
                  harness,
                  state: state as "stale" | "available",
                  source: limit.source,
                  reason:
                    state !== "stale" || (needsSignIn && !signIn)
                      ? null
                      : reason,
                  needs_sign_in: signIn,
                  observed_at: limit.at,
                  windows: limit.windows.map((w) => ({ ...w })),
                  reached: limit.reached ? { ...limit.reached } : null,
                }
              : {
                  connection_id: status.id,
                  connection_generation: generation,
                  ...(folder ? { folder } : {}),
                  harness,
                  // A login kept where World does not read it has no reader.
                  state: outcome === "store" ? "unsupported" : "missing",
                  source: null,
                  reason,
                  needs_sign_in: needsSignIn,
                  observed_at: null,
                  windows: [],
                  reached: null,
                },
          );
        }
      }
      const bindings =
        fresh &&
        cached?.topology ===
          topologyKey(agentsFor(status.id, cached.generation))
          ? value.bindings
          : [];
      // A pane's context bar: only a fresh read with a unique current-session
      // match, the newest when a pane's session has several files.
      const panes = new Map<string, UsageContext>();
      for (const context of fresh ? (value.contexts ?? []) : []) {
        const matches = bindings.filter(
          (b) =>
            b.harness === context.harness &&
            (b.session_key === context.session_key ||
              (b.file_key !== null && context.file_keys.includes(b.file_key))),
        );
        if (matches.length !== 1) continue;
        const target = matches[0]!;
        const prior = panes.get(target.pane_id);
        if (prior && prior.observed_at >= context.at) continue;
        panes.set(target.pane_id, {
          connection_id: status.id,
          connection_generation: cached!.generation,
          workspace_id: target.workspace_id,
          tab_id: target.tab_id,
          pane_id: target.pane_id,
          harness: context.harness,
          model: context.model,
          used_tokens: context.used_tokens,
          window_tokens: contextWindowTokens(
            context.model,
            context.window_tokens,
          ),
          observed_at: context.at,
        });
      }
      for (const context of panes.values()) {
        if (contexts.length >= 256) {
          truncated = true;
          break;
        }
        contexts.push(context);
      }
      for (const row of value.rows) {
        if (Date.parse(row.day) < from || Date.parse(row.day) >= now) continue;
        const matches = bindings.filter(
          (b) =>
            b.harness === row.harness &&
            (b.session_key === row.session_key ||
              (b.file_key !== null && row.file_keys.includes(b.file_key))),
        );
        const target = matches.length === 1 ? matches[0] : undefined;
        const state: UsageState =
          !fresh || cached?.stale.has(rowKey(row))
            ? "stale"
            : row.partial ||
                value.sources.some(
                  (s) => s.harness === row.harness && s.state === "partial",
                )
              ? "partial"
              : "available";
        entities.push({
          id: `usage_${usageDigest(JSON.stringify([status.id, cached!.generation, rowKey(row)]))}`,
          kind: "usage",
          connector: "harness-log",
          connection_id: status.id,
          connection_generation: cached!.generation,
          pane_id: state === "stale" ? null : (target?.pane_id ?? null),
          tab_id: state === "stale" ? null : (target?.tab_id ?? null),
          workspace_id:
            state === "stale" ? null : (target?.workspace_id ?? null),
          harness: row.harness,
          model: row.model,
          day: row.day,
          tokens: { ...row.tokens },
          total_tokens: tokenTotal(row.tokens),
          responses: row.responses,
          first_at: row.first_at,
          last_at: row.last_at,
          observation_span_ms: row.last_at - row.first_at,
          estimated_cost_usd: estimateUsage(row.tokens, row.model, table),
          ...(row.reported_cost_usd !== undefined
            ? { reported_cost_usd: row.reported_cost_usd }
            : {}),
          price_table_version: table?.version ?? null,
          state,
          run_id: `run_${usageDigest(
            JSON.stringify([
              this.options.hostScope?.(status.id) ?? status.id,
              row.harness,
              row.session_key,
            ]),
          )}`,
          ...(row.spans !== undefined ? { spans: row.spans } : {}),
          ...(row.max_prompt_tokens !== undefined
            ? { max_prompt_tokens: row.max_prompt_tokens }
            : {}),
          ...(row.role !== undefined ? { role: row.role } : {}),
          ...(row.branch !== undefined ? { branch: row.branch } : {}),
        });
        deduplication.set(
          entities.at(-1)!.id,
          JSON.stringify([
            this.options.hostScope?.(status.id) ?? status.id,
            rowKey(row),
          ]),
        );
      }
    }
    const counted = new Map<string, UsageEntity[]>();
    for (const entity of entities) {
      const key = deduplication.get(entity.id)!;
      const copies = counted.get(key) ?? [];
      copies.push(entity);
      counted.set(key, copies);
    }
    entities = [...counted.values()].map((copies) => {
      const fresh = copies.filter((e) => e.state !== "stale");
      const candidates = fresh.length ? fresh : copies;
      const attributed = candidates.filter((e) => e.pane_id !== null);
      const owners = new Set(
        attributed.map((e) =>
          JSON.stringify([e.connection_id, e.connection_generation, e.pane_id]),
        ),
      );
      const row = {
        ...(owners.size === 1 ? attributed[0]! : candidates[0]!),
        tokens: { ...candidates[0]!.tokens },
      };
      for (const e of candidates)
        for (const k of Object.keys(row.tokens) as (keyof typeof row.tokens)[])
          row.tokens[k] = Math.max(row.tokens[k], e.tokens[k]);
      row.total_tokens = tokenTotal(row.tokens);
      row.responses = Math.max(...candidates.map((e) => e.responses));
      row.first_at = Math.min(...candidates.map((e) => e.first_at));
      row.last_at = Math.max(...candidates.map((e) => e.last_at));
      row.observation_span_ms = row.last_at - row.first_at;
      if (candidates.some((e) => e.spans !== undefined))
        row.spans = joinUsageSpans(candidates.flatMap((e) => e.spans ?? []));
      if (candidates.some((e) => e.max_prompt_tokens !== undefined))
        row.max_prompt_tokens = Math.max(
          ...candidates.map((e) => e.max_prompt_tokens ?? 0),
        );
      row.estimated_cost_usd = estimateUsage(row.tokens, row.model, table);
      if (owners.size !== 1) row.pane_id = row.tab_id = row.workspace_id = null;
      return row;
    });
    const response: WorldUsageSnapshot = {
      version: 1,
      incarnation: this.options.incarnation,
      observed_at: now,
      window: { kind, from, until: now },
      retention_days: 7,
      truncated,
      entities,
      sources,
      price_table_version: table?.version ?? null,
      ...(prices?.status ? { prices: prices.status } : {}),
      ...summarizeUsage(entities),
      ...(kind === "7d"
        ? {
            today: summarizeUsage(
              entities.filter(
                (e) =>
                  Date.parse(e.day) >=
                  Math.floor(now / 86_400_000) * 86_400_000,
              ),
            ),
          }
        : {}),
      limits,
      contexts,
      at_work: atWork,
      telemetry: {
        role: "comparison",
        included_in_totals: false,
        window_seconds: telemetry.windowSeconds,
        state: telemetry.health,
        observed_at: telemetry.observedAt,
        total_tokens: telemetry.totalUsage,
      },
    };
    this.#limits = { at: now, limits: limits.map((limit) => ({ ...limit })) };
    for (const listener of this.#limitsRead)
      try {
        listener();
      } catch {
        // A listener's failure never fails the read.
      }
    if (boundDetails) boundUsageDetails(response);
    return response;
  }
}
