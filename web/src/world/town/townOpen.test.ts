import { expect, test } from "bun:test";
import {
  type FixturePane,
  fixtureHost,
  fixtureWorld,
} from "../board/boardFixture";
import { projectWorldOffice } from "../herdrOfficeProjection";
import { townModelFromProjection, townAttention } from "./townModel";
import {
  inspectTownTerminal,
  openPeekTerminal,
  openTownDeskMate,
  townDeskCardOpens,
  townDeskMates,
  townDeskEmptyReason,
  townDeskOpenKey,
  townDeskOpensAtOnce,
  townDeskPress,
  townTargetActionable,
} from "../spatial/press";

function office(stale: boolean, status: "working" | "done" = "working") {
  return projectWorldOffice(
    fixtureWorld([
      fixtureHost(
        "synthetic-a",
        [{ label: "Room", tabs: [{ label: "Desk", panes: [[status]] }] }],
        { stale },
      ),
    ]),
    0,
  );
}

test("cached agents, panes and desks cannot dispatch a live terminal action", async () => {
  for (const stale of [true, false]) {
    const projection = office(stale);
    const calls: string[] = [];
    const keys = [
      projection.roster[0]!.agent.key,
      projection.paneRoster[0]!.device.key,
      projection.deskRoster[0]!.desk.key,
    ];
    for (const key of keys) {
      expect(townTargetActionable(projection, key)).toBe(!stale);
      await inspectTownTerminal(projection, key, (id) => {
        calls.push(id);
      });
    }
    expect(calls).toHaveLength(stale ? 0 : 3);
    // A live desk opens on the first touch; a cached one shows its card.
    expect(townDeskOpensAtOnce(projection, keys[2]!)).toBe(!stale);
  }
});

test("a live herdr-core agent opens in the Inspector though World cannot review it", async () => {
  for (const stale of [false, true]) {
    const projection = office(false);
    const entry = projection.roster[0]!;
    // As officeAgent projects one: World only watches it, coreChat while live.
    projection.roster[0] = {
      ...entry,
      agent: {
        ...entry.agent,
        canOpenInSpaces: false,
        stale,
        coreChat: stale ? undefined : true,
      },
    };
    const key = entry.agent.key;
    // Every Town open admits it while live (#1006).
    expect(townTargetActionable(projection, key)).toBe(!stale);
    const calls: string[] = [];
    await inspectTownTerminal(projection, key, (id) => {
      calls.push(id);
    });
    expect(calls).toEqual(stale ? [] : [entry.agent.nodeId]);
  }
});

test("Town keeps cached agents without presenting current work or urgent reception", () => {
  const projection = office(true);
  const model = townModelFromProjection(projection);
  const agent = [...model.agents.values()][0]!;
  expect(agent.stale).toBe(true);
  expect(agent.semanticStatus).toBe("unknown");
  expect(townAttention(model)).toHaveLength(0);
  expect([...model.roomCounts.values()][0]!.working).toBe(0);
  expect([...model.roomCounts.values()][0]!.unknown).toBe(1);
  // World published the stale rule (shared/agentStatus.ts).
  expect(projection.roster[0]!.agent.semanticStatus).toBe("unknown");
});

function deskOffice(panes: FixturePane[]) {
  return projectWorldOffice(
    fixtureWorld([
      fixtureHost("synthetic-a", [
        { label: "Room", tabs: [{ label: "Desk", panes }] },
      ]),
    ]),
    0,
  );
}

function withPane(
  projection: ReturnType<typeof deskOffice>,
  index: number,
  patch: Partial<ReturnType<typeof deskOffice>["paneRoster"][number]["device"]>,
) {
  const entry = projection.paneRoster[index]!;
  projection.paneRoster[index] = {
    ...entry,
    device: { ...entry.device, ...patch },
  };
  return entry.device;
}

test("a desk opens its one pane, else the focused, else the latest active one", () => {
  const single = deskOffice([["unknown", false]]);
  const deskKey = single.deskRoster[0]!.desk.key;
  expect(townDeskOpenKey(single, deskKey)).toBe(
    single.paneRoster[0]!.device.key,
  );

  const two = deskOffice([
    ["unknown", false],
    ["unknown", false],
  ]);
  const twoDesk = two.deskRoster[0]!.desk.key;
  const [first, second] = two.paneRoster.map(({ device }) => device);
  // Nothing to go by: the first pane, as before.
  expect(townDeskOpenKey(two, twoDesk)).toBe(first!.key);
  withPane(two, 1, { focused: true });
  expect(townDeskOpenKey(two, twoDesk)).toBe(second!.key);
  withPane(two, 1, { focused: undefined, lastActivityAt: 5 });
  withPane(two, 0, { lastActivityAt: 9 });
  expect(townDeskOpenKey(two, twoDesk)).toBe(first!.key);
});

test("the focused pane wins a desk tap, then an agent that needs you; a crowded desk with nothing focused asks", () => {
  for (const status of ["blocked", "done"] as const) {
    const mixed = deskOffice([
      ["unknown", false],
      [status, true],
    ]);
    const deskKey = mixed.deskRoster[0]!.desk.key;
    const shellIndex = mixed.paneRoster.findIndex(
      ({ device }) => !device.agentKey,
    );
    // Nothing focused: the agent that needs you, though the shell was
    // active last.
    const shell = withPane(mixed, shellIndex, { lastActivityAt: 9 });
    expect(townDeskOpenKey(mixed, deskKey)).toBe(mixed.roster[0]!.agent.key);
    // The focused shell wins over the unfocused agent.
    withPane(mixed, shellIndex, { focused: true });
    expect(townDeskOpenKey(mixed, deskKey)).toBe(shell.key);
  }

  const crowded = deskOffice([
    ["unknown", false],
    ["unknown", false],
  ]);
  const desk = crowded.deskRoster[0]!;
  crowded.deskRoster[0] = {
    ...desk,
    desk: { ...desk.desk, observedPaneCount: 5 },
  };
  expect(townDeskOpenKey(crowded, desk.desk.key)).toBe(null);
  const focused = withPane(crowded, 1, { focused: true });
  expect(townDeskOpenKey(crowded, desk.desk.key)).toBe(focused.key);
});

test("only a shown table that opens nothing at once takes a card, and a second tap closes it", () => {
  const cached = office(true);
  const deskKey = cached.deskRoster[0]!.desk.key;
  const shown = new Set(["room"]);
  expect(townDeskCardOpens(cached, deskKey, null, "room", shown)).toBe(true);
  expect(townDeskCardOpens(cached, deskKey, deskKey, "room", shown)).toBe(
    false,
  );
  expect(townDeskCardOpens(cached, deskKey, null, "other", shown)).toBe(false);
  expect(townDeskCardOpens(cached, null, null, "room", shown)).toBe(false);
  const live = office(false);
  const liveDesk = live.deskRoster[0]!.desk.key;
  expect(townDeskCardOpens(live, liveDesk, null, "room", shown)).toBe(false);
});

test("a tap on an empty desk explains itself instead of doing nothing", () => {
  const desk = (panes: FixturePane[], stale = false) =>
    projectWorldOffice(
      fixtureWorld([
        fixtureHost(
          "synthetic-a",
          [{ label: "Room", tabs: [{ label: "Desk", panes }] }],
          { stale },
        ),
      ]),
      0,
    );
  const empty = desk([]);
  const key = empty.deskRoster[0]!.desk.key;
  expect(townDeskOpenKey(empty, key)).toBeNull();
  expect(townDeskEmptyReason(empty, key)).toBe(
    "Nothing to open: this desk has no terminal. Its tab is empty, or its terminal has ended.",
  );
  const cached = desk([["working"]], true);
  expect(townDeskEmptyReason(cached, cached.deskRoster[0]!.desk.key)).toContain(
    "can't be reached right now",
  );
  // A desk with a terminal opens it; there is nothing to explain.
  const live = desk([["working"]]);
  expect(townDeskEmptyReason(live, live.deskRoster[0]!.desk.key)).toBeNull();
  expect(townDeskEmptyReason(live, "no-such-desk")).toBeNull();
});

test("a desk press, the same in Town and the World view: open its pane, list a crowded desk, or say why nothing opens", () => {
  const live = office(false);
  const liveDesk = live.deskRoster[0]!.desk.key;
  expect(townDeskPress(live, liveDesk)).toEqual({
    kind: "open",
    key: townDeskOpenKey(live, liveDesk)!,
  });
  // A cached desk never opens: its agent is history only.
  const cached = office(true);
  expect(townDeskPress(cached, cached.deskRoster[0]!.desk.key)).toEqual({
    kind: "none",
    reason: null,
  });
  // An empty tab's desk says why it opens nothing.
  const empty = projectWorldOffice(
    fixtureWorld([
      fixtureHost("synthetic-a", [
        { label: "Room", tabs: [{ label: "Desk", panes: [] }] },
      ]),
    ]),
    0,
  );
  const emptyDesk = empty.deskRoster[0]!.desk.key;
  expect(townDeskPress(empty, emptyDesk)).toEqual({
    kind: "none",
    reason: townDeskEmptyReason(empty, emptyDesk),
  });
  const crowded = deskOffice([
    ["unknown", false],
    ["unknown", false],
  ]);
  const desk = crowded.deskRoster[0]!;
  crowded.deskRoster[0] = {
    ...desk,
    desk: { ...desk.desk, observedPaneCount: 5 },
  };
  expect(townDeskPress(crowded, desk.desk.key)).toEqual({ kind: "choose" });
  expect(townDeskPress(live, "no-such-desk")).toEqual({
    kind: "none",
    reason: null,
  });
});

test("the peek's Terminal, in Town and the World view: a finish is marked reviewed, a stale agent never opens, a watched one opens as it is", async () => {
  for (const stale of [false, true]) {
    const projection = office(stale, "done");
    const agent = projection.roster[0]!.agent;
    const opened: string[] = [];
    const reviewed: string[] = [];
    await openPeekTerminal(
      projection,
      agent,
      (id) => void opened.push(id),
      (done) => void reviewed.push(done.key),
    );
    expect(opened).toEqual(stale ? [] : [agent.nodeId]);
    expect(reviewed).toEqual(stale ? [] : [agent.key]);
  }
  // Town only watches it: it opens as it is, and nothing is reviewed.
  const projection = office(false, "done");
  const agent = {
    ...projection.roster[0]!.agent,
    viewOnly: { watch: true } as never,
  };
  const opened: string[] = [];
  const reviewed: string[] = [];
  await openPeekTerminal(
    projection,
    agent,
    (id) => void opened.push(id),
    (done) => void reviewed.push(done.key),
  );
  expect(opened).toEqual([agent.nodeId]);
  expect(reviewed).toEqual([]);
});

test("an agent's peek lists every other pane at its desk, in tab order, each with its state and its own terminal, in Town and the World view", async () => {
  const projection = deskOffice([["working"], ["done"], ["unknown", false]]);
  const [working, done] = projection.paneRoster.map(({ device }) => device);
  const shell = projection.paneRoster[2]!.device;
  expect(shell.agentKey).toBeUndefined();
  const agentOf = (key: string | undefined) =>
    projection.roster.find((x) => x.agent.key === key)!.agent;
  const mates = townDeskMates(projection, agentOf(working!.agentKey));
  expect(
    mates.map((mate) => [
      mate.key,
      mate.agent?.semanticStatus ?? null,
      mate.open,
    ]),
  ).toEqual([
    [done!.agentKey!, "done", true],
    [shell.key, null, true],
  ]);
  expect(mates[1]!.label).toBe(shell.displayLabel);
  // The finished one opens as its own peek's Terminal does, marked reviewed;
  // the shell opens its pane.
  const opened: string[] = [];
  const reviewed: string[] = [];
  for (const mate of mates)
    await openTownDeskMate(
      projection,
      mate.key,
      (id) => void opened.push(id),
      (agent) => void reviewed.push(agent.key),
    );
  expect(opened).toEqual([agentOf(done!.agentKey).nodeId, shell.nodeId]);
  expect(reviewed).toEqual([done!.agentKey!]);
  // An agent alone at its desk lists nothing.
  const alone = deskOffice([["working"]]);
  expect(townDeskMates(alone, alone.roster[0]!.agent)).toEqual([]);
});
