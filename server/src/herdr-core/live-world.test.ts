import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FakeCore } from "./testing/fake-core";
import { connectedLive } from "./testing/live-world";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function connected() {
  const root = mkdtempSync(join(tmpdir(), "hcw-live-test-"));
  const fake = new FakeCore({ heartbeatMs: 60_000 });
  const state = join(root, "state");
  const socket = await fake.listen(state, join(root, "run"));
  cleanups.push(async () => {
    fake.kill(socket);
    rmSync(root, { recursive: true, force: true });
  });
  const address = fake.create({ argv: ["claude", "--version"] });
  const w = await connectedLive(state);
  cleanups.unshift(async () => {
    await w.stop();
    rmSync(w.root, { recursive: true, force: true });
  });
  return { fake, address, w };
}

test("live record matchers cannot corrupt the mirror's next delta", async () => {
  const { fake, address, w } = await connected();
  const lease = w.lease();
  // Bun's subset matcher replaces a matching nested array item in its input.
  // That must never insert an uncloneable matcher into the live mirror.
  expect(w.record(address)).toMatchObject({
    argv: ["claude", expect.stringContaining("version")],
  });
  const changed = Promise.withResolvers<void>();
  const stop = lease.runtime.watch(() => changed.resolve());
  try {
    fake.status(address, "working");
    await changed.promise;
    expect(lease.runtime.core.mirror.actionable).toBe(true);
    expect(w.lease().generation).toBe(lease.generation);
    expect(w.record(address)?.status).toEqual({ state: "working" });
    expect(w.record(address)?.argv).toEqual(["claude", "--version"]);
    expect(w.record("t999")).toBeUndefined();
  } finally {
    stop();
  }
});

test("an unavailable live lease reports its state, generation and cause", async () => {
  const { fake, w } = await connected();
  const changed = Promise.withResolvers<void>();
  const stop = w.lease().runtime.watch(() => changed.resolve());
  try {
    fake.suppressEvents(1);
    fake.heartbeatNow();
    await changed.promise;
    expect(w.lease).toThrow('"state":"reconnecting"');
    expect(w.lease).toThrow('"generation":2');
    expect(w.lease).toThrow(
      "herdr-core observation lost ordering (heartbeat-jump); reacquiring",
    );
  } finally {
    stop();
  }
});
