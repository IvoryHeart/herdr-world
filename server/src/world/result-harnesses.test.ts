import { afterEach, expect, test } from "bun:test";
import { resultDeliveryFixtures } from "./testing/result-delivery-fixture";
import { resultWakeLine } from "./result-delivery";
import { askSessionFingerprint } from "./world-cli-actor";
import { worldResults } from "../../../shared/worldResults";
import { SESSION_AGENTS } from "../agent/chat-harnesses";
import { needsYou } from "../../../shared/needsYou";

const { fixture, dispose } = resultDeliveryFixtures();
afterEach(dispose);

for (const harness of SESSION_AGENTS) {
  test(`${harness}: core waits through work; TUI retains unsupported wake in Needs you`, async () => {
    const f = await fixture(undefined, "core", harness);
    const row = await f.record();
    f.world!.fake.status(f.terminal!, "working");
    await f.world!.synchronize();
    f.f.time(5000);
    await f.delivery.wake();
    expect(f.prompts).toEqual([]);
    expect((await f.entry(row.id)).state).toBe("pending");
    f.world!.fake.status(f.terminal!, "idle");
    await f.world!.synchronize();
    f.f.time(70000);
    await f.delivery.wake();
    expect(f.prompts).toEqual([resultWakeLine(1)]);
    const tui = await fixture(undefined, "tui", harness);
    // The adapter limit is independent of transcript format or harness brand.
    const report = await tui.record();
    tui.f.time(5000);
    await tui.delivery.wake();
    expect(tui.prompts).toEqual([]);
    expect((await tui.entry(report.id)).state).toBe("refused");
    const published = worldResults(tui.f.storage.ledger.get().results);
    expect(published[0]!.wake.reason).toContain("typed draft");
    expect(
      needsYou([], [], askSessionFingerprint, undefined, published).count,
    ).toBe(1);
  });
}
