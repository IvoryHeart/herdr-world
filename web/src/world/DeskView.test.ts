import { describe, expect, test } from "bun:test";
import type { ConnectionClient } from "../api";
import {
  agentDirectory,
  deskShortcut,
  focusIndexOf,
  matchesQuery,
  otherHostSummaries,
  partitionDesk,
} from "./DeskView";
import { linkText } from "./DeskScreen";
import { deskHostLabel } from "./deskOtherHostsModel";
import { agentThreadTitle } from "../../../shared/worldFacts";
import {
  deskClient,
  handoffId,
  DeskReadQueues,
  fetchFullReport,
  answersSession,
  operationalAgents,
  pollingTargets,
  receiptIdentity,
  receiptAfterError,
  receiptAfterRead,
  receiptStateOf,
  receiptTrigger,
  type TurnReceipt,
} from "./handoffs";
import {
  activityFromScreen,
  questionFromScreen,
  screenIdentity,
} from "./paneScreen";
import type { WorldObject } from "./worldObject";
import type { WorldLeafObject } from "./worldObject";

const NOW = Date.UTC(2026, 0, 1, 12);

function leaf(id: string, status: WorldLeafObject["status"]) {
  return { id, status, kind: "agent" } as WorldLeafObject;
}

function receipt(id: string, endedMinutesAgo: number): TurnReceipt {
  return {
    turn_id: id,
    ask: "Do the thing",
    report: "Did the thing",
    started_at: new Date(NOW - (endedMinutesAgo + 5) * 60_000).toISOString(),
    ended_at: new Date(NOW - endedMinutesAgo * 60_000).toISOString(),
    duration_ms: 5 * 60_000,
    tool_calls: 3,
    commands: 1,
    files: ["src/a.ts"],
    files_truncated: false,
  };
}

describe("partitionDesk", () => {
  test("routes agents by what they need from the operator", () => {
    const receipts = new Map<string, TurnReceipt>([
      ["recent", receipt("turn-recent", 10)],
      ["old", receipt("turn-old", 60 * 24)],
      ["seen", receipt("turn-seen", 5)],
      ["blocked-late", receipt("turn-b2", 2)],
      ["blocked-early", receipt("turn-b1", 30)],
    ]);
    const lanes = partitionDesk(
      [
        leaf("blocked-late", "blocked"),
        leaf("working", "working"),
        leaf("recent", "idle"),
        leaf("old", "idle"),
        leaf("seen", "done"),
        leaf("blocked-early", "blocked"),
        leaf("observed", "idle"),
        leaf("unknown", "unknown"),
      ],
      (agent) => ({ receipt: receipts.get(agent.id) ?? null, current: true }),
      new Set([handoffId(leaf("seen", "done"), undefined)]),
      NOW,
      new Map([[receiptIdentity(leaf("observed", "idle")), NOW - 60_000]]),
    );
    expect(lanes.needs.map((item) => item.leaf.id)).toEqual([
      "blocked-early",
      "blocked-late",
    ]);
    expect(lanes.working.map((item) => item.leaf.id)).toEqual(["working"]);
    expect(lanes.review.map((item) => [item.leaf.id, item.handled])).toEqual([
      ["recent", false],
      ["observed", false],
      ["seen", true],
    ]);
    expect(lanes.quiet.map((agent) => agent.id)).toEqual(["old", "unknown"]);
  });

  test("lists pinned quiet agents first, keeping observation order within each", () => {
    const pinned = new Set(["core-agent-2", "core-agent-4"]);
    const lanes = partitionDesk(
      [
        leaf("core-agent-1", "idle"),
        leaf("core-agent-2", "idle"),
        leaf("core-agent-3", "unknown"),
        leaf("core-agent-4", "idle"),
        leaf("blocked", "blocked"),
      ],
      () => ({ receipt: null, current: true }),
      new Set(),
      NOW,
      new Map(),
      new Map(),
      new Map(),
      (agent) => pinned.has(agent.id),
    );
    expect(lanes.quiet.map((agent) => agent.id)).toEqual([
      "core-agent-2",
      "core-agent-4",
      "core-agent-1",
      "core-agent-3",
    ]);
    expect(lanes.needs.map((item) => item.leaf.id)).toEqual(["blocked"]);
  });
});

describe("pane screens", () => {
  test("drops Pi footer lines from live activity", () => {
    const pi = [
      "Reading openspec/changes/example/specs/world/spec.md",
      "Searching web/src for watchlist",
      "────────────────────────",
      "~/projects/demo (main)",
      "↑40k ↓3.5k $0.012 (sub) 4.0%/1.0M (auto)   (deepseek) deepseek-v4-pro • high",
    ].join("\n");
    expect(activityFromScreen(pi, 2)).toEqual([
      "Reading openspec/changes/example/specs/world/spec.md",
      "Searching web/src for watchlist",
    ]);
  });

  const blocked = [
    "• Edited package.json",
    "",
    "  Would you like to make the following edits?",
    "  Destination: package.json",
    "› 1. Yes, proceed (y)",
    "  2. No, and tell Codex what to do differently (esc)",
    "  Press enter to confirm or esc to cancel",
  ].join("\n");

  test("keeps the question and its choices, not the key hints", () => {
    expect(questionFromScreen(blocked, 4)).toEqual([
      "  Would you like to make the following edits?",
      "  Destination: package.json",
      "› 1. Yes, proceed (y)",
      "  2. No, and tell Codex what to do differently (esc)",
    ]);
  });

  test("reads progress and status above the input box and footer", () => {
    const working = [
      "• Ran bun test",
      "  └ 2 pass",
      "• Working (12s • esc to interrupt)",
      "",
      "╭──────────────────────────╮",
      "│ › Ask Codex to do anything │",
      "╰──────────────────────────╯",
      "  ? for shortcuts       Context 6% used",
    ].join("\n");
    expect(activityFromScreen(working, 2)).toEqual([
      "  └ 2 pass",
      "• Working (12s • esc to interrupt)",
    ]);
  });
});

describe("agents beyond the polling limit", () => {
  const admitted = (id: string, status: WorldLeafObject["status"]) =>
    ({
      ...leaf(id, status),
      selectedHost: true,
      actionable: true,
      stale: false,
    }) as WorldLeafObject;
  const leaves = [
    ...Array.from({ length: 40 }, (_, index) =>
      admitted(`idle-${index}`, "idle"),
    ),
    admitted("waiting", "blocked"),
  ];

  test("keep a blocked agent in triage and poll it first", () => {
    const agents = operationalAgents({ leaves } as unknown as WorldObject);
    expect(agents).toHaveLength(41);
    const lanes = partitionDesk(
      agents,
      () => ({ receipt: null, current: true }),
      new Set(),
      NOW,
    );
    expect(lanes.needs.map((item) => item.leaf.id)).toEqual(["waiting"]);
    expect(pollingTargets(agents)[0]?.id).toBe("waiting");
    expect(pollingTargets(agents)).toHaveLength(40);
  });
});

describe("screen identity", () => {
  const pane = (fingerprint: string, generation = 1) =>
    ({
      ...leaf("pane", "blocked"),
      connectionId: "local",
      generation,
      agentSessionFingerprint: fingerprint,
      pane: { pane_id: "w1:p1" },
    }) as WorldLeafObject;

  test("changes when the session or runtime generation is replaced", () => {
    expect(screenIdentity(pane("a"))).toBe(screenIdentity(pane("a")));
    expect(screenIdentity(pane("b"))).not.toBe(screenIdentity(pane("a")));
    expect(screenIdentity(pane("a", 2))).not.toBe(screenIdentity(pane("a")));
  });
});

describe("Desk keyboard", () => {
  const key = (
    k: string,
    overrides: Partial<Parameters<typeof deskShortcut>[0]> = {},
  ) =>
    deskShortcut({
      key: k,
      modified: false,
      onDesk: true,
      editable: false,
      control: false,
      ...overrides,
    });

  test("leaves Enter to focused controls and ignores keys aimed elsewhere", () => {
    expect(key("Enter")).toBe("open");
    expect(key("Enter", { control: true })).toBeNull();
    expect(key("j", { control: true })).toBe("next");
    expect(key("Enter", { onDesk: false })).toBeNull();
    expect(key("e", { editable: true })).toBeNull();
    expect(key("k", { modified: true })).toBeNull();
  });

  test("keeps focus on the same agent when lanes reorder", () => {
    const before = [{ leaf: { id: "a" } }, { leaf: { id: "b" } }];
    const after = [{ leaf: { id: "new-blocked" } }, ...before];
    expect(focusIndexOf(before, "b")).toBe(1);
    expect(focusIndexOf(after, "b")).toBe(2);
    expect(focusIndexOf(after, "gone", 1)).toBe(1);
    expect(focusIndexOf(before, "gone", 5)).toBe(1);
  });

  test("marks a stop pending until its receipt has been fetched", () => {
    const lanes = partitionDesk(
      [leaf("fetching", "done"), leaf("none", "done")],
      (agent) => ({ receipt: null, current: agent.id !== "fetching" }),
      new Set(),
      NOW,
    );
    expect(lanes.review.map((item) => [item.leaf.id, item.pending])).toEqual([
      ["fetching", true],
      ["none", false],
    ]);
  });
});

describe("receipt currency", () => {
  const agent = (status: WorldLeafObject["status"]) =>
    ({ ...leaf("a", status), lastActivityAt: 1 }) as WorldLeafObject;

  test("a receipt read while working is not current once the agent stops", () => {
    const stored = receiptAfterRead(
      receipt("mid-turn", 1),
      receiptTrigger(agent("working")),
    );
    expect(receiptStateOf(stored, agent("working"), true).current).toBe(true);
    expect(receiptStateOf(stored, agent("done"), true).current).toBe(false);
  });

  test("a failed first read settles as no receipt so the stop can be marked", () => {
    const stored = receiptAfterError(undefined, receiptTrigger(agent("done")));
    expect(receiptStateOf(stored, agent("done"), true)).toEqual({
      receipt: null,
      current: true,
    });
  });

  test("a failed refresh keeps the previous receipt without making it current", () => {
    const previous = receiptAfterRead(
      receipt("earlier", 5),
      receiptTrigger(agent("working")),
    );
    const stored = receiptAfterError(previous, receiptTrigger(agent("done")));
    const state = receiptStateOf(stored, agent("done"), true);
    expect(state.receipt?.turn_id).toBe("earlier");
    expect(state.current).toBe(false);
  });

  test("failed refreshes of an unchanged stop keep its receipt and review identity", () => {
    const trigger = receiptTrigger(agent("done"));
    const reviewed = receiptAfterRead(receipt("same-stop", 5), trigger);
    const settled = receiptAfterError(
      receiptAfterError(reviewed, trigger, 1),
      trigger,
      2,
    );
    const state = receiptStateOf(settled, agent("done"), true);
    expect(state.receipt?.turn_id).toBe("same-stop");
    expect(state.current).toBe(true);
  });

  test("a second failure for the same state settles as no receipt, not an older stop", () => {
    const previous = receiptAfterRead(
      receipt("earlier", 5),
      receiptTrigger(agent("working")),
    );
    const trigger = receiptTrigger(agent("done"));
    const settled = receiptAfterError(
      receiptAfterError(previous, trigger, 1),
      trigger,
      2,
    );
    const state = receiptStateOf(settled, agent("done"), true);
    expect(state.receipt).toBeNull();
    expect(state.current).toBe(true);
    const lanes = partitionDesk(
      [agent("done")],
      () => state,
      new Set([JSON.stringify([receiptIdentity(agent("done")), "earlier"])]),
      NOW,
    );
    expect(lanes.review[0]?.handled).toBe(false);
  });

  test("agents outside the read bound are never pending", () => {
    expect(receiptStateOf(undefined, agent("done"), false)).toEqual({
      receipt: null,
      current: true,
    });
  });
});

describe("turn responses", () => {
  const shown = { agentSessionFingerprint: "a".repeat(64) } as WorldLeafObject;

  test("only the shown session may publish a receipt", () => {
    expect(
      answersSession(
        { agent_session_fingerprint: "a".repeat(64), turn: null },
        shown,
      ),
    ).toBe(true);
    expect(
      answersSession(
        { agent_session_fingerprint: "b".repeat(64), turn: null },
        shown,
      ),
    ).toBe(false);
    expect(answersSession({ session_changed: true, turn: null }, shown)).toBe(
      false,
    );
  });
});

describe("other-host summaries", () => {
  test("summarize agents on hosts other than the selected one", () => {
    const remote = (id: string, status: WorldLeafObject["status"]) =>
      ({
        ...leaf(id, status),
        selectedHost: false,
        connectionId: "build-vm",
        hostLabel: "build-vm",
        stale: false,
      }) as WorldLeafObject;
    const local = {
      ...leaf("here", "blocked"),
      selectedHost: true,
    } as WorldLeafObject;
    // World published r1 blocked and one question there: needs counts both.
    const summaries = otherHostSummaries(
      {
        leaves: [
          local,
          remote("r1", "blocked"),
          remote("r2", "done"),
          remote("r3", "working"),
        ],
      } as unknown as WorldObject,
      undefined,
      undefined,
      {
        entries: [],
        count: 2,
        byConnection: {
          "build-vm": { asks: 1, blocked: 1 },
          local: { asks: 0, blocked: 1 },
        },
      },
    );
    expect(summaries).toEqual([
      {
        key: "runtime:build-vm",
        connectionIds: ["build-vm"],
        label: "build-vm",
        stale: false,
        needs: 2,
        done: 1,
        working: 1,
      },
    ]);
  });
});

describe("other-host summaries follow Group runtimes", () => {
  const away = (
    id: string,
    connectionId: string,
    status: WorldLeafObject["status"],
  ) =>
    ({
      ...leaf(id, status),
      selectedHost: false,
      connectionId,
      hostLabel: connectionId,
      stale: false,
    }) as WorldLeafObject;
  const world = {
    leaves: [
      away("t1", "build-tui", "blocked"),
      away("c1", "build-core", "working"),
    ],
  } as unknown as WorldObject;
  test("one per machine: a machine's runtimes are one summary", () => {
    const machine = { key: "ssh:build.example.test", label: "build-tui" };
    const published = {
      entries: [],
      count: 1,
      byConnection: { "build-tui": { asks: 0, blocked: 1 } },
    };
    expect(
      otherHostSummaries(world, undefined, () => machine, published),
    ).toEqual([
      {
        key: "ssh:build.example.test",
        connectionIds: ["build-tui", "build-core"],
        label: "build-tui",
        stale: false,
        needs: 1,
        done: 0,
        working: 1,
      },
    ]);
  });
  test("one per runtime: each runtime is its own summary", () => {
    expect(
      otherHostSummaries(world, undefined, (id) => ({
        key: `runtime:${id}`,
        label: id,
      })).map((host) => [host.key, host.connectionIds]),
    ).toEqual([
      ["runtime:build-tui", ["build-tui"]],
      ["runtime:build-core", ["build-core"]],
    ]);
  });
  test("Desk's host label counts groups, not runtimes", () => {
    const shown = {
      hosts: [
        { connectionId: "build-tui", label: "build-tui" },
        { connectionId: "build-core", label: "build-core" },
      ],
    } as unknown as WorldObject;
    const machine = { key: "ssh:build.example.test", label: "build machine" };
    expect(deskHostLabel(shown, () => machine)).toBe("build machine");
    expect(
      deskHostLabel(shown, (id) => ({ key: `runtime:${id}`, label: id })),
    ).toBe("2 hosts");
  });
});

describe("finding agents", () => {
  const named = (id: string, extra: Partial<WorldLeafObject>) =>
    ({
      ...leaf(id, "idle"),
      spaceLabel: "herdr-world",
      tabLabel: "4",
      ...extra,
      pane: {
        pane_id: id,
        cwd: `/work/${extra.spaceLabel ?? "herdr-world"}`,
        workspace_id: `ws-${extra.spaceLabel ?? "herdr-world"}`,
        ...(extra.pane ?? {}),
      },
    }) as WorldLeafObject;

  test("matches every word across title, tab, folder and request", () => {
    const agent = named("a", { terminalTitle: "Fix mobile viewport layout" });
    expect(matchesQuery(agent, null, "mobile layout")).toBe(true);
    expect(matchesQuery(agent, null, "herdr-world 4")).toBe(true);
    expect(matchesQuery(agent, receipt("t", 1), "do the thing")).toBe(true);
    expect(matchesQuery(agent, null, "mobile billing")).toBe(false);
  });

  test("lists recent opens first and orders workspaces by their latest agent", () => {
    const old = named("old", { spaceLabel: "career" });
    const fresh = named("fresh", { spaceLabel: "herdr-world" });
    const middle = named("middle", { spaceLabel: "career" });
    const active: Record<string, number> = { old: 1, fresh: 30, middle: 20 };
    const opened: Record<string, number> = { old: 50 };
    const { recent, groups } = agentDirectory(
      [old, fresh, middle],
      (agent) => active[agent.id] ?? null,
      (agent) => opened[agent.id] ?? null,
    );
    expect(recent.map((agent) => agent.id)).toEqual(["old"]);
    expect(
      groups.map((group) => [group.workspace, group.agents.map((a) => a.id)]),
    ).toEqual([
      ["herdr-world", ["fresh"]],
      ["career", ["middle", "old"]],
    ]);
  });

  test("groups by workspace identity and tells same-named workspaces apart", () => {
    const first = named("one", {
      spaceLabel: "repo",
      pane: { pane_id: "one", workspace_id: "w1", cwd: "/a/repo-main" },
    } as Partial<WorldLeafObject>);
    const second = named("two", {
      spaceLabel: "repo",
      pane: { pane_id: "two", workspace_id: "w2", cwd: "/b/repo-fix" },
    } as Partial<WorldLeafObject>);
    const { groups } = agentDirectory(
      [first, second],
      () => null,
      () => null,
    );
    expect(groups.map((group) => group.workspace).sort()).toEqual([
      "repo (repo-fix)",
      "repo (repo-main)",
    ]);
    expect(new Set(groups.map((group) => group.key)).size).toBe(2);
  });

  test("reads the harness thread title from the terminal title", () => {
    expect(
      agentThreadTitle("⠋ Fix mobile viewport layout | herdr-world", "codex"),
    ).toBe("Fix mobile viewport layout");
    expect(agentThreadTitle("codex", "codex")).toBeUndefined();
    expect(agentThreadTitle(undefined, "codex")).toBeUndefined();
  });

  test.each(["⠋", "⠴", "✳", "✶", "◐", "◓"])(
    "omits the spinner %s after a title prefix without losing task text",
    (spinner) => {
      expect(
        agentThreadTitle(`π ${spinner} Running tests | demo`, "claude"),
      ).toBe("π Running tests");
      expect(
        agentThreadTitle(`π ${spinner} Review results | demo`, "claude"),
      ).toBe("π Review results");
      expect(agentThreadTitle(`${spinner} Fix *.ts · keep a*b`, "claude")).toBe(
        "Fix *.ts · keep a*b",
      );
    },
  );
});

describe("aggregate Desk ownership", () => {
  const owner = {
    ...leaf("remote-agent", "done"),
    connectionId: "remote",
    generation: 7,
    selectedHost: false,
    actionable: true,
    stale: false,
    pane: { pane_id: "w1:agent", agent: "codex" },
    agentSessionFingerprint: "a".repeat(64),
  } as WorldLeafObject;

  test("triage includes filtered non-focused hosts and excludes stale hosts", () => {
    expect(
      operationalAgents({
        leaves: [
          owner,
          { ...owner, stale: true },
          { ...owner, actionable: false },
        ],
      } as WorldObject),
    ).toEqual([owner]);
  });

  test("bounded reads share capacity between equally urgent hosts", () => {
    const dense = Array.from({ length: 80 }, (_, index) => ({
      ...owner,
      id: `dense-${index}`,
      connectionId: "dense",
      status: "blocked" as const,
    }));
    const healthy = { ...owner, id: "healthy", status: "blocked" as const };
    const targets = pollingTargets([...dense, healthy]);
    expect(targets).toHaveLength(40);
    expect(targets[1]).toBe(healthy);
    expect(pollingTargets([...dense, healthy], 16)[1]).toBe(healthy);
  });

  test("a read cannot borrow another host or runtime's client", () => {
    const client = {
      connectionId: "remote",
      generation: 10,
      serverRuntimeGeneration: 7,
      isCurrent: () => true,
    } as ConnectionClient;
    expect(deskClient(client, owner)).toBe(client);
    expect(deskClient({ ...client, connectionId: "local" }, owner)).toBeNull();
    expect(
      deskClient({ ...client, serverRuntimeGeneration: 8 }, owner),
    ).toBeNull();
    expect(deskClient({ ...client, isCurrent: () => false }, owner)).toBeNull();
  });

  test("a full report completing after retirement is not published", async () => {
    let current = true;
    let finish!: (value: unknown) => void;
    const result = new Promise<unknown>((resolve) => {
      finish = resolve;
    });
    const client = {
      connectionId: "remote",
      generation: 7,
      serverRuntimeGeneration: 7,
      isCurrent: () => current,
      call: () => result,
    } as unknown as ConnectionClient;
    const pending = fetchFullReport(() => client, owner, "turn");
    current = false;
    finish({
      agent_session_fingerprint: owner.agentSessionFingerprint,
      turn: { ...receipt("turn", 1), report: "Retired report" },
    });
    expect(await pending).toBeNull();
  });
});

describe("Desk read admission across refreshes", () => {
  test("a held host read coalesces replacements while another host progresses", async () => {
    const queues = new DeskReadQueues(2);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let done!: () => void;
    const latest = new Promise<void>((resolve) => {
      done = resolve;
    });
    let healthy!: () => void;
    const progress = new Promise<void>((resolve) => {
      healthy = resolve;
    });
    const calls: string[] = [];
    queues.enqueue("slow", async () => {
      calls.push("held");
      await held;
    });
    await Promise.resolve();
    queues.enqueue("slow", async () => {
      calls.push("obsolete");
    });
    queues.enqueue("slow", async () => {
      calls.push("latest");
      done();
    });
    queues.enqueue("healthy", async () => {
      calls.push("healthy");
      healthy();
    });
    await progress;
    expect(calls).toEqual(["held", "healthy"]);
    release();
    await latest;
    expect(calls).toEqual(["held", "healthy", "latest"]);
  });

  test("an obsolete host still consumes active admission until its read settles", async () => {
    const queues = new DeskReadQueues(1);
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let next!: () => void;
    const progressed = new Promise<void>((resolve) => {
      next = resolve;
    });
    const calls: string[] = [];
    queues.enqueue("old", async () => {
      calls.push("old");
      await held;
    });
    queues.enqueue("new", async () => {
      calls.push("new");
      next();
    });
    await Promise.resolve();
    expect(calls).toEqual(["old"]);
    release();
    await progressed;
    expect(calls).toEqual(["old", "new"]);
  });
});

describe("linkText", () => {
  test("a Markdown link reads as its text, and other brackets stay", () => {
    expect(linkText('Fixed [cart.ts](src/cart.ts) and [a b](x.md "t").')).toBe(
      "Fixed cart.ts and a b.",
    );
    expect(linkText("![logo](a.png) \\[x](y) [plain] (z)")).toBe(
      "![logo](a.png) \\[x](y) [plain] (z)",
    );
    expect(linkText(null)).toBeNull();
  });
});
