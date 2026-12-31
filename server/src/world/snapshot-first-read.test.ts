/**
 * #1928: the first read after World starts, with no browser watching, is
 * the one that seats each Herdr TUI agent in World's agent records. While
 * the store still records them, its reply and `herdr-world ls` say plainly
 * that World is still reading the host's agents; the next reply names each
 * agent's ID and conversation.
 */
import { afterEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { herdrRuntimeFixture } from "../adapters/testing/runtime";
import type { ConnectionStatus } from "../connections/types";
import { createAgentsPort } from "../storage/agent-store";
import type { StorageRequest } from "../storage/world-protocol";
import { openWorldWriter } from "../storage/world-writer";
import { createAgentRecords } from "./agent-records";
import { WorldSnapshotService } from "./snapshot";
import { worldLs } from "./world-cli-ls";

type Runtime = ReturnType<typeof herdrRuntimeFixture>;

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

const status: ConnectionStatus = {
  id: "studio",
  label: "STUDIO",
  source: "startup-config",
  is_default: true,
  state: "ready",
  generation: 1,
};

/** One room, one tab and two agents, each with its runtime's session report. */
function host(): Runtime {
  const pane = (n: number, agent: string) => ({
    pane_id: `p${n}`,
    terminal_id: `t${n}`,
    workspace_id: "w1",
    tab_id: "tab1",
    cwd: "/work/synthetic",
    agent,
    agent_status: "idle",
    agent_session: { kind: "id", value: `s${n}`, source: `herdr:${agent}` },
  });
  return herdrRuntimeFixture({
    async call(method) {
      if (method === "workspace.list")
        return { workspaces: [{ workspace_id: "w1", label: "Synthetic" }] };
      if (method === "tab.list")
        return {
          tabs: [{ tab_id: "tab1", workspace_id: "w1", label: "Agents" }],
        };
      if (method === "pane.list")
        return { panes: [pane(1, "codex"), pane(2, "claude")] };
      if (method === "agent.list") return { agents: [] };
      throw new Error(`unexpected method: ${method}`);
    },
  });
}

test("the first read after a start says it is still reading the agents, then names them", async () => {
  const root = mkdtempSync(join(tmpdir(), "first-read-"));
  roots.push(root);
  const writer = openWorldWriter(
    join(root, "world.sqlite"),
    join(root, "ledger.json"),
    1_000,
    "synthetic",
  );
  // The store's writer is slower than the read: each write waits on this
  // gate, which the test opens after the first reply.
  let open = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let now = 1_000;
  const port = createAgentsPort(
    writer.read().agents ?? [],
    async <T>(request: StorageRequest) => {
      await gate;
      const [result] = writer.batch([{ ticket: 0, request }], (now += 1));
      if (result!.error) throw new Error(result!.error);
      return result!.result as T;
    },
  );
  const failures: string[] = [];
  // A commit that changed a record publishes a revision.
  let committed = () => {};
  const commit = new Promise<void>((resolve) => (committed = resolve));
  const records = createAgentRecords({
    port: () => port,
    adapter: () => "herdr",
    isCurrent: () => true,
    publish: () => committed(),
    log: (message) => failures.push(message),
  });
  const runtime = host();
  const service = new WorldSnapshotService<Runtime>(
    {
      list: () => [status],
      readyRuntimeLease: (connectionId) => ({
        connectionId,
        generation: 1,
        runtime,
        isCurrent: () => true,
      }),
    },
    () => 1_000,
    undefined,
    undefined,
    undefined,
    undefined,
    (id, generation, panes, readAt, tabs) =>
      records.observeComplete(id, generation, panes, tabs, readAt),
  );
  service.publishWith({
    values: () => ({}),
    attribute: (connections) => records.publish(connections),
  });
  const listed = (reply: Awaited<ReturnType<typeof service.snapshot>>) => {
    const agents = (reply.agents ?? []) as {
      agent_id: string;
      conversation: { item: string | null };
    }[];
    const connection = reply.connections[0]!;
    return {
      reading: connection.agents_reading === true,
      panes: connection.snapshot!.panes.map((pane) => [
        pane.pane_id,
        typeof pane.agent_id,
        agents.find((agent) => agent.agent_id === pane.agent_id)?.conversation
          .item,
      ]),
      cli: (
        worldLs(reply) as unknown as {
          connections: { agents_reading?: true }[];
        }
      ).connections[0]!.agents_reading,
    };
  };
  try {
    // Nobody read this host before: this reply is the first, and World has
    // not finished recording its agents.
    expect(listed(await service.snapshot())).toEqual({
      reading: true,
      panes: [
        ["p1", "undefined", undefined],
        ["p2", "undefined", undefined],
      ],
      cli: true,
    });
    open();
    await commit;
    // The next reply names each agent and no longer says it is reading.
    expect(listed(await service.snapshot())).toEqual({
      reading: false,
      panes: [
        ["p1", "string", "codex/s1"],
        ["p2", "string", "claude/s2"],
      ],
      cli: undefined,
    });
    expect(failures).toEqual([]);
  } finally {
    open();
    port.close();
    writer.close();
  }
});
