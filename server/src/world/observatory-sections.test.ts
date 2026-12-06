import { expect, test } from "bun:test";
import type { UsageLimit } from "../../../shared/usage";
import {
  observatoryCountsKey,
  observatorySectionCounts,
} from "./observatory-sections";

const HOUR = 60 * 60_000;
const now = 100 * 24 * HOUR;

const limit = (
  connection_id: string,
  harness: UsageLimit["harness"],
  extra: Partial<UsageLimit> = {},
): UsageLimit => ({
  connection_id,
  connection_generation: 3,
  harness,
  state: "available",
  source: harness === "claude" ? "claude-status-line" : "codex-session-log",
  reason: null,
  needs_sign_in: false,
  observed_at: now - 60_000,
  // A week's window, a day gone, a little used: on track.
  windows: [
    { window_minutes: 10080, used_percent: 5, resets_at: now + 6 * 24 * HOUR },
  ],
  reached: null,
  ...extra,
});

test("no limits read yet is no counts", () => {
  expect(observatorySectionCounts(null, now).size).toBe(0);
});

test("each host counts its own harnesses with limits read; reached and early need you", () => {
  const counts = observatorySectionCounts(
    {
      at: now - 1000,
      limits: [
        limit("alpha", "claude"),
        limit("alpha", "codex", {
          reached: { window_minutes: 300, resets_at: now + HOUR },
        }),
        // 71% of a week used with four days gone: runs out early.
        limit("beta", "codex", {
          windows: [
            {
              window_minutes: 10080,
              used_percent: 71,
              resets_at: now + 3 * 24 * HOUR,
            },
          ],
        }),
        limit("beta", "claude", {
          state: "missing",
          observed_at: null,
          windows: [],
        }),
        limit("gamma", "claude", {
          state: "unsupported",
          observed_at: null,
          windows: [],
        }),
      ],
    },
    now,
  );
  expect(counts.get("alpha")).toEqual({
    generation: 3,
    as_of: now - 1000,
    count: 2,
    needs_you: 1,
    names: ["Claude Code", "Codex"],
  });
  expect(counts.get("beta")).toMatchObject({
    count: 1,
    needs_you: 1,
    names: ["Codex"],
  });
  // Read, but nothing readable: a count of none, not reading.
  expect(counts.get("gamma")).toMatchObject({
    as_of: now - 1000,
    count: 0,
    needs_you: 0,
  });
});

test("the change key moves with a count, a need or a harness", () => {
  const read = (limits: UsageLimit[]) =>
    observatoryCountsKey(observatorySectionCounts({ at: now, limits }, now));
  const one = read([limit("alpha", "claude")]);
  expect(read([limit("alpha", "claude")])).toBe(one);
  expect(read([limit("alpha", "codex")])).not.toBe(one);
  expect(
    read([
      limit("alpha", "claude", {
        reached: { window_minutes: 300, resets_at: now + HOUR },
      }),
    ]),
  ).not.toBe(one);
});
