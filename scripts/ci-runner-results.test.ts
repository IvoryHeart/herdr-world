import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  aggregateRunnerEvidence,
  aggregateRunnerResults,
  type RunnerResults,
} from "./ci-runner-results";

function passing(web = true): RunnerResults[] {
  return [1, 2, 3, 4].map((shard) => ({
    shard,
    attempt: 1,
    unit: "success",
    static: shard > 1 ? "success" : "skipped",
    security: shard === 4 ? "success" : "skipped",
    web: web && shard < 3 ? "success" : "skipped",
  }));
}

test("combined runners report independent unit, static, security and web verdicts", () => {
  const results = passing();
  results[1]!.web = "failure";
  expect(aggregateRunnerResults(results, true)).toEqual({
    unit: "success",
    static: "success",
    security: "success",
    web: "failure",
  });
  results[1]!.web = "success";
  results[2]!.unit = "failure";
  expect(aggregateRunnerResults(results, true)).toEqual({
    unit: "failure",
    static: "success",
    security: "success",
    web: "success",
  });
  expect(aggregateRunnerResults(passing(false), false).web).toBe("skipped");
});

test("partial reruns retain successful legs and use the newest whole receipt per shard", () => {
  const first = passing();
  first[1]!.unit = "failure";
  const retry = { ...passing()[1]!, attempt: 2 };
  for (const rows of [
    [...first, retry],
    [retry, ...first],
  ])
    expect(aggregateRunnerResults(rows, true)).toEqual({
      unit: "success",
      static: "success",
      security: "success",
      web: "success",
    });
  // A newer failure must replace success, and missing lane evidence must not
  // be filled from an older attempt of the same runner.
  expect(
    aggregateRunnerResults([...passing(), { ...retry, web: "failure" }], true)
      .web,
  ).toBe("failure");
  expect(
    aggregateRunnerResults(
      [...passing(), { ...retry, static: "skipped" }],
      true,
    ).static,
  ).toBe("failure");
  for (const attempt of [0, -1, 1.5, NaN, undefined])
    expect(() =>
      aggregateRunnerResults(
        [...first, { ...retry, attempt } as RunnerResults],
        true,
      ),
    ).toThrow();
});

test("missing, duplicate, foreign or malformed runner evidence cannot pass", () => {
  const results = passing();
  for (const invalid of [
    [...results, results[0]!],
    [{ ...results[0]!, shard: 5 }, ...results.slice(1)],
  ])
    expect(() => aggregateRunnerResults(invalid, true)).toThrow();
  for (const lane of ["unit", "static", "security", "web"] as const) {
    const shard = lane === "security" ? 3 : 1;
    for (const outcome of ["skipped", "cancelled", "failure"])
      expect(
        aggregateRunnerResults(
          results.map((row, index) =>
            index === shard ? { ...row, [lane]: outcome } : row,
          ),
          true,
        )[lane],
      ).toBe("failure");
    expect(() =>
      aggregateRunnerResults(
        results.map((row, index) =>
          index === shard ? { ...row, [lane]: "unknown" } : row,
        ),
        true,
      ),
    ).toThrow();
  }
  expect(() =>
    aggregateRunnerResults(
      results.map((row, index) =>
        index === 0 ? { ...row, static: "success" } : row,
      ),
      true,
    ),
  ).toThrow();
});

test("a shard without a receipt fails the lanes it owns, and the shards that ran keep their failures", () => {
  const ran = passing().filter((row) => row.shard !== 1);
  // Shard 1 owns unit and web; static and security ran elsewhere.
  expect(aggregateRunnerResults(ran, true)).toEqual({
    unit: "failure",
    static: "success",
    security: "success",
    web: "failure",
  });
  ran[2]!.security = "failure";
  expect(aggregateRunnerResults(ran, true).security).toBe("failure");
  expect(aggregateRunnerResults([], false)).toEqual({
    unit: "failure",
    static: "failure",
    security: "failure",
    web: "skipped",
  });
});

test("a cancelled run with no receipts folder or no selection fails, never throws", () => {
  const root = mkdtempSync(join(tmpdir(), "runner-evidence-"));
  try {
    const all = { web: [], world: [] };
    const fails = {
      unit: "failure",
      static: "failure",
      security: "failure",
      web: "failure",
    };
    expect(
      aggregateRunnerEvidence(join(root, "absent"), JSON.stringify(all)),
    ).toEqual({ ...fails, web: "skipped" });
    for (const selection of [undefined, "", "{", "null", "{}"])
      expect(aggregateRunnerEvidence(root, selection)).toEqual(fails);
    // Receipts downloaded into per-artifact folders are all read.
    for (const row of passing(false)) {
      const folder = join(root, `unit-evidence-${row.shard}`);
      mkdirSync(folder);
      writeFileSync(
        join(folder, `runner-${row.shard}.json`),
        JSON.stringify(row),
      );
    }
    expect(aggregateRunnerEvidence(root, JSON.stringify(all))).toEqual({
      unit: "success",
      static: "success",
      security: "success",
      web: "skipped",
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
