import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { acquireCheckSlot } from "./check-lock";
import { browserSession } from "./testing/browser-session";
import { localTestChrome } from "./test-chrome";
import {
  buildStartupAssets,
  measureStartup,
} from "../web/src/world/testing/town-startup/run";

// Reporting only. CI's browser test asserts counts, never these elapsed times.
const captureOnly = process.argv[4] === "capture";
const source = resolve(process.argv[2] ?? ".");
const label = process.argv[3] ?? "candidate";
if (!/^[a-z0-9-]+$/.test(label)) throw new Error("Use a simple report label");
const directory = resolve(".agents/startup-evidence", label);
await mkdir(directory, { recursive: true });
const chrome = await localTestChrome();
if (!chrome) throw new Error("Install the pinned test Chrome");
const release = await acquireCheckSlot("browser", {
  lane: "Town cold startup report",
});
const session = await browserSession(chrome);
Object.assign(process.env, session.env);
try {
  const assets = join(directory, "assets");
  await buildStartupAssets(source, assets);
  const recorded: unknown[] = [];
  const samples = await measureStartup({
    chrome,
    assets,
    directory,
    rates: captureOnly ? [] : [1, 4],
    runs: 5,
    latencyMs: 2_000,
    onSample: async (sample) => {
      recorded.push(sample);
      await Bun.write(
        join(directory, "samples.json"),
        JSON.stringify(recorded, null, 2),
      );
    },
    captureDirectory:
      label === "candidate" ? join(directory, "screens") : undefined,
  });
  if (samples.length)
    await Bun.write(
      join(directory, "samples.json"),
      JSON.stringify(samples, null, 2),
    );
  console.log(
    JSON.stringify(
      samples.map((s) => ({
        rate: s.rate,
        run: s.run,
        firstFrameMs: Math.round(s.firstFrame),
        interactiveMs: Math.round(s.interactive),
        requests: s.before.requests.length,
        rpcs: s.before.rpcs.length,
        bytes: s.resources
          .filter((r) => r.start <= s.firstDraw)
          .reduce((n, r) => n + r.bytes, 0),
        errors: s.errors,
      })),
      null,
      2,
    ),
  );
} finally {
  await session.close();
  release();
}
