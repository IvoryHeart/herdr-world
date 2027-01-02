import { afterEach, expect, test } from "bun:test";
import { resultDeliveryFixtures } from "./testing/result-delivery-fixture";

const { fixture, dispose } = resultDeliveryFixtures();
afterEach(dispose);

for (const phase of [
  "pending",
  "claimed",
  "dispatching",
  "delivered",
] as const) {
  test(`restart after ${phase} retains unread results without replay`, async () => {
    const f = await fixture();
    const a = await f.record();
    f.f.time(5000);
    if (phase === "delivered") await f.delivery.wake();
    else if (phase !== "pending") {
      const entry = await f.entry(a.id);
      const claim = await f.f.storage.effects.transition({
        action: "claim",
        id: entry.id,
        incarnation: f.f.storage.incarnation,
      });
      if (phase === "dispatching")
        await f.f.storage.effects.transition({
          action: "begin",
          id: entry.id,
          fence: claim!.attempt_fence!,
          targets: [
            {
              capture: entry.target!,
              fence: {
                connection_id: f.receiver.connection_id!,
                generation: f.receiver.connection_generation!,
                service_incarnation: f.f.storage.incarnation,
              },
            },
          ],
        });
    }
    await f.stop();
    const restored = await fixture(f.folder);
    restored.f.time(5000);
    await restored.delivery.wake();
    expect(restored.prompts).toEqual([]);
    expect(
      restored.f.storage.ledger.get().results.map((row) => row.id),
    ).toEqual([a.id]);
    expect((await restored.entry(a.id)).state).toBe(
      phase === "dispatching"
        ? "uncertain"
        : phase === "delivered"
          ? "delivered"
          : "refused",
    );
    const read = await restored.delivery.list(restored.receiver, "", true);
    expect(read.map((row) => row.id)).toEqual([a.id]);
  });
}

test("retention protects unread results and their batch anchor past the 1000 limit", async () => {
  const f = await fixture();
  const first = await f.record();
  await f.f.storage.ledger.update((doc) => {
    for (let i = 0; i < 1001; i++)
      doc.results.push({ ...first, id: `r-protected-${i}` });
  });
  expect(f.f.storage.ledger.get().results).toHaveLength(1002);
  await f.delivery.list(f.receiver, "", true, [first.id]);
  expect(
    f.f.storage.ledger.get().results.some((row) => row.id === first.id),
  ).toBe(true);
  expect((await f.entry(first.id)).state).toBe("pending");
});
