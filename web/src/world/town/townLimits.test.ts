import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { UsageLimit, WorldUsageSnapshot } from "../../../../shared/usage";
import { boardFuelNoteText, boardFuelText } from "../board/boardFactsText";
import {
  townFuelAge,
  townFuelClock,
  townFuelGauge,
  townFuelGauges,
  townFuelNotes,
  townFuelRefreshText,
  townFuelRows,
  townLimits,
  townResetTime,
  townSeenAge,
  townWindowLabel,
} from "../places/limits";
import {
  TownFuel,
  TownFuelChip,
  townFuelDetails,
  townFuelLowest,
  townFuelLowestText,
} from "./TownFuelGauge";
import { HostLimits } from "./TownSummaryPanel";
import type { TownUsageState } from "../places/usage";
import { townScaleLimits } from "../places/usageScale";

const now = Date.parse("2026-11-03T12:00:00Z");
const codex = (
  connection: string,
  used: [number, number],
  state: UsageLimit["state"] = "available",
  observed = now - 3 * 60_000,
): UsageLimit => ({
  connection_id: connection,
  connection_generation: 1,
  harness: "codex",
  state,
  source: "codex-session-log",
  reason: null,
  needs_sign_in: false,
  observed_at: observed,
  windows: [
    { window_minutes: 300, used_percent: used[0], resets_at: now + 3_600_000 },
    {
      window_minutes: 10080,
      used_percent: used[1],
      resets_at: now + 86_400_000,
    },
  ],
  reached: null,
});
/** A harness that keeps no readable limits (the generic "not available" case). */
const claude = (connection: string): UsageLimit => ({
  connection_id: connection,
  connection_generation: 1,
  harness: "claude",
  state: "unsupported",
  source: null,
  reason: "Synthetic reason",
  needs_sign_in: false,
  observed_at: null,
  windows: [],
  reached: null,
});
const claudeTap = (connection: string, used: [number, number]): UsageLimit => ({
  ...codex(connection, used),
  harness: "claude",
  source: "claude-status-line",
});
const claudeReached = (
  connection: string,
  windowMinutes: number | null = 300,
  resetsAt = now + 2 * 3_600_000,
): UsageLimit => ({
  ...codex(connection, [0, 0]),
  harness: "claude",
  source: "claude-transcript",
  windows: [],
  reached: { window_minutes: windowMinutes, resets_at: resetsAt },
});
const missing = (connection: string): UsageLimit => ({
  ...codex(connection, [0, 0], "missing"),
  source: null,
  observed_at: null,
  windows: [],
});
const ready = (limits: UsageLimit[]): TownUsageState => ({
  status: "ready",
  receivedAt: 0,
  snapshot: {
    version: 1,
    rollups: [],
    limits,
  } as unknown as WorldUsageSnapshot,
});

test("window lengths read as words", () => {
  expect(townWindowLabel(300)).toBe("5 h");
  expect(townWindowLabel(10080)).toBe("week");
  expect(townWindowLabel(1440)).toBe("day");
  expect(townWindowLabel(2880)).toBe("2 d");
  expect(townWindowLabel(45)).toBe("45 min");
  expect(townSeenAge(now - 3 * 60_000, now)).toBe("3 min ago");
});

test("the board shows one gauge per harness with data, the least left winning", () => {
  const gauges = townFuelGauges(
    [
      codex("alpha", [40, 50]),
      codex("beta", [10, 92]),
      claude("alpha"),
      missing("gamma"),
    ],
    now,
  );
  expect(gauges).toHaveLength(1);
  expect(gauges[0]).toMatchObject({
    harness: "codex",
    connectionId: "beta",
    stale: false,
    windows: [
      { label: "5 h", left: 90, low: false },
      { label: "week", left: 8, low: true },
    ],
  });
  expect(townFuelLowest(gauges)?.window).toMatchObject({ left: 8 });
  // Claude without a source and hosts without observations get no gauge.
  expect(townFuelGauges([claude("alpha"), missing("beta")], now)).toEqual([]);
  // A current observation beats a lower stale one.
  expect(
    townFuelGauges(
      [codex("alpha", [99, 99], "stale"), codex("beta", [40, 50])],
      now,
    )[0]?.connectionId,
  ).toBe("beta");
  // Usage that failed or is loading has no limits.
  expect(townLimits({ status: "failed" })).toEqual([]);
});

test("a gauge reads percent left, warns when low and explains itself", () => {
  const gauges = townFuelGauges([codex("alpha", [40, 92])], now);
  const html = renderToStaticMarkup(createElement(TownFuel, { gauges, now }));
  expect(html).toContain("Codex");
  expect(html).toContain("60%");
  expect(html).toContain("8%");
  expect(html).toContain('data-low="true"');
  expect(html).toContain("Codex limits: 5 h 60 % left; week 8 % left, low");
  expect(townFuelDetails(gauges[0]!, now)).toMatch(
    /^5 h resets .+ · week resets .+ · seen 3 min ago · Codex session log\nUpdates from Codex's sign-in on the host every few minutes while limits are shown, and when a Codex agent answers/,
  );
  // Nothing to show renders nothing.
  expect(
    renderToStaticMarkup(createElement(TownFuel, { gauges: [], now })),
  ).toBe("");
});

test("a harness without readable limits shows as not available, never as a level", () => {
  const limits = [codex("alpha", [40, 92]), claude("alpha"), claude("beta")];
  const gauges = townFuelGauges(limits, now);
  const notes = townFuelNotes(limits, gauges);
  expect(notes).toEqual([
    {
      harness: "claude",
      name: "Claude Code",
      kind: "unavailable",
      reason: "Synthetic reason",
    },
  ]);
  const html = renderToStaticMarkup(
    createElement(TownFuel, { gauges, notes, now }),
  );
  expect(html).toContain("Codex");
  expect(html).toContain("Claude");
  expect(html).toContain("not available");
  expect(html).toContain("Limits not available: Synthetic reason");
  expect(html).toContain("Claude Code limits not available: Synthetic reason");
  // Claude alone still gets the row, with no bar and no percent.
  const alone = renderToStaticMarkup(
    createElement(TownFuel, {
      gauges: [],
      notes: townFuelNotes([claude("alpha")], []),
      now,
    }),
  );
  expect(alone).toContain("FUEL");
  expect(alone).toContain("Claude");
  expect(alone).not.toContain("town-fuel-bar");
  expect(alone).not.toContain("%");
  // A missing Codex observation is not "not available"; with no Codex
  // agents in Town it has no entry.
  expect(townFuelNotes([missing("alpha")], [])).toEqual([]);
});

test("a reading over 15 minutes old shows its age on the gauge, the chip and the summary", () => {
  // Fresh, and exactly 15 minutes: no age outside the details.
  for (const observed of [now - 3 * 60_000, now - 15 * 60_000]) {
    const gauges = townFuelGauges(
      [codex("alpha", [40, 92], "available", observed)],
      now,
    );
    expect(townFuelAge(gauges[0]!, now)).toBeNull();
    const html = renderToStaticMarkup(createElement(TownFuel, { gauges, now }));
    expect(html).not.toContain("town-fuel-age");
    const chip = renderToStaticMarkup(
      createElement(TownFuelChip, { lowest: townFuelLowest(gauges)!, now }),
    );
    expect(chip).not.toContain("ago");
  }
  // 26 minutes old: "seen 26 min ago" on the gauge, the chip and the summary.
  const observed = now - 26 * 60_000;
  const gauges = townFuelGauges(
    [{ ...claudeTap("alpha", [20, 90]), observed_at: observed }],
    now,
  );
  expect(gauges[0]?.aged).toBe(false);
  expect(townFuelAge(gauges[0]!, now)).toBe("seen 26 min ago");
  const html = renderToStaticMarkup(createElement(TownFuel, { gauges, now }));
  expect(html).toContain('<span class="town-fuel-age">seen 26 min ago</span>');
  expect(html).toContain(
    "Claude Code limits: 5 h 80 % left; week 10 % left, low; seen 26 min ago",
  );
  const lowest = townFuelLowest(gauges)!;
  const chip = renderToStaticMarkup(
    createElement(TownFuelChip, { lowest, now }),
  );
  expect(chip).toContain("10%");
  expect(chip).toContain("seen 26 min ago");
  expect(townFuelLowestText(lowest, now)).toBe(
    "Claude Code week 10 % left, low; seen 26 min ago",
  );
  const summary = renderToStaticMarkup(
    createElement(HostLimits, {
      connectionId: "alpha",
      now,
      usage: ready([
        { ...claudeTap("alpha", [20, 90]), observed_at: observed },
      ]),
    }),
  );
  expect(summary).toContain("seen 26 min ago");
  // Past 3 h it reads stale as before, with no age label on the gauge.
  const stale = townFuelGauges(
    [codex("alpha", [40, 92], "available", now - 4 * 3_600_000)],
    now,
  );
  expect(townFuelAge(stale[0]!, now)).toBeNull();
  expect(
    renderToStaticMarkup(createElement(TownFuel, { gauges: stale, now })),
  ).not.toContain("town-fuel-age");
});

test("stale or aged gauges say stale and never show a level", () => {
  for (const limit of [
    codex("alpha", [40, 92], "stale"),
    // Older than a few hours, or past a window's reset, ages on the client too.
    codex("alpha", [40, 92], "available", now - 4 * 3_600_000),
  ]) {
    const gauges = townFuelGauges([limit], now);
    expect(gauges[0]?.stale).toBe(true);
    expect(townFuelLowest(gauges)).toBeNull();
    const html = renderToStaticMarkup(createElement(TownFuel, { gauges, now }));
    expect(html).toContain("stale");
    expect(html).not.toContain("width:");
    expect(html).not.toContain("0%");
    expect(html).not.toContain("100%");
  }
});

test("the summary lists each host's windows, source and age, and says why Claude has none", () => {
  const html = renderToStaticMarkup(
    createElement(HostLimits, {
      connectionId: "alpha",
      now,
      usage: ready([
        codex("alpha", [40, 92]),
        claude("alpha"),
        codex("beta", [1, 1]),
      ]),
    }),
  );
  expect(html).toContain("5 h: 40 % used");
  expect(html).toContain("week: 92 % used (low)");
  expect(html).toContain("resets ");
  expect(html).toContain("Codex session log · seen 3 min ago");
  expect(html).toContain("Limits not available: Synthetic reason");
  expect(html).not.toContain("1 % used");
  const other = renderToStaticMarkup(
    createElement(HostLimits, {
      connectionId: "gamma",
      now,
      usage: ready([missing("gamma"), codex("delta", [1, 1], "stale")]),
    }),
  );
  expect(other).toContain("No reading yet on this host");
  expect(other).toContain("when a Codex agent answers");
  const stale = renderToStaticMarkup(
    createElement(HostLimits, {
      connectionId: "delta",
      now,
      usage: ready([codex("delta", [1, 1], "stale")]),
    }),
  );
  expect(stale).toContain("stale");
  expect(stale).not.toContain("(low)");
  expect(
    renderToStaticMarkup(
      createElement(HostLimits, {
        connectionId: "alpha",
        now,
        usage: { status: "failed" },
      }),
    ),
  ).toContain("Limits are unavailable");
});

test("Claude's status line reading gets a gauge beside Codex", () => {
  const gauges = townFuelGauges(
    [codex("alpha", [40, 50]), claudeTap("alpha", [20, 90])],
    now,
  );
  expect(gauges.map((g) => g.name)).toEqual(["Claude Code", "Codex"]);
  expect(gauges[0]).toMatchObject({
    harness: "claude",
    windows: [
      { label: "5 h", left: 80, low: false, reached: false },
      { label: "week", left: 10, low: true, reached: false },
    ],
  });
  const html = renderToStaticMarkup(createElement(TownFuel, { gauges, now }));
  expect(html).toContain(
    "Claude Code limits: 5 h 80 % left; week 10 % left, low",
  );
  expect(townFuelDetails(gauges[0]!, now)).toMatch(
    /^5 h resets .+ · week resets .+ · seen 3 min ago · Claude status line\nUpdates from Claude Code's sign-in on the host every few minutes while limits are shown, and when a Claude Code agent started from World draws its status line\.$/,
  );
  expect(townFuelLowest(gauges)?.gauge.name).toBe("Claude Code");
});

test("a Claude refusal reads limit reached with its reset, never a level", () => {
  const resetsAt = now + 2 * 3_600_000;
  const gauges = townFuelGauges(
    [claudeTap("beta", [10, 10]), claudeReached("alpha", 300, resetsAt)],
    now,
  );
  // The refusal is the least left across hosts.
  expect(gauges).toHaveLength(1);
  expect(gauges[0]).toMatchObject({
    connectionId: "alpha",
    stale: false,
    windows: [{ label: "5 h", reached: true, resetsAt }],
  });
  const html = renderToStaticMarkup(createElement(TownFuel, { gauges, now }));
  const reset = townResetTime(resetsAt);
  expect(html).toContain(`reached, resets ${reset}`);
  expect(html).toContain(
    `Claude Code limits: 5 h limit reached, resets ${reset}`,
  );
  expect(html).not.toContain("town-fuel-bar");
  expect(html).not.toContain("%");
  expect(townFuelDetails(gauges[0]!, now)).toBe(
    `5 h limit reached, resets ${reset} · seen 3 min ago · Claude transcript\nUpdates from Claude Code's sign-in on the host every few minutes while limits are shown, and when a Claude Code agent started from World draws its status line.`,
  );
  // A refusal says nothing of the other windows: none reads "not reported".
  expect(gauges[0]?.missing).toEqual([]);
  expect(townFuelLowest(gauges)?.window.reached).toBe(true);
  // An unnamed window still reads "limit reached".
  expect(
    townFuelDetails(
      townFuelGauges([claudeReached("alpha", null)], now)[0]!,
      now,
    ),
  ).toMatch(/^limit reached, resets /);
  // Once its reset passes it is stale, with no level and no "reached".
  const passed = townFuelGauges([claudeReached("alpha", 300, now - 1000)], now);
  expect(passed[0]?.stale).toBe(true);
  expect(townFuelLowest(passed)).toBeNull();
  const stale = renderToStaticMarkup(
    createElement(TownFuel, { gauges: passed, now }),
  );
  expect(stale).toContain("stale");
  expect(stale).not.toContain("reached,");
  expect(stale).not.toContain("%");
  // The summary lists it under the host the same way.
  const summary = renderToStaticMarkup(
    createElement(HostLimits, {
      connectionId: "alpha",
      now,
      usage: ready([codex("alpha", [40, 92]), claudeReached("alpha")]),
    }),
  );
  expect(summary).toContain("5 h limit reached");
  expect(summary).toContain("Claude transcript · seen 3 min ago");
  expect(summary).not.toContain("100 % used");
});

test("past its source's short age a reading dims, reads as of its time and never raises the low chip", () => {
  const observed = now - 40 * 60_000;
  const aged = { ...claudeTap("alpha", [20, 90]), observed_at: observed };
  const gauges = townFuelGauges([aged], now);
  expect(gauges[0]).toMatchObject({ aged: true, stale: false });
  const clock = townFuelClock(observed);
  expect(townFuelAge(gauges[0]!, now)).toBe(`as of ${clock}`);
  const html = renderToStaticMarkup(createElement(TownFuel, { gauges, now }));
  expect(html).toContain('data-aged="true"');
  expect(html).toContain(`<span class="town-fuel-age">as of ${clock}</span>`);
  expect(html).toContain(
    `Claude Code limits: 5 h 80 % left; week 10 % left, low; as of ${clock}`,
  );
  expect(townFuelDetails(gauges[0]!, now)).toContain(
    `as of ${clock}, seen 40 min ago · Claude status line`,
  );
  // An aged low reading alone never raises the low chip.
  expect(townFuelLowest(gauges)).toBeNull();
  // A current reading on another host wins over the aged one.
  const both = townFuelGauges([aged, claudeTap("beta", [10, 20])], now);
  expect(both[0]?.connectionId).toBe("beta");
  expect(townFuelLowest(both)?.window.left).toBe(80);
  // Board's facts and the summary read the same way.
  expect(boardFuelText(gauges[0]!, now)).toBe(
    `Claude Code 5 h 80% left · week 10% left (low) · as of ${clock} (40 min ago)`,
  );
  const summary = renderToStaticMarkup(
    createElement(HostLimits, {
      connectionId: "alpha",
      now,
      usage: ready([aged]),
    }),
  );
  expect(summary).toContain('data-state="aged"');
  expect(summary).toContain(`as of ${clock}`);
  expect(summary).not.toContain('data-low="true"');
  // Over 3 h it is stale as before.
  const stale = townFuelGauges(
    [{ ...aged, observed_at: now - 4 * 3_600_000 }],
    now,
  );
  expect(stale[0]).toMatchObject({ aged: false, stale: true });
});

test("a window the source did not send reads not reported", () => {
  const weekOnly: UsageLimit = {
    ...claudeTap("alpha", [20, 30]),
    windows: [
      { window_minutes: 10080, used_percent: 30, resets_at: now + 86_400_000 },
    ],
  };
  const gauges = townFuelGauges([weekOnly], now);
  expect(gauges[0]?.missing).toEqual([{ label: "5 h", minutes: 300 }]);
  expect(townFuelRows(gauges[0]!).map((r) => r.kind)).toEqual([
    "missing",
    "window",
  ]);
  const html = renderToStaticMarkup(createElement(TownFuel, { gauges, now }));
  expect(html).toContain('data-missing="true"');
  expect(html).toContain("— not reported");
  expect(html).toContain(
    "Claude Code limits: 5 h not reported; week 70 % left",
  );
  // The 5 h row comes before the week row.
  expect(html.indexOf("not reported")).toBeLessThan(html.indexOf("70%"));
  expect(townFuelDetails(gauges[0]!, now)).toMatch(
    /^week resets .+ · 5 h not reported · seen 3 min ago/,
  );
  expect(boardFuelText(gauges[0]!, now)).toBe(
    "Claude Code 5 h not reported · week 70% left · seen 3 min ago",
  );
  const summary = renderToStaticMarkup(
    createElement(HostLimits, {
      connectionId: "alpha",
      now,
      usage: ready([weekOnly]),
    }),
  );
  expect(summary).toContain("5 h: not reported");
  // Both windows present: nothing missing.
  expect(townFuelGauges([codex("alpha", [1, 1])], now)[0]?.missing).toEqual([]);
});

test("a harness with agents in Town and no reading yet is named, muted, with what refreshes it", () => {
  const limits = [claudeTap("alpha", [20, 30]), missing("alpha")];
  const gauges = townFuelGauges(limits, now);
  // No Codex agents: no row.
  expect(townFuelNotes(limits, gauges, ["claude"])).toEqual([]);
  const notes = townFuelNotes(limits, gauges, ["claude", "codex", "pi"]);
  expect(notes).toEqual([
    {
      harness: "codex",
      name: "Codex",
      kind: "no-reading",
      reason: townFuelRefreshText("codex"),
    },
  ]);
  const html = renderToStaticMarkup(
    createElement(TownFuel, { gauges, notes, now }),
  );
  expect(html).toContain("no reading yet");
  expect(html).toContain('data-unavailable="true"');
  expect(html).toContain("Codex limits: no reading yet.");
  expect(html).not.toContain("Codex limits not available");
  // A gauge from any host means a reading exists.
  expect(
    townFuelNotes(
      [missing("alpha"), codex("beta", [1, 1])],
      townFuelGauges([missing("alpha"), codex("beta", [1, 1])], now),
      ["codex"],
    ),
  ).toEqual([]);
  // Unsupported still reads "not available", not "no reading yet".
  expect(townFuelNotes([claude("alpha")], [], ["claude"])[0]?.kind).toBe(
    "unavailable",
  );
});

test("the town-scale scene's limits show every FUEL state", () => {
  const hosts = ["atlas", "nova", "zephyr"].map((name) => ({
    connectionId: `scene-${name}`,
    generation: 1,
  }));
  const limits = townScaleLimits(hosts, now);
  const each = limits.flatMap((limit) => {
    const gauge = townFuelGauge(limit, now);
    return gauge ? [gauge] : [];
  });
  expect(
    each.map((g) => [g.connectionId, g.aged, g.missing.map((m) => m.label)]),
  ).toEqual([
    ["scene-atlas", false, []],
    ["scene-nova", true, []],
    ["scene-zephyr", false, ["5 h"]],
  ]);
  const gauges = townFuelGauges(limits, now);
  expect(gauges.map((g) => g.connectionId)).toEqual(["scene-zephyr"]);
  expect(
    townFuelNotes(limits, gauges, ["claude", "codex", "pi"]).map((n) => [
      n.name,
      n.kind,
    ]),
  ).toEqual([["Codex", "no-reading"]]);
});

/** The service's reason; "Needs a sign-in" comes from `needs_sign_in`. */
const SIGN_IN_REASON =
  "Codex's sign-in on this host was refused; sign in again, or start Codex once to renew it.";
const SIGN_IN = `Needs a sign-in: ${SIGN_IN_REASON}`;
const html = (text: string) => text.replace(/'/g, "&#x27;");

test("a login that must sign in again reads needs sign-in, never a level", () => {
  // No numbers at all: a muted note, never an empty or full gauge.
  const signedOut = {
    ...missing("alpha"),
    reason: SIGN_IN_REASON,
    needs_sign_in: true,
  };
  const notes = townFuelNotes([signedOut], []);
  expect(notes).toEqual([
    { harness: "codex", name: "Codex", kind: "sign-in", reason: SIGN_IN },
  ]);
  const markup = renderToStaticMarkup(
    createElement(TownFuel, { gauges: [], notes, now }),
  );
  expect(markup).toContain("needs sign-in");
  expect(markup).toContain(`Codex limits: ${html(SIGN_IN)}`);
  expect(markup).not.toContain("%");
  expect(boardFuelNoteText(notes[0]!)).toBe("Codex needs sign-in");
  const summary = renderToStaticMarkup(
    createElement(HostLimits, {
      connectionId: "alpha",
      now,
      usage: ready([signedOut]),
    }),
  );
  expect(summary).toContain(html(SIGN_IN));
  expect(summary).not.toContain("No reading yet");

  // Older numbers turn stale and say why, beside the old levels.
  const old = {
    ...codex("alpha", [10, 20], "stale"),
    reason: SIGN_IN_REASON,
    needs_sign_in: true,
  };
  const gauge = townFuelGauge(old, now)!;
  expect(gauge.signIn).toBe(SIGN_IN);
  const stale = renderToStaticMarkup(
    createElement(TownFuel, { gauges: [gauge], now }),
  );
  expect(stale).toContain("needs sign-in");
  expect(townFuelDetails(gauge, now).startsWith(`${SIGN_IN}\n`)).toBe(true);
  expect(boardFuelText(gauge, now)).toContain("stale, needs sign-in");
  // A current reading never carries the sign-in line.
  expect(
    townFuelGauge(
      { ...old, state: "available", reason: null, needs_sign_in: false },
      now,
    )!.signIn,
  ).toBeNull();
  // A login World does not read is no sign-in: a stale reading stays stale.
  const KEYRING =
    "Codex keeps its sign-in in the system keyring (or in memory only) on this host, which World does not read; its limits come from Codex's session logs.";
  expect(
    townFuelGauge({ ...old, reason: KEYRING, needs_sign_in: false }, now)!
      .signIn,
  ).toBeNull();
  // With no reading at all, it is not available, with that reason.
  expect(
    townFuelNotes(
      [{ ...missing("alpha"), state: "unsupported", reason: KEYRING }],
      [],
    ),
  ).toEqual([
    { harness: "codex", name: "Codex", kind: "unavailable", reason: KEYRING },
  ]);
});

test("only the service's needs_sign_in flag makes a sign-in, never a reason's words", () => {
  // A reason that reads like a sign-in, without the flag, is no sign-in.
  const lookalike = { ...missing("alpha"), reason: SIGN_IN };
  expect(townFuelNotes([lookalike], [])).toEqual([]);
  expect(
    townFuelGauge(
      { ...codex("alpha", [10, 20], "stale"), reason: SIGN_IN },
      now,
    )!.signIn,
  ).toBeNull();
  // The flag without a reason still says it needs a sign-in.
  expect(
    townFuelNotes([{ ...missing("alpha"), needs_sign_in: true }], []),
  ).toEqual([
    {
      harness: "codex",
      name: "Codex",
      kind: "sign-in",
      reason: "Needs a sign-in.",
    },
  ]);
});

test("a reading through the harness's own login names its account source", () => {
  const gauge = townFuelGauge(
    { ...codex("alpha", [30, 40]), source: "codex-account" },
    now,
  )!;
  expect(gauge.source).toBe("Codex account");
  expect(gauge.aged).toBe(false);
  expect(townFuelDetails(gauge, now)).toContain("Codex account");
});

test("two configurations keep two fuel gauges and a missing login stays visible next to its sibling", () => {
  const work = {
    ...codex("sample", [30, 40]),
    folder: { key: "a".repeat(12), label: "work" },
  };
  const personal = {
    ...codex("sample", [10, 20]),
    folder: { key: "b".repeat(12), label: "personal" },
  };
  const gauges = townFuelGauges([work, personal], now);
  expect(gauges.map((g) => g.name)).toEqual([
    "Codex · personal",
    "Codex · work",
  ]);
  const missing = {
    ...work,
    state: "missing" as const,
    needs_sign_in: true,
    windows: [],
    reason: "Sign in again",
  };
  expect(
    townFuelNotes(
      [personal, missing],
      townFuelGauges([personal, missing], now),
    ).map((n) => n.name),
  ).toEqual(["Codex · work"]);
});
