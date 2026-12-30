import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEVICE_IDLE_MS } from "../http/sign-in";
import { createServiceHttpHandlers } from "./http-handlers";
import { testServerConfig } from "./testing/services";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

test("World signs idle devices out on its own schedule, until it stops", async () => {
  const root = await mkdtemp(join(tmpdir(), "http-handlers-test-"));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  let time = 1_900_000_000_000;
  const timers: { run: () => void; ms: number; cancelled: boolean }[] = [];
  const handlers = createServiceHttpHandlers(
    testServerConfig(root, { generatedAuthToken: "e".repeat(64) }),
    "f".repeat(64),
    () => {},
    {
      clock: { now: () => time, monotonic: () => time },
      scheduler: {
        schedule(run, ms) {
          const timer = { run, ms, cancelled: false };
          timers.push(timer);
          return { cancel: () => void (timer.cancelled = true) };
        },
      },
      paths: { signIn: join(root, "sign-in.json") },
      log: () => {},
    },
  );
  const ended: string[] = [];
  handlers.signIns.onSignedOut((binding) => ended.push(binding));
  handlers.signIns.admit("token-a", "computer", null, time + 30 * 86_400_000);
  expect(timers).toHaveLength(1);
  expect(timers[0]!.ms).toBe(60_000);
  // Nothing asks about the device; the sweep alone signs it out.
  time += DEVICE_IDLE_MS + 1;
  timers[0]!.run();
  expect(ended).toHaveLength(1);
  expect(handlers.signIns.history()[0]).toMatchObject({
    event: "signed-out",
    reason: "idle",
  });
  // It runs again, and not after the service stops.
  expect(timers).toHaveLength(2);
  handlers.network.stop();
  expect(timers[1]!.cancelled).toBe(true);
});
