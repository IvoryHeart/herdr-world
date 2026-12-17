import { expect, test } from "bun:test";
import { workspaceColorKey } from "../../../../shared/terminalColor";
import { parseBinState } from "../bin/binStore";
import { parseLauncherCatalog } from "../agentProfiles";
import { readPublishedHosts } from "../spatial/publishedHosts";
import type { WorldAsk } from "../worldAsks";
import {
  syntheticScene,
  townScaleConnections,
  townScaleSceneRequested,
} from "./scaleScene";
import { SCENE_READ_ONLY, TownScaleRuntime } from "./sceneRuntime";
import {
  worldPreviewColours,
  worldPreviewConnections,
  worldPreviewGrouping,
  worldPreviewHostRecords,
  worldPreviewProfiles,
  worldPreviewLimits,
} from "./previewFixture";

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
  // World is still reading Buildbox's reach; the others publish none.
  expect(
    grouping.groups.flatMap((group) =>
      group.reach ? [[group.members[0]!.connection_id, group.reach.state]] : [],
    ),
  ).toEqual([["scene-buildbox", "reading"]]);
  const runtime = new TownScaleRuntime(() => 1_000_000, 0, "world-preview");
  expect(runtime.hostGrouping).toBe(runtime.hostGrouping);
  expect(runtime.hostGrouping?.groups[0]!.host).toBe("local");
  // The Town scale scene keeps World's grouping.
  expect(new TownScaleRuntime(() => 1_000_000, 0).hostGrouping).toBeUndefined();
});

test("Needs you lists the preview's asks as questions and its blocked and out-of-fuel agents, each in its own words, on hosts in reach", async () => {
  const runtime = new TownScaleRuntime(() => 1_000_000, 0, "world-preview");
  const set = runtime.needsYou!;
  expect(set).toBe(runtime.needsYou!);
  const where = (entry: (typeof set.entries)[number]) =>
    `${entry.kind}:${entry.pane?.paneId ?? ""}`;
  expect(set.entries.map(where)).toEqual([
    "ask:studio-api-auth-p0",
    "ask:buildbox-mobile-onboarding-p0",
    "blocked:buildbox-infra-terraform-p0",
    "blocked:atlas-ml-pipeline-eval-p0",
  ]);
  expect(set.count).toBe(4);
  expect(set.byConnection["scene-buildbox"]).toEqual({ asks: 1, blocked: 1 });
  // The asks are the prototype's questions, with their choices.
  const client = runtime.asksClient!;
  const open = (await client.call("world.asks.get")) as {
    asks: readonly WorldAsk[];
  };
  const asks = new Map(open.asks.map((ask) => [ask.actor.label, ask]));
  expect(asks.get("auth")!.options).toEqual([
    "Rotate on every request",
    "Only near expiry",
    "Show me the trade-off",
  ]);
  expect(asks.get("onboarding")!.question).toContain("Which one ships in 2.4?");
  expect(set.entries[0]).toMatchObject({ askId: asks.get("auth")!.id });
  // Terraform's terminal asks to run its command, Allow once first.
  const host = (id: string) => runtime.client(id)!;
  const read = (await host("scene-buildbox").call("pane.read", {
    pane_id: "buildbox-infra-terraform-p0",
  })) as { read: { text: string } };
  expect(read.read.text).toContain("terraform plan -out=tfplan");
  expect(read.read.text).toContain("1. Yes, allow once");
  // Every waiting agent says something of its own.
  const said = await Promise.all(
    set.entries.map(async (entry) => {
      const latest = (await host(entry.pane!.connectionId).call(
        "agent_conversation.latest",
        { pane_id: entry.pane!.paneId },
      )) as { latest: { text: string } };
      return latest.latest.text;
    }),
  );
  expect(new Set(said).size).toBe(said.length);
  // Working and finished agents, and the Pi lab out of reach, are not in it.
  expect(
    set.entries.some((entry) => entry.pane?.connectionId === "scene-pi-lab"),
  ).toBe(false);
  // An answer reaches its agent, which goes back to work and leaves Needs
  // you. A dismissal only closes the question: its agent is still blocked,
  // so it stays in Needs you as blocked.
  await client.call("world.ask.answer", {
    id: asks.get("auth")!.id,
    answer: "Only near expiry",
  });
  await client.call("world.ask.dismiss", { id: asks.get("onboarding")!.id });
  expect(runtime.needsYou!.entries.map(where)).toEqual([
    "blocked:buildbox-mobile-onboarding-p0",
    "blocked:buildbox-infra-terraform-p0",
    "blocked:atlas-ml-pipeline-eval-p0",
  ]);
  const auth = runtime
    .get()
    .flatMap((connection) => connection.snapshot?.panes ?? [])
    .find((pane) => pane.pane_id === "studio-api-auth-p0")!;
  expect(auth.agent_status).toBe("working");
  // The Town scale scene keeps World's own set and questions.
  const scale = new TownScaleRuntime(() => 1_000_000, 0);
  expect(scale.needsYou).toBeUndefined();
  expect(scale.asksClient).toBeNull();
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

test("the preview publishes this machine's colleges as World does: skills and MCP servers per harness, one signed out, one not installed", () => {
  const runtime = new TownScaleRuntime(() => 7_000, 1, "world-preview");
  const [studio, ...rest] = runtime.publication().harnesses ?? [];
  expect(rest).toEqual([]);
  expect(studio!.connection_id).toBe("scene-studio");
  expect(
    studio!.harnesses.map((row) => [
      row.harness,
      row.state,
      row.skills.length,
      row.servers.map((server) => server.state),
    ]),
  ).toEqual([
    [
      "claude",
      "ready",
      9,
      ["enabled", "enabled", "needs-approval", "not-attachable"],
    ],
    ["codex", "ready", 5, ["enabled", "needs-sign-in", "enabled"]],
    ["pi", "ready", 3, []],
    ["kimi", "logged-out", 0, []],
    ["grok", "not-installed", 0, []],
  ]);
  // The scale scene publishes none: World's own stay.
  expect(new TownScaleRuntime(() => 7_000).publication().harnesses).toBe(
    undefined,
  );
});

test("the preview's hosts answer the launcher catalog with a harness in every college state; the scale scene's refuse", async () => {
  const runtime = new TownScaleRuntime(() => 7_000, 1, "world-preview");
  const catalog = parseLauncherCatalog(
    await runtime.client("scene-studio")!.call("launcher.catalog", {}),
  );
  expect(
    catalog.readiness.map((row) => [row.kind, row.installed, row.logged_in]),
  ).toEqual([
    ["claude", true, true],
    ["codex", true, true],
    ["pi", true, false],
    ["kimi", false, null],
    ["grok", null, null],
  ]);
  const scale = new TownScaleRuntime(() => 7_000);
  const [id] = townScaleConnections(7_000).map((one) => one.connectionId);
  await expect(
    scale.client(id!)!.call("launcher.catalog", {}),
  ).rejects.toThrow();
});

test("the preview publishes a Town master on one of its own agents' terminals; the scale scene keeps World's", () => {
  const master = worldPreviewProfiles().town_master!;
  const studio = worldPreviewConnections(0).find(
    (one) => one.connectionId === master.connection_id,
  )!;
  const pane = studio.snapshot!.panes.find(
    (one) => one.terminal_id === master.terminal_id,
  );
  expect(pane?.agent).toBeTruthy();
  const preview = new TownScaleRuntime(() => 0, 1, "world-preview");
  expect(preview.publication().profiles?.town_master).toEqual(master);
  expect(new TownScaleRuntime(() => 0).publication().profiles).toBeUndefined();
});

test("the preview publishes its finished, unreviewed agents as World does; a review takes one out, and the scale scene keeps World's", async () => {
  const runtime = new TownScaleRuntime(() => 1_000_000, 0, "world-preview");
  const panes = runtime
    .get()
    .filter((connection) => !connection.stale)
    .flatMap((connection) =>
      (connection.snapshot?.panes ?? []).map((pane) => ({
        connection,
        pane,
      })),
    );
  const done = panes.filter(({ pane }) => pane.agent_status === "done");
  expect(done.length).toBeGreaterThanOrEqual(4);
  const set = runtime.finished!;
  // The same object until something changes; oldest finish first.
  expect(set).toBe(runtime.finished!);
  expect(runtime.publication().finished).toBe(set);
  expect(set.entries.map((entry) => entry.pane.paneId).sort()).toEqual(
    done.map(({ pane }) => pane.pane_id).sort(),
  );
  const times = set.entries.map((entry) => entry.at!);
  expect(times).toEqual([...times].sort((a, b) => a - b));
  // Nothing idle without a stop, working or out of reach is in it.
  expect(
    set.entries.some((entry) => entry.pane.connectionId === "scene-pi-lab"),
  ).toBe(false);
  // Marking one reviewed takes it out, and the scene says so.
  let told = 0;
  const stop = runtime.subscribe(() => void told++);
  const first = done.find(
    ({ pane }) => pane.pane_id === set.entries[0]!.pane.paneId,
  )!;
  const desk = (await runtime.deskClient.call("world.desk.get")) as {
    records: { terminal_id: string; observed_stop_id: string }[];
  };
  const record = desk.records.find(
    (one) => one.terminal_id === first.pane.terminal_id,
  )!;
  await runtime.deskClient.call("world.desk.review", {
    connection_id: first.connection.connectionId,
    connection_generation: first.connection.generation,
    terminal_id: first.pane.terminal_id,
    agent_session_fingerprint: null,
    stop_id: record.observed_stop_id,
  });
  stop();
  expect(told).toBe(1);
  expect(
    runtime.finished!.entries.map((entry) => entry.pane.paneId),
  ).not.toContain(first.pane.pane_id);
  expect(runtime.finished!.entries).toHaveLength(set.entries.length - 1);
  expect(runtime.publication().finished).toBe(runtime.finished);
  // The Town scale scene publishes none: World's own set stands.
  const scale = new TownScaleRuntime(() => 1_000_000, 0);
  expect(scale.finished).toBeUndefined();
  expect(scale.publication().finished).toBeUndefined();
});
