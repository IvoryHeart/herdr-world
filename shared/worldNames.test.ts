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

test("a desk is called by its one agent's given name, then its label, then its number", () => {
  const tab = { tab_id: "w1:t1", label: "desk", number: 2 };
  const shell = { pane_id: "w1:p2", tab_id: "w1:t1", agent: "" };
  expect(tabName(tab, [agent({ agent_name: "scout" }), shell], [])).toBe(
    "scout",
  );
  // An agent called by its harness does not name the desk.
  expect(tabName(tab, [agent()], [])).toBe("desk");
  // Two agents at one desk: the desk keeps its own label.
  expect(
    tabName(
      tab,
      [
        agent({ agent_name: "scout" }),
        agent({ pane_id: "w1:p3", agent_name: "otter" }),
      ],
      [],
    ),
  ).toBe("desk");
  expect(tabName({ ...tab, label: "" }, [], [])).toBe("Tab 2");
  expect(tabName({ tab_id: "w1:t9" }, [], [])).toBe("Tab");
});

test("withNames names copies of every row and each desk by its own panes", () => {
  const pane = agent({ agent_name: "scout" });
  const other = { pane_id: "w1:p9", tab_id: "w1:t2", agent: "", label: "logs" };
  const snapshot = {
    tabs: [
      { tab_id: "w1:t1", label: "desk" },
      { tab_id: "w1:t2", label: "shell" },
    ],
    panes: [pane, other],
    agents: [],
  };
  const named = withNames(snapshot);
  // Each desk is named by its own panes only: scout names w1:t1, not w1:t2.
  expect(named.tabs).toEqual([
    { tab_id: "w1:t1", label: "desk", name: "scout" },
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
