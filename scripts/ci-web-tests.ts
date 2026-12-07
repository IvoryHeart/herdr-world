import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { selectedCITests } from "./ci-tests";
import type { ValidationSelection } from "./validation-scope";

type TestBatch = { files: string[] };

/**
 * Alternate the selected web files across both existing runners. Every file
 * fits the browser file budget on its own (the former uiScale table is split
 * into uiScale.*.browser.test.ts files), so no file is divided by test name.
 */
export function webShardBatches(files: string[], shard: string): TestBatch[] {
  assert(/^[12]\/2$/.test(shard), "Invalid web shard");
  const index = Number(shard[0]) - 1;
  const own = files.filter((_, position) => position % 2 === index);
  return own.length ? [{ files: own }] : [];
}

if (import.meta.main) {
  const [shard] = process.argv.slice(2);
  assert(shard && process.env.HERDR_CI_SELECTION, "Missing web CI selection");
  const selection = JSON.parse(
    process.env.HERDR_CI_SELECTION,
  ) as ValidationSelection;
  const batches = webShardBatches(selectedCITests(selection, "web"), shard);
  mkdirSync(".agents/delivery", { recursive: true });
  if (!batches.length) {
    console.info("web: no affected suites");
    writeFileSync(
      `.agents/delivery/flakes-web-${shard.replace("/", "-of-")}-empty-${process.env.GITHUB_RUN_ATTEMPT || "local"}.json`,
      JSON.stringify({ files: [], flaky: [] }),
    );
  }
  for (const [index, batch] of batches.entries()) {
    const suffix = `${shard.replace("/", "-of-")}-batch-${index + 1}`;
    const child = Bun.spawn(
      [
        process.execPath,
        "scripts/run-tests.ts",
        ...batch.files,
        "--parallel=2",
        "--max-concurrency=2",
        "--retry-flaky=browser",
        `--flake-report=.agents/delivery/flakes-web-${suffix}-${process.env.GITHUB_RUN_ATTEMPT || "local"}.json`,
        "--reporter=junit",
        `--reporter-outfile=.agents/delivery/web-browser-${suffix}.xml`,
      ],
      { stdin: "inherit", stdout: "inherit", stderr: "inherit" },
    );
    let cancelled = false;
    const stop = () => {
      cancelled = true;
      child.kill("SIGTERM");
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
    try {
      const code = await child.exited;
      if (code !== 0) process.exitCode = code;
    } finally {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
    }
    if (cancelled) break;
  }
}
