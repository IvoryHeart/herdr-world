import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  collectHarnessUsage,
  type CollectorCache,
} from "../server/src/usage/collector";
import { createUsageProjection } from "../server/src/usage/projection";
import { usageDigest, validateHostUsage } from "../server/src/usage/host";
import { writeUsageWeekFixture } from "../server/src/usage/testing/week.fixture";
import { USAGE_TOKEN_HARNESSES } from "../shared/usageHarnesses";

// Offline testing fixture: no service, runtime or user's transcripts involved.
const home = await fs.mkdtemp(join(tmpdir(), "usage-week-preview-"));
const now = Date.UTC(2026, 10, 19, 12);
try {
  await writeUsageWeekFixture(home, now);
  const cache: CollectorCache = { files: new Map(), sessions: new Map() };
  console.log("TEST DATA: 140 logs per harness across seven UTC dates.");
  for (let refresh = 1; refresh <= 3; refresh++) {
    const result = validateHostUsage(
      await collectHarnessUsage(
        { now },
        createUsageProjection,
        { fs, home, env: {}, join, hash: usageDigest, clock: () => 0 },
        cache,
      ),
    );
    console.log(
      `Refresh ${refresh}: ${result.truncated ? "partial" : "complete"}`,
    );
    for (const harness of USAGE_TOKEN_HARNESSES) {
      const rows = result.rows.filter((row) => row.harness === harness);
      const days = [...new Set(rows.map((row) => row.day))].sort();
      console.log(
        `  ${harness}: ${rows.length}/140 logs, ${days.length}/7 dates (${days[0]} through ${days.at(-1)})`,
      );
    }
  }
} finally {
  await fs.rm(home, { recursive: true, force: true });
}
