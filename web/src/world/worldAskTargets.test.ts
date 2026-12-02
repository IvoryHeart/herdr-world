import { expect, test } from "bun:test";
import { needsYouItems } from "./needsYou";
import { publishedNeedsYou } from "./testing/needsYouFixture";
import { townAskers } from "./town/townAskers";
import {
  askingKeysForWorld,
  askLeaves,
  asksForWorld,
  needsYouLeafIds,
} from "./worldAskTargets";
import type { WorldAsk } from "./worldAsks";
import type { WorldLeafObject } from "./worldObject";

// Where a question sits is World's (shared/needsYou.ts, its own tests);
// views only read the placement World published.
const ask: WorldAsk = {
  id: "q-example",
  at: 1,
  question: "Ship?",
  options: [],
  owner_only: true,
  actor: {
    verified: true,
    label: "Example",
    connection_id: "alpha",
    connection_generation: 2,
    pane_id: "w1:p1",
    terminal_id: "terminal-a",
  },
};
const leaf = {
  id: "alpha-agent",
  kind: "agent",
  connectionId: "alpha",
  generation: 2,
  terminalId: "terminal-a",
  pane: { pane_id: "w1:p1" },
  actionable: true,
  stale: false,
} as WorldLeafObject;
const world = { leaves: [leaf] };

test("a question marks the leaf World placed it on, and only while open", () => {
  const placed = publishedNeedsYou({ asks: [["q-example", 1, leaf]] });
  expect([...askingKeysForWorld([ask], world, placed)]).toEqual([
    "alpha-agent",
  ]);
  expect(asksForWorld([ask], world, placed).get("alpha-agent")?.id).toBe(
    "q-example",
  );
  // Unplaced by World: no leaf, whatever pane the question names.
  const unplaced = publishedNeedsYou({ asks: [["q-example", 1]] });
  expect(askingKeysForWorld([ask], world, unplaced).size).toBe(0);
  // Placed on a leaf these views leave out (another host's filter): none.
  expect(askLeaves([ask], { leaves: [] }, placed).size).toBe(0);
  // A question answered, dismissed or withdrawn since marks nothing.
  for (const closed of [
    { withdrawn: { at: 2 } },
    { dismissed: { at: 2, by: "owner" } },
    { answer: { text: "Yes", at: 2, by: "owner" } },
  ])
    expect(askLeaves([{ ...ask, ...closed }], world, placed).size).toBe(0);
});

test("several questions on one leaf: its mark stands for the oldest", () => {
  const second = { ...ask, id: "q-second", at: 5 };
  const placed = publishedNeedsYou({
    asks: [
      ["q-example", 1, leaf],
      ["q-second", 5, leaf],
    ],
  });
  expect([...askLeaves([ask, second], world, placed)]).toEqual([
    ["q-example", "alpha-agent"],
    ["q-second", "alpha-agent"],
  ]);
  expect(
    asksForWorld([ask, second], world, placed).get("alpha-agent")?.id,
  ).toBe("q-example");
});

test("Needs you, Town reception and Board place a core agent's ask on it", () => {
  const coreAsk: WorldAsk = {
    ...ask,
    id: "q-core",
    actor: { ...ask.actor, connection_id: "box", pane_id: "t3" },
  };
  const coreLeaf = {
    id: "box-agent",
    kind: "agent",
    connectionId: "box",
    generation: 4,
    terminalId: "t3",
    status: "blocked",
    pane: { pane_id: "t3" },
    actionable: false,
    viewOnly: "World can't open herdr-core terminals or chat with them yet",
    coreControl: true,
    stale: false,
  } as unknown as WorldLeafObject;
  const core = {
    leaves: [coreLeaf],
    nodeById: new Map([[coreLeaf.id, coreLeaf]]),
  } as never;
  const placed = publishedNeedsYou({ asks: [["q-core", 1, coreLeaf]] });
  expect(askLeaves([coreAsk], core, placed).get("q-core")).toBe("box-agent");
  // Board and Desk draw the ? on the leaf this map names.
  expect(asksForWorld([coreAsk], core, placed).get("box-agent")?.id).toBe(
    "q-core",
  );
  // Needs you: the ask item opens the core agent.
  const item = needsYouItems(core, [coreAsk], () => false, placed).find(
    (entry) => entry.kind === "asks",
  );
  expect(item?.kind === "asks" ? item.leaf?.id : null).toBe("box-agent");
  // Town reception names the agent as its desk does.
  const asker = townAskers(
    [coreAsk],
    core,
    {
      roster: [{ agent: { key: "box-agent", displayLabel: "builder" } }],
      paneRoster: [],
    } as never,
    placed,
  ).get("q-core");
  expect(asker).toEqual({ name: "builder", key: "box-agent", terminal: false });
});

test("the leaves needing you are World's: placed questions and published blocked agents", () => {
  const blocked = {
    ...leaf,
    id: "alpha-blocked",
    status: "blocked",
    pane: { pane_id: "w1:p2" },
  } as WorldLeafObject;
  const silent = {
    ...blocked,
    id: "alpha-unpublished",
    pane: { pane_id: "w1:p3" },
  } as WorldLeafObject;
  const both = { leaves: [leaf, blocked, silent] };
  const placed = publishedNeedsYou({
    asks: [["q-example", 1, leaf]],
    blocked: [blocked],
  });
  const asking = asksForWorld([ask], both, placed);
  // A blocked row World did not publish (a stale host's cache) is not one.
  expect([...needsYouLeafIds(asking, both, placed)]).toEqual([
    "alpha-agent",
    "alpha-blocked",
  ]);
  expect(needsYouLeafIds(new Map(), both, publishedNeedsYou({})).size).toBe(0);
});
