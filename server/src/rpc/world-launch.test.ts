import { afterEach, expect, test } from "bun:test";
import { coreWorld } from "../herdr-core/testing/core-world";
import type { CoreHost } from "../herdr-core/host";
import type { BridgeRpcContext } from "./context";
import { handleWorldLaunch, launchSummary } from "./world-launch";

/**
 * world.launch (world-one-object 11.2): one route for every view. The
 * service runs the launch on the named connection's own runtime, herdr-core
 * or Herdr, never another, and records its outcome in World's history.
 */

type World = Awaited<ReturnType<typeof coreWorld>>;
const worlds: World[] = [];
afterEach(async () => {
  for (const w of worlds.splice(0)) await w.dispose();
});

const host: CoreHost = {
  windows: false,
  run: async (script) => {
    const kind =
      /command -v '([^']+)'/.exec(script.replaceAll("'\\''", "'"))?.[1] ?? "x";
    return { code: 0, stdout: `/opt/example/bin/${kind}\n` };
  },
};

/** A Herdr TUI connection `alpha` at generation 3 whose launcher refuses. */
const tuiRegistry = {
  defaultId: () => "alpha",
  has: (id: string) => id === "alpha",
  readyRuntimeLease: (id: string) =>
    id === "alpha"
      ? {
          connectionId: "alpha",
          generation: 3,
          isCurrent: () => true,
          runtime: {
            tui: {
              call: async (method: string) => {
                throw new Error(`unexpected ${method}`);
              },
            },
            sshHost: () => undefined,
          },
        }
      : null,
};

async function launch(
  params: Record<string, unknown>,
  w?: World,
  extra: Record<string, unknown> = {},
) {
  const replies: Record<string, unknown>[] = [];
  const errors: string[] = [];
  const history: { command: string; summary: string; connection_id: string }[] =
    [];
  await handleWorldLaunch({
    id: "1",
    method: "world.launch",
    params,
    requestIsCurrent: () => true,
    sendReply: (message: Record<string, unknown>) => {
      replies.push(message);
      return true;
    },
    sendError: (_context: string, error: unknown) => {
      errors.push(error instanceof Error ? error.message : String(error));
    },
    services: {
      connectionManager: tuiRegistry,
      coreControl: w
        ? {
            manager: w.core.manager,
            topology: w.topology,
            host: () => host,
            // Not a shared container: no token is asked for.
            sharedHost: () => false,
            sharedRunToken: () => undefined,
          }
        : undefined,
      profiles: () => ({ profile: () => null }),
      publishWorldInvalidation: () => {},
      logger: { warn: () => {} },
      worldCli: {
        // Called as the reply goes out, before it is sent.
        recordRuntimeChange: async (entry: (typeof history)[number]) => {
          history.push(entry);
          return `c${history.length}`;
        },
      },
      ...extra,
    },
  } as unknown as BridgeRpcContext);
  return { reply: replies[0], error: errors[0], history };
}

test("a core room's launch runs on that core and is one history entry", async () => {
  const w = await coreWorld();
  worlds.push(w);
  await w.connect();
  const result = await launch(
    {
      connection_id: "box",
      connection_generation: w.lease().generation,
      workspace_id: "hc:unplaced",
      kind: "codex",
      label: "Codex",
      text: "",
    },
    w,
  );
  expect(result.error).toBeUndefined();
  expect(result.reply?.result).toMatchObject({ runtime: "herdr-core" });
  // The reply names the terminal it started on this connection and generation.
  const started = result.reply?.result as {
    terminal_id?: string;
    created?: unknown;
  };
  expect(typeof started.terminal_id).toBe("string");
  expect(started.created).toMatchObject({
    connection_id: "box",
    connection_generation: w.lease().generation,
    terminal_id: started.terminal_id,
  });
  expect(w.fake.calls.some((c) => c.method === "terminal.run")).toBe(true);
  expect(result.history).toEqual([
    {
      command: "agent launch",
      connection_id: "box",
      summary: launchSummary(
        { label: "Codex" },
        (result.reply as { result: unknown }).result,
      ),
    },
  ]);
});

test("a Herdr room's launch runs on that connection's launcher", async () => {
  // The launcher's own refusal shows the TUI route took the request.
  const result = await launch({
    connection_id: "alpha",
    connection_generation: 3,
    workspace_id: "w1",
    profile_id: "gone",
    label: "Reviewer",
    text: "",
  });
  expect(result.error).toBe("That profile no longer exists.");
  expect(result.history).toEqual([
    {
      command: "agent launch",
      connection_id: "alpha",
      summary:
        "Starting agent “Reviewer” failed: That profile no longer exists.",
    },
  ]);
});

test("a changed generation or an unknown host is refused, nothing recorded", async () => {
  const stale = await launch({
    connection_id: "alpha",
    connection_generation: 4,
    workspace_id: "w1",
    label: "Reviewer",
    text: "",
  });
  expect(stale.error).toContain("generation changed");
  expect(stale.history).toEqual([]);
  const unknown = await launch({
    connection_id: "elsewhere",
    connection_generation: 1,
    workspace_id: "w1",
    label: "Reviewer",
    text: "",
  });
  expect(unknown.error).toContain("unknown connection");
  expect(unknown.history).toEqual([]);
});

test("the history line names the agent and its outcome", () => {
  expect(launchSummary({ label: " Planner " }, { status: "started" })).toBe(
    "Started agent “Planner”",
  );
  expect(launchSummary({ kind: "codex" }, { status: "sent" })).toBe(
    "Started agent “codex”",
  );
  expect(launchSummary({}, { status: "uncertain", message: "no reply" })).toBe(
    "Starting agent “agent” is uncertain: no reply",
  );
});

test("resuming a resident an away World agent ran binds that agent to the new terminal (task 9.2)", async () => {
  const w = await coreWorld();
  worlds.push(w);
  await w.connect();
  const resident = {
    id: "r1",
    name: "Ada",
    harness: "codex",
    session_id: "0f0e0d0c-0000-4000-8000-000000000001",
    connection_id: "box",
    connection_label: "Example host",
  };
  const resumes: Record<string, unknown>[] = [];
  let published!: () => void;
  const bound = new Promise<void>((resolve) => (published = resolve));
  const agents = {
    list: () => [
      // Away: no seat, its conversation is the resident's session.
      {
        id: "a-away",
        ended_at: null,
        seat: null,
        conversation: `codex/${resident.session_id}`,
      },
      // Seated with the same conversation elsewhere: not the one resumed.
      {
        id: "a-live",
        ended_at: null,
        seat: { connection_id: "box", terminal_id: "t0", binding_id: "b" },
        conversation: `codex/${resident.session_id}`,
      },
    ],
    resume: async (operation: Record<string, unknown>) => {
      resumes.push(operation);
      return [];
    },
  };
  const result = await launch(
    {
      connection_id: "box",
      connection_generation: w.lease().generation,
      workspace_id: "hc:unplaced",
      resume_resident: "r1",
      label: "Ada",
      text: "",
    },
    w,
    {
      clock: { now: () => 7000 },
      apartments: {
        apartments: {
          get: (id: string) => (id === "r1" ? resident : undefined),
          agentsChanged: () => {},
        },
      },
      agents: () => agents,
      publishWorld: () => published(),
    },
  );
  expect(result.error).toBeUndefined();
  const terminal = (result.reply!.result as { terminal_id: string })
    .terminal_id;
  await bound;
  expect(resumes).toEqual([
    {
      agent: "a-away",
      adapter: "herdr-core",
      connection_id: "box",
      terminal_id: terminal,
      launched_at: 7000,
    },
  ]);
});

test("a refused resume leaves the away agent away, even with a created terminal (task 9.2)", async () => {
  const resident = {
    id: "r1",
    name: "Ada",
    harness: "codex",
    session_id: "0f0e0d0c-0000-4000-8000-000000000002",
    connection_id: "alpha",
    connection_label: "Example host",
  };
  const resumes: unknown[] = [];
  const calls: string[] = [];
  // Herdr creates the tab, then refuses to start the harness in it.
  const tui = {
    call: async (method: string) => {
      calls.push(method);
      if (method === "agent.list") return { agents: [] };
      if (method === "tab.create")
        return {
          tab: { tab_id: "w1:t9" },
          root_pane: { pane_id: "w1:p9", terminal_id: "term-9" },
        };
      if (method === "agent.start")
        throw new Error("agent_command_missing: codex was not found");
      throw new Error(`unexpected ${method}`);
    },
  };
  const result = await launch(
    {
      connection_id: "alpha",
      connection_generation: 3,
      workspace_id: "w1",
      resume_resident: "r1",
      label: "Ada",
      text: "",
    },
    undefined,
    {
      clock: { now: () => 7000 },
      connectionManager: {
        ...tuiRegistry,
        readyRuntimeLease: (id: string) =>
          id === "alpha"
            ? {
                connectionId: "alpha",
                generation: 3,
                isCurrent: () => true,
                runtime: { tui, sshHost: () => undefined },
              }
            : null,
      },
      apartments: {
        apartments: {
          get: (id: string) => (id === "r1" ? resident : undefined),
          agentsChanged: () => {},
        },
      },
      agents: () => ({
        list: () => [
          {
            id: "a-away",
            ended_at: null,
            seat: null,
            conversation: `codex/${resident.session_id}`,
          },
        ],
        resume: async (operation: unknown) => {
          resumes.push(operation);
          return [];
        },
      }),
      publishWorld: () => {},
    },
  );
  expect(calls).toContain("agent.start");
  expect(result.error).toBeUndefined();
  expect(result.reply?.result).toMatchObject({
    status: "failed",
    terminal_id: "term-9",
  });
  expect(resumes).toEqual([]);
});
