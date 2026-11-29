/** Requests follow the bundled Herdr protocol-22 API schema (herdr api schema --json). */
import { expect, test } from "bun:test";
import { createHerdrControlPorts } from "./herdr-runtime";

function fixture(failure?: string) {
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  const ports = createHerdrControlPorts({
    call: async (method, params = {}, _timeout, beforeSend) => {
      beforeSend?.();
      calls.push({ method, params });
      if (
        failure &&
        (method === "agent.prompt" ||
          method === "agent.start" ||
          method === "agent.wait" ||
          method === "pane.wait_for_output")
      )
        throw new Error(failure);
      if (method === "tab.create")
        return { root_pane: { pane_id: "w1:p3", terminal_id: "term3" } };
      return {
        agent: {
          pane_id: method === "agent.start" ? "w1:p3" : "w1:p2",
          agent_status: "done",
        },
      };
    },
  });
  return { calls, operations: ports.operations };
}

test("TUI send uses one native agent prompt and never types raw keys or retries", async () => {
  for (const failure of [
    undefined,
    "timeout: agent.prompt",
    "agent_blocked: permission",
    "agent_prompt_stalled: no work",
  ]) {
    const f = fixture(failure);
    const outcome = await f.operations.sendAgent!({
      target: "w1:p2",
      text: "[World agent lead] hello",
    });
    expect(outcome.status).toBe(
      failure === undefined
        ? "sent"
        : failure.startsWith("agent_blocked")
          ? "refused"
          : "uncertain",
    );
    if (failure?.startsWith("agent_blocked"))
      expect(outcome.message).toContain("read the target and ask the owner");
    expect(f.calls).toEqual([
      {
        method: "agent.prompt",
        params: { target: "w1:p2", text: "[World agent lead] hello" },
      },
    ]);
  }
});

test("TUI start is unfocused, carries the task in interactive argv and waits natively for the shell", async () => {
  const f = fixture();
  const task = "-task with 'quotes'\nand lines";
  expect(
    await f.operations.startAgent!({
      workspace_id: "w1",
      harness: "codex",
      task,
      name: "helper",
      cwd: "/tmp/example",
    }),
  ).toEqual({ status: "started", pane_id: "w1:p3", terminal_id: "term3" });
  expect(f.calls).toEqual([
    {
      method: "tab.create",
      params: {
        workspace_id: "w1",
        label: "helper",
        focus: false,
        cwd: "/tmp/example",
      },
    },
    {
      method: "pane.wait_for_output",
      params: {
        pane_id: "w1:p3",
        source: "visible",
        strip_ansi: true,
        match: { type: "regex", value: "(?m)[#$%>❯] ?$" },
        timeout_ms: 15000,
      },
    },
    {
      method: "agent.start",
      params: {
        pane_id: "w1:p3",
        kind: "codex",
        name: "helper",
        args: [` ${task}`],
        timeout_ms: 45000,
      },
    },
  ]);
  const lost = fixture("timeout: agent.start");
  expect(
    await lost.operations.startAgent!({
      workspace_id: "w1",
      harness: "claude",
      task: "task",
    }),
  ).toMatchObject({ status: "uncertain", pane_id: "w1:p3" });
  expect(lost.calls.filter((row) => row.method === "tab.create")).toHaveLength(
    1,
  );
});

test("TUI waits use native state/output wait routes, with timeout normalized", async () => {
  const f = fixture();
  await f.operations.waitAgent!({
    target: "w1:p2",
    until: "idle",
    timeout_ms: 12,
  });
  await f.operations.waitAgent!({
    target: "w1:p2",
    until: "done",
    timeout_ms: 12,
  });
  await f.operations.waitAgent!({
    target: "w1:p2",
    until: "output",
    output: "ready",
    timeout_ms: 12,
  });
  expect(f.calls).toEqual([
    {
      method: "agent.wait",
      params: {
        target: "w1:p2",
        until: ["idle", "done", "blocked"],
        timeout_ms: 12,
      },
    },
    {
      method: "agent.wait",
      params: { target: "w1:p2", until: ["done"], timeout_ms: 12 },
    },
    {
      method: "pane.wait_for_output",
      params: {
        pane_id: "w1:p2",
        source: "visible",
        strip_ansi: true,
        match: { type: "substring", value: "ready" },
        timeout_ms: 12,
      },
    },
  ]);
  expect(
    await fixture("timeout: agent.wait").operations.waitAgent!({
      target: "w1:p2",
      until: "idle",
      timeout_ms: 12,
    }),
  ).toMatchObject({ timed_out: true });
});

test("TUI guards run before every possible mutation, and unsupported launch tasks create nothing", async () => {
  const f = fixture();
  await expect(
    f.operations.sendAgent!(
      { target: "w1:p2", text: "hi" },
      {
        beforeSend: () => {
          throw new Error("retired");
        },
      },
    ),
  ).resolves.toMatchObject({ status: "uncertain" });
  expect(f.calls).toEqual([]);
  expect(
    await f.operations.startAgent!({
      workspace_id: "w1",
      harness: "unknown",
      task: "hi",
    }),
  ).toMatchObject({ status: "refused" });
  expect(f.calls).toEqual([]);
});

test("TUI waits never invent the requested state from an invalid native reply", async () => {
  const ports = createHerdrControlPorts({ call: async () => ({}) });
  await expect(
    ports.operations.waitAgent!({
      target: "w1:p2",
      until: "done",
      timeout_ms: 10,
    }),
  ).rejects.toThrow("did not report");
});
