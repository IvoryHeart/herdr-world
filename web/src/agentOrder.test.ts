import { describe, expect, test } from "bun:test";
import { moveAgentPane, orderAgentPanes, parseAgentOrder } from "./agentOrder";

describe("agent panel ordering", () => {
  test("parses only bounded unique pane ids", () => {
    expect(
      parseAgentOrder(
        JSON.stringify(["p2", "p1", "p2", 42, "", "x".repeat(513)]),
      ),
    ).toEqual(["p2", "p1"]);
    expect(parseAgentOrder("bad json")).toEqual([]);
    expect(parseAgentOrder("{}" as string)).toEqual([]);
  });

  test("applies stored order and appends new panes in source order", () => {
    const panes = [{ pane_id: "p1" }, { pane_id: "p2" }, { pane_id: "p3" }];
    expect(
      orderAgentPanes(panes, ["closed", "p3", "p1"]).map(
        (pane) => pane.pane_id,
      ),
    ).toEqual(["p3", "p1", "p2"]);
  });

  test("moves panes before and after a drop target", () => {
    expect(moveAgentPane(["p1", "p2", "p3"], "p3", "p1", "before")).toEqual([
      "p3",
      "p1",
      "p2",
    ]);
    expect(moveAgentPane(["p1", "p2", "p3"], "p1", "p2", "after")).toEqual([
      "p2",
      "p1",
      "p3",
    ]);
    expect(moveAgentPane(["p1", "p2"], "missing", "p1", "after")).toEqual([
      "p1",
      "p2",
    ]);
  });
});

import {
  groupOrderedAgentPanes,
  parseAgentListPreferences,
  sortAgentPanes,
} from "./agentOrder";
import { withAgentActivity } from "../../shared/agentActivity";

const agents = [
  {
    pane_id: "p1",
    workspace_id: "w1",
    agent: "Codex",
    status: "working" as const,
  },
  {
    pane_id: "p2",
    workspace_id: "w2",
    agent: "Claude",
    status: "blocked" as const,
  },
  {
    pane_id: "p3",
    workspace_id: "w1",
    agent: "codex",
    status: "done" as const,
  },
  {
    pane_id: "p4",
    workspace_id: "w2",
    agent: "Codex",
    status: "blocked" as const,
  },
  {
    pane_id: "p5",
    workspace_id: "w1",
    agent: "Claude",
    status: "idle" as const,
  },
  {
    pane_id: "p6",
    workspace_id: "w1",
    agent: "Claude",
    status: "unknown" as const,
  },
];

describe("agent attention and grouping", () => {
  test("prioritizes blocked and completed agents with stable manual tie-breaking", () => {
    expect(
      sortAgentPanes(agents, ["p4", "p1", "p2"], "attention").map(
        (pane) => pane.pane_id,
      ),
    ).toEqual(["p4", "p2", "p3", "p1", "p5", "p6"]);
    expect(agents.map((pane) => pane.pane_id)).toEqual([
      "p1",
      "p2",
      "p3",
      "p4",
      "p5",
      "p6",
    ]);
    expect(
      sortAgentPanes(agents, ["p4", "p1"], "manual").map(
        (pane) => pane.pane_id,
      ),
    ).toEqual(["p4", "p1", "p2", "p3", "p5", "p6"]);
    expect(sortAgentPanes(agents, ["p4", "p1"], "workspace")).toEqual(agents);
    const updated = agents.map((pane) =>
      pane.pane_id === "p1" ? { ...pane, status: "blocked" as const } : pane,
    );
    expect(sortAgentPanes(updated, [], "attention")[0].pane_id).toBe("p1");
  });

  test("orders by World's published status, never the runtime's word", () => {
    // A stale host's agent: the runtime's cached word still says working,
    // World publishes unknown, so it sorts and groups as unknown.
    const stale = {
      pane_id: "stale",
      workspace_id: "w1",
      agent: "Codex",
      agent_status: "working",
      status: "unknown" as const,
    };
    const live = { ...stale, pane_id: "live", status: "idle" as const };
    expect(
      sortAgentPanes([stale, live], [], "attention").map((p) => p.pane_id),
    ).toEqual(["live", "stale"]);
    expect(
      groupOrderedAgentPanes([stale, live], "status", new Map()).map(
        (group) => group.key,
      ),
    ).toEqual(["idle", "unknown"]);
  });

  test("groups statuses in attention order and preserves pane order within groups", () => {
    const groups = groupOrderedAgentPanes(agents, "status", new Map());
    expect(groups.map((group) => group.key)).toEqual([
      "blocked",
      "done",
      "working",
      "idle",
      "unknown",
    ]);
    expect(groups[0].panes.map((pane) => pane.pane_id)).toEqual(["p2", "p4"]);
  });

  test("groups by workspace identity even when names are duplicated and normalizes agent types", () => {
    const groups = groupOrderedAgentPanes(
      agents,
      "workspace",
      new Map([
        ["w1", "Project"],
        ["w2", "Project"],
      ]),
    );
    expect(groups).toHaveLength(2);
    expect(groups.map((group) => group.label)).toEqual(["Project", "Project"]);
    expect(
      groupOrderedAgentPanes(agents, "agent", new Map()).map(
        (group) => group.panes.length,
      ),
    ).toEqual([3, 3]);
    expect(groupOrderedAgentPanes(agents, "none", new Map())[0].panes).toEqual(
      agents,
    );
  });

  test("validates saved sorting and grouping preferences", () => {
    for (const raw of [null, "oops", "[]", '{"sort":"bad","grouping":"bad"}']) {
      expect(parseAgentListPreferences(raw)).toEqual({
        sort: "attention",
        grouping: "none",
      });
    }
    expect(
      parseAgentListPreferences('{"sort":"manual","grouping":"workspace"}'),
    ).toEqual({ sort: "manual", grouping: "workspace" });
  });
});

describe("Herdr activity ordering", () => {
  test("ranks only idle peers by latest state change, with stable ties", () => {
    const panes = [
      { pane_id: "old", status: "idle" as const, state_change_seq: 10 },
      { pane_id: "new", status: "idle" as const, state_change_seq: 30 },
      { pane_id: "working", status: "working" as const, state_change_seq: 1 },
      { pane_id: "tie", status: "idle" as const, state_change_seq: 30 },
      { pane_id: "missing", status: "idle" as const },
      { pane_id: "blocked", status: "blocked" as const, state_change_seq: 1 },
    ];
    expect(
      sortAgentPanes(panes, ["old", "tie"], "attention").map((p) => p.pane_id),
    ).toEqual(["blocked", "working", "tie", "new", "old", "missing"]);
    expect(
      sortAgentPanes(panes, ["old", "tie"], "manual").map((p) => p.pane_id),
    ).toEqual(["old", "tie", "new", "working", "missing", "blocked"]);
    expect(sortAgentPanes(panes, [], "workspace")).toEqual(panes);
  });
});

const activityPane = {
  pane_id: "p1",
  terminal_id: "t1",
  workspace_id: "w1",
  tab_id: "tab1",
  focused: false,
  agent: "codex",
  agent_status: "idle",
  status: "idle" as const,
  revision: 1,
};

describe("Herdr activity metadata", () => {
  test("reconstructs recency from fresh snapshots without mutating pane data", () => {
    const result = { agents: [{ ...activityPane, state_change_seq: 42 }] };
    expect(withAgentActivity([activityPane], result)[0]?.state_change_seq).toBe(
      42,
    );
    expect(
      withAgentActivity([structuredClone(activityPane)], result)[0]
        ?.state_change_seq,
    ).toBe(42);
    expect(activityPane).not.toHaveProperty("state_change_seq");
    expect(
      withAgentActivity([activityPane], {
        agents: [{ ...activityPane, state_change_seq: 0 }],
      })[0]?.state_change_seq,
    ).toBe(0);
  });

  test("preserves completion recency when acknowledging Done races the two snapshots", () => {
    for (const [paneStatus, agentStatus] of [
      ["idle", "done"],
      ["done", "idle"],
    ]) {
      const pane = { ...activityPane, agent_status: paneStatus };
      const result = {
        agents: [{ ...pane, agent_status: agentStatus, state_change_seq: 42 }],
      };
      const merged = withAgentActivity([pane], result)[0]!;
      expect(merged.state_change_seq).toBe(42);
      expect(merged.agent_status).toBe(paneStatus);
      if (paneStatus === "idle") {
        const older = {
          ...activityPane,
          pane_id: "older",
          state_change_seq: 10,
        };
        expect(
          sortAgentPanes([older, merged], [], "attention").map(
            (pane) => pane.pane_id,
          ),
        ).toEqual(["p1", "older"]);
      }
    }
  });

  test("does not join activity across terminal, agent, or status changes", () => {
    for (const mismatch of [
      { terminal_id: "replacement" },
      { agent: "claude" },
      { agent_status: "working" },
      { pane_id: "other" },
    ]) {
      const result = {
        agents: [{ ...activityPane, state_change_seq: 42, ...mismatch }],
      };
      expect(withAgentActivity([activityPane], result)[0]).toBe(activityPane);
    }
  });

  test("tolerates missing metadata and rejects invalid sequence numbers", () => {
    for (const result of [
      null,
      {},
      { agents: {} },
      { agents: [null, 42, {}] },
    ]) {
      expect(withAgentActivity([activityPane], result)).toEqual([activityPane]);
    }
    for (const state_change_seq of [
      undefined,
      -1,
      1.5,
      "42",
      NaN,
      Infinity,
      Number.MAX_SAFE_INTEGER + 1,
    ]) {
      expect(
        withAgentActivity([activityPane], {
          agents: [{ ...activityPane, state_change_seq }],
        }),
      ).toEqual([activityPane]);
    }
  });
});

describe("session activity ordering", () => {
  test("puts recently used idle agents above old agents with newer status sequences", () => {
    const panes = [
      {
        ...activityPane,
        pane_id: "stockpyl4",
        state_change_seq: 482,
        last_activity_at: 1000,
      },
      {
        ...activityPane,
        pane_id: "backend",
        state_change_seq: 471,
        last_activity_at: 2000,
      },
      {
        ...activityPane,
        pane_id: "superadmin",
        state_change_seq: 474,
        last_activity_at: 3000,
      },
      { ...activityPane, pane_id: "missing", state_change_seq: 999 },
      {
        ...activityPane,
        pane_id: "working",
        status: "working" as const,
        last_activity_at: 500,
      },
    ];
    expect(
      sortAgentPanes(panes, [], "attention").map((p) => p.pane_id),
    ).toEqual(["working", "superadmin", "backend", "stockpyl4", "missing"]);
    expect(sortAgentPanes(panes, ["stockpyl4"], "manual")).toEqual(panes);
    expect(sortAgentPanes(panes, [], "workspace")).toEqual(panes);
  });

  test("retains timestamps across Done/Idle acknowledgements even without a sequence", () => {
    const merged = withAgentActivity([activityPane], {
      agents: [
        { ...activityPane, agent_status: "done", last_activity_at: 1234 },
      ],
    });
    expect(merged[0]?.last_activity_at).toBe(1234);
    expect(merged[0]?.agent_status).toBe("idle");
    expect(merged[0]).not.toHaveProperty("state_change_seq");
  });

  test("rejects invalid activity values independently of valid sequence values", () => {
    for (const time of [undefined, null, "1234", 0, -1, NaN, Infinity]) {
      const merged = withAgentActivity([activityPane], {
        agents: [
          { ...activityPane, state_change_seq: 42, last_activity_at: time },
        ],
      });
      expect(merged[0]?.state_change_seq).toBe(42);
      expect(merged[0]).not.toHaveProperty("last_activity_at");
    }
  });
});

describe("Herdr agent names", () => {
  test("a pane takes its agent's Herdr name, whatever its state", () => {
    const named = {
      ...activityPane,
      name: "reviewer",
      agent_status: "working",
    };
    expect(
      withAgentActivity([activityPane], { agents: [named] })[0]?.agent_name,
    ).toBe("reviewer");
  });

  test("a name from another terminal or harness is not taken", () => {
    for (const other of [
      { ...activityPane, name: "reviewer", terminal_id: "t2" },
      { ...activityPane, name: "reviewer", agent: "claude" },
    ])
      expect(
        withAgentActivity([activityPane], { agents: [other] })[0],
      ).not.toHaveProperty("agent_name");
  });
});

const recencyPane = {
  pane_id: "pane",
  terminal_id: "terminal",
  workspace_id: "workspace",
  tab_id: "tab",
  focused: false,
  agent: "codex",
  agent_status: "idle",
  revision: 1,
  agent_session: { value: "session-one" },
};

test("a status transition preserves session recency but does not lend a sequence", () => {
  const merged = withAgentActivity([recencyPane], {
    agents: [
      {
        ...recencyPane,
        agent_status: "working",
        state_change_seq: 42,
        last_activity_at: 100,
      },
    ],
  })[0]!;
  expect(merged.last_activity_at).toBe(100);
  expect(merged.state_change_seq).toBeUndefined();
});

test("an agent.list reply for another session never lends its timestamp", () => {
  const merged = withAgentActivity([recencyPane], {
    agents: [
      {
        ...recencyPane,
        agent_session: { value: "replacement-session" },
        last_activity_at: 200,
      },
    ],
  })[0]!;
  expect(merged.last_activity_at).toBeUndefined();
});
