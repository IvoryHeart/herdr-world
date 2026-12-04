// @world-browser-suite
import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { buildStartupAssets, measureStartup } from "./testing/town-startup/run";

const chrome =
  Bun.env.CHROME_BIN || Bun.which("google-chrome") || Bun.which("chromium");
for (const negativeControl of [false, true])
  test(`cold Town first-frame counts: ${negativeControl ? "injected heavy read" : "ordinary load and reveal"}`, async () => {
    if (!chrome) throw new Error("Town startup requires Chrome");
    const directory = await mkdtemp(
      join(process.cwd(), ".agents/town-startup-"),
    );
    try {
      const assets = join(directory, "assets");
      await buildStartupAssets(process.cwd(), assets);
      const [sample] = await measureStartup({
        chrome,
        assets,
        directory,
        rates: [1],
        runs: 1,
        exerciseShell: !negativeControl,
        ...(negativeControl
          ? { beforeEntry: "void fetch('/api/world/sources');" }
          : {}),
      });
      console.log(
        JSON.stringify({
          requests: sample.resources.filter((r) => r.start <= sample.firstDraw)
            .length,
          bytes: sample.resources
            .filter((r) => r.start <= sample.firstDraw)
            .reduce((n, r) => n + r.bytes, 0),
        }),
      );
      await Bun.write(
        ".agents/town-startup-probe.json",
        JSON.stringify(sample, null, 2),
      );
      expect(sample.errors).toEqual([]);
      if (negativeControl) {
        expect(
          sample.before.requests.some((r) => r.path === "/api/world/sources"),
        ).toBe(true);
        return;
      }
      expect(
        sample.before.requests.filter((r) =>
          /sources|shipyard|observability/.test(r.path),
        ),
      ).toEqual([]);
      expect(
        sample.before.rpcs.filter((r) =>
          /apartments.list|terminal.attach/.test(r.method),
        ),
      ).toEqual([]);
      expect(sample.hiddenSidebarNodes).toBe(0);
      expect(sample.terminals).toBe(0);
      expect(sample.before.requests.length).toBeLessThanOrEqual(5);
      expect(sample.before.rpcs.length).toBeLessThanOrEqual(30);
      expect(
        sample.resources.filter((r) => r.start <= sample.firstDraw).length,
      ).toBeLessThanOrEqual(65);
      expect(
        sample.resources
          .filter((r) => r.start <= sample.firstDraw)
          .reduce((n, r) => n + r.bytes, 0),
      ).toBeLessThanOrEqual(4_000_000);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }, 60_000);
