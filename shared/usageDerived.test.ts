import { expect, test } from "bun:test";
import type { UsageLimit, UsageRunRole } from "./usage";
import type {
  UsageAnalyticsReadRow,
  UsageMetric,
  WorldUsageAnalyticsRead,
} from "./usageAnalytics";
import {
  residentUsageGap,
  residentUsageSharing,
  usageAgentFacts,
  usageByItem,
  usageByRole,
  usageCostText,
  usageCount,
  usageDerive,
  usageDuration,
  usageFlagText,
  usagePaceAt,
  usagePaceText,
  usagePaceVerdict,
  usagePaces,
  usageReach,
  usageReachLine,
  usageReachText,
  usageRoleLabel,
  usageRunFacts,
  usageRunForPane,
  usageRunList,
  usageSumRows,
  usageWindowPace,
} from "./usageDerived";
import { usageClipRows, usageRunTimes } from "./usageRunGroups";
import { usagePeakAtOnce } from "./usageAtOnce";

const now = Date.parse("2026-11-20T15:20:00Z");
const HOUR = 3_600_000;
const DAY = 86_400_000;
const time = (at: number) => new Date(at).toISOString().slice(11, 16);

const metric = (value: number | null): UsageMetric =>
  value === null
    ? { value: null, coverage: "unknown" }
    : { value, coverage: "partial" };

let serial = 0;
function row(run: {
  harness?: string;
  role?: UsageRunRole | null;
  pr?: number;
  branch?: string;
  from: number;
  to: number;
  tokens?: number | null;
  calls?: number | null;
  world?: boolean;
  context?: [number, number | null];
  pane?: string | null;
  agent?: string;
}): UsageAnalyticsReadRow {
  const key = `run_${serial++}`;
  const first = now - run.from * HOUR;
  const last = now - run.to * HOUR;
  return {
    key,
    dimension: key,
    identity: {
      connection_id: "alpha",
      connection_generation: 1,
      agent_id: run.agent ?? `agent_${key}`,
      pane_id: run.pane === undefined ? `pane_${key}` : run.pane,
      workspace_id: "room-1",
      project_id: "project-1",
    },
    active_ms: metric((run.from - run.to) * HOUR),
    waiting_on_you_ms: metric(null),
    observed_ms: (run.from - run.to) * HOUR,
    tokens: null,
    total_tokens: metric(run.world ? null : (run.tokens ?? 1000)),
    reported_cost_usd: metric(null),
    estimated_cost_usd: metric(null),
    prs_opened: metric(null),
    prs_merged: metric(null),
    run: {
      source: run.world ? "world" : "session-log",
      harness: run.harness ?? "claude",
      models: [],
      role: run.role ?? null,
      branch: run.pr ? `crew/${run.pr}` : (run.branch ?? null),
      pull_request: run.pr
        ? { key: `github:pr:example/app#${run.pr}`, number: run.pr }
        : null,
      attribution: run.pr ? "link" : "none",
      calls: run.world ? null : (run.calls ?? 10),
      first_at: first,
      last_at: last,
      max_prompt_tokens: null,
      spans: [[first, last]],
      context: run.context
        ? { used_tokens: run.context[0], window_tokens: run.context[1] }
        : null,
    },
  };
}

function read(
  rows: UsageAnalyticsReadRow[],
  limits: UsageLimit[] = [],
): WorldUsageAnalyticsRead {
  return {
    version: 1,
    incarnation: "test",
    observed_at: now,
    window: { kind: "7d", from: now - 7 * DAY, until: now },
    retention_days: 7,
    group_by: "run",
    total: usageSumRows(rows),
    rows,
    projects: [],
    sources: [],
    limits,
    coverage: {
      truncated: false,
      activity: "partial",
      pull_requests: "unknown",
      pull_request_source: {
        state: "unavailable",
        checked_at: null,
        last_success_at: null,
        refreshing: false,
      },
      project_lookups_truncated: false,
      history: "available",
      time_basis: "observed-runtime-status",
    },
  };
}

const limit = (
  harness: UsageLimit["harness"],
  windows: UsageLimit["windows"],
  extra: Partial<UsageLimit> = {},
): UsageLimit => ({
  connection_id: "alpha",
  connection_generation: 1,
  harness,
  state: "available",
  source: harness === "claude" ? "claude-status-line" : "codex-session-log",
  reason: null,
  needs_sign_in: false,
  observed_at: now - 60_000,
  windows,
  reached: null,
  ...extra,
});

test("pace: early, on track, unused, too soon, reached and unknown are told apart", () => {
  const week = 10080;
  const at = (used: number, resetIn: number) =>
    usageWindowPace(
      { window_minutes: week, used_percent: used, resets_at: now + resetIn },
      now,
    );
  // 4 of 7 days gone, 71% used: 124% by the reset, out ~1.3 days early.
  const early = at(71, 3 * DAY);
  expect(early.verdict).toBe("early");
  expect(Math.round(early.projected_percent!)).toBe(124);
  expect(early.runs_out_at! - now).toBeCloseTo(((100 - 71) * 4 * DAY) / 71, -3);
  expect(at(52, 3 * DAY).verdict).toBe("on-track");
  expect(at(18, 2 * DAY).verdict).toBe("unused");
  expect(at(3, 6.5 * DAY).verdict).toBe("too-soon");
  expect(at(100, DAY).verdict).toBe("reached");
  expect(
    usageWindowPace(
      { window_minutes: week, used_percent: 50, resets_at: null },
      now,
    ).verdict,
  ).toBe("unknown");
});

test("pace of each limit window: where even use is now, a verdict, and nothing claimed from an old reading", () => {
  // Claude's 5 h: 62% used, 2.4 h of 5 gone: even use 48%, runs out early.
  const claude = limit("claude", [
    { window_minutes: 300, used_percent: 62, resets_at: now + 2.6 * HOUR },
    { window_minutes: 10080, used_percent: 40, resets_at: null },
  ]);
  const codex = limit("codex", [
    { window_minutes: 300, used_percent: 36, resets_at: now + 3 * HOUR },
  ]);
  const paces = usagePaces(
    [
      claude,
      codex,
      { ...codex, state: "unsupported", observed_at: null, windows: [] },
    ],
    now,
  );
  expect(paces.map((p) => [p.harness, p.window_minutes, p.verdict])).toEqual([
    ["claude", 10080, "unknown"],
    ["claude", 300, "early"],
    ["codex", 300, "on-track"],
  ]);
  const five = paces[1]!;
  expect(Math.round(five.even_percent!)).toBe(48);
  expect(five.used_percent).toBe(62);
  expect(usagePaceVerdict(five, now)).toMatchObject({
    tone: "bad",
    text: expect.stringMatching(/^Too fast: runs out about /),
  });
  expect(usagePaceText(five, now, time)).toMatch(
    /^Runs out around \d\d:\d\d, \d+ (h|min)/,
  );
  expect(usagePaceText(paces[0]!, now)).toBe("Pace unknown: no reset time");
  expect(usagePaceVerdict(paces[2]!, now).short).toBe("On pace");
  // A reading four hours old claims no pace; nor does one that ages there.
  const old = usagePaces([{ ...claude, observed_at: now - 4 * HOUR }], now);
  expect(old.every((p) => p.verdict === "unknown")).toBe(true);
  expect(usagePaceText(old[1]!, now)).toBe(
    "Pace unknown: the last reading is too old",
  );
  expect(usagePaceAt(five, now + 4 * HOUR).verdict).toBe("unknown");
  expect(usagePaceAt(five, now + 60_000)).toBe(five);
  // A refusal is reached until its reset, never a level.
  const reached = usagePaces(
    [
      limit("claude", [], {
        reached: { window_minutes: 300, resets_at: now + 40 * 60_000 },
      }),
    ],
    now,
  );
  expect(reached).toMatchObject([{ verdict: "reached", used_percent: null }]);
});

test("runs: items, fixer rounds, near-full context and heavy calls carry their numbers", () => {
  const rows = [
    row({ role: "worker", pr: 101, from: 30, to: 27, calls: 20 }),
    row({ role: "fixer", pr: 101, from: 26, to: 24, calls: 30 }),
    row({ role: "fixer", pr: 101, from: 9, to: 6, calls: 30 }),
    row({
      role: "fixer",
      pr: 101,
      from: 3,
      to: 0,
      calls: 96,
      context: [172_000, 200_000],
    }),
    row({ role: "fixer", branch: "crew/7", from: 5, to: 4, calls: 25 }),
    row({ role: "reviewer", from: 5, to: 4, calls: 5 }),
    row({ role: "reviewer", from: 5, to: 4, calls: 6 }),
    row({ role: "reviewer", from: 5, to: 4, calls: 18 }),
  ];
  const data = usageDerive(read(rows));
  const runs = usageRunList(data.rows);
  const latest = runs.find((r) => r.run.calls === 96)!;
  expect(latest.run).toMatchObject({
    item: { label: "#101", number: 101 },
    round: 3,
    live: true,
    context_percent: 86,
  });
  expect(latest.run.flags.map(usageFlagText)).toEqual([
    "fixer round 3 on #101",
    "96 calls, 3× a typical fixer run",
    "context 86% full",
  ]);
  expect(runs.find((r) => r.run.branch === "crew/7")!.run).toMatchObject({
    item: { label: "crew/7" },
    round: 1,
    flags: [],
  });
  // Three times the typical calls, but under twenty: not flagged.
  expect(runs.find((r) => r.run.calls === 18)!.run.flags).toEqual([]);
  expect(data.runs!.by_item[0]).toMatchObject({
    item: { label: "#101" },
    fixer_rounds: 3,
    live: true,
  });
  // The window's runs and their tokens, summed once on the service.
  expect(data.runs!.count).toBe(runs.length);
  const counted = runs.filter((r) => r.total_tokens.value !== null);
  expect(data.runs!.total_tokens.value).toBe(
    counted.length
      ? counted.reduce((sum, r) => sum + r.total_tokens.value!, 0)
      : null,
  );
  expect(
    data.runs!.by_role.map((r) => [r.role, r.runs, r.calls_per_run]),
  ).toEqual([
    ["worker", 1, 20],
    ["fixer", 4, 30],
    ["reviewer", 3, 6],
  ]);
  expect(
    usageRunForPane(runs, {
      connectionId: "alpha",
      generation: 1,
      paneId: latest.identity!.pane_id!,
    })?.key,
  ).toBe(latest.key);
  // A read grouped otherwise has no run summary.
  expect(usageDerive({ ...read([]), group_by: "agent" }).runs).toBeNull();
});

test("runs whose calls are not read carry no calls flag", () => {
  const rows = [
    ...[10, 11, 12].map((calls) =>
      row({ harness: "cursor", role: "worker", from: 3, to: 2, calls }),
    ),
    row({ harness: "cursor", role: "worker", from: 3, to: 2, world: true }),
  ];
  const runs = usageRunList(usageDerive(read(rows)).rows);
  expect(runs.find((r) => r.run.calls === null)!.run.flags).toEqual([]);
});

test("runs at once: the busiest moment of each hour, split by harness and work", () => {
  const rows = [
    row({ harness: "claude", role: "fixer", from: 0.5, to: 0 }),
    row({ harness: "claude", role: "reviewer", from: 0.4, to: 0 }),
    row({ harness: "codex", role: "worker", from: 3, to: 0 }),
    row({ harness: "cursor", role: null, from: 2, to: 0, world: true }),
    row({ harness: "claude", role: "worker", from: 60, to: 58 }),
  ];
  const at = usageDerive(read(rows)).runs!.at_once;
  expect(at.hours).toHaveLength(24);
  expect(at.harnesses).toEqual(["claude", "codex", "cursor"]);
  const current = at.hours[at.hours.length - 1]!;
  expect(current.harnesses).toEqual({
    claude: { building: 1, checking: 1, other: 0 },
    codex: { building: 1, checking: 0, other: 0 },
    cursor: { building: 0, checking: 0, other: 1 },
  });
  // Every harness at once is one overlap peak, which here is all four runs.
  expect(current.all).toEqual({ building: 2, checking: 1, other: 1 });
  expect(at.max).toBe(4);
  expect(at.day_peak_all!.count).toBe(4);
  expect(at.day_peaks.claude!.count).toBe(2);
  // The window's busiest hour reaches back past the last 24.
  expect(at.week_peaks.claude!.count).toBe(2);
  expect(at.hours[0]!.harnesses).toEqual({});
  expect(at.hours[0]!.all).toBeNull();
});

test("runs at once with every harness is their overlap, not the sum of each harness's peak", () => {
  // Claude 15:05–15:08 and Codex 15:14–15:17: one of each, never both.
  const rows = [
    row({ harness: "claude", role: "worker", from: 0.25, to: 0.2 }),
    row({ harness: "codex", role: "worker", from: 0.1, to: 0.05 }),
  ];
  const at = usageDerive(read(rows)).runs!.at_once;
  const current = at.hours[at.hours.length - 1]!;
  expect(current.harnesses.claude!.building).toBe(1);
  expect(current.harnesses.codex!.building).toBe(1);
  expect(current.all).toEqual({ building: 1, checking: 0, other: 0 });
  expect(at.max).toBe(1);
  expect(at.day_peak_all!.count).toBe(1);
  expect(at.week_peak_all!.count).toBe(1);
});

test("a run read's groups are the service's group facts, joined by each run's dimension", () => {
  const a = row({ from: 3, to: 2, agent: "a1" });
  const b = row({ from: 2, to: 1, agent: "a1" });
  const c = row({ from: 1, to: 0, agent: "a2" });
  const facts = (key: string, tokens: number, prs: number) => ({
    ...usageSumRows([]),
    key,
    dimension: key,
    identity: null,
    total_tokens: metric(tokens),
    prs_opened: { value: prs, coverage: "observed" as const },
  });
  const derived = usageDerive({
    ...read([a, b, c]),
    groups: {
      day: [facts("2026-11-20", 3000, 1)],
      // The agent's authored pull request counts in its group, though no run
      // carries it.
      agent: [facts("a1", 2000, 1)],
      project: [],
      room: [],
    },
  });
  const agents = derived.runs!.groups.agent;
  expect(agents.map((g) => [g.key, g.runs.length])).toEqual([
    ["a1", 2],
    ["a2", 1],
  ]);
  expect(agents[0]!.prs_opened.value).toBe(1);
  expect(agents[0]!.total_tokens.value).toBe(2000);
  // A group the service has no facts for is unknown, never zero.
  expect(agents[1]!.total_tokens).toEqual({ value: null, coverage: "unknown" });
  expect(derived.runs!.groups.day.map((g) => g.key)).toEqual(["2026-11-20"]);
  expect(derived.runs!.groups.project[0]!.runs).toHaveLength(3);
  // Clipping the rows prunes the groups to the runs kept.
  const kept = derived.rows.slice(0, 1).map((r) => r.key);
  usageClipRows(derived, 1);
  expect(derived.runs!.groups.agent.flatMap((g) => g.runs)).toEqual(kept);
});

test("runs at once counts overlap, not runs that answered somewhere in the hour", () => {
  const h = Date.parse("2026-11-20T12:00:00Z");
  const run = (
    from: number,
    to: number,
    work: "building" | "checking" = "building",
  ) => ({
    spans: [[h + from * 60_000, h + to * 60_000]] as [number, number][],
    work,
  });
  expect(usagePeakAtOnce([run(5, 6), run(30, 31)], h, h + HOUR)).toEqual({
    building: 1,
    checking: 0,
    other: 0,
  });
  expect(
    usagePeakAtOnce([run(5, 40), run(40, 50, "checking")], h, h + HOUR),
  ).toEqual({ building: 1, checking: 1, other: 0 });
  expect(usagePeakAtOnce([run(5, 40), run(30, 31)], h, h + HOUR)).toEqual({
    building: 2,
    checking: 0,
    other: 0,
  });
  const long = [run(-90, 70)];
  expect(usagePeakAtOnce(long, h - HOUR, h)?.building).toBe(1);
  expect(usagePeakAtOnce(long, h + HOUR, h + 2 * HOUR)?.building).toBe(1);
  expect(usagePeakAtOnce(long, h + 2 * HOUR, h + 3 * HOUR)).toBeNull();
});

test("World's measurement alone: tokens not available, never zero, and not counted twice", () => {
  const cursor = row({ harness: "cursor", from: 5, to: 0, world: true });
  const runs = usageRunList(usageDerive(read([cursor])).rows);
  expect(runs[0]!.run).toMatchObject({
    source: "world",
    calls: null,
    live: true,
  });
  expect(usageRunFacts(runs[0]!)).toContain(
    "tokens and cost not available for this harness",
  );
  expect(usageRunFacts(runs[0]!)).not.toMatch(/\b0 tokens/);
  // An agent of a harness World reads whose log has no run yet.
  const early = row({
    harness: "claude",
    from: 1,
    to: 0,
    world: true,
    agent: "a1",
    pane: "p1",
  });
  expect(
    usageRunFacts(usageRunList(usageDerive(read([early])).rows)[0]!),
  ).toContain("tokens unknown");
  // A log run World could not tie to the agent (its pane is gone) that went
  // at the same time on the same connection counts that work: not twice.
  const log = row({
    harness: "claude",
    from: 1,
    to: 0,
    agent: "a1",
    pane: null,
  });
  const derived = usageDerive(read([early, log]));
  expect(derived.rows.find((r) => r.key === early.key)!.run!.counted_in).toBe(
    log.key,
  );
  expect(usageRunList(derived.rows).map((r) => r.key)).toEqual([log.key]);
  // A log has no time at work of its own: the World run counted in it gives
  // it World's measured time.
  const quiet = { ...log, active_ms: metric(null) };
  const timed = usageDerive(read([early, quiet])).rows;
  expect(usageRunTimes(timed)(quiet)).toEqual(early.active_ms);
  expect(usageRunTimes([cursor])(quiet).value).toBeNull();
  // Another pane's log run is someone else's work: both stay.
  const other = row({
    harness: "claude",
    from: 1,
    to: 0,
    agent: "a1",
    pane: "p2",
  });
  expect(usageRunList(usageDerive(read([early, other])).rows)).toHaveLength(2);
});

test("words: unknown is never zero, and estimated cost is apart from reported", () => {
  expect(usageCount(null)).toBe("unknown");
  expect(usageCount(0)).toBe("0");
  expect(usageCount(1_234_567)).toBe("1.2M");
  expect(usageCount(56_400)).toBe("56k");
  expect(usageDuration(45 * 60_000)).toBe("45 min");
  expect(usageDuration(90 * 60_000)).toBe("1.5 h");
  expect(usageDuration(30 * HOUR)).toBe("30 h");
  const base = row({ from: 1, to: 0 });
  expect(usageCostText(base)).toBe("unknown");
  expect(usageCostText({ ...base, estimated_cost_usd: metric(4.2) })).toBe(
    "est. $4.20 (partly read)",
  );
  expect(
    usageCostText({
      ...base,
      estimated_cost_usd: metric(4.2),
      reported_cost_usd: { value: 12, coverage: "observed" },
    }),
  ).toBe("$12 reported");
  expect(usageByRole([])).toEqual([]);
  expect(usageByItem([])).toEqual([]);
});

test("one agent's week in words, and why a resident has none", () => {
  const a = row({ from: 3, to: 0, tokens: 9_400_000 });
  const b = row({ from: 2, to: 0, tokens: 4_800_000 });
  const sum = usageSumRows([a, b]);
  expect(sum.active_ms).toEqual({ value: 5 * HOUR, coverage: "partial" });
  expect(usageAgentFacts(sum, "claude")).toBe(
    "This week: at work 5 h · waiting on you unknown · 14M tokens",
  );
  expect(usageAgentFacts(sum, "cursor")).toContain(
    "tokens and cost not available for this harness",
  );
  expect(usageAgentFacts(null, "claude")).toBe("This week: usage unknown");
  expect(
    usageAgentFacts(null, "claude", residentUsageGap({ move_out: "found" })),
  ).toBe("Usage unknown: found in its history, World kept no usage for it");
  expect(residentUsageGap({ move_out: "ended", usage_agent_ids: [] })).toBe(
    "World did not record it while it ran",
  );
  expect(
    residentUsageGap({ move_out: "found", usage_agent_ids: ["agent_gone"] }),
  ).toBe("nothing recorded this week");
  const sharing = residentUsageSharing([
    { id: "a", usage_agent_ids: ["agent_shell", "agent_a"] },
    { id: "b", usage_agent_ids: ["agent_shell"] },
    { id: "c", usage_agent_ids: ["agent_shell"] },
    { id: "d", usage_agent_ids: ["agent_d"] },
    { id: "e" },
  ]);
  expect(Object.fromEntries(sharing)).toEqual({ a: 2, b: 2, c: 2 });
  expect(usageAgentFacts(sum, "codex", null, 1)).toStartWith(
    "This week, with 1 other run in its terminal: at work",
  );
  const observed = {
    ...sum,
    total_tokens: { value: 5, coverage: "observed" as const },
  };
  expect(usageSumRows([observed, observed]).total_tokens).toEqual({
    value: 10,
    coverage: "observed",
  });
  expect(usageSumRows([]).total_tokens).toEqual({
    value: null,
    coverage: "unknown",
  });
});

test("how far back the logs were read: summed over hosts, the latest start, said the same everywhere", () => {
  const source = (
    connection_id: string,
    harness: string,
    logs?: {
      read: number;
      skipped: number;
      since: number | null;
      listed: boolean;
    },
  ) => ({
    connection_id,
    connection_generation: 1,
    harness,
    state: "available" as const,
    checked_at: now,
    last_success_at: now,
    refreshing: false,
    ...(logs ? { logs } : {}),
  });
  const reach = usageReach([
    source("a", "codex", { read: 18, skipped: 0, since: null, listed: true }),
    source("a", "claude", {
      read: 64,
      skipped: 600,
      since: now - 30 * HOUR,
      listed: true,
    }),
    source("b", "claude", {
      read: 10,
      skipped: 2,
      since: now - 2 * HOUR,
      listed: false,
    }),
    // An older host read Pi without saying how far back: Pi's reach is not
    // known, never "all read".
    source("c", "pi"),
    // A harness no host has logs of says nothing at all.
    { ...source("c", "gemini"), state: "missing" as const },
  ]);
  expect(reach).toEqual([
    {
      harness: "claude",
      read: 74,
      skipped: 602,
      since: now - 2 * HOUR,
      listed: false,
      unreported: 0,
    },
    {
      harness: "codex",
      read: 18,
      skipped: 0,
      since: null,
      listed: true,
      unreported: 0,
    },
    {
      harness: "pi",
      read: 0,
      skipped: 0,
      since: null,
      listed: true,
      unreported: 1,
    },
  ]);
  expect(reach.map((r) => usageReachText(r, time))).toEqual([
    "Claude Code: newest 74 logs read, back to 13:20; 602 older this week not read; more were not even listed",
    "Codex: all 18 logs this week read",
    "Pi: how far back the logs were read is not known",
  ]);
  expect(
    usageReachText(
      {
        harness: "pi",
        read: 0,
        skipped: 0,
        since: null,
        listed: true,
        unreported: 0,
      },
      time,
    ),
  ).toBe("Pi: no logs this week");
  // An older host beside a newer one that read everything: not complete.
  const mixed = usageReach([
    source("a", "codex", { read: 18, skipped: 0, since: null, listed: true }),
    source("b", "codex"),
  ]);
  expect(usageReachText(mixed[0]!, time)).toBe(
    "Codex: all 18 logs this week read; 1 host did not say how far back",
  );
  expect(usageReachLine(mixed, time)).toEqual({
    complete: false,
    text: "Codex: how far back is not known",
  });
  // The footer's line: every log read, or where the read stopped.
  expect(usageReachLine(reach.slice(1, 2), time)).toEqual({
    complete: true,
    text: "Every log this week read (Codex 18)",
  });
  expect(usageReachLine(reach.slice(0, 2), time)).toEqual({
    complete: false,
    text: "Claude Code logs before 13:20 not read",
  });
  expect(usageReachLine([], time)).toBeNull();
  // A run whose first prompt names no role is said plainly.
  expect(usageRoleLabel(null)).toBe("No crew role");
});

test("the week: tokens per day per harness, each harness's share, and splits per item and group", () => {
  const today = Date.parse("2026-11-20T00:00:00Z");
  const days = (n: number) => (now - today) / HOUR + n * 24;
  const rows = [
    row({ harness: "claude", from: days(0) - 1, to: 0, tokens: 600, pr: 7 }),
    row({ harness: "codex", from: days(0) - 2, to: 0, tokens: 200, pr: 7 }),
    row({ harness: "claude", from: days(2) - 1, to: days(2) - 2, tokens: 100 }),
    // Pi's tokens are not read: its runs count, its tokens stay unknown.
    row({ harness: "pi", from: days(2) - 3, to: days(2) - 4, world: true }),
  ];
  const window = { kind: "7d" as const, from: today - 6 * DAY, until: now };
  const derive = (sources: WorldUsageAnalyticsRead["sources"]) =>
    usageDerive({ ...read(rows), window, sources });
  const reachAll = {
    connection_id: "alpha",
    connection_generation: 1,
    state: "available" as const,
    checked_at: now,
    last_success_at: now,
    refreshing: false,
  };
  const derived = derive([
    {
      ...reachAll,
      harness: "claude",
      logs: { read: 3, skipped: 0, since: null, listed: true },
    },
    {
      ...reachAll,
      harness: "codex",
      logs: { read: 1, skipped: 0, since: null, listed: true },
    },
  ]);
  const week = derived.runs!.week;
  expect(week.days.map((d) => d.day)).toEqual([
    "2026-11-14",
    "2026-11-15",
    "2026-11-16",
    "2026-11-17",
    "2026-11-18",
    "2026-11-19",
    "2026-11-20",
  ]);
  // A day without runs whose logs were all read is a real 0.
  expect(week.days[0]!.tokens).toEqual({ value: 0, coverage: "observed" });
  expect(week.days[6]!.tokens.value).toBe(800);
  expect(
    week.days[6]!.harnesses.map((h) => [h.harness, h.tokens.value, h.runs]),
  ).toEqual([
    ["claude", 600, 1],
    ["codex", 200, 1],
  ]);
  expect(
    week.days[4]!.harnesses.map((h) => [h.harness, h.tokens.value]),
  ).toEqual([
    ["claude", 100],
    ["pi", null],
  ]);
  expect(week.days[4]!.runs).toHaveLength(2);
  expect(
    week.harnesses.map((h) => [h.harness, h.tokens.value, h.share]),
  ).toEqual([
    ["claude", 700, 7 / 9],
    ["codex", 200, 2 / 9],
    ["pi", null, null],
  ]);
  // Time at work is measured for every harness, Pi included.
  expect(
    week.harnesses.map((h) => [h.harness, h.time.value, h.time_share]),
  ).toEqual(
    (() => {
      // Each run's time is its measured span: from its start to its end.
      const claude = days(0) * HOUR;
      const codex = (days(0) - 2) * HOUR;
      const all = claude + codex + HOUR;
      return [
        ["claude", claude, claude / all],
        ["codex", codex, codex / all],
        ["pi", HOUR, HOUR / all],
      ];
    })(),
  );
  expect(week.days[4]!.time.value).toBe(2 * HOUR);
  expect(week.days[0]!.time).toEqual({ value: 0, coverage: "observed" });
  // Every supported harness without runs this week is listed as not used.
  expect(week.unused).not.toContain("claude");
  expect(week.unused).not.toContain("pi");
  expect(week.unused).toContain("grok");
  expect(week.unused).toHaveLength(18 - 3);
  // Splits by harness per item and per group.
  const item = derived.runs!.by_item.find((i) => i.item.key !== "none")!;
  expect(item.harnesses.map((h) => [h.harness, h.tokens.value])).toEqual([
    ["claude", 600],
    ["codex", 200],
  ]);
  expect(item.run_keys).toHaveLength(2);
  expect(
    derived.runs!.groups.project[0]!.harnesses.map((h) => h.harness),
  ).toEqual(["claude", "codex", "pi"]);
  // With logs left unread after a day began, a day without runs is unknown.
  const cut = derive([
    {
      ...reachAll,
      harness: "claude",
      logs: { read: 3, skipped: 9, since: today - 3 * DAY, listed: true },
    },
  ]).runs!.week;
  expect(cut.days[0]!.tokens).toEqual({ value: null, coverage: "unknown" });
  expect(cut.days[5]!.tokens).toEqual({ value: 0, coverage: "observed" });
  // A host whose token logs were not read (unavailable or stale, which say
  // no reach), or no token source at all: a day without runs is unknown.
  for (const state of ["unavailable", "stale"] as const) {
    const unread = usageDerive({
      ...read([]),
      window,
      sources: [{ ...reachAll, harness: "claude", state }],
    }).runs!.week;
    expect(unread.days.map((d) => d.tokens.value)).toEqual(Array(7).fill(null));
  }
  expect(
    usageDerive({ ...read([]), window }).runs!.week.days[0]!.tokens,
  ).toEqual({ value: null, coverage: "unknown" });
  // A harness with no logs on a host (missing) reads as none: a real 0.
  expect(
    usageDerive({
      ...read([]),
      window,
      sources: [{ ...reachAll, harness: "pi", state: "missing" }],
    }).runs!.week.days[0]!.tokens,
  ).toEqual({ value: 0, coverage: "observed" });
  // Each day and group counts its runs and adds up their tokens and time.
  const project = derived.runs!.groups.project[0]!;
  expect([
    project.count,
    project.run_tokens.value,
    project.run_time.value,
  ]).toEqual([4, 900, (days(0) + days(0) - 2 + 1) * HOUR]);
  expect(week.days[4]!.count).toBe(2);
  // Clipping the rows keeps the sums and counts and prunes the lists of runs.
  usageClipRows(derived, 1);
  const kept = new Set(derived.rows.map((r) => r.key));
  expect(
    derived.runs!.week.days.flatMap((d) => d.runs).every((k) => kept.has(k)),
  ).toBe(true);
  expect(derived.runs!.week.days[6]!.tokens.value).toBe(800);
  expect(derived.runs!.week.days[4]!.count).toBe(2);
  const clipped = derived.runs!.groups.project[0]!;
  expect(clipped.runs.length).toBeLessThan(4);
  expect([clipped.count, clipped.run_tokens.value]).toEqual([4, 900]);
});
