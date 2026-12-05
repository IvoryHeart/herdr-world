import { expect, test } from "bun:test";
import { CoreObservationStore } from "./observations";
import { createCoreConnectionRuntime } from "./runtime";
import { memoryStreamPair } from "./stream";
import { until } from "./testing/events";
import { FakeCore } from "./testing/fake-core";

// A subscription that breaks while the runtime starts must fail the start, so
// the connection manager reconnects. A start that resolved would leave the
// connection reported ready on a dead event stream: its failure came before
// `ready`, so no later failure report would ever arrive.

const broken = new TextEncoder().encode("not a notification\n");

function runtimeOn(fake: FakeCore) {
  const failures: Error[] = [];
  const observations = new CoreObservationStore(() => {});
  const runtime = createCoreConnectionRuntime({
    identity: { id: "core", label: "core", source: "test" },
    context: { generation: 1, isCurrent: () => true, reportError: () => {} },
    transport: { open: async () => "memory", close: async () => {} },
    connect: async () => {
      const [server, world] = memoryStreamPair();
      fake.accept(server);
      return world;
    },
    observations,
    onFailure: (error) => failures.push(error),
    livenessIntervalMs: 60_000,
    publishDelayMs: 1,
  });
  return { runtime, failures, observations };
}

test("an event stream that breaks during the startup layout read fails the start", async () => {
  const fake = new FakeCore({ heartbeatMs: 60_000 });
  fake.revive();
  const w = runtimeOn(fake);
  await w.runtime.startTransport();
  const release = fake.holdDocReads();
  const started = w.runtime.startBackground();
  await until(() => fake.calls.some((call) => call.method === "doc.get"));
  fake.injectEventBytes(broken);
  await until(() => w.observations.get("core")?.state !== "live");
  release();
  await expect(started).rejects.toThrow();
  expect(w.runtime.core.actionable).toBe(false);
  await w.runtime.stop();
});

test("an event stream that breaks as the subscription is delivered fails the start", async () => {
  const fake = new FakeCore({ heartbeatMs: 60_000 });
  fake.revive();
  fake.onCall = (method) => {
    if (method === "events.subscribe")
      queueMicrotask(() => fake.injectEventBytes(broken));
  };
  const w = runtimeOn(fake);
  await w.runtime.startTransport();
  await expect(w.runtime.startBackground()).rejects.toThrow();
  expect(w.runtime.core.actionable).toBe(false);
  await w.runtime.stop();
});
