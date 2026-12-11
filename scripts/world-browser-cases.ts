import assert from "node:assert/strict";

// Six runners own disjoint case partitions, balanced across three queues each.
const WORLD_BROWSER_SHARDS = 6;
const WORLD_BROWSER_WORKERS = 3;

export type CaseTimings = Record<string, Record<string, number>>;
type WorldCaseTask = {
  file: string;
  names: string[];
  // Exactly one task per file catches cases absent from the timing table.
  remaining: boolean;
  seconds: number;
};

/** Longest cases first across bounded, process-isolated workers. */
export function planWorldBrowserCases(
  files: readonly string[],
  timings: CaseTimings,
  shards = WORLD_BROWSER_SHARDS,
  workers = WORLD_BROWSER_WORKERS,
): WorldCaseTask[][][] {
  assert(Number.isInteger(shards) && shards > 0, "Invalid shard count");
  assert(Number.isInteger(workers) && workers > 0, "Invalid worker count");
  assert(new Set(files).size === files.length, "Duplicate World suite");
  const queues: WorldCaseTask[][] = Array.from(
    { length: shards * workers },
    () => [],
  );
  const loads = queues.map(() => 0);
  const cases = files
    .flatMap((file) =>
      Object.entries(timings[file] ?? {}).map(([name, seconds]) => {
        assert(
          name && Number.isFinite(seconds) && seconds > 0,
          `Invalid case timing: ${file} ${name}`,
        );
        return { file, name, seconds };
      }),
    )
    .sort(
      (a, b) =>
        b.seconds - a.seconds ||
        a.file.localeCompare(b.file) ||
        a.name.localeCompare(b.name),
    );
  for (const { file, name, seconds } of cases) {
    const index = loads.indexOf(Math.min(...loads));
    let task = queues[index]!.find((task) => task.file === file);
    if (!task) {
      task = { file, names: [], remaining: false, seconds: 0 };
      queues[index]!.push(task);
    }
    task.names.push(name);
    task.seconds += seconds;
    loads[index]! += seconds;
  }
  for (const file of files) {
    const candidates = queues.flatMap((queue, index) =>
      queue.some((task) => task.file === file) ? [index] : [],
    );
    const index = (
      candidates.length ? candidates : queues.map((_, index) => index)
    ).sort((a, b) => loads[a]! - loads[b]! || a - b)[0]!;
    let task = queues[index]!.find((task) => task.file === file);
    if (!task) {
      task = { file, names: [], remaining: false, seconds: 10 };
      queues[index]!.push(task);
      loads[index]! += 10;
    }
    task.remaining = true;
  }
  return Array.from({ length: shards }, (_, index) =>
    queues.slice(index * workers, (index + 1) * workers),
  );
}

const escaped = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** One timed case per process; the last also owns unknown cases. @internal */
export function worldCaseInvocations(
  task: WorldCaseTask,
  timings: CaseTimings,
) {
  if (task.names.length <= 1) return [task];
  return task.names.map((name, index) => ({
    ...task,
    names: [name],
    remaining: task.remaining && index === task.names.length - 1,
    seconds: timings[task.file]?.[name] ?? 0,
  }));
}

/** Exact names, plus the complement on one worker. Never filter across files. @internal */
export function worldCasePattern(
  task: WorldCaseTask,
  timings: CaseTimings,
): string {
  const names = task.names.map(escaped);
  // Unlike $, this also distinguishes a name ending in a newline.
  const end = "(?![\\s\\S])";
  if (task.remaining) {
    const others = Object.keys(timings[task.file] ?? {})
      .filter((name) => !task.names.includes(name))
      .map(escaped);
    if (!others.length) return "";
    return `^(?!(?:${others.join("|")})${end})[\\s\\S]*${end}`;
  }
  assert(names.length, "Empty World case task");
  return `^(?:${names.join("|")})${end}`;
}

/** Bun arguments shared by the runner and executable selector regressions. */
export function worldCaseTestArgs(
  task: WorldCaseTask,
  timings: CaseTimings,
): string[] {
  const pattern = worldCasePattern(task, timings);
  return [
    ...(pattern ? [`--test-name-pattern=${pattern}`] : []),
    // Timing rows can outlive a rename/deletion. The complement still owns
    // every current case and must retain Bun's missing-test failure.
    ...(!task.remaining ? ["--pass-with-no-tests"] : []),
  ];
}

/** Keep CI's isolated scenes isolated even when cases span logical workers. */
export function worldCaseConcurrency(args: readonly string[]): number {
  const index = args.findIndex((arg) => /^--parallel(?:=|$)/.test(arg));
  if (index < 0) return WORLD_BROWSER_WORKERS;
  const count = Number(
    args[index]!.includes("=") ? args[index]!.split("=")[1] : args[index + 1],
  );
  assert(
    Number.isInteger(count) && count > 0,
    "Invalid World case concurrency",
  );
  return Math.min(count, WORLD_BROWSER_WORKERS);
}

/**
 * Cases whose browser context is exclusive: the shared Chrome admits nothing
 * else while one runs (its fixture states the reason where it asks). Keep in
 * step with those requests; a stale entry only costs speed, never isolation.
 * @internal
 */
export function exclusiveWorldCase(
  task: Pick<WorldCaseTask, "file" | "names">,
) {
  const name = task.names[0] ?? "";
  return (
    // productionContextAcceptance.ts: native input under a 5 s RPC bound.
    (/\/ProductionContexts\.[^/]*test\.ts$/.test(task.file) &&
      /"view":"(?!uncertain")/.test(name)) ||
    // hostsFilterAcceptance.ts: idle-draw contracts own the GPU.
    /"operation":"town-idle/.test(name) ||
    // captureReadinessBrowser.ts: bounded readiness/screenshot window.
    name.startsWith("capture readiness") ||
    /\/(?:ConcurrentContexts\.(?:desktop|phone)|ComposerTypingStyle|CoreAppLayout)\.quick\.browser\.test\.ts$/.test(
      task.file,
    ) ||
    // isles-scale/islesScaleCase.ts: the World view's software-GL stage
    // draws only with the browser to itself.
    /\/isles\/(?:IslesScaleTown|IslesScaleThirty|IslesSwitchesTown|IslesSwitchesThirty|IslesPlacesTown|IslesPlacesThirty|IslesFallback)\.browser\.test\.ts$/.test(
      task.file,
    )
  );
}

/**
 * Finish every case group after failed assertions; a hard file deadline cancels
 * the shared run, including siblings that have not reached their file loader.
 * Exclusive cases run first, one at a time, before any shared case starts. In
 * the shared Chrome's FIFO admission an exclusive request otherwise drains
 * every running scene and holds every later one: shared cases recorded the
 * exclusive scenes as their own time, and slots sat idle during each drain.
 */
export async function executeWorldBrowserCases(
  workers: readonly (readonly WorldCaseTask[])[],
  files: readonly string[],
  run: (
    task: WorldCaseTask,
    worker: number,
    index: number,
    signal: AbortSignal,
  ) => Promise<number>,
  concurrency = WORLD_BROWSER_WORKERS,
  capacity = WORLD_BROWSER_WORKERS,
): Promise<number> {
  assert(
    Number.isInteger(capacity) &&
      capacity > 0 &&
      capacity <= WORLD_BROWSER_SHARDS * WORLD_BROWSER_WORKERS,
    "Invalid World worker capacity",
  );
  assert(workers.length <= capacity, "Too many World case workers");
  assert(
    Number.isInteger(concurrency) && concurrency > 0 && concurrency <= capacity,
    "Invalid World case concurrency",
  );
  // Keep the plan's initial long cases first, then share pending work. A
  // logical queue owns receipt names, not a physical scene slot: its slow
  // first case must not strand later invocations while other slots sit idle.
  const pending = workers
    .flatMap((tasks, worker) =>
      tasks.map((task, index) => ({ task, worker, index })),
    )
    .filter(({ task }) => files.includes(task.file))
    .sort((a, b) => a.index - b.index || a.worker - b.worker);
  const exclusive = pending.filter(({ task }) => exclusiveWorldCase(task));
  const shared = pending.filter(({ task }) => !exclusiveWorldCase(task));
  const stopped = new Set<number>();
  const fatalDeadline = new AbortController();
  const results: PromiseSettledResult<number>[] = [];
  const runCase = async ({ task, worker, index }: (typeof pending)[number]) => {
    if (stopped.has(worker) || fatalDeadline.signal.aborted) return;
    try {
      const code = await run(task, worker, index, fatalDeadline.signal);
      results.push({ status: "fulfilled", value: code });
      // A killed file can strand shared resources or a sibling before its
      // loader publishes a watchdog marker. Cancel the entire owned run rather
      // than waiting for that sibling or admitting more work into that session.
      if (code === 124) fatalDeadline.abort();
      // Assertion failures retain later cases. A signal/crash retires
      // that logical queue; other queues still finish and report.
      if (code !== 0 && code !== 1) stopped.add(worker);
    } catch (reason) {
      if (!fatalDeadline.signal.aborted)
        results.push({ status: "rejected", reason });
      stopped.add(worker);
    }
  };
  for (const entry of exclusive) await runCase(entry);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(concurrency, workers.length) }, async () => {
      while (cursor < shared.length) await runCase(shared[cursor++]!);
    }),
  );
  for (const result of results)
    if (result.status === "rejected") throw result.reason;
  return (
    results.flatMap((result) =>
      result.status === "fulfilled" && result.value !== 0 ? [result.value] : [],
    )[0] ?? 0
  );
}
