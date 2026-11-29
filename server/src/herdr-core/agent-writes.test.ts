import { ManualClock } from "../../../scripts/testing/manual-clock";
import { afterEach, expect, test } from "bun:test";
import { coreWorld } from "./testing/core-world";
import { createCoreRoom } from "./operations";
import { coreAgentWrites } from "./agent-writes";
import { createCoreHostRuntime } from "./host-runtime";
import { defaultGuiSettings } from "../config/gui-settings";

const cleanup: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});
async function fixture() {
  const world = await coreWorld();
  cleanup.push(world.dispose);
  await world.connect();
  const address = world.fake.create({
    argv: ["/opt/example/bin/codex"],
    reported: true,
    status: { state: "idle", app: "codex" },
    foreground: {
      pid: 54000,
      name: "codex",
      argv: ["codex"],
      cwd: "/tmp/example",
    },
  });
  await world.synchronize();
  const lease = world.lease();
  const host = createCoreHostRuntime({
    lease,
    host: null,
    readSettings: async () => defaultGuiSettings(),
  });
  cleanup.push(async () => host.retire());
  const clock = new ManualClock();
  const writes = coreAgentWrites(
    lease,
    {
      topology: world.topology,
      resolveExecutable: async (kind) => `/opt/example/bin/${kind}`,
    },
    clock,
  );
  const row = (await host.operations.listAgents()).agents![0]!;
  const recipient = String(row.core_recipient);
  return { world, lease, host, writes, address, recipient, clock };
}

test("core agent sends use one fenced native send, never routing or forced input", async () => {
  const f = await fixture();
  expect(
    await f.writes.sendAgent({
      target: f.address,
      text: "[World agent lead] hello",
      recipient: f.recipient,
    }),
  ).toMatchObject({ status: "sent" });
  expect(f.world.fake.deliveredInput).toHaveLength(1);
  expect(
    f.world.fake.calls.filter((row) => row.method === "terminal.send"),
  ).toEqual([
    {
      method: "terminal.send",
      params: {
        terminal: f.address,
        text: "[World agent lead] hello",
        force: false,
      },
    },
  ]);
});

test("core blocks permission prompts and changed recipients without input", async () => {
  const f = await fixture();
  f.world.fake.status(f.address, "blocked");
  await f.world.synchronize();
  // Refresh the recipient: the first status report can change its program token.
  const row = (await f.host.operations.listAgents()).agents![0]!;
  expect(
    await f.writes.sendAgent({
      target: f.address,
      text: "hi",
      recipient: String(row.core_recipient),
    }),
  ).toMatchObject({
    status: "refused",
    message: expect.stringContaining("read the target and ask the owner"),
  });
  f.world.fake.replaceWithShell(f.address, { reusePid: true });
  await f.world.synchronize();
  expect(
    await f.writes.sendAgent({
      target: f.address,
      text: "hi",
      recipient: f.recipient,
    }),
  ).toMatchObject({ status: "refused" });
  expect(f.world.fake.deliveredInput).toEqual([]);
});

test("core lost-send reply is uncertain and never replayed", async () => {
  const f = await fixture();
  f.world.fake.dropNextWriteReply = true;
  expect(
    await f.writes.sendAgent(
      { target: f.address, text: "hi", recipient: f.recipient },
      { timeoutMs: 20 },
    ),
  ).toMatchObject({ status: "uncertain" });
  expect(f.world.fake.deliveredInput).toHaveLength(1);
  expect(
    f.world.fake.calls.filter((row) => row.method === "terminal.send"),
  ).toHaveLength(1);
});

test("core rechecks caller authority immediately before native submission", async () => {
  const f = await fixture();
  expect(
    await f.writes.sendAgent(
      { target: f.address, text: "hi", recipient: f.recipient },
      {
        beforeSend: () => {
          throw new Error("caller retired");
        },
      },
    ),
  ).toMatchObject({ status: "refused" });
  expect(
    f.world.fake.calls.filter((row) => row.method === "terminal.send"),
  ).toEqual([]);
});

test("core wait observes native status events with no repeated reads and releases on timeout or retirement", async () => {
  const f = await fixture();
  f.world.fake.status(f.address, "working");
  await f.world.synchronize();
  const before = f.world.fake.calls.length;
  const done = f.writes.waitAgent({
    target: f.address,
    until: "done",
    timeout_ms: 500,
  });
  f.world.fake.status(f.address, "done");
  expect(await done).toEqual({ status: "done" });
  expect(f.clock.pending).toBe(0);
  expect(f.world.fake.calls.slice(before)).toEqual([]);
  f.world.fake.status(f.address, "working");
  await f.world.synchronize();
  const timed = f.writes.waitAgent({
    target: f.address,
    until: "idle",
    timeout_ms: 10,
  });
  expect(f.clock.pending).toBe(1);
  f.clock.advance(10);
  expect(await timed).toMatchObject({ timed_out: true });
  expect(f.clock.pending).toBe(0);
  const pending = f.writes.waitAgent({
    target: f.address,
    until: "done",
    timeout_ms: 1000,
  });
  pending.catch(() => {});
  await f.world.service.disconnect("box");
  await expect(pending).rejects.toThrow();
  expect(f.clock.pending).toBe(0);
});

test("core output wait calls only typed native terminal.wait with timeout in seconds", async () => {
  const f = await fixture();
  f.world.fake.waitResult = { reason: "output", status: "working" };
  expect(
    await f.writes.waitAgent({
      target: f.address,
      until: "output",
      output: "ready",
      timeout_ms: 25,
    }),
  ).toEqual({ status: "output" });
  expect(
    f.world.fake.calls.filter((row) => row.method === "terminal.wait"),
  ).toEqual([
    {
      method: "terminal.wait",
      params: { terminal: f.address, output: "ready", timeout: 0.025 },
    },
  ]);
  f.world.fake.waitResult = { reason: "timeout", status: "working" };
  expect(
    await f.writes.waitAgent({
      target: f.address,
      until: "output",
      output: "ready",
      timeout_ms: 25,
    }),
  ).toMatchObject({ timed_out: true });
});

test("core start passes the task at launch, keeps it interactive and places it through World", async () => {
  const f = await fixture();
  const room = (
    await createCoreRoom(f.lease, f.world.topology, "Review", "/tmp/example")
  ).workspace_id;
  const result = await f.writes.startAgent({
    workspace_id: room,
    harness: "codex",
    task: "do this",
    name: "helper",
    cwd: "/tmp/example",
  });
  expect(result.status).toBe("sent");
  expect(typeof result.pane_id).toBe("string");
  f.world.fake.foreground(result.pane_id!, {
    pid: 55000,
    name: "codex",
    argv: ["codex"],
    cwd: "/tmp/example",
  });
  f.world.fake.status(result.pane_id!, "working");
  await f.world.synchronize();
  const calls = f.world.fake.calls.filter(
    (row) => row.method === "terminal.run",
  );
  expect(calls).toHaveLength(1);
  const params = calls[0]!.params as Record<string, unknown>;
  expect(params).toMatchObject({
    cwd: "/tmp/example",
    name: "helper",
    keep: true,
    no_parent: true,
    no_notify: true,
    outlive_parent: false,
  });
  expect(JSON.stringify(params.argv)).toContain("do this");
  expect(JSON.stringify(params.argv)).not.toContain("--print");
  for (const field of ["on", "via", "caller", "parent"])
    expect(params).not.toHaveProperty(field);
  expect(
    f.world.fake.calls.filter((row) => row.method === "terminal.send"),
  ).toEqual([]);
  expect(
    (await f.world.rows()).panes.find((row) => row.pane_id === result.pane_id),
  ).toMatchObject({ workspace_id: room });
  expect(
    await f.writes.startAgent({
      workspace_id: room,
      harness: "codex",
      task: "again",
      name: "helper",
    }),
  ).toMatchObject({ status: "refused" });
  // Explicit collision is not a reason for this verb to retry with a new name.
  expect(
    f.world.fake.calls.filter((row) => row.method === "terminal.run"),
  ).toHaveLength(2);
});
