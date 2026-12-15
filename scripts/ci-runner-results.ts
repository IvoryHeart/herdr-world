import assert from "node:assert/strict";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

const lanes = ["unit", "static", "security", "web"] as const;
type Lane = (typeof lanes)[number];
/** @internal Lane-receipt regression input. */
export type RunnerResults = { shard: number; attempt: number } & Record<
  Lane,
  string
>;

/** @internal A combined runner's failure must never impersonate other lane verdicts. */
export function aggregateRunnerResults(rows: RunnerResults[], web: boolean) {
  const newest = new Map<number, RunnerResults>();
  const seen = new Set<string>();
  for (const row of rows) {
    assert([1, 2, 3, 4].includes(row.shard), "Invalid runner shard");
    assert(
      Number.isSafeInteger(row.attempt) && row.attempt > 0,
      "Invalid runner attempt",
    );
    const identity = `${row.shard}:${row.attempt}`;
    assert(!seen.has(identity), "Duplicate runner attempt");
    seen.add(identity);
    const prior = newest.get(row.shard);
    if (!prior || prior.attempt < row.attempt) newest.set(row.shard, row);
  }
  rows = [...newest.values()];
  // A shard with no receipt (cancelled before it recorded) fails each lane it
  // owns; the shards that did run keep their own verdicts.
  const ran = new Set(rows.map((row) => row.shard));
  const owned = (lane: Lane, shard: number) =>
    lane === "unit" ||
    (lane === "static" && shard > 1) ||
    (lane === "security" && shard === 4) ||
    (lane === "web" && web && shard < 3);
  return Object.fromEntries(
    lanes.map((lane) => {
      for (const row of rows) {
        assert(
          ["success", "failure", "cancelled", "skipped"].includes(row[lane]),
          "Invalid runner outcome",
        );
        if (!owned(lane, row.shard))
          assert.equal(row[lane], "skipped", "Unexpected runner lane");
      }
      const outcomes = [1, 2, 3, 4]
        .filter((shard) => owned(lane, shard))
        .map((shard) =>
          ran.has(shard) ? newest.get(shard)![lane] : "missing",
        );
      return [
        lane,
        !outcomes.length
          ? "skipped"
          : outcomes.every((outcome) => outcome === "success")
            ? "success"
            : "failure",
      ];
    }),
  ) as Record<Lane, string>;
}

/**
 * @internal The runners' receipts in `directory`, aggregated only for a valid
 * selection. A cancelled run may have neither: no selection fails every lane,
 * and no downloaded receipts fail every lane a shard owns, never an ENOENT.
 */
export function aggregateRunnerEvidence(
  directory: string,
  selectionText: string | undefined,
): Record<Lane, string> {
  const failed = Object.fromEntries(
    lanes.map((lane) => [lane, "failure"]),
  ) as Record<Lane, string>;
  let web: unknown;
  try {
    web = (JSON.parse(selectionText ?? "") as { web?: unknown } | null)?.web;
  } catch {
    web = undefined;
  }
  if (!Array.isArray(web)) {
    console.error("No valid test selection: every runner lane fails.");
    return failed;
  }
  const rows = existsSync(directory)
    ? [...new Bun.Glob("**/runner-*.json").scanSync({ cwd: directory })].map(
        (path) =>
          JSON.parse(
            readFileSync(join(directory, path), "utf8"),
          ) as RunnerResults,
      )
    : [];
  if (!rows.length) console.error("No runner receipts were downloaded.");
  return aggregateRunnerResults(rows, web.length > 0);
}

if (import.meta.main) {
  const [action, argument] = process.argv.slice(2);
  if (action === "record") {
    const shard = Number(argument);
    assert([1, 2, 3, 4].includes(shard), "Invalid runner shard");
    const result: RunnerResults = {
      shard,
      attempt: Number(process.env.GITHUB_RUN_ATTEMPT),
      unit: process.env.UNIT_RESULT!,
      static: process.env.STATIC_RESULT!,
      security: process.env.SECURITY_RESULT!,
      web: process.env.WEB_RESULT!,
    };
    const directory = ".agents/delivery/runner-results";
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, `runner-${shard}.json`),
      JSON.stringify(result),
    );
    const summary = [
      "| Lane | Outcome |",
      "| --- | --- |",
      ...lanes.map((lane) => `| ${lane} | ${result[lane]} |`),
      "",
    ].join("\n");
    console.info(summary);
    if (process.env.GITHUB_STEP_SUMMARY)
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  } else {
    assert(
      action === "aggregate" && argument,
      "Expected runner result action and directory",
    );
    const result = aggregateRunnerEvidence(
      argument,
      process.env.HERDR_CI_SELECTION,
    );
    for (const [lane, outcome] of Object.entries(result)) {
      console.info(`${lane}: ${outcome}`);
      appendFileSync(process.env.GITHUB_OUTPUT!, `${lane}=${outcome}\n`);
    }
  }
}
