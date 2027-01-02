import {
  appendFileSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";
import { localTestChrome } from "./test-chrome";
import { localUnitEnvironment } from "./local-unit-capacity";
import { TEST, type Affected } from "./affected";
import { acquireCheckSlot, type CheckClass, heldEnv } from "./check-lock";
import { repositorySelection } from "./validation-scope";
import { webBrowserSuites, worldBrowserSuites } from "./world-browser-suites";

/**
 * Local checks in lanes. Static checks run first, outside the heavy queue.
 * The default (`check:changed`) runs static checks and
 * affected non-browser units. A full selection expands only the unit inventory.
 * CI owns browser and behavioral acceptance before merge.
 *
 * `--full` (`check:delivery`) additionally runs every World/web browser test and
 * behavioral model. `--browser` runs the Chrome lanes; `--static` runs static
 * checks only, with independent commands running concurrently into separate logs.
 * CI uses `--static-group=repository|types|build` on separate matrix runners
 * to keep builds, type checking and repository analysis from competing for CPUs.
 * Heavy lanes share the machine-wide browser/verification slots;
 * non-browser units use a light slot. Logs are reset at the start of each run.
 */

type Lane = {
  name: string;
  queue: CheckClass | null;
  commands: string[][];
  env?: Record<string, string>;
};

const args = process.argv.slice(2);
const onlyLane = args.find((arg) => arg.startsWith("--lane="))?.slice(7);
if (
  onlyLane &&
  !["static", "unit", "browser", "quiet", "verification"].includes(onlyLane)
)
  throw new Error("Unknown delivery lane");
const browserOnly = args.includes("--browser");
const staticOnly = args.includes("--static");
const staticGroup = args
  .find((arg) => arg.startsWith("--static-group="))
  ?.slice("--static-group=".length);
if (
  staticGroup !== undefined &&
  (!staticOnly || !["repository", "types", "build"].includes(staticGroup))
) {
  throw new Error(
    "--static-group requires --static and one of: repository, types, build",
  );
}
const full = args.includes("--full") || browserOnly || staticOnly;
const base = args.find((arg) => arg.startsWith("--base="))?.slice(7);
const scopeBase = args
  .find((arg) => arg.startsWith("--scope-base="))
  ?.slice(13);
let tooling = false;
const root = process.cwd();
const logs = join(root, ".agents/delivery/lanes");

function scope(): Affected & { why: string } {
  if (staticOnly)
    return { full: true, reason: "requested", why: "static checks only" };
  if (full || args.includes("--all-units"))
    return {
      full: true,
      reason: "requested",
      why: full ? "full gate" : "all non-browser units",
    };
  const common = mergeBase(scopeBase);
  const from = base || common;
  if (!from)
    return { full: true, reason: "no base", why: "no base to compare" };
  const result = repositorySelection(root, common || from, "HEAD", from);
  tooling = result.tooling;
  if (result.full)
    return { full: true, reason: result.reason, why: result.reason };
  return {
    full: false,
    unit: [...result.unit, ...result.web],
    browser: result.world,
    verification: result.verification,
    why: `${tooling ? "tooling-only" : "scoped"}; ${result.reason}`,
  };
}

function mergeBase(ref = "origin/main") {
  const result = Bun.spawnSync(["git", "merge-base", "HEAD", ref], {
    cwd: root,
  });
  return result.exitCode === 0 ? result.stdout.toString().trim() : null;
}

const STATIC = [
  "features:check",
  "notices:check",
  "check:dead",
  "check:world-reads",
  "check:harness-names",
  "check:runtime-kinds",
  "check:workflows",
  "check:size",
  "check:test-waits",
  "check:test-budgets",
  "check:commit",
  // `build` below generates and validates production assets. Avoid the extra
  // web build in server's pretypecheck while checking all three TS projects.
  "typecheck:quick",
  "typecheck:bun",
  "build",
  "build:site",
  "spec:check",
  "help:check",
].map((script) => ["bun", "run", script]);
STATIC.push(["bun", "scripts/check-knowledge-map-links.ts"]);
const staticCommands = STATIC.filter((command) => {
  const script = command[2];
  const group =
    script === "build"
      ? "build"
      : script === "typecheck:quick" || script === "typecheck:bun"
        ? "types"
        : "repository";
  return staticGroup === undefined || group === staticGroup;
});

function trackedTests() {
  const result = Bun.spawnSync(["git", "ls-files"], { cwd: root });
  return result.stdout
    .toString()
    .split("\n")
    .filter((path) => TEST.test(path));
}

function plan(selection: Affected) {
  const world = new Set(worldBrowserSuites);
  const browser = selection.full ? worldBrowserSuites : selection.browser;
  const tests = (selection.full ? trackedTests() : selection.unit).filter(
    (path) => !world.has(path),
  );
  const chrome = tests.filter((path) => webBrowserSuites.includes(path));
  const unit = tests.filter((path) => !chrome.includes(path));
  const busy: Lane[] = [];
  if (unit.length && !browserOnly)
    busy.push({
      name: "unit",
      queue: "light",
      env: localUnitEnvironment(),
      commands: [
        [
          "bun",
          "scripts/run-tests.ts",
          ...unit,
          "--timings=scripts/ci-unit-timings.json",
          "--reporter=junit",
          "--reporter-outfile=.agents/delivery/timing-unit.xml",
        ],
      ],
    });
  if (browser.length && (full || browserOnly))
    busy.push({
      name: "browser",
      queue: "browser",
      commands: [["bun", "scripts/run-world-tests.ts", ...browser]],
      env: { HERDR_WORLD_TEST_LABEL: "browser" },
    });
  const quiet: Lane[] = [];
  if (chrome.length && (full || browserOnly))
    quiet.push({
      name: "quiet",
      queue: "browser",
      commands: [
        [
          "bun",
          "scripts/run-browser-tests.ts",
          ...chrome,
          "--parallel=4",
          "--max-concurrency=12",
          "--reporter=junit",
          "--reporter-outfile=.agents/delivery/timing-quiet.xml",
        ],
      ],
    });
  const verification: Lane[] =
    full && !browserOnly
      ? [
          {
            name: "verification",
            queue: "verification",
            commands: [["bun", "run", "verification:gate"]],
          },
        ]
      : [];
  return staticOnly
    ? { busy: [], quiet: [], verification: [] }
    : { busy, quiet, verification };
}

type Result = { name: string; code: number; seconds: number; log: string };

async function runLane(lane: Lane): Promise<Result> {
  const log = join(logs, `${lane.name}.log`);
  const options = { lane: lane.name, worktree: basename(root) };
  const release =
    lane.queue === null
      ? () => {}
      : await acquireCheckSlot(lane.queue, options);
  try {
    return await runLaneCommands(lane, log);
  } finally {
    release();
  }
}

async function runLaneCommands(lane: Lane, log: string): Promise<Result> {
  const began = performance.now();
  const out = Bun.file(log).writer();
  let code = 0;
  for (const command of lane.commands) {
    out.write(`$ ${command.join(" ")}\n`);
    const child = Bun.spawn(command, {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        ...process.env,
        ...lane.env,
        ...(lane.queue ? heldEnv(lane.queue) : {}),
      },
    });
    const pump = async (stream: ReadableStream<Uint8Array>) => {
      for await (const chunk of stream) out.write(chunk);
    };
    await Promise.all([pump(child.stdout), pump(child.stderr)]);
    code = await child.exited;
    if (code !== 0) break;
  }
  await out.end();
  return {
    name: lane.name,
    code,
    seconds: (performance.now() - began) / 1000,
    log,
  };
}

const selection = scope();
const planned = plan(selection);
const busy = planned.busy.filter((lane) => !onlyLane || lane.name === onlyLane);
const quiet = planned.quiet.filter(
  (lane) => !onlyLane || lane.name === onlyLane,
);
const verification = planned.verification.filter(
  (lane) => !onlyLane || lane.name === onlyLane,
);
const lanes = [...verification, ...busy, ...quiet];
mkdirSync(logs, { recursive: true });
for (const name of ["unit", "browser", "quiet", "verification"].filter(
  (name) => !onlyLane || name === onlyLane,
))
  writeFileSync(join(logs, `${name}.log`), "");
console.info(
  `[gate] ${staticOnly ? "static" : browserOnly ? "browser" : full ? "full" : tooling ? "tooling" : "changed"}: ${selection.why}; lanes: ${[...(browserOnly ? [] : ["static"]), ...lanes.map((lane) => lane.name)].join(", ")}`,
);
if (!selection.full)
  console.info(
    `[gate] unit ${selection.unit.length}, browser 0, verification ${verification.length ? "yes" : "no"}`,
  );
const results: Result[] = [];
let firstStaticFailure: Result | undefined;
if (!browserOnly && (!onlyLane || onlyLane === "static")) {
  const checked = await Promise.all(
    staticCommands.map(async (command) => {
      const result = await runLane({
        name: `static-${basename(command.at(-1)!, ".ts").replaceAll(":", "-")}`,
        queue: null,
        commands: [command],
      });
      if (result.code !== 0) firstStaticFailure ??= result;
      return result;
    }),
  );
  results.push(...checked);
  const verdict = firstStaticFailure
    ? `First failure: ${firstStaticFailure.name} (exit ${firstStaticFailure.code})`
    : `All ${checked.length} static checks passed`;
  console.info(`[gate] ${verdict}`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      [
        `## Static checks${staticGroup ? ` (${staticGroup})` : ""}`,
        "",
        verdict,
        "",
        "| Command | Result | Seconds | Log |",
        "| --- | --- | ---: | --- |",
        ...checked.map(
          (result, index) =>
            `| \`${staticCommands[index]!.join(" ")}\` | ${result.code === 0 ? "passed" : `failed (exit ${result.code})`} | ${result.seconds.toFixed(1)} | \`${basename(result.log)}\` |`,
        ),
        "",
        "",
      ].join("\n"),
    );
  }
}
if (results.every((result) => result.code === 0)) {
  const ok = (list: Result[]) => list.every((result) => result.code === 0);
  if (full && !staticOnly) {
    const chrome = await localTestChrome();
    if (chrome) process.env.CHROME_BIN = chrome;
  }
  const tests = (async () => {
    const done = await Promise.all(busy.map(runLane));
    // Chrome tests outside World use the same browser slot after the busy
    // lanes finish, and only if those passed.
    return ok(done)
      ? [...done, ...(await Promise.all(quiet.map(runLane)))]
      : done;
  })();
  const tested = await tests;
  // Browser and model lanes compete for the same CPUs. Preserve the model
  // deadline by starting verification after both browser lanes finish.
  const checked = await Promise.all(verification.map(runLane));
  results.push(...checked, ...tested);
}

const failed = results.filter((result) => result.code !== 0);
for (const result of failed) {
  // The failing lane's output, so the hook's log and tail show it.
  console.error(`\n===== ${result.name} (exit ${result.code}) =====`);
  console.error(readFileSync(result.log, "utf8"));
}
for (const result of results)
  console.info(
    `[gate] ${result.name}: ${result.code === 0 ? "passed" : `failed (exit ${result.code})`} in ${result.seconds.toFixed(0)}s — ${result.log}`,
  );
process.exitCode = failed.length ? 1 : 0;
writeFileSync(
  join(logs, "results.json"),
  JSON.stringify(results, null, 2) + "\n",
);
