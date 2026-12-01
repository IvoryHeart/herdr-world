import { expect, test } from "bun:test";
import { groupSnapshotObservations } from "../server/src/world/group-observations";
import { agentAddress, type Group } from "./groups";
import { buildGroupViews } from "./groupViews";
import {
  interestKey,
  type GroupInterest,
  type StoredInterest,
} from "./interest";
import {
  NO_INTEREST,
  parseWorldInterest,
  publishedInterest,
} from "./worldInterest";

/** One host listing `terminal` seated by the codex agent `name`. */
function host(
  terminal = "terminal-1",
  name = "builder",
  live: { stale?: boolean; actionable?: boolean } = {},
) {
  return {
    connection_id: "connection-a",
    generation: 1,
    snapshot_generation: 1,
    state: "ready" as const,
    stale: live.stale ?? false,
    actionable: live.actionable ?? true,
    snapshot: {
      workspaces: [{ workspace_id: "room-1", label: "Room" }],
      tabs: [{ tab_id: "tab-1", workspace_id: "room-1", label: "Desk" }],
      panes: [
        {
          pane_id: "pane-1",
          terminal_id: terminal,
          tab_id: "tab-1",
          workspace_id: "room-1",
          agent: "codex",
        },
      ],
      agents: [
        { pane_id: "pane-1", terminal_id: terminal, agent: "codex", name },
      ],
    },
  };
}

const chatPod: Group = {
  id: "chat",
  name: "Chat",
  kind: "pod",
  created_at: 1,
  members: [
    {
      ref: agentAddress("connection-a", "builder"),
      roles: ["builder"],
      joined_at: 1,
    },
  ],
};

function publish(
  stored: {
    interest?: Record<string, StoredInterest>;
    group_interest?: Record<string, GroupInterest>;
  },
  connections: ReturnType<typeof host>[],
  groups: Group[] = [chatPod],
) {
  let built = 0;
  const value = publishedInterest(
    stored,
    () => {
      built++;
      return buildGroupViews(groups, groupSnapshotObservations(connections));
    },
    connections,
  );
  return { value, built };
}

const key = (terminal: string) => interestKey("connection-a", terminal);

test("nothing stored publishes no interest and reads no groups or panes", () => {
  const { value, built } = publish({}, [host()]);
  expect(value).toBe(NO_INTEREST);
  expect(built).toBe(0);
});

test("an agent's own choice wins and is published as its override", () => {
  const { value, built } = publish(
    { interest: { [key("terminal-1")]: "muted" } },
    [host()],
  );
  expect(built).toBe(0);
  expect(value.terminals[key("terminal-1")]).toMatchObject({
    value: "muted",
    override: "muted",
  });
  expect(value.any_focused).toBe(false);
});

test("a Pod's Focus follows its agent to a new terminal, without copying it as the terminal's own", () => {
  const stored = { group_interest: { chat: "focused" as const } };
  const first = publish(stored, [host()]).value;
  expect(first.terminals[key("terminal-1")]?.value).toBe("focused");
  expect(first.terminals[key("terminal-1")]?.override).toBeUndefined();
  expect(first.groups).toEqual({ chat: "focused" });
  expect(first.any_focused).toBe(true);
  // The agent restarted in another terminal: the Pod's intent follows it.
  const moved = publish(stored, [host("replacement-terminal")]).value;
  expect(moved.terminals[key("replacement-terminal")]?.value).toBe("focused");
  expect(moved.any_focused).toBe(true);
  // An explicit Watch beats the Pod's Focus.
  const watched = publish(
    { ...stored, interest: { [key("terminal-1")]: "watching" } },
    [host()],
  ).value;
  expect(watched.terminals[key("terminal-1")]).toMatchObject({
    value: "watching",
    override: "watching",
  });
  expect(watched.any_focused).toBe(false);
});

test("a focus counts only while World can reach its terminal", () => {
  const stored = { interest: { [key("terminal-1")]: "focused" as const } };
  expect(publish(stored, [host()]).value.any_focused).toBe(true);
  // Its host cached or unleased, removed, or the terminal gone.
  expect(
    publish(stored, [host("terminal-1", "builder", { stale: true })]).value
      .any_focused,
  ).toBe(false);
  expect(
    publish(stored, [host("terminal-1", "builder", { actionable: false })])
      .value.any_focused,
  ).toBe(false);
  expect(publish(stored, []).value.any_focused).toBe(false);
  expect(publish(stored, [host("terminal-2")]).value.any_focused).toBe(false);
  // The focus itself stays stored and published for when the host is back.
  expect(publish(stored, []).value.terminals[key("terminal-1")]?.value).toBe(
    "focused",
  );
});

test("the published value parses back, dropping malformed entries", () => {
  const { value } = publish(
    {
      interest: { [key("terminal-1")]: "muted" },
      group_interest: { chat: "focused" },
    },
    [host()],
  );
  expect(parseWorldInterest(JSON.parse(JSON.stringify(value)))).toEqual(value);
  expect(
    parseWorldInterest({
      terminals: {
        good: { value: "focused", description: "Focused" },
        bad: { value: "loud", description: "x" },
        none: { value: "muted" },
      },
      groups: { a: "muted", b: "watching" },
      any_focused: "yes",
    }),
  ).toEqual({
    terminals: { good: { value: "focused", description: "Focused" } },
    groups: { a: "muted" },
    any_focused: false,
  });
  expect(parseWorldInterest(null)).toBeUndefined();
  expect(parseWorldInterest({ terminals: [] })).toBeUndefined();
});
