import { expect, test } from "bun:test";
import { coreHarnessRunner } from "../agent/harness-access";
import { coreHostShell } from "../host-access/host";
import { coreUsageHost } from "../usage/host-fs";
import { CoreClient } from "./client";
import { coreExecQueue } from "./host-exec";
import { memoryStreamPair } from "./stream";
import { FakeCore } from "./testing/fake-core";

// Hold the first wave of commands until the test releases it. A file.read
// on the same framed connection can still finish while exec is saturated.
async function busyHost() {
  const release = Promise.withResolvers<void>();
  const started: string[] = [];
  let now = 0;
  const fake = new FakeCore({
    hostFiles: async (method, params) => {
      if (method === "file.read") return { text: "available" };
      const name = (params.argv as string[])[1]!;
      started.push(name);
      await release.promise;
      return { code: 0, stdout: Buffer.from(name).toString("base64") };
    },
  });
  fake.revive();
  const [server, world] = memoryStreamPair();
  fake.accept(server);
  const client = await CoreClient.open(world, {
    clock: { now: () => now, monotonic: () => now },
  });
  const shell = coreHostShell(client);
  const read = () => shell.readText!("/example/AGENTS.md", 1000);
  return {
    client,
    shell,
    started,
    read,
    release: release.resolve,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

test("Library, session, harness and usage commands share one core's exec slots", async () => {
  const host = await busyHost();
  const usage = coreUsageHost(host.client);
  const harness = coreHarnessRunner(host.client, false);
  // Distinct names per reader: the same variable read twice is shared
  // (host-access/remembered.ts), so only different reads reach the host.
  const waves = Array.from({ length: 5 }, (_, wave) =>
    ["ONE", "TWO", "THREE", "FOUR"].map((name) => `${name}_${wave}`),
  );
  const names = waves[0]!;
  const commands = [
    ...waves.map((wave) => host.shell.variables(wave, 3000)),
    harness.exec(["printenv", "FIVE"], 3000),
    usage.exec(["printenv", "SIX"], 3000),
  ];
  try {
    expect(await host.read()).toBe("available");
    expect(host.started).toEqual(names);
    host.release();
    const results = await Promise.all(commands);
    expect(results[0]).toEqual(
      Object.fromEntries(names.map((name) => [name, name])),
    );
    expect(host.started).toEqual([...waves.flat(), "FIVE", "SIX"]);
  } finally {
    host.release();
    host.client.close();
    await Promise.allSettled(commands);
  }
});

test("an exec whose budget elapsed in the queue never reaches the host", async () => {
  const host = await busyHost();
  const running = host.shell.variables(["ONE", "TWO", "THREE", "FOUR"], 3000);
  const queued = host.shell.exec(["stat", "/example"], 1000);
  await host.read();
  host.advance(1001);
  host.release();
  try {
    await expect(queued).rejects.toThrow("timed out");
    await running;
    expect(host.started).toHaveLength(4);
    await host.shell.exec(["stat", "/other"], 1000);
    expect(host.started.at(-1)).toBe("/other");
  } finally {
    host.client.close();
  }
});

test("closing a core connection drops waiting commands with its in-flight requests", async () => {
  const host = await busyHost();
  const results = Promise.allSettled(
    Array.from({ length: 8 }, () =>
      host.shell.exec(["stat", "/example"], 1000),
    ),
  );
  await host.read();
  host.client.close();
  host.release();
  expect((await results).every((result) => result.status === "rejected")).toBe(
    true,
  );
  expect(host.started).toHaveLength(4);
});

test("queue expiry takes a request out of line and a refusal releases its slot", async () => {
  const held = Promise.withResolvers<void>();
  const timers = new Set<() => void>();
  const sent: unknown[][] = [];
  let now = 0;
  const exec = coreExecQueue(
    {
      clock: { now: () => now, monotonic: () => now },
      scheduler: {
        schedule(run) {
          timers.add(run);
          return { cancel: () => timers.delete(run) };
        },
      },
    },
    async (params, ms) => {
      sent.push([params.timeout, ms]);
      if (params.hold) await held.promise;
    },
  );
  const first = Promise.allSettled(
    Array.from({ length: 4 }, () => exec({ hold: true, timeout: 5 }, 10000)),
  );
  const short = exec({ timeout: 1 }, 6000);
  const longer = exec({ timeout: 3 }, 8000);
  now = 1000;
  const expire = timers.values().next().value!;
  timers.delete(expire);
  expire();
  await expect(short).rejects.toThrow("timeout: machine.exec");
  held.reject(new Error("refused"));
  await first;
  await longer;
  expect(timers.size).toBe(0);
  expect(sent).toHaveLength(5);
  expect(sent.at(-1)).toEqual([2, 7000]);
});
