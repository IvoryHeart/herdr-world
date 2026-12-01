import { expect, test } from "bun:test";
import { agentAddress, type Group } from "./groups";
import {
  buildGroupViews,
  withGroupWork,
  type GroupConnectionObservation,
  type GroupWorkSources,
} from "./groupViews";
import type { Relation, TerminalRef } from "./relations";
import {
  NO_GROUPS,
  parseWorldGroups,
  publishedGroups,
  teamsOf,
} from "./worldGroups";

const ref = (terminal: string): TerminalRef => ({
  connection_id: "connection-a",
  terminal_id: terminal,
});
const relation = (a: string, b: string, strength = 1): Relation => ({
  key: `${a}-${b}`,
  a: ref(a),
  b: ref(b),
  evidence: [
    {
      kind: "manual",
      sor: "world",
      source: "team",
      observed_at: null,
      current: strength > 0,
    },
  ],
  strength,
});
const host: GroupConnectionObservation = {
  connectionId: "connection-a",
  generation: 3,
  current: true,
  rooms: [{ id: "room-1", label: "Workshop" }],
  desks: [{ id: "tab-1", roomId: "room-1", label: "Review" }],
  terminals: [
    {
      terminalId: "terminal-1",
      paneId: "pane-1",
      roomId: "room-1",
      deskId: "tab-1",
      name: "builder",
      status: "working",
      sessionFingerprint: "session-a",
    },
  ],
};
const pod: Group = {
  id: "chat",
  kind: "pod",
  name: "Chat",
  created_at: 1,
  members: [
    {
      ref: agentAddress("connection-a", "builder"),
      roles: ["builder"],
      joined_at: 1,
    },
  ],
};

test("relations join into teams through any chain, keyed by their first terminal", () => {
  const teams = teamsOf([
    relation("t3", "t2"),
    relation("t2", "t1"),
    relation("t8", "t9", 0),
  ]);
  expect(teams.map((team) => team.key)).toEqual([
    "connection-a\u0000t1",
    "connection-a\u0000t8",
  ]);
  expect(teams[0]!.terminals.map((end) => end.terminal_id)).toEqual([
    "t1",
    "t2",
    "t3",
  ]);
  expect(teams.map((team) => team.current)).toEqual([true, false]);
  // The same relations in another order make the same teams.
  expect(
    teamsOf([
      relation("t8", "t9", 0),
      relation("t1", "t2"),
      relation("t2", "t3"),
    ]),
  ).toEqual(teams);
  expect(teamsOf([])).toEqual([]);
});

test("World publishes the group views and teams once, and nothing when there are none", () => {
  expect(publishedGroups([], [], [])).toBe(NO_GROUPS);
  // A host's rooms and desks are groups too, without any saved Team or Pod.
  expect(publishedGroups([], [host], []).views.length).toBeGreaterThan(0);
  const groups = publishedGroups([pod], [host], [relation("t1", "t2")]);
  expect(groups.views).toEqual(buildGroupViews([pod], [host]));
  expect(groups.teams).toEqual(teamsOf([relation("t1", "t2")]));
  // Published views carry no work; a reader joins its own sources.
  const chat = groups.views.find((view) => view.id === "chat")!;
  expect(chat.terminals).toHaveLength(1);
  expect(chat.openPullRequests).toEqual([]);
  expect(chat.workState).toBe("unknown");
  // Joined with the sources, they are the views the window built before.
  const sources = {
    items: [
      {
        key: "github:pr:example/project#1",
        source: "github",
        kind: "pull_request",
        ref: "example/project#1",
        title: "Example change",
        url: "https://github.com/example/project/pull/1",
        lane: "review",
        status: "OPEN",
        roles: ["author"],
        updatedAt: 1,
      },
    ],
    links: [
      {
        itemKey: "github:pr:example/project#1",
        connectionId: "connection-a",
        generation: 3,
        paneId: "pane-1",
        sessionFingerprint: "session-a",
        via: "branch",
      },
    ],
    sources: [{ id: "github", state: "connected" }],
  } as unknown as GroupWorkSources;
  const joined = withGroupWork(groups.views, sources);
  expect(joined).toEqual(buildGroupViews([pod], [host], sources));
  expect(
    joined.find((view) => view.id === "chat")!.openPullRequests,
  ).toHaveLength(1);
});

test("the published groups parse back, dropping malformed entries", () => {
  const groups = publishedGroups([pod], [host], [relation("t1", "t2")]);
  expect(parseWorldGroups(JSON.parse(JSON.stringify(groups)))).toEqual(groups);
  expect(
    parseWorldGroups({
      views: [{ key: "x" }, ...groups.views],
      teams: [
        { key: "k", terminals: [ref("t1"), { connection_id: 1 }] },
        { terminals: [] },
      ],
    }),
  ).toEqual({
    views: groups.views,
    teams: [{ key: "k", terminals: [ref("t1")], current: false }],
  });
  expect(parseWorldGroups(null)).toBeUndefined();
  expect(parseWorldGroups({ views: [] })).toBeUndefined();
});
