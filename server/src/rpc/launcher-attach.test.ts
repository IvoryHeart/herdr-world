import { describe, expect, test } from "bun:test";
import { herdrRuntimeFixture } from "../adapters/testing/runtime";
import {
  type AgentProfile,
  STARTER_PROFILES,
} from "../../../shared/agentProfile";
import { handleLauncherRpc } from "./launcher";
import type { ConnectionRpcContext } from "./context";

/**
 * A Herdr TUI start (launcher.start) on a host whose harness files cannot
 * be read: `scripts` records every command line World ran on the host.
 */
async function start(
  params: Record<string, unknown>,
  profile?: AgentProfile,
  where: {
    host?: string | null;
    workspace?: Record<string, unknown>;
    panes?: Record<string, unknown>[];
  } = {},
) {
  const scripts: string[] = [];
  const started: Record<string, unknown>[] = [];
  const tabs: Record<string, unknown>[] = [];
  let result: Record<string, unknown> | undefined;
  const errors: unknown[] = [];
  const call = async (method: string, rpcParams: Record<string, unknown>) => {
    if (method === "agent.list") return { agents: [] };
    if (method === "workspace.get" && where.workspace)
      return { workspace: where.workspace };
    if (method === "pane.list" && where.panes) return { panes: where.panes };
    if (method === "tab.create") {
      tabs.push(rpcParams);
      return {
        tab: { tab_id: "w1:t1" },
        root_pane: { pane_id: "w1:p1", terminal_id: "new-terminal" },
      };
    }
    if (method === "agent.start") {
      started.push(rpcParams);
      return {};
    }
    if (method === "agent.prompt") return {};
    if (method === "pane.get")
      return { pane: { pane_id: "w1:p1", terminal_id: "new-terminal" } };
    if (method === "agent.get")
      return {
        agent: {
          pane_id: "w1:p1",
          terminal_id: "new-terminal",
          agent: String(started.at(-1)?.kind ?? "pi"),
          name: String(started.at(-1)?.name ?? ""),
          interactive_ready: true,
        },
      };
    if (method === "pane.process_info")
      return {
        process_info: { shell_pid: 10, foreground_process_group_id: 11 },
      };
    throw new Error(`unexpected ${method}`);
  };
  // Every command on this host fails: its harness files cannot be read.
  const failing = async (argv: string[]) => {
    scripts.push(argv.at(-1) ?? "");
    return { code: 1, stdout: "", stderr: "" };
  };
  await handleLauncherRpc({
    id: "launch",
    method: "launcher.start",
    params: { workspace_id: "w1", ...params },
    route: {
      scope: "connection",
      connectionId: "alpha",
      generation: 3,
      isCurrent: () => true,
    },
    requestIsCurrent: () => true,
    connection: {
      ...herdrRuntimeFixture({ call }),
      sshHost: () => (where.host === undefined ? "box.example" : where.host),
      remotePlatform: "linux",
      runProcessWithCodeTimeout: failing,
      runProcessWithInputTimeout: failing,
    },
    sendReply: (reply: Record<string, unknown>) => {
      result = reply.result as Record<string, unknown>;
      return true;
    },
    sendError: (_context: string, error: unknown) => errors.push(error),
    services: {
      board: () => ({}),
      profiles: () => ({ profile: () => profile ?? null }),
      terminalSettings: () => ({ assign: async () => ({ revision: 1 }) }),
      publishProfilesChanged: () => {},
      publishBoardChanged: () => {},
      publishWorldInvalidation: () => {},
      logger: { warn: () => {} },
    },
  } as unknown as ConnectionRpcContext);
  expect(errors).toEqual([]);
  return { result, scripts, started, tabs };
}

describe("a start never waits on a host's harness files", () => {
  test("the factory Codex Reviewer starts without a skill inventory", async () => {
    const reviewer = STARTER_PROFILES.find(
      (profile) => profile.id === "reviewer",
    )!;
    const { result, scripts, started } = await start(
      { profile_id: reviewer.id },
      reviewer,
    );
    expect(result).toMatchObject({ status: "started" });
    expect(result).not.toHaveProperty("note");
    expect(scripts).toEqual([]);
    expect(started).toMatchObject([{ kind: "codex" }]);
  });

  test("a profile's skills are skipped, with a note, when they cannot be read", async () => {
    const profile: AgentProfile = {
      ...STARTER_PROFILES[0]!,
      id: "scout",
      name: "Scout",
      harness: "pi",
      skills: ["gamma"],
      mcp_servers: [],
      color: null,
      send_brief: false,
      role: "",
      brief: "",
    };
    const { result, scripts, started } = await start(
      { profile_id: "scout" },
      profile,
    );
    // It started (its prompt's delivery is another test's).
    expect(result?.status).not.toBe("failed");
    expect(result).toMatchObject({
      terminal_id: "new-terminal",
      note: "Scout started on box.example without its skills (gamma): World could not read this host's harness files.",
    });
    expect(started).toHaveLength(1);
    // Started plainly: no skill options.
    expect(JSON.stringify(started[0]!.args ?? [])).not.toContain("--skill");
    expect(scripts.length).toBeGreaterThan(0);
  });

  test("the ordinary New agent start never reads them", async () => {
    const { result, scripts, started } = await start({
      kind: "pi",
      label: "Pi",
    });
    expect(result).toMatchObject({ status: "started" });
    expect(result).not.toHaveProperty("note");
    expect(started).toHaveLength(1);
    expect(scripts).toEqual([]);
  });
});

describe("a hired agent starts in its room's project folder", () => {
  const builder: AgentProfile = {
    ...STARTER_PROFILES[0]!,
    id: "builder",
    name: "Builder",
    harness: "pi",
    skills: [],
    mcp_servers: [],
    color: null,
    send_brief: false,
    role: "",
    brief: "",
  };

  test.each([
    ["on this computer", null],
    ["on a remote host", "box.example"],
  ])("%s, the new tab opens in the room's checkout", async (_, host) => {
    const { result, tabs } = await start({ profile_id: "builder" }, builder, {
      host,
      workspace: {
        workspace_id: "w1",
        cwd: "/srv/example/orbit/sub",
        worktree: { checkout_path: "/srv/example/orbit" },
      },
    });
    expect(result?.status).not.toBe("failed");
    expect(tabs).toEqual([
      expect.objectContaining({
        workspace_id: "w1",
        cwd: "/srv/example/orbit",
      }),
    ]);
  });

  test("without a reported folder, the focused pane's folder", async () => {
    const { tabs } = await start({ profile_id: "builder" }, builder, {
      panes: [
        { workspace_id: "w1", focused: false, cwd: "/srv/example/other" },
        { workspace_id: "w1", focused: true, cwd: "/srv/example/orbit" },
        { workspace_id: "w2", focused: true, cwd: "/srv/example/elsewhere" },
      ],
    });
    expect(tabs[0]).toMatchObject({ cwd: "/srv/example/orbit" });
  });

  test("a room whose folder nobody knows leaves the choice to Herdr", async () => {
    const { tabs } = await start({ profile_id: "builder" }, builder);
    expect(tabs).toHaveLength(1);
    expect(tabs[0]).not.toHaveProperty("cwd");
  });
});
