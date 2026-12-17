import { worldCaseInvocations } from "./world-browser-cases";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseJUnit } from "./test-retry";
import { worldBrowserCasePlan } from "./world-browser-suites";
import timings from "./world-browser-timings.json";
import { expect, test } from "bun:test";
import {
  type CaseTimings,
  executeWorldBrowserCases,
  exclusiveWorldCase,
  planWorldBrowserCases,
  worldCasePattern,
  worldCaseTestArgs,
  worldCaseConcurrency,
} from "./world-browser-cases";

test("individual cases from a heavy file occupy different workers", () => {
  const timings = { heavy: { a: 40, b: 35, c: 30 }, light: { a: 5 } };
  const plan = planWorldBrowserCases(["heavy", "light"], timings, 2, 2);
  expect(
    plan
      .flat()
      .map((queue) => queue.reduce((sum, task) => sum + task.seconds, 0)),
  ).toEqual([40, 35, 30, 5]);
  expect(plan.flat(2).filter((task) => task.file === "heavy")).toHaveLength(3);
  expect(plan).toEqual(
    planWorldBrowserCases(["heavy", "light"], timings, 2, 2),
  );
});

test("local case queues use available capacity without changing CI's default cap", async () => {
  const files = Array.from({ length: 18 }, (_, index) => `file-${index}`);
  const workers = files.map((file) => [
    { file, names: ["case"], remaining: true, seconds: 1 },
  ]);
  let active = 0,
    peak = 0;
  const seen: string[] = [];
  expect(
    await executeWorldBrowserCases(
      workers,
      files,
      async (task) => {
        active++;
        peak = Math.max(peak, active);
        seen.push(task.file);
        await Promise.resolve();
        active--;
        return 0;
      },
      4,
      18,
    ),
  ).toBe(0);
  expect(peak).toBe(4);
  expect(seen.sort()).toEqual([...files].sort());
  await expect(
    executeWorldBrowserCases(workers, files, async () => 0),
  ).rejects.toThrow("Too many");
});

test("known, new and renamed cases run exactly once, including colliding names in other files", () => {
  const timings = {
    a: { "x [brackets] $": 40, shared: 30, deleted: 20 },
    b: { shared: 10 },
    staleFile: { stale: 90 },
  };
  const tasks = planWorldBrowserCases(
    ["a", "b", "newFile"],
    timings,
    2,
    2,
  ).flat(2);
  for (const [file, names] of Object.entries({
    a: ["x [brackets] $", "shared", "shared\n", "new\ncase", "renamed"],
    b: ["shared", "new"],
    newFile: ["new"],
  })) {
    for (const name of names)
      expect(
        tasks.filter(
          (task) =>
            task.file === file &&
            new RegExp(worldCasePattern(task, timings)).test(name),
        ),
      ).toHaveLength(1);
    expect(
      tasks.filter((task) => task.file === file && task.remaining),
    ).toHaveLength(1);
  }
  expect(tasks.some((task) => task.file === "staleFile")).toBe(false);
});

test("invalid timing data and worker counts fail closed", () => {
  for (const value of [0, -1, NaN, Infinity])
    expect(() =>
      planWorldBrowserCases(["a"], { a: { case: value } }),
    ).toThrow();
  for (const count of [0, -1, 1.5]) {
    expect(() => planWorldBrowserCases([], {}, count)).toThrow();
    expect(() => planWorldBrowserCases([], {}, 1, count)).toThrow();
  }
  expect(() => planWorldBrowserCases(["a", "a"], {})).toThrow();
});

test("the six-runner case plan budgets two browsers below four minutes", () => {
  expect(worldBrowserCasePlan).toHaveLength(6);
  for (const workers of worldBrowserCasePlan) {
    expect(workers).toHaveLength(3);
    // List scheduling on two browsers costs at most half the recorded work
    // plus the longest case. Leave two minutes for setup and contention.
    const tasks = workers.flat();
    expect(
      tasks.reduce((sum, task) => sum + task.seconds, 0) / 2 +
        Math.max(
          ...tasks.flatMap((task) =>
            task.names.map(
              (name) => (timings.cases as CaseTimings)[task.file]![name]!,
            ),
          ),
        ),
    ).toBeLessThan(240);
  }
  for (const cases of Object.values(timings.cases))
    for (const seconds of Object.values(cases))
      expect(seconds).toBeLessThanOrEqual(50);
});

for (const negativeControl of [false, true])
  test(`Bun accepts stale timing rows and runs renamed cases once${negativeControl ? " while retaining an unmeasured violation" : ""}`, async () => {
    const directory = await mkdtemp(join(tmpdir(), "world-case-selectors-"));
    try {
      const files = ["a.test.ts", "b.test.ts"];
      await Bun.write(
        join(directory, files[0]!),
        'import {test} from "bun:test"; test("shared",()=>{}); test("escaped [$]",()=>{}); test("renamed",()=>{});' +
          (negativeControl
            ? 'test("unmeasured negative control",()=>{throw new Error("retained violation")});'
            : ""),
      );
      await Bun.write(
        join(directory, files[1]!),
        'import {test} from "bun:test"; test("shared",()=>{});',
      );
      const weights = {
        "a.test.ts": {
          "old name": 40,
          deleted: 30,
          shared: 20,
          "escaped [$]": 10,
        },
        "b.test.ts": { shared: 5 },
      };
      const observed: ReturnType<typeof parseJUnit> = [];
      let failures = 0;
      let emptyExactTasks = 0;
      for (const [index, task] of planWorldBrowserCases(files, weights, 1, 3)
        .flat(2)
        .entries()) {
        const output = join(directory, `${index}.xml`);
        const child = Bun.spawn(
          [
            process.execPath,
            fileURLToPath(new URL("./run-tests.ts", import.meta.url)),
            `./${task.file}`,
            ...worldCaseTestArgs(task, weights),
            "--retry-flaky=browser",
            `--flake-report=${join(directory, `${index}.flakes.json`)}`,
            "--reporter=junit",
            `--reporter-outfile=${output}`,
          ],
          {
            cwd: directory,
            // Hosted CI sets CI=true, which lets a runner that may include
            // Chrome warm it first. Seal the case so it behaves the same
            // everywhere; plain case files must never start Chrome (#1578).
            env: { ...process.env, CI: "true" },
            stdout: "pipe",
            stderr: "ignore",
          },
        );
        const [code, stdout] = await Promise.all([
          child.exited,
          new Response(child.stdout).text(),
        ]);
        expect(stdout).not.toContain("[chrome-warmup]");
        if (
          !task.remaining &&
          task.names.every((name) => ["old name", "deleted"].includes(name))
        ) {
          emptyExactTasks++;
          expect(code).toBe(0);
        }
        failures += code === 1 ? 1 : 0;
        expect([0, 1]).toContain(code);
        observed.push(
          ...parseJUnit(await Bun.file(output).text()).filter(
            (item) => item.status !== "skip",
          ),
        );
      }
      expect(emptyExactTasks).toBe(2);
      expect(
        observed.map((item) => `${item.file}#${item.name}`).sort(),
      ).toEqual([
        "a.test.ts#escaped [$]",
        "a.test.ts#renamed",
        "a.test.ts#shared",
        ...(negativeControl ? ["a.test.ts#unmeasured negative control"] : []),
        "b.test.ts#shared",
      ]);
      expect(failures).toBe(negativeControl ? 1 : 0);
      expect(
        observed
          .filter((item) => item.status === "fail")
          .map((item) => item.name),
      ).toEqual(negativeControl ? ["unmeasured negative control"] : []);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

test("Bun still rejects a complement task that matches no current cases", async () => {
  const directory = await mkdtemp(join(tmpdir(), "world-case-missing-"));
  try {
    const file = "missing.test.ts";
    await Bun.write(
      join(directory, file),
      'import {test} from "bun:test"; test("shared",()=>{});',
    );
    const weights = { [file]: { shared: 40, deleted: 30 } };
    const task = planWorldBrowserCases([file], weights, 1, 2)
      .flat(2)
      .find((task) => task.remaining)!;
    const selection = worldCaseTestArgs(task, weights);
    expect(selection).not.toContain("--pass-with-no-tests");
    const child = Bun.spawn(
      [
        process.execPath,
        fileURLToPath(new URL("./run-tests.ts", import.meta.url)),
        `./${file}`,
        ...selection,
        "--retry-flaky=browser",
        `--flake-report=${join(directory, "flakes.json")}`,
        "--reporter=junit",
        `--reporter-outfile=${join(directory, "missing.xml")}`,
      ],
      { cwd: directory, stdout: "ignore", stderr: "pipe" },
    );
    const stderr = new Response(child.stderr).text();
    expect(await child.exited).toBe(1);
    expect(await stderr).toContain("matched 0 tests");
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("case workers stay bounded and a failed group does not hide later violations", async () => {
  const queues = ["a", "b", "c"].map((prefix) =>
    [1, 2].map((index) => ({
      file: `${prefix}${index}`,
      names: [],
      remaining: true,
      seconds: 1,
    })),
  );
  let active = 0,
    peak = 0;
  const seen: string[] = [];
  const result = await executeWorldBrowserCases(
    queues,
    queues.flat().map((task) => task.file),
    async (task) => {
      active++;
      peak = Math.max(peak, active);
      seen.push(task.file);
      await Promise.resolve();
      active--;
      return task.file.startsWith("a") ? 1 : 0;
    },
  );
  expect(result).toBe(1);
  expect(peak).toBe(3);
  expect(seen.sort()).toEqual(["a1", "a2", "b1", "b2", "c1", "c2"]);
});

for (const concurrency of [1, 2, 3])
  test(`case workers honor scene isolation at concurrency ${concurrency}`, async () => {
    const queues = ["a", "b", "c"].map((prefix) =>
      [1, 2].map((index) => ({
        file: `${prefix}${index}`,
        names: [],
        remaining: true,
        seconds: 1,
      })),
    );
    let active = 0,
      peak = 0;
    const seen: string[] = [];
    const result = await executeWorldBrowserCases(
      queues,
      queues.flat().map((task) => task.file),
      async (task, worker, index) => {
        active++;
        peak = Math.max(peak, active);
        seen.push(`${worker}/${index}:${task.file}`);
        await Promise.resolve();
        active--;
        return task.file === "a1" ? 1 : 0;
      },
      concurrency,
    );
    expect(peak).toBe(concurrency);
    expect(result).toBe(1);
    expect(seen.sort()).toEqual([
      "0/0:a1",
      "0/1:a2",
      "1/0:b1",
      "1/1:b2",
      "2/0:c1",
      "2/1:c2",
    ]);
  });

test("a rejected case releases an isolated slot before reporting the error", async () => {
  const queues = ["a", "b", "c"].map((file) => [
    { file, names: [], remaining: true, seconds: 1 },
  ]);
  const seen: string[] = [];
  await expect(
    executeWorldBrowserCases(
      queues,
      ["a", "b", "c"],
      async (task) => {
        seen.push(task.file);
        if (task.file === "a") throw new Error("browser launch failed");
        return 1;
      },
      1,
    ),
  ).rejects.toThrow("browser launch failed");
  expect(seen).toEqual(["a", "b", "c"]);
});

test("an idle scene takes pending work from a held logical queue without changing receipt identities", async () => {
  const held = Promise.withResolvers<void>();
  const nextStarted = Promise.withResolvers<void>();
  const queues = [["held", "next"], ["short"]].map((files) =>
    files.map((file) => ({ file, names: [], remaining: true, seconds: 1 })),
  );
  const seen: string[] = [];
  const pending = executeWorldBrowserCases(
    queues,
    ["held", "next", "short"],
    async (task, worker, index) => {
      seen.push(`${worker}/${index}:${task.file}`);
      if (task.file === "held") await held.promise;
      if (task.file === "next") nextStarted.resolve();
      return task.file === "next" ? 1 : 0;
    },
    2,
  );
  try {
    // Completion of short must admit next while held is still unresolved.
    await nextStarted.promise;
    expect(seen).toEqual(["0/0:held", "1/0:short", "0/1:next"]);
  } finally {
    held.resolve();
    await pending;
  }
  expect(await pending).toBe(1);
});

test.each(["signal", "rejection"])(
  "shared dispatch retires a crashed logical queue and drains the others (%s)",
  async (failure) => {
    const queues = [
      ["failed", "never"],
      ["other", "later"],
    ].map((files) =>
      files.map((file) => ({ file, names: [], remaining: true, seconds: 1 })),
    );
    const seen: string[] = [];
    const pending = executeWorldBrowserCases(
      queues,
      ["failed", "never", "other", "later"],
      async (task) => {
        seen.push(task.file);
        if (task.file === "failed") {
          if (failure === "rejection") throw new Error("synthetic crash");
          return 143;
        }
        return task.file === "other" ? 1 : 0;
      },
      1,
    );
    if (failure === "rejection")
      await expect(pending).rejects.toThrow("synthetic crash");
    else expect(await pending).toBe(143);
    expect(seen).toEqual(["failed", "other", "later"]);
  },
);

test.each(
  [1, 2].flatMap((concurrency) =>
    ["exit", "rejection"].map((failure) => [concurrency, failure] as const),
  ),
)(
  "a hard file deadline cancels held siblings and stops admission (concurrency=%i, cancellation=%s)",
  async (concurrency, failure) => {
    const queues = [
      ["killed", "never"],
      ["held", "later"],
    ].map((files) =>
      files.map((file) => ({ file, names: [], remaining: true, seconds: 1 })),
    );
    const arrived = Promise.withResolvers<void>();
    const seen: string[] = [];
    const stopped: string[] = [];
    const result = await executeWorldBrowserCases(
      queues,
      queues.flat().map((task) => task.file),
      async (task, _worker, _index, signal) => {
        seen.push(task.file);
        if (task.file === "killed") {
          if (concurrency === 2) await arrived.promise;
          return 124;
        }
        if (task.file === "held") {
          return new Promise<number>((resolve, refused) => {
            signal.addEventListener(
              "abort",
              () => {
                stopped.push(task.file);
                if (failure === "rejection")
                  refused(new Error("synthetic cancellation"));
                else resolve(143);
              },
              { once: true },
            );
            arrived.resolve();
          });
        }
        throw new Error(`Admitted after file deadline: ${task.file}`);
      },
      concurrency,
    );
    expect(result).toBe(124);
    expect(seen).toEqual(concurrency === 1 ? ["killed"] : ["killed", "held"]);
    expect(stopped).toEqual(concurrency === 1 ? [] : ["held"]);
  },
);

test("shared dispatch conserves cases and failures across every four-task completion priority", async () => {
  const permutations = (items: string[]): string[][] =>
    items.length
      ? items.flatMap((item) =>
          permutations(items.filter((other) => other !== item)).map((rest) => [
            item,
            ...rest,
          ]),
        )
      : [[]];
  let checked = 0;
  for (const concurrency of [1, 2])
    for (const priority of permutations(["a", "b", "c", "d"])) {
      const queues = [
        ["a", "b"],
        ["c", "d"],
      ].map((files) =>
        files.map((file) => ({ file, names: [], remaining: true, seconds: 1 })),
      );
      const started = priority.map(() => Promise.withResolvers<void>());
      const gates = new Map(
        priority.map((file) => [file, Promise.withResolvers<void>()]),
      );
      const finished = new Map(
        priority.map((file) => [file, Promise.withResolvers<void>()]),
      );
      const active = new Set<string>();
      const seen: string[] = [];
      const pending = executeWorldBrowserCases(
        queues,
        priority,
        async (task) => {
          active.add(task.file);
          seen.push(task.file);
          expect(active.size).toBeLessThanOrEqual(concurrency);
          started[seen.length - 1]!.resolve();
          await gates.get(task.file)!.promise;
          active.delete(task.file);
          finished.get(task.file)!.resolve();
          return task.file === "b" ? 1 : 0;
        },
        concurrency,
      );
      await started[concurrency - 1]!.promise;
      let admitted = concurrency;
      for (let completed = 0; completed < priority.length; completed++) {
        const next = priority.find((file) => active.has(file))!;
        gates.get(next)!.resolve();
        await finished.get(next)!.promise;
        if (admitted < priority.length) await started[admitted++]!.promise;
      }
      expect(await pending).toBe(1);
      expect(seen.sort()).toEqual(["a", "b", "c", "d"]);
      expect(active.size).toBe(0);
      checked++;
    }
  expect(checked).toBe(48);
});

test("exclusive cases run first and alone, so no shared case waits behind them", async () => {
  const town = '{"view":"town","entry":"","width":390}';
  const queues = [
    [
      {
        file: "web/src/world/HostsFilter.quick.browser.test.ts",
        names: ["s1"],
      },
      {
        file: "web/src/world/ProductionContexts.town.quick.browser.test.ts",
        names: [`acceptance: ${town}`],
      },
    ],
    [
      {
        file: "web/src/world/ProductionContexts.quick.browser.test.ts",
        names: ['acceptance: {"view":"uncertain","entry":"popup","width":390}'],
      },
      {
        file: "web/src/world/HostsFilter.quick.browser.test.ts",
        names: ['scope {"width":1440,"operation":"town-idle","view":"town"}'],
      },
    ],
    [
      { file: "web/src/world/BoardView.quick.browser.test.ts", names: ["s2"] },
      {
        file: "web/src/world/BoardView.quick.browser.test.ts",
        names: ["capture readiness (assets): fences"],
      },
    ],
  ].map((tasks) =>
    tasks.map((task) => ({ ...task, remaining: false, seconds: 1 })),
  );
  const files = [...new Set(queues.flat().map((task) => task.file))];
  const active = new Set<string>();
  const log: string[] = [];
  const result = await executeWorldBrowserCases(
    queues,
    files,
    async (task, worker, index) => {
      const id = `${worker}/${index}`;
      const alone = exclusiveWorldCase(task);
      expect(
        alone
          ? active.size
          : [...active].filter((other) => other.startsWith("x")),
      ).toEqual(alone ? 0 : []);
      active.add(`${alone ? "x" : "s"}${id}`);
      log.push(`${alone ? "x" : "s"}${id}`);
      await Promise.resolve();
      await Promise.resolve();
      active.delete(`${alone ? "x" : "s"}${id}`);
      return 0;
    },
    3,
  );
  expect(result).toBe(0);
  // Receipts keep their logical worker/index; exclusives keep plan order.
  expect(log.slice(0, 3)).toEqual(["x0/1", "x1/1", "x2/1"]);
  expect(log.slice(3).sort()).toEqual(["s0/0", "s1/0", "s2/0"]);
});

test("the exclusive list names the cases whose fixtures ask for an exclusive context", () => {
  const exclusive = Object.entries(timings.cases as CaseTimings).flatMap(
    ([file, cases]) =>
      Object.keys(cases)
        .filter((name) => exclusiveWorldCase({ file, names: [name] }))
        .map(
          (name) =>
            `${file.replace(/^web\/src\/world\//, "")} ${name.slice(0, 40)}`,
        ),
  );
  // ProductionContexts town/board/animated (not "uncertain"), Hosts idle
  // draws, capture readiness and the whole-file exclusive suites.
  expect(
    exclusive.filter((entry) => entry.startsWith("ProductionContexts")),
  ).toHaveLength(10);
  expect(exclusive.some((entry) => entry.includes("uncertain"))).toBe(false);
  expect(
    exclusive.filter((entry) => entry.startsWith("HostsFilter")),
  ).toHaveLength(4);
  expect(
    exclusive.filter((entry) => entry.includes(" capture readiness")),
  ).toHaveLength(
    Object.values(timings.cases as CaseTimings)
      .flatMap(Object.keys)
      .filter((name) => name.startsWith("capture readiness")).length,
  );
  for (const width of ["desktop", "phone"])
    expect(
      exclusive.some((entry) =>
        entry.startsWith(`ConcurrentContexts.${width}.quick.browser.test.ts`),
      ),
    ).toBe(true);
  expect(
    exclusive.some((entry) => entry.startsWith("ComposerTypingStyle")),
  ).toBe(true);
  // The World view's scale lane (islesScaleCase.ts) and its fallback.
  for (const file of [
    "IslesScaleTown",
    "IslesScaleThirty",
    "IslesSwitchesTown",
    "IslesSwitchesThirty",
    "IslesPlacesTown",
    "IslesPlacesThirty",
    "IslesFallback",
  ])
    expect(
      exclusive.some((entry) => entry.startsWith(`isles/${file}.browser`)),
    ).toBe(true);
});

test("World case concurrency honors both Bun argument forms and the worker cap", () => {
  expect(worldCaseConcurrency([])).toBe(3);
  expect(worldCaseConcurrency(["--parallel=1"])).toBe(1);
  expect(worldCaseConcurrency(["--parallel", "2"])).toBe(2);
  expect(worldCaseConcurrency(["--parallel=8"])).toBe(3);
  for (const args of [
    ["--parallel"],
    ["--parallel=0"],
    ["--parallel=-1"],
    ["--parallel=1.5"],
  ])
    expect(() => worldCaseConcurrency(args)).toThrow();
});

test("timed file invocations select one known case and retain exactly one unknown-case owner", () => {
  const file = "web/src/world/Synthetic.test.ts";
  const timings = { [file]: { first: 2, second: 3, elsewhere: 1 } };
  const task = {
    file,
    names: ["first", "second"],
    remaining: true,
    seconds: 5,
  };
  const runs = worldCaseInvocations(task, timings);
  expect(runs.map((run) => run.names)).toEqual([["first"], ["second"]]);
  expect(runs.map((run) => run.remaining)).toEqual([false, true]);
  expect(runs.map((run) => run.seconds)).toEqual([2, 3]);
  for (const name of ["first", "second", "new case"])
    expect(
      runs.filter((run) =>
        new RegExp(worldCasePattern(run, timings)).test(name),
      ),
    ).toHaveLength(1);
  expect(
    runs.filter((run) =>
      new RegExp(worldCasePattern(run, timings)).test("elsewhere"),
    ),
  ).toHaveLength(0);
  expect(worldCaseInvocations({ ...task, names: [] }, timings)).toEqual([
    { ...task, names: [] },
  ]);
});
