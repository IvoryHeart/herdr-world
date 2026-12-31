import { expect, test } from "bun:test";
import { publishedViewFacts } from "./snapshot-view-facts";
import type { WorldConnectionSnapshot } from "./snapshot-types";
import type { PublishedDeskColumn } from "../../../shared/deskPublication";

const connection = (id: string): WorldConnectionSnapshot => ({
  connection_id: id,
  label: id,
  generation: 1,
  snapshot_generation: 1,
  state: "ready",
  stale: false,
  actionable: true,
  source: "test",
  is_default: false,
  snapshot: {
    workspaces: [],
    tabs: [],
    agents: [],
    coverage: {} as never,
    watch_admission: {} as never,
    panes: [
      { pane_id: "p", terminal_id: "t", workspace_id: "w", tab_id: "desk" },
    ],
  },
});
const column = (id: string): PublishedDeskColumn => ({
  connection_id: id,
  connection_generation: 1,
  terminal_id: "t",
  pane_id: "p",
  column: "review",
  reviewed: false,
  order: 0,
  since: 1,
  handoff_id: "stop",
});

test("side facts retain topology identity even when another host or a column changes", () => {
  const hosts = [connection("a"), connection("b")];
  const columns = [column("a"), column("b")];
  const first = publishedViewFacts(hosts, undefined, columns).connections;
  const same = publishedViewFacts(
    hosts,
    undefined,
    columns.map((row) => ({ ...row })),
  ).connections;
  expect(same[0]!.snapshot).toBe(first[0]!.snapshot);
  expect(same[1]!.snapshot).toBe(first[1]!.snapshot);
  const reviewed = publishedViewFacts(hosts, undefined, [
    { ...columns[0]!, reviewed: true },
    columns[1]!,
  ]).connections;
  expect(reviewed[0]!.snapshot).toBe(first[0]!.snapshot);
  expect(reviewed[0]!.desk_columns?.[0]).toMatchObject({ reviewed: true });
  expect(reviewed[1]!.snapshot).toBe(first[1]!.snapshot);
  expect(hosts[0]!.snapshot!.panes[0]).not.toHaveProperty("desk");
});

test("retired authority updates side facts and refusal reasons without replacing topology", () => {
  const host = connection("a");
  const first = publishedViewFacts([host], undefined, []).connections[0]!;
  const retired = publishedViewFacts(
    [{ ...host, generation: 2 }],
    undefined,
    [],
  ).connections[0]!;
  expect(retired.snapshot).toBe(first.snapshot);
  expect(retired.pane_actions?.p).toEqual([
    {
      id: "open-terminal",
      label: "Open terminal",
      why: expect.stringContaining("reconnected"),
    },
    {
      id: "move-desk",
      label: "Move desk",
      why: expect.stringContaining("reconnected"),
    },
  ]);
});
