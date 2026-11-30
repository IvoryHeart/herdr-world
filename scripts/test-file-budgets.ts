import assert from "node:assert/strict";
import { basename } from "node:path";
import { junitFileTimings } from "./ci-unit-timings";

const TEST_FILE =
  /^(?:scripts|web|server|shared|quint|tools|verification)\/.+\.test\.[cm]?[jt]sx?$/;
type Budget = { milliseconds: number; reason?: string; approval?: number };
type Budgets = {
  version: 1;
  lanes: Record<"unit" | "browser", Budget>;
  files: Record<string, Budget>;
};
type Timings = {
  version: 1;
  sourceRuns: string[];
  files: Record<string, number>;
};
export const DEFAULT_BUDGETS: Budgets = {
  version: 1,
  lanes: { unit: { milliseconds: 20_000 }, browser: { milliseconds: 60_000 } },
  files: {},
};
const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
const safeFile = (file: string) =>
  TEST_FILE.test(file) && !file.split("/").includes("..");

/** @internal Budgets are policy, observations are data; refresh never raises a ceiling. */
export function parseBudgets(text: string): Budgets {
  const value = JSON.parse(text) as Budgets;
  assert(
    value.version === 1 &&
      value.lanes?.unit &&
      value.lanes?.browser &&
      value.files,
    "Invalid test-file budgets",
  );
  assert(
    Object.keys(value.lanes).sort().join() === "browser,unit",
    "Unknown budget lane",
  );
  for (const [name, entry] of [
    ...Object.entries(value.lanes),
    ...Object.entries(value.files),
  ]) {
    assert(
      entry && positive(entry.milliseconds),
      `Invalid test budget: ${name}`,
    );
    if (name in value.files)
      assert(
        safeFile(name) &&
          typeof entry.reason === "string" &&
          entry.reason.trim() &&
          !/[\r\n]/.test(entry.reason),
        `${name}: file budget needs a one-line reason`,
      );
    if (entry.approval !== undefined)
      assert(positive(entry.approval), `Invalid owner approval: ${name}`);
  }
  return value;
}

/** @internal Reject malformed or fabricated negative observations. */
export function parseTimings(text: string): Timings {
  const value = JSON.parse(text) as Timings;
  assert(
    value.version === 1 &&
      Array.isArray(value.sourceRuns) &&
      value.sourceRuns.length &&
      value.files,
    "Invalid test-file timings",
  );
  assert(
    value.sourceRuns.every((run) =>
      /^https:\/\/github\.com\/IvoryHeart\/herdr-world\/actions\/runs\/[1-9]\d*$/.test(
        run,
      ),
    ),
    "Invalid timing source run",
  );
  for (const [file, ms] of Object.entries(value.files))
    assert(
      safeFile(file) && Number.isSafeInteger(ms) && ms >= 0,
      `Invalid file timing: ${file}`,
    );
  return value;
}

export type CiSelection = {
  full?: boolean;
  tooling?: boolean;
  unit: string[];
  web: string[];
  world: string[];
};

/**
 * A scoped, non-tooling selection naming no unit, web or World test files runs
 * no tests, so it produces no JUnit. Anything else, or an unknown selection,
 * must bring current evidence.
 */
export function selectionRunsTests(selection: CiSelection | null): boolean {
  return (
    !selection ||
    selection.full !== false ||
    selection.tooling !== false ||
    selection.unit.length + selection.web.length + selection.world.length > 0
  );
}

/** @internal Newest attempt per shard, sum disjoint batches, max retries/stability passes. */
export function reportTimings(
  reports: Map<string, string>,
): Record<string, number> {
  const newest = new Map<string, number>();
  const sources = [...reports].map(([path, xml]) => {
    const artifact = path
      .split("/")
      .map(
        (part) =>
          /^(unit-evidence-[1-4])-([1-9]\d*)$/.exec(part) ??
          /^((?:world|web)-browser-\d+)-attempt-([1-9]\d*)$/.exec(part),
      )
      .find((match) => match !== null);
    const shard = artifact?.[1] ?? path;
    const attempt = Number(artifact?.[2] ?? 0);
    newest.set(shard, Math.max(newest.get(shard) ?? 0, attempt));
    return { path, xml, shard, attempt };
  });
  const batches = new Map<string, Record<string, number>>();
  const identities = new Set<string>();
  for (const { path, xml, shard, attempt } of sources) {
    // Discard the whole older artifact, including batches/retries absent from the rerun.
    if (attempt !== newest.get(shard)) continue;
    const name = basename(path);
    if (
      !/^(?:unit-[1-4]-of-4|web-browser-[12]-of-2-batch-\d+|world-shard-[1-6]-of-6(?:-pass-[1-3])?-worker-\d+-file-\d+)\.xml(?:\.retry-\d+\.xml)?$/.test(
        name,
      )
    )
      continue;
    assert(!identities.has(name), `Duplicate JUnit report: ${name}`);
    identities.add(name);
    const key = name.replace(/\.retry-\d+\.xml$/, "");
    const batch = batches.get(key) ?? {};
    for (const [file, seconds] of Object.entries(junitFileTimings(xml)))
      batch[file] = Math.max(batch[file] ?? 0, Math.ceil(seconds * 1000));
    batches.set(key, batch);
  }
  assert(batches.size, "Missing CI JUnit file timings");
  const passes = new Map<number, Record<string, number>>();
  for (const [name, batch] of batches) {
    const pass = Number(/-pass-([1-3])-/.exec(name)?.[1] ?? 1);
    const times = passes.get(pass) ?? {};
    for (const [file, ms] of Object.entries(batch))
      times[file] = (times[file] ?? 0) + ms;
    passes.set(pass, times);
  }
  const result: Record<string, number> = {};
  for (const times of passes.values())
    for (const [file, ms] of Object.entries(times))
      result[file] = Math.max(result[file] ?? 0, ms);
  return Object.fromEntries(
    Object.entries(result).sort(([a], [b]) => a.localeCompare(b)),
  );
}

/** @internal Only owner-authored, exact-ceiling approvals authorize growth. */
export function approvedBudget(
  comment: unknown,
  name: string,
  milliseconds: number,
): boolean {
  const value = comment as { user?: { login?: string }; body?: string } | null;
  return (
    ["IvoryHeart", "socialvibing[bot]"].includes(value?.user?.login ?? "") &&
    !!value?.body
      ?.split(/\r?\n/)
      .includes(`Test budget: ${name} = ${milliseconds} ms`)
  );
}

/** @internal Compare effective ceilings to the immutable integration base. */
export async function budgetPolicyProblems(
  current: Budgets,
  base: Budgets,
  browser: ReadonlySet<string>,
  approval: (id: number) => Promise<unknown>,
): Promise<string[]> {
  const problems: string[] = [];
  const check = async (name: string, entry: Budget, before: number) => {
    if (entry.milliseconds <= before) return;
    if (
      !entry.reason?.trim() ||
      !entry.approval ||
      !approvedBudget(await approval(entry.approval), name, entry.milliseconds)
    )
      problems.push(
        `${name}: budget ${before} -> ${entry.milliseconds} ms may only shrink without the owner's exact approval; record a reason and approval comment ID`,
      );
  };
  for (const lane of ["unit", "browser"] as const)
    await check(
      `lane:${lane}`,
      current.lanes[lane],
      base.lanes[lane].milliseconds,
    );
  for (const [file, entry] of Object.entries(current.files)) {
    const lane = browser.has(file) ? "browser" : "unit";
    await check(
      file,
      entry,
      base.files[file]?.milliseconds ?? base.lanes[lane].milliseconds,
    );
  }
  // Removing a tighter per-file ceiling is also an increase.
  for (const file of Object.keys(base.files))
    if (!(file in current.files)) {
      const lane = browser.has(file) ? "browser" : "unit";
      await check(file, current.lanes[lane], base.files[file]!.milliseconds);
    }
  return problems;
}

/** @internal An unchanged legacy slow file does not make an unrelated change fail. */
export function timingProblems(
  changed: string[],
  times: Record<string, number>,
  budgets: Budgets,
  browser: ReadonlySet<string>,
): string[] {
  return changed.flatMap((file) => {
    if (!safeFile(file) || times[file] === undefined) return [];
    const lane = browser.has(file) ? "browser" : "unit";
    const limit =
      budgets.files[file]?.milliseconds ?? budgets.lanes[lane].milliseconds;
    return times[file]! > limit
      ? [
          `${file}: ${times[file]} ms exceeds ${lane} budget ${limit} ms; split/accelerate the file or obtain an owner-approved file budget with a reason`,
        ]
      : [];
  });
}
