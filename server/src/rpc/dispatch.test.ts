import { describe, expect, test } from "bun:test";
import { handleAgentRpc } from "./agent";
import { handleBoardTownRpc } from "./board-town";
import { handleBridgeRpc } from "./bridge";
import { handleConnectionsRpc } from "./connections";
import type { BridgeRpcContext, ConnectionRpcContext } from "./context";
import { handleFilesRpc } from "./files";
import { handleGitRpc } from "./git";
import { handleLauncherRpc } from "./launcher";
import { handleWorldRpc } from "./world";

const handlers = [
  handleBridgeRpc,
  handleConnectionsRpc,
  handleWorldRpc,
  handleLauncherRpc,
  handleBoardTownRpc,
  handleAgentRpc,
  handleFilesRpc,
  handleGitRpc,
];

describe("RPC namespace admission", () => {
  test("history paging reaches the request-aware service after namespace dispatch", async () => {
    const params = {
      pane_id: "example-pane",
      workspace_id: "Example",
      tab_id: "example-tab",
      agent: "claude",
      before: "message-40",
      limit: 20,
    };
    const page = { epoch: "example-epoch", entries: [], has_more: true };
    const requests: unknown[] = [];
    const replies: unknown[] = [];
    await handleAgentRpc({
      method: "agent_history.get",
      id: "page-request",
      params,
      services: {},
      connection: {
        agentSessions: {
          readHistory: async () => {
            throw new Error("Paging must use the request-aware history reader");
          },
          readHistoryRequest: async (request: unknown) => {
            requests.push(request);
            return page;
          },
        },
      },
      sendReply: (reply: unknown) => {
        replies.push(reply);
        return true;
      },
      sendError: (_context: string, error: unknown) => {
        throw error;
      },
    } as unknown as ConnectionRpcContext);
    expect(requests).toEqual([params]);
    expect(replies).toEqual([{ id: "page-request", result: page }]);
  });

  test("quest reads are answered by the service, never passed through to Herdr", async () => {
    const quests = [{ pane_id: "example-pane", quest: null }];
    const asked: unknown[] = [];
    const replies: unknown[] = [];
    const rpc = {
      method: "agent_quest.list",
      id: "quest-request",
      params: { pane_ids: ["example-pane", 7] },
      services: {},
      connection: {
        agentSessions: {
          conversation: {
            quests: async (ids: unknown) => {
              asked.push(ids);
              return quests;
            },
          },
        },
      },
      sendReply: (reply: unknown) => {
        replies.push(reply);
        return true;
      },
      sendError: (_context: string, error: unknown) => {
        throw error;
      },
    } as unknown as ConnectionRpcContext;
    for (const handler of handlers.filter((entry) => entry !== handleAgentRpc))
      expect(handler(rpc as never)).toBe(false);
    await handleAgentRpc(rpc);
    expect(asked).toEqual([["example-pane"]]);
    expect(replies).toEqual([{ id: "quest-request", result: { quests } }]);
  });

  test("pass-through and pre-step methods decline synchronously without reading a runtime", () => {
    for (const method of [
      "workspace.list",
      "workspace.create",
      "tab.create",
      "terminal.input",
      "settings.get",
      "integration.list",
      "file.unknown",
      "agent.unknown",
      "git.unknown",
    ]) {
      const rpc = new Proxy(
        { method },
        {
          get(target, key) {
            if (key === "method") return target.method;
            throw new Error(`Unmatched handler accessed ${String(key)}`);
          },
        },
      ) as ConnectionRpcContext;
      for (const handle of handlers) expect(handle(rpc)).toBe(false);
    }
  });

  test("a file operation starts before a queued generation change", async () => {
    let current = true;
    let startedCurrent: boolean | undefined;
    const replies: unknown[] = [];
    const rpc = {
      method: "file.mkdir",
      id: "request",
      params: { path: "example" },
      connection: {
        files: {
          createWorkspaceDirectory: async () => {
            startedCurrent = current;
            return { ok: true };
          },
        },
      },
      sendReply: (reply: unknown) => {
        replies.push(reply);
        return true;
      },
      sendError: (_context: string, error: unknown) => {
        throw error;
      },
    } as unknown as ConnectionRpcContext;
    queueMicrotask(() => {
      current = false;
    });
    let pending: false | Promise<false | void> = false;
    for (const handle of handlers) {
      pending = handle(rpc);
      if (pending !== false) break;
    }
    expect(startedCurrent).toBe(true);
    expect(pending).not.toBe(false);
    await pending;
    expect(current).toBe(false);
    expect(replies).toEqual([{ id: "request", result: { ok: true } }]);
  });

  test("file.write reaches the connection's own file writer", async () => {
    const written: unknown[] = [];
    const replies: unknown[] = [];
    const rpc = {
      method: "file.write",
      id: "save",
      params: { workspace_id: "room", path: "a.md", text: "b", base: "x" },
      connection: {
        files: {
          writeWorkspaceFile: async (params: unknown) => {
            written.push(params);
            return { path: "a.md" };
          },
        },
      },
      sendReply: (reply: unknown) => {
        replies.push(reply);
        return true;
      },
      sendError: (_context: string, error: unknown) => {
        throw error;
      },
    } as unknown as ConnectionRpcContext;
    let pending: false | Promise<false | void> = false;
    for (const handle of handlers) {
      pending = handle(rpc);
      if (pending !== false) break;
    }
    await pending;
    expect(written).toEqual([
      { workspace_id: "room", path: "a.md", text: "b", base: "x" },
    ]);
    expect(replies).toEqual([{ id: "save", result: { path: "a.md" } }]);
  });

  test("bridge replies start synchronously and stop dispatch", async () => {
    let replied = false;
    const result = handleBridgeRpc({
      method: "bridge.ping",
      id: "request",
      services: {},
      sendReply: () => {
        replied = true;
        return true;
      },
    } as unknown as BridgeRpcContext);
    expect(replied).toBe(true);
    expect(result).not.toBe(false);
    expect(await result).toBeUndefined();
  });
  test("a ping asked to be late is answered on the scheduler, capped at 30 s", () => {
    const replies: unknown[] = [];
    const scheduled: Array<{ run: () => void; delayMs: number }> = [];
    const ping = (params: Record<string, unknown>) =>
      handleBridgeRpc({
        method: "bridge.ping",
        id: "late",
        params,
        services: {
          scheduler: {
            schedule: (run: () => void, delayMs: number) => {
              scheduled.push({ run, delayMs });
              return { cancel() {} };
            },
          },
        },
        sendReply: (reply: unknown) => replies.push(reply) > 0,
      } as unknown as BridgeRpcContext);
    ping({ test_delay_ms: 8000 });
    expect(replies).toEqual([]);
    expect(scheduled.map((item) => item.delayMs)).toEqual([8000]);
    scheduled[0]!.run();
    expect(replies).toEqual([{ id: "late", result: { ok: true } }]);
    ping({ test_delay_ms: 600_000 });
    expect(scheduled[1]!.delayMs).toBe(30_000);
    ping({ test_delay_ms: "8000" });
    expect(replies).toHaveLength(2);
  });
});
