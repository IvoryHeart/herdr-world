import { expect, test } from "bun:test";
import { usageRunForPane, usageRunList } from "../../../../shared/usageDerived";
import { townFuelGauges, townFuelNotes } from "../town/townLimits";
import { type UsageFixturePane, usageFixture } from "./usageFixture";

const NOW = Date.UTC(2026, 10, 18, 12);
const runs = (panes: UsageFixturePane[] = []) =>
  usageRunList(
    usageFixture(NOW, "busy", { group_by: "run", window: "7d" }, panes).rows,
  );
const pane = (paneId: string, harness: string): UsageFixturePane => ({
  connectionId: "conn-example",
  generation: 3,
  paneId,
  harness,
});

test("the fixture's runs still going take the page's agent panes, a matching harness first", () => {
  const panes = [pane("p-codex", "codex"), pane("p-claude", "claude")];
  const list = runs(panes);
  const codex = usageRunForPane(list, panes[0]!);
  const claude = usageRunForPane(list, panes[1]!);
  expect(codex?.run.harness).toBe("codex");
  expect(codex?.run.live).toBe(true);
  expect(claude?.run.harness).toBe("claude");
  expect(claude?.run.live).toBe(true);
  // A finished run keeps no pane; the rest keep synthetic ones.
  expect(
    list.filter((row) => row.identity?.connection_id === "conn-example"),
  ).toHaveLength(2);
  expect(
    list.filter((row) => !row.run.live).every((row) => !row.identity?.pane_id),
  ).toBe(true);
});

test("a pane with no matching harness still takes a run still going", () => {
  const only = pane("p-gemini", "gemini");
  expect(usageRunForPane(runs([only]), only)?.run.live).toBe(true);
});

test("with no agent panes the fixture keeps its synthetic panes", () => {
  const list = runs();
  expect(list.every((row) => row.identity?.connection_id === "fixture")).toBe(
    true,
  );
  expect(
    usageRunForPane(list, {
      connectionId: "conn-example",
      generation: 3,
      paneId: "p-codex",
    }),
  ).toBeNull();
});

test("the sign-in switch shows Claude needing a sign-in and Codex from its account read", () => {
  const limits = usageFixture(NOW, "signin", {
    group_by: "run",
    window: "7d",
  }).limits;
  const gauges = townFuelGauges(limits, NOW);
  // Neither zero nor full: Claude has no gauge, only the sign-in note.
  expect(gauges.map((gauge) => gauge.harness)).toEqual(["codex"]);
  expect(gauges[0]?.source).toBe("Codex account");
  expect(townFuelNotes(limits, gauges)).toEqual([
    expect.objectContaining({ harness: "claude", kind: "sign-in" }),
  ]);
});
