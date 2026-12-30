import { expect, test } from "bun:test";
import type { ReadyRuntimeLease } from "../connections/manager";
import type { CoreConnectionRuntime } from "../herdr-core/runtime";
import { createCoreUsageRuntime } from "./core";
import { usageDigest } from "./host";
import type { UsageHost } from "./host-fs";
import type { PublishedConversation } from "../agent/published-conversation";
import { bindFolders } from "../world/harness-folders";

test("core numeric adapter binds World's folder-found conversation on its exact host and retires with the lease", async () => {
  const abort = new AbortController();
  let current = true;
  const pane = {
    pane_id: "1",
    terminal_id: "1",
    tab_id: "desk",
    workspace_id: "room",
  };
  const lease = {
    connectionId: "core-a",
    generation: 2,
    isCurrent: () => current,
    runtime: {
      signal: abort.signal,
      operations: {
        listAgents: async () => ({
          agents: [{ pane_id: "1", terminal_id: "1", agent: "claude" }],
        }),
        listTerminals: async () => ({ panes: [pane] }),
      },
      // The remote host's files: only through this lease's own core.
      hostFiles: async (method: string, params: { argv?: string[] }) => {
        execs.push([method, ...(params.argv ?? [])]);
        return {
          code: 0,
          stdout: Buffer.from("Linux\n").toString("base64"),
          stderr: "",
        };
      },
    },
  } as unknown as ReadyRuntimeLease<CoreConnectionRuntime>;
  const execs: string[][] = [];
  const hosts: (UsageHost | undefined)[] = [];
  const runtime = createCoreUsageRuntime(
    lease,
    {
      at: () => ({
        harness: "claude",
        state: "known",
        item: "claude/synthetic",
        source: "folder",
      }),
      watch: () => () => {},
    },
    true,
    async (_options, host) => {
      hosts.push(host);
      return { rows: [], sources: [], truncated: false };
    },
  );
  try {
    const agents = (await runtime.operations.listAgents()).agents;
    expect(agents[0]).toMatchObject({
      ...pane,
      agent_session: { kind: "id", value: "synthetic" },
    });
    const result = await runtime.usage(agents, Date.now(), () => current);
    expect(result.bindings[0]?.session_key).toBe(
      usageDigest("claude\0synthetic"),
    );
    expect(hosts).toHaveLength(1);
    const result2 = await hosts[0]!.exec(["uname", "-s"], 1000);
    expect(result2.stdout.toString()).toBe("Linux\n");
    expect(execs).toEqual([["machine.exec", "uname", "-s"]]);
    current = false;
    abort.abort();
    await expect(runtime.operations.listAgents()).rejects.toThrow("retired");
    await expect(
      runtime.usage(agents, Date.now(), () => current),
    ).rejects.toThrow();
  } finally {
    await runtime.usage.close();
  }
});

test("core usage follows the published Codex thread, never stale launch or title evidence", async () => {
  const original = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
  const switched = "9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f";
  const pane = {
    pane_id: "t1",
    terminal_id: "t1",
    tab_id: "desk",
    workspace_id: "room",
    terminal_title: `Codex [${original}]`,
  };
  const lease = {
    connectionId: "core-a",
    generation: 3,
    isCurrent: () => true,
    runtime: {
      signal: new AbortController().signal,
      operations: {
        listAgents: async () => ({ agents: [{ ...pane, agent: "codex" }] }),
        listTerminals: async () => ({ panes: [pane] }),
      },
      core: { terminal: () => ({ argv: ["codex", "resume", original] }) },
    },
  } as unknown as ReadyRuntimeLease<CoreConnectionRuntime>;
  let published: PublishedConversation | null = {
    harness: "codex",
    state: "known",
    item: `codex/${original}`,
  };
  const runtime = createCoreUsageRuntime(
    lease,
    {
      at: (seat) => {
        expect(seat).toMatchObject({
          connectionId: "core-a",
          generation: 3,
          terminalId: "t1",
        });
        return published;
      },
      watch: () => () => {},
    },
    false,
    async () => ({ rows: [], sources: [], truncated: false }),
  );
  const read = async () => {
    const agents = (await runtime.operations.listAgents()).agents;
    return { agents, usage: await runtime.usage(agents, 1_000) };
  };
  try {
    expect((await read()).usage.bindings[0]?.session_key).toBe(
      usageDigest(`codex\0${original}`),
    );
    published = {
      harness: "codex",
      state: "known",
      item: `codex/${switched}`,
      source: "process",
    };
    const moved = await read();
    expect(moved.agents[0]?.agent_session).toMatchObject({
      kind: "id",
      value: switched,
    });
    expect(moved.usage.bindings[0]?.session_key).toBe(
      usageDigest(`codex\0${switched}`),
    );
    for (const unavailable of [
      null,
      { harness: "codex", state: "conflict", item: null } as const,
    ]) {
      published = unavailable;
      const unknown = await read();
      expect(unknown.agents[0]?.agent_session).toBeUndefined();
      expect(unknown.usage.bindings).toEqual([]);
    }
  } finally {
    await runtime.usage.close();
  }
});

test("a core's usage keeps one folder key before and after its folders are first read (#1919)", async () => {
  const runtimeObject = {
    signal: new AbortController().signal,
    operations: {
      listAgents: async () => ({ agents: [] }),
      listTerminals: async () => ({ panes: [] }),
    },
  };
  const lease = {
    connectionId: "core-a",
    generation: 2,
    isCurrent: () => true,
    runtime: runtimeObject,
  } as unknown as ReadyRuntimeLease<CoreConnectionRuntime>;
  const hostIds: (string | undefined)[] = [];
  const runtime = createCoreUsageRuntime(
    lease,
    { at: () => null, watch: () => () => {} },
    false,
    async (options) => {
      hostIds.push(options.hostId);
      return { rows: [], sources: [], truncated: false };
    },
  );
  try {
    await runtime.usage([], 1_000);
    bindFolders(
      runtimeObject,
      "core-a",
      2,
      () => 1_000,
      () => true,
    );
    await runtime.usage([], 2_000);
    // Folder keys hash the host ID, so the same ID keeps one key per login.
    expect(hostIds).toEqual(["core-a", "core-a"]);
  } finally {
    await runtime.usage.close();
  }
});
