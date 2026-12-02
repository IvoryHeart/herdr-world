import { expect, test } from "bun:test";
import { paneName, tabName, withNames } from "./worldNames";

const agent = (overrides: Record<string, unknown> = {}) => ({
  pane_id: "w1:p1",
  terminal_id: "term-1",
  tab_id: "w1:t1",
  agent: "claude",
  ...overrides,
});

test("an agent is called by its given name, then its harness, then Agent", () => {
  // Herdr's agent.list name wins over the pane's own agent_name.
  expect(
    paneName(agent({ agent_name: "otter" }), [
      { pane_id: "w1:p1", terminal_id: "term-1", name: "scout" },
    ]),
  ).toBe("scout");
  // core's terminal name.
  expect(paneName(agent({ agent_name: " otter\n" }), [])).toBe("otter");
  // An agent.list row for another terminal or harness names nothing here.
  expect(
    paneName(agent(), [
      { pane_id: "w1:p1", terminal_id: "term-2", name: "elsewhere" },
      { pane_id: "w1:p1", agent: "codex", name: "other" },
    ]),
  ).toBe("claude");
  expect(paneName(agent({ display_agent: "Claude Code" }), [])).toBe(
    "Claude Code",
  );
  // The thread title is not a name.
  expect(paneName(agent({ agent_thread_title: "Fix the login" }), [])).toBe(
    "claude",
  );
  expect(paneName(agent({ agent_name: "x".repeat(140) }), []).length).toBe(100);
});

test("a plain terminal is called by its label, then its pane ID", () => {
  expect(paneName({ pane_id: "w1:p2", agent: "", label: "logs" }, [])).toBe(
    "logs",
  );
  expect(paneName({ pane_id: "0123456789abcdef", label: "  " }, [])).toBe(
    "Terminal 01234567",
  );
  // A terminal's agent_name is no name: it runs no agent.
  expect(paneName({ pane_id: "w1:p3", agent_name: "ghost" }, [])).toBe(
    "Terminal w1:p3",
  );
});

test("an agent alone at a desk a person named is called by the desk's name", () => {
  const desk = (label: string, more?: object) => ({
    tab_id: "w1:t1",
    label,
    number: 3,
    ...more,
  });
  // No name of its own: the desk's name, not its harness.
  expect(paneName(agent(), [], desk("Designer"))).toBe("Designer");
  // A person's tab name wins over the runtime's default agent name.
  expect(
    paneName(
      agent(),
      [{ pane_id: "w1:p1", terminal_id: "term-1", name: "designer-2" }],
      desk("Oracle"),
    ),
  ).toBe("Oracle");
  // A default title is no name: the runtime's name, else the harness.
  for (const title of ["3", "Tab 3", "tab 12", "claude", "CLAUDE", "  "])
    expect(paneName(agent(), [], desk(title))).toBe("claude");
  expect(paneName(agent({ agent_name: "scout" }), [], desk("3"))).toBe("scout");
  expect(
    paneName(agent({ display_agent: "Claude Code" }), [], desk("Claude Code")),
  ).toBe("Claude Code");
  // A core folder room's desk, titled by World after its room: no name.
  expect(
    paneName(
      agent({ agent_name: "otter" }),
      [],
      desk("api", { label_derived_from: "room" }),
    ),
  ).toBe("otter");
  // Not its tab's only agent: no desk is passed, so the runtime's name.
  expect(paneName(agent({ agent_name: "scout" }), [])).toBe("scout");
});

test("a desk is called by its one agent's name, then its label, then its number", () => {
  const tab = { tab_id: "w1:t1", label: "desk", number: 2 };
  const shell = { pane_id: "w1:p2", tab_id: "w1:t1", agent: "" };
  // The desk's own name, which also names its agent.
  expect(tabName(tab, [agent({ agent_name: "scout" }), shell], [])).toBe(
    "desk",
  );
  expect(tabName(tab, [agent()], [])).toBe("desk");
  // A default title: its one agent's given name.
  expect(
    tabName({ ...tab, label: "2" }, [agent({ agent_name: "scout" })], []),
  ).toBe("scout");
  // An agent called by its harness does not name the desk.
  expect(tabName({ ...tab, label: "2" }, [agent()], [])).toBe("2");
  // Two agents at one desk: the desk keeps its own label.
  expect(
    tabName(
      { ...tab, label: "2" },
      [
        agent({ agent_name: "scout" }),
        agent({ pane_id: "w1:p3", agent_name: "otter" }),
      ],
      [],
    ),
  ).toBe("2");
  // A core folder room's desk titled by World as its room: its agent's
  // given name.
  expect(
    tabName(
      { ...tab, label: "api", label_derived_from: "room" },
      [agent({ agent_name: "otter" })],
      [],
    ),
  ).toBe("otter");
  expect(tabName({ ...tab, label: "" }, [], [])).toBe("Tab 2");
  expect(tabName({ tab_id: "w1:t9" }, [], [])).toBe("Tab");
});

test("withNames names copies of every row and each desk by its own panes", () => {
  const pane = agent({ agent_name: "scout" });
  const other = { pane_id: "w1:p9", tab_id: "w1:t2", agent: "", label: "logs" };
  const snapshot = {
    tabs: [
      { tab_id: "w1:t1", label: "1", number: 1 },
      { tab_id: "w1:t2", label: "shell" },
    ],
    panes: [pane, other],
    agents: [],
  };
  const named = withNames(snapshot);
  // Each desk is named by its own panes only: scout names w1:t1, not w1:t2.
  expect(named.tabs).toEqual([
    { tab_id: "w1:t1", label: "1", number: 1, name: "scout" },
    { tab_id: "w1:t2", label: "shell", name: "shell" },
  ]);
  expect(named.panes).toEqual([
    { ...pane, name: "scout" },
    { ...other, name: "logs" },
  ]);
  // The listing it read is left as it was.
  expect(snapshot.tabs[0]).not.toHaveProperty("name");
  expect(pane).not.toHaveProperty("name");
});

test("withNames names an agent by the desk a person named, and not a folder room's desk", () => {
  const designer = agent();
  const core = agent({
    pane_id: "core-1",
    terminal_id: "core-1",
    tab_id: "w2:t1",
    agent_name: "otter",
  });
  // A room and its desk a person both named "Designer".
  const namedAlike = agent({
    pane_id: "w4:p1",
    terminal_id: "term-4",
    tab_id: "w4:t1",
  });
  const pair = [
    agent({ pane_id: "w3:p1", tab_id: "w3:t1", agent_name: "scout" }),
    agent({ pane_id: "w3:p2", tab_id: "w3:t1" }),
  ];
  const named = withNames({
    workspaces: [
      { workspace_id: "w1", label: "Web" },
      { workspace_id: "w2", label: "api" },
      { workspace_id: "w3", label: "Pair" },
      { workspace_id: "w4", label: "Designer" },
    ],
    tabs: [
      { tab_id: "w1:t1", workspace_id: "w1", label: "Designer" },
      {
        tab_id: "w2:t1",
        workspace_id: "w2",
        label: "api",
        label_derived_from: "room",
      },
      { tab_id: "w3:t1", workspace_id: "w3", label: "Duo" },
      { tab_id: "w4:t1", workspace_id: "w4", label: "Designer" },
    ],
    panes: [designer, core, ...pair, namedAlike],
    agents: [],
  });
  expect(named.tabs.map((tab) => tab.name)).toEqual([
    "Designer",
    "otter",
    "Duo",
    "Designer",
  ]);
  // Two agents at "Duo": the desk names neither.
  expect(named.panes.map((pane) => pane.name)).toEqual([
    "Designer",
    "otter",
    "scout",
    "claude",
    "Designer",
  ]);
});
