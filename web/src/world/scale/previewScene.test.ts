import { expect, test } from "bun:test";
import { workspaceColorKey } from "../../../../shared/terminalColor";
import { parseBinState } from "../bin/binStore";
import { readPublishedHosts } from "../spatial/publishedHosts";
import { syntheticScene, townScaleSceneRequested } from "./scaleScene";
import { SCENE_READ_ONLY, TownScaleRuntime } from "./sceneRuntime";
import {
  worldPreviewColours,
  worldPreviewConnections,
  worldPreviewGrouping,
  worldPreviewHostRecords,
  worldPreviewLimits,
} from "./previewScene";

test("?scene= picks the World preview or the Town scale scene", () => {
  expect(syntheticScene("?scene=world-preview")).toBe("world-preview");
  expect(syntheticScene("?scene=town-scale&x=1")).toBe("town-scale");
  expect(syntheticScene("?scene=other")).toBeNull();
  expect(syntheticScene("")).toBeNull();
  expect(townScaleSceneRequested("?scene=world-preview")).toBe(true);
});

test("the World preview has the prototype's hosts, rooms and every agent state", () => {
  const hosts = worldPreviewConnections(1_000_000);
  expect(hosts.map((host) => host.label)).toEqual([
    "studio",
    "buildbox",
    "atlas",
    "pi-lab",
  ]);
  const [studio, buildbox, atlas, pi] = hosts;
  expect(pi!.stale).toBe(true);
  expect(pi!.actionable).toBe(false);
  for (const host of [studio, buildbox, atlas]) {
    expect(host!.state).toBe("ready");
    expect(host!.actionable).toBe(true);
  }
  const rooms = hosts.flatMap((host) => host.snapshot?.workspaces ?? []);
  expect(rooms.map((room) => room.label)).toEqual([
    "storefront",
    "api",
    "design-system",
    "mobile",
    "docs",
    "infra",
    "evals",
    "ml-pipeline",
    "data-jobs",
    "sensors",
  ]);
  // Evals is a tower: more than six desks.
  expect(rooms.find((room) => room.label === "evals")!.tab_count).toBe(9);
  const panes = hosts.flatMap((host) => host.snapshot?.panes ?? []);
  const statuses = new Set(
    panes.filter((pane) => pane.agent).map((pane) => pane.agent_status),
  );
  expect([...statuses].sort()).toEqual(["blocked", "done", "idle", "working"]);
  expect(new Set(panes.map((pane) => pane.agent).filter(Boolean))).toEqual(
    new Set(["claude", "codex", "pi"]),
  );
  // Quiet agents last moved before the page loaded; shells sit beside agents.
  expect(panes.filter((pane) => pane.last_activity_at).length).toBe(4);
  expect(panes.some((pane) => !pane.agent)).toBe(true);
  // Every pane's identity is unique.
  expect(new Set(panes.map((pane) => pane.terminal_id)).size).toBe(
    panes.length,
  );
  expect(worldPreviewConnections(1_000_000)).toEqual(hosts);
});

test("the World preview's rooms keep their chosen colours, its bin parses and its fuel reads", async () => {
  const colours = worldPreviewColours();
  expect(colours[workspaceColorKey("scene-studio", "studio-storefront")]).toBe(
    "red",
  );
  expect(colours[workspaceColorKey("scene-buildbox", "buildbox-evals")]).toBe(
    "purple",
  );
  // The Pi lab's room keeps the default colour.
  expect(
    colours[workspaceColorKey("scene-pi-lab", "pi-lab-sensors")],
  ).toBeUndefined();
  expect(Object.keys(colours)).toHaveLength(9);

  const runtime = new TownScaleRuntime(() => 5_000, 1, "world-preview");
  expect(runtime.colours).toEqual(colours);
  const bin = runtime.binClient!;
  const listed = parseBinState(await bin.call("world.bin.list"))!;
  expect(listed.entries.map((entry) => entry.tab_id)).toEqual([
    "studio-storefront-images",
    "buildbox-docs-notes",
  ]);
  const panes = runtime
    .get()
    .flatMap((host) => host.snapshot?.panes ?? [])
    .map((pane) => pane.pane_id);
  for (const entry of listed.entries) expect(panes).toContain(entry.pane_id);
  const restored = parseBinState(
    await bin.call("world.bin.restore", { id: listed.entries[0]!.id }),
  )!;
  expect(restored.entries).toHaveLength(1);
  expect(restored.revision).toBe(listed.revision + 1);
  // The Town scale scene has no bin or colours of its own.
  const scale = new TownScaleRuntime(() => 5_000);
  expect(scale.binClient).toBeNull();
  expect(scale.colours).toEqual({});

  const limits = worldPreviewLimits(0);
  const atlasCodex = limits.find(
    (limit) =>
      limit.connection_id === "scene-atlas" && limit.harness === "codex",
  )!;
  expect(atlasCodex.reached).not.toBeNull();
  const studioClaude = limits.find(
    (limit) =>
      limit.connection_id === "scene-studio" && limit.harness === "claude",
  )!;
  expect(studioClaude.windows.map((window) => window.used_percent)).toEqual([
    62, 39,
  ]);
});

test("the World preview publishes its machines: one runtime connecting, one out of reach, one empty", () => {
  const records = worldPreviewHostRecords();
  const machines = readPublishedHosts(records);
  // Every record reads: none is dropped as malformed.
  expect(machines).toHaveLength(records.length);
  expect(
    machines.map((machine) => [machine.label, machine.type, machine.state]),
  ).toEqual([
    ["studio", "local", "ready"],
    ["buildbox", "ssh", "degraded"],
    ["atlas", "ssh", "ready"],
    ["pi-lab", "ssh", "unavailable"],
    ["edge", "ssh", "empty"],
  ]);
  const buildbox = machines[1]!;
  expect(
    buildbox.runtimes.map((runtime) => [runtime.kind, runtime.state]),
  ).toEqual([
    ["herdr", "ready"],
    ["herdr-core", "connecting"],
  ]);
  expect(machines[3]!.runtimes[0]!.stale).toBe(true);
  expect(machines[4]!.runtimes).toEqual([]);
  expect(machines[4]!.installable).toEqual([{ kind: "herdr", label: "Herdr" }]);
  // Each topology host belongs to exactly one machine.
  const ids = new Set(worldPreviewConnections().map((c) => c.connectionId));
  for (const id of ids)
    expect(
      machines.filter((machine) => machine.connection_ids.includes(id)),
    ).toHaveLength(1);
  const runtime = new TownScaleRuntime(() => 0, 1, "world-preview");
  expect(runtime.hostRecords).toEqual(records);
  expect(new TownScaleRuntime(() => 0).hostRecords).toEqual([]);
});

test("Studio is this machine: its rooms stand on the home island, and the scene shows its own grouping", () => {
  const grouping = worldPreviewGrouping();
  const local = grouping.groups.filter((group) => group.host === "local");
  expect(local).toHaveLength(1);
  expect(local[0]!.members.map((member) => member.connection_id)).toEqual([
    "scene-studio",
  ]);
  // Every other host is a machine of its own, never the home island, in
  // World's order (the default first, then by name).
  expect(
    grouping.groups
      .filter((group) => group.host !== "local")
      .map((group) => group.members[0]!.connection_id),
  ).toEqual(["scene-atlas", "scene-buildbox", "scene-pi-lab"]);
  const runtime = new TownScaleRuntime(() => 1_000_000, 0, "world-preview");
  expect(runtime.hostGrouping).toBe(runtime.hostGrouping);
  expect(runtime.hostGrouping?.groups[0]!.host).toBe("local");
  // The Town scale scene keeps World's grouping.
  expect(new TownScaleRuntime(() => 1_000_000, 0).hostGrouping).toBeUndefined();
});

test("Needs you lists the preview's asking, blocked and out-of-fuel agents on hosts in reach", () => {
  const runtime = new TownScaleRuntime(() => 1_000_000, 0, "world-preview");
  const set = runtime.needsYou!;
  expect(set).toBe(runtime.needsYou!);
  const panes = set.entries.map((entry) =>
    entry.kind === "blocked" ? entry.pane.paneId : "",
  );
  for (const desk of ["auth", "onboarding", "terraform"])
    expect(panes.some((pane) => pane.includes(`-${desk}-`))).toBe(true);
  expect(set.count).toBe(set.entries.length);
  // Working and finished agents, and the Pi lab out of reach, are not in it.
  expect(panes.some((pane) => pane.includes("-search-"))).toBe(false);
  expect(
    set.entries.some(
      (entry) =>
        entry.kind === "blocked" && entry.pane.connectionId === "scene-pi-lab",
    ),
  ).toBe(false);
  expect(new TownScaleRuntime(() => 1_000_000, 0).needsYou).toBeUndefined();
});

test("a scene refuses every write to World's Board document in the page", async () => {
  for (const scene of ["world-preview", "town-scale"] as const) {
    const runtime = new TownScaleRuntime(() => 1_000_000, 0, scene);
    const result = await runtime.boardClient.call("world.board.patch", {
      ops: [{ op: "desk.rank", key: "scene-studio:tab", rank: 0 }],
    });
    expect(result).toEqual({ conflict: SCENE_READ_ONLY });
  }
});
