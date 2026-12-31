import { expect, test } from "bun:test";
import type { Pane, Tab, Workspace } from "../../types";
import {
  prepareWorldOffice,
  projectWorldOffice,
  TOWN_PRESENTATION_BOUNDS,
} from "../herdrOfficeProjection";
import { officeReadModel } from "../officeReadModel";
import type { WorldRuntimeConnection } from "../runtimeStore";
import {
  publishedFinished,
  publishedNeedsYou,
} from "../testing/needsYouFixture";
import { publishedWorldObject as readWorldObject } from "../testing/publishedNames";
import { townCalls } from "../town/townSummary";
import { townWaiting, withTownWaiting } from "./waiting";

/** One synthetic host: one workspace, one agent per tab, given statuses. */
async function town(statuses: string[]) {
  const workspaces: Workspace[] = [
    {
      workspace_id: "w1",
      number: 1,
      label: "orbit",
      focused: true,
      pane_count: statuses.length,
      tab_count: statuses.length,
      active_tab_id: "w1:t0",
      agent_status: "working",
    },
  ];
  const tabs: Tab[] = [];
  const panes: Pane[] = [];
  statuses.forEach((status, index) => {
    const tabId = `w1:t${index}`;
    tabs.push({
      tab_id: tabId,
      workspace_id: "w1",
      number: index + 1,
      label: `Tab ${index + 1}`,
      focused: index === 0,
      pane_count: 1,
      agent_status: status,
    });
    panes.push({
      pane_id: `${tabId}:p`,
      terminal_id: `term-${tabId}`,
      workspace_id: "w1",
      tab_id: tabId,
      focused: true,
      agent: "claude",
      agent_status: status,
      last_activity_at: 1_000 * (index + 1),
      revision: 1,
    });
  });
  const connection: WorldRuntimeConnection = {
    connectionId: "studio",
    label: "studio",
    source: "saved-profile",
    isDefault: true,
    state: "ready",
    generation: 1,
    snapshotGeneration: 1,
    stale: false,
    actionable: true,
    snapshot: { workspaces, tabs, panes, agents: [] },
  };
  const world = readWorldObject([connection], "studio");
  await prepareWorldOffice(world);
  const office = projectWorldOffice(world, 1, null, TOWN_PRESENTATION_BOUNDS);
  const leaf = (index: number) =>
    world.leaves.find((each) => each.pane.pane_id === `w1:t${index}:p`)!;
  return { world, office, leaf };
}

test("reception follows World's order: blocked agents first, then finished ones", async () => {
  const { world, office, leaf } = await town([
    "blocked",
    "idle",
    "blocked",
    "done",
    "working",
  ]);
  // World published the third agent blocked first, and the fourth agent
  // finished before the second.
  const needsYou = publishedNeedsYou({ blocked: [leaf(2), leaf(0)] });
  needsYou.entries[0] = { ...needsYou.entries[0]!, at: 500 };
  const waiting = townWaiting(
    needsYou,
    publishedFinished([[leaf(3), 700], leaf(1)]),
    world,
  );
  const shown = withTownWaiting(office, waiting);
  const calls = townCalls(shown.roster);
  // An agent World gave no time shows none: no page invents when it began.
  expect(calls.map((call) => [call.agent.key, call.kind, call.since])).toEqual([
    [leaf(2).id, "blocked", 500],
    [leaf(0).id, "blocked", undefined],
    [leaf(3).id, "done", 700],
    [leaf(1).id, "done", undefined],
  ]);
  // The idle agent World published finished is presented done, everywhere
  // Town reads the office.
  expect(officeReadModel(shown).agentOf(leaf(1).id)?.semanticStatus).toBe(
    "done",
  );
  // A copy of the same publication gives the same presentation, as in
  // another browser or after a reload.
  const again = townWaiting(
    structuredClone(needsYou),
    publishedFinished([[leaf(3), 700], leaf(1)]),
    world,
  );
  const row = ({ agent }: (typeof shown.roster)[number]) => [
    agent.key,
    agent.semanticStatus,
    agent.receptionOrder,
    agent.waitingSince,
  ];
  expect(withTownWaiting(office, again).roster.map(row)).toEqual(
    shown.roster.map(row),
  );
});

test("a done agent World no longer publishes finished is quiet, until World publishes nothing", async () => {
  const { world, office, leaf } = await town(["done", "idle"]);
  const needsYou = publishedNeedsYou({});
  // Its finish is reviewed: World publishes an empty finished set.
  const reviewed = withTownWaiting(
    office,
    townWaiting(needsYou, publishedFinished([]), world),
  );
  expect(reviewed.roster.map(({ agent }) => agent.semanticStatus)).toEqual([
    "idle",
    "idle",
  ]);
  expect(townCalls(reviewed.roster)).toEqual([]);
  expect(officeReadModel(reviewed).agentOf(leaf(0).id)?.semanticStatus).toBe(
    "idle",
  );
  // A World without the finished set (an older service): Herdr's status
  // stands, and the office is returned as it is.
  expect(withTownWaiting(office, townWaiting(needsYou, undefined, world))).toBe(
    office,
  );
});
