import { afterEach, describe, expect, test } from "bun:test";
import { CoreKillConfirmation } from "./kill-plan";
import {
  closeCoreRoom,
  coreCheckoutRoom,
  CoreOperationRefused,
  createCoreRoom,
  killCore,
  launchCore,
  planCoreKill,
  renameCoreRoom,
  type CoreKillPlanView,
} from "./operations";
import { CORE_UNPLACED_WORKSPACE, coreFolderWorkspaceId } from "./topology";
import type { Logger } from "../utils/logger";
import { redactSecretEnv } from "./run-params";
import { coreWorld, until } from "./testing/core-world";

/**
 * World starting and ending herdr-core terminals (M1–M3, M7), through the
 * real provider against an in-process core that applies core's own parent
 * death rule. Every assertion about what reaches core reads the calls the
 * core received, not World's intent.
 */

type World = Awaited<ReturnType<typeof coreWorld>>;
const worlds: World[] = [];
afterEach(async () => {
  for (const w of worlds.splice(0)) await w.dispose();
});
async function world(options?: Parameters<typeof coreWorld>[0]) {
  const w = await coreWorld(options);
  worlds.push(w);
  await w.connect();
  return w;
}

/** A folder's room: on herdr-core a room World opens is its folder's. */
const folderRoom = (w: World, label: string) =>
  createCoreRoom(
    w.lease(),
    w.topology,
    label,
    `/srv/example/${label.toLowerCase()}`,
  );

/** Herdr's app saves its shared layout; resolves once World has read it. */
async function appLayout(w: World, spaces: unknown[]) {
  const version = w.fake.setDocument("herdr-app", { spaces });
  await until(() => w.lease().runtime.appLayout.layout?.version === version);
}

/** One app space with one tab showing `terminals`. */
const appSpace = (
  id: string,
  name: string,
  terminals: string[],
  folder = "",
) => ({
  id,
  name,
  folder,
  tabs: [
    {
      id: `${id}-tab`,
      name: "one",
      root: {
        type: "row",
        children: terminals.map((terminal) => ({
          type: "block",
          content: { terminal },
        })),
      },
    },
  ],
});

/** Where core starts a terminal no folder was chosen for (FakeCore's). */
const CORE_FOLDER_ROOM = coreFolderWorkspaceId("/tmp/example");

const resolveExecutable = async (kind: string) => `/opt/example/bin/${kind}`;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const runs = (w: World) =>
  w.fake.calls.filter((c) => c.method === "terminal.run");
const confirmAll = (plan: CoreKillPlanView): CoreKillConfirmation => ({
  coreId: plan.core_id,
  terminals: [...plan.roots, ...plan.descendants].map((e) => ({
    address: e.address,
    pid: e.pid,
    occupant: e.occupant,
    remote: e.remote,
  })),
});

describe("launching in herdr-core (M2, M3)", () => {
  describe("a per-run secret environment", () => {
    const TOKEN = "test-token-not-real";
    const secretEnv = { EXAMPLE_HARNESS_TOKEN: TOKEN };

    test("reaches core's terminal.run env, and only there", async () => {
      const lines: string[] = [];
      const record = (...args: unknown[]) =>
        void lines.push(JSON.stringify(args));
      const logger: Logger = {
        enabled: () => true,
        error: record,
        warn: record,
        info: record,
        debug: record,
        child: () => logger,
      };
      const w = await world({ logger });
      const room = await folderRoom(w, "Secrets");
      const outcome = await launchCore(
        w.lease(),
        {
          workspaceId: room.workspace_id,
          kind: "claude",
          label: "Scout",
          text: "",
          secretEnv,
        },
        { topology: w.topology, resolveExecutable },
      );
      expect(outcome).toMatchObject({ status: "started" });
      const params = runs(w)[0]!.params as Record<string, unknown>;
      expect(params.env).toEqual(secretEnv);
      // Not in argv, labels or the name.
      expect(JSON.stringify({ ...params, env: undefined })).not.toContain(
        TOKEN,
      );
      expect(JSON.stringify(outcome)).not.toContain(TOKEN);
      expect(JSON.stringify(await w.rows())).not.toContain(TOKEN);
      expect(JSON.stringify(w.topology.get(w.fake.coreId))).not.toContain(
        TOKEN,
      );
      expect(lines.join("\n")).not.toContain(TOKEN);
    });

    test("without secretEnv the run carries an empty env", async () => {
      const w = await world();
      const room = await folderRoom(w, "Plain");
      await launchCore(
        w.lease(),
        { workspaceId: room.workspace_id, kind: null, label: "", text: "" },
        { topology: w.topology, resolveExecutable },
      );
      expect((runs(w)[0]!.params as { env: unknown }).env).toEqual({});
    });

    test("an error that echoes a value is returned redacted", async () => {
      const w = await world();
      const room = await folderRoom(w, "Echo");
      // Core's spawn_failed refusal echoes the shell path: a value equal to
      // it stands for any core message that repeats an environment value.
      const outcome = await launchCore(
        w.lease(),
        {
          workspaceId: room.workspace_id,
          kind: "claude",
          label: "",
          text: "",
          cwd: "/nonexistent/folder",
          secretEnv: { EXAMPLE_HARNESS_TOKEN: "/bin/sh" },
        },
        {
          topology: w.topology,
          resolveExecutable,
        },
      );
      expect(outcome.status).toBe("failed");
      const text = JSON.stringify(outcome);
      expect(text).not.toContain("/bin/sh");
      expect(text).toContain("[redacted]");
    });

    test("an invalid key is refused without echoing any value", async () => {
      const w = await world();
      const room = await folderRoom(w, "Bad");
      const outcome = await launchCore(
        w.lease(),
        {
          workspaceId: room.workspace_id,
          kind: null,
          label: "",
          text: "",
          secretEnv: { HC_BAD: TOKEN },
        },
        { topology: w.topology, resolveExecutable },
      ).catch((error: Error) => ({ status: "threw", message: error.message }));
      expect(JSON.stringify(outcome)).not.toContain(TOKEN);
      expect(runs(w)).toHaveLength(0);
    });

    test("redactSecretEnv replaces every value and ignores empty ones", () => {
      expect(
        redactSecretEnv(`a ${TOKEN} b ${TOKEN}`, { A: TOKEN, B: "" }),
      ).toBe("a [redacted] b [redacted]");
      expect(redactSecretEnv("plain", undefined)).toBe("plain");
    });
  });

  test("a non-Claude/Codex profile sends its role and brief through native delivery", async () => {
    const w = await world({ runStatus: "idle", runForeground: "pi" });
    const room = await folderRoom(w, "Review");
    const outcome = await launchCore(
      w.lease(),
      {
        workspaceId: room.workspace_id,
        kind: "pi",
        label: "Scout",
        text: "Review the tests",
      },
      { topology: w.topology, resolveExecutable },
    );
    expect(outcome).toMatchObject({ status: "sent" });
    expect(w.fake.deliveredInput).toEqual([
      expect.objectContaining({ input: "Review the tests" }),
    ]);
  });

  test("a silent generic harness starts without typing its saved brief", async () => {
    const w = await world();
    const outcome = await launchCore(
      w.lease(),
      {
        workspaceId: CORE_UNPLACED_WORKSPACE,
        kind: "copilot",
        label: "Scout",
        text: "Review carefully",
      },
      { topology: w.topology, resolveExecutable },
    );
    expect(outcome).toMatchObject({
      status: "started",
      terminal_id: "t1",
      pane_id: "t1",
      agent_name: "scout",
      message: expect.stringContaining("Open Chat to send the brief"),
    });
    expect(w.fake.deliveredInput).toEqual([]);
  });

  test("an idle report from a shell wrapper cannot admit an automatic brief", async () => {
    const w = await world({ runStatus: "idle", runForeground: "bash" });
    const outcome = await launchCore(
      w.lease(),
      {
        workspaceId: CORE_UNPLACED_WORKSPACE,
        kind: "pi",
        label: "Scout",
        text: "Review carefully",
      },
      { topology: w.topology, resolveExecutable },
    );
    expect(outcome).toMatchObject({ status: "started" });
    expect(w.fake.deliveredInput).toEqual([]);
  });

  test("uncertain brief delivery retains the definitely started agent identity", async () => {
    const w = await world({ runStatus: "idle", runForeground: "pi" });
    w.fake.onTyped = () => w.fake.kill(w.socket);
    const outcome = await launchCore(
      w.lease(),
      {
        workspaceId: CORE_UNPLACED_WORKSPACE,
        kind: "pi",
        label: "Scout",
        text: "Review carefully",
      },
      { topology: w.topology, resolveExecutable },
    );
    expect(outcome).toMatchObject({
      status: "uncertain",
      runtime: "herdr-core",
      // Started where core starts it: that folder's room.
      workspace_id: expect.stringMatching(/^hc:space:/),
      pane_id: "t1",
      terminal_id: "t1",
      tab_id: expect.any(String),
      agent_name: "scout",
      placed: true,
      message: expect.stringContaining(
        "Started, but delivery of the brief is uncertain",
      ),
    });
    expect(w.fake.deliveredInput).toHaveLength(1);
  });

  test("an agent starts with explicit native parameters in its room's folder", async () => {
    const w = await world();
    const room = await folderRoom(w, "Review");
    const outcome = await launchCore(
      w.lease(),
      {
        workspaceId: room.workspace_id,
        kind: "claude",
        label: "Reviewer",
        args: (name) => ["--agent", name],
        text: "Check the tests",
      },
      { topology: w.topology, resolveExecutable },
    );
    expect(outcome).toMatchObject({
      status: "sent",
      runtime: "herdr-core",
      workspace_id: room.workspace_id,
      agent_name: "reviewer",
      placed: true,
    });
    expect(outcome).not.toHaveProperty("message");
    const [run] = runs(w);
    const params = run!.params as Record<string, unknown>;
    // Exactly what core receives: no caller, no parent, no notes, keep set,
    // an absolute shell wrapper and the first message as a literal argument.
    expect(Object.keys(params).sort()).toEqual(
      [
        "argv",
        "cwd",
        "env",
        "keep",
        "labels",
        "name",
        "no_notify",
        "no_parent",
        "outlive_parent",
      ].sort(),
    );
    expect(params).toMatchObject({
      argv: [
        "/bin/sh",
        "-c",
        expect.stringContaining('exec "$@"'),
        "world-agent",
        "/opt/example/bin/claude",
        "--agent",
        "reviewer",
        "--session-id",
        expect.stringMatching(UUID),
        "Check the tests",
      ],
      cwd: "/srv/example/review",
      keep: true,
      no_parent: true,
      no_notify: true,
      outlive_parent: false,
      name: "reviewer",
    });
    // A folder's room is no app space: no label claims one.
    expect(params.labels).toEqual({ "herdr.seen": "0" });
    const record = w.fake.terminal("t1")!;
    expect(record).toMatchObject({ keep: true, parent: null, notify: false });
    await w.synchronize();
    const { workspaces, tabs, panes } = await w.rows();
    expect(workspaces).toEqual([
      expect.objectContaining({
        workspace_id: room.workspace_id,
        label: "Review",
      }),
    ]);
    expect(tabs).toEqual([
      expect.objectContaining({
        workspace_id: room.workspace_id,
        tab_id: outcome.status === "sent" ? outcome.tab_id : "",
        // Town hands a desk to another runtime only when it counts one pane.
        pane_count: 1,
      }),
    ]);
    expect(panes).toEqual([
      expect.objectContaining({
        pane_id: "t1",
        workspace_id: room.workspace_id,
        agent: "claude",
        runtime: "herdr-core",
      }),
    ]);
  });
  test("World names the session of a harness that accepts one, unless the arguments pick one", async () => {
    const w = await world();
    const room = await folderRoom(w, "Work");
    const launch = (kind: string, args: string[] = []) =>
      launchCore(
        w.lease(),
        {
          workspaceId: room.workspace_id,
          kind,
          label: kind,
          args: () => args,
          text: "",
        },
        { topology: w.topology, resolveExecutable },
      );
    await launch("claude");
    await launch("pi");
    await launch("codex");
    await launch("claude", [
      "--resume",
      "11111111-2222-4333-8444-555555555555",
    ]);
    await launch("claude", ["-c"]);
    await launch("pi", ["--session=/srv/example/s.jsonl"]);
    const argv = runs(w).map((run) =>
      (run.params as { argv: string[] }).argv.slice(4),
    );
    expect(argv[0]).toEqual([
      "/opt/example/bin/claude",
      "--session-id",
      expect.stringMatching(UUID),
    ]);
    expect(argv[1]).toEqual([
      "/opt/example/bin/pi",
      "--session-id",
      expect.stringMatching(UUID),
    ]);
    // A fresh ID per launch: two agents never share a conversation.
    expect(argv[0]![2]).not.toBe(argv[1]![2]);
    expect(argv[2]).toEqual(["/opt/example/bin/codex"]);
    expect(argv[3]).toEqual([
      "/opt/example/bin/claude",
      "--resume",
      "11111111-2222-4333-8444-555555555555",
    ]);
    expect(argv[4]).toEqual(["/opt/example/bin/claude", "-c"]);
    expect(argv[5]).toEqual([
      "/opt/example/bin/pi",
      "--session=/srv/example/s.jsonl",
    ]);
  });

  test("a room created in a folder starts its terminals there and shows it", async () => {
    const w = await world();
    const room = await createCoreRoom(
      w.lease(),
      w.topology,
      "Site",
      "/srv/example/site",
    );
    await launchCore(
      w.lease(),
      { workspaceId: room.workspace_id, kind: null, label: "", text: "" },
      { topology: w.topology, resolveExecutable },
    );
    expect(runs(w)[0]!.params).toMatchObject({ cwd: "/srv/example/site" });
    await w.synchronize();
    expect((await w.rows()).workspaces).toContainEqual(
      expect.objectContaining({
        workspace_id: room.workspace_id,
        cwd: "/srv/example/site",
      }),
    );
  });

  test.each([
    String.raw`C:\Projects\crew-1`,
    String.raw`\\server.example\share\crew-2`,
  ])(
    "a saved Windows folder room remains visible and launches there: %s",
    async (cwd) => {
      const w = await world();
      const room = await createCoreRoom(w.lease(), w.topology, "Crew", cwd);
      expect((await w.rows()).workspaces).toContainEqual(
        expect.objectContaining({ workspace_id: room.workspace_id, cwd }),
      );
      const outcome = await launchCore(
        w.lease(),
        { workspaceId: room.workspace_id, kind: null, label: "", text: "" },
        { topology: w.topology, resolveExecutable },
      );
      expect(outcome).toMatchObject({ status: "started" });
      expect(runs(w)[0]!.params).toMatchObject({ cwd });
    },
  );

  test.each([
    String.raw`C:\Projects\crew-1`,
    String.raw`\\server.example\share\crew-2`,
  ])("an app space launches in its Windows working folder: %s", async (cwd) => {
    const w = await world();
    await appLayout(w, [appSpace("s1", "Crew", [], cwd)]);
    expect((await w.rows()).workspaces).toContainEqual(
      expect.objectContaining({ workspace_id: "hc:space:s1", cwd }),
    );
    const outcome = await launchCore(
      w.lease(),
      { workspaceId: "hc:space:s1", kind: null, label: "", text: "" },
      { topology: w.topology, resolveExecutable },
    );
    expect(outcome).toMatchObject({ status: "started" });
    expect(runs(w)[0]!.params).toMatchObject({ cwd });
  });

  test("a plain shell starts in its room's folder and shows there", async () => {
    const w = await world();
    const room = await folderRoom(w, "Ops");
    const outcome = await launchCore(
      w.lease(),
      { workspaceId: room.workspace_id, kind: null, label: "", text: "" },
      { topology: w.topology, resolveExecutable },
    );
    expect(outcome).toMatchObject({ status: "started", placed: false });
    expect(runs(w)[0]!.params).toMatchObject({
      argv: [],
      cwd: "/srv/example/ops",
      keep: false,
      labels: {},
      no_parent: true,
    });
    await w.synchronize();
    expect((await w.rows()).panes).toEqual([
      expect.objectContaining({
        pane_id: "t1",
        workspace_id: coreFolderWorkspaceId("/srv/example/ops"),
      }),
    ]);
  });
  test("a harness that is not installed starts nothing", async () => {
    const w = await world();
    const outcome = await launchCore(
      w.lease(),
      {
        workspaceId: CORE_UNPLACED_WORKSPACE,
        kind: "codex",
        label: "x",
        text: "",
      },
      {
        topology: w.topology,
        resolveExecutable: async () => {
          throw new Error("no codex executable was found");
        },
      },
    );
    expect(outcome).toMatchObject({ status: "failed" });
    expect(runs(w)).toHaveLength(0);
  });

  test("a name taken meanwhile is refused by core and the next is used", async () => {
    const w = await world();
    w.fake.create({ name: "reviewer" });
    await w.synchronize();
    // World's view of taken names is one cut; core is the judge.
    w.fake.create({ name: "reviewer-2" });
    const outcome = await launchCore(
      w.lease(),
      {
        workspaceId: CORE_UNPLACED_WORKSPACE,
        kind: "codex",
        label: "Reviewer",
        text: "",
      },
      { topology: w.topology, resolveExecutable },
    );
    expect(outcome).toMatchObject({ status: "started" });
    expect(runs(w).map((c) => (c.params as { name: string }).name)).toEqual([
      "reviewer-2",
      "reviewer-3",
    ]);
  });

  test("a lost reply is uncertain and never retried", async () => {
    const w = await world();
    w.fake.dropNextWriteReply = true;
    const lease = w.lease();
    const pending = launchCore(
      lease,
      {
        workspaceId: CORE_UNPLACED_WORKSPACE,
        kind: "codex",
        label: "x",
        text: "",
      },
      { topology: w.topology, resolveExecutable },
    );
    await until(() => runs(w).length === 1);
    // The connection ends while the reply is outstanding.
    w.fake.kill(w.socket);
    expect(await pending).toMatchObject({ status: "uncertain" });
    expect(runs(w)).toHaveLength(1);
  });

  test("a launch into the core's own room shows where core starts it, claiming no space", async () => {
    const w = await world();
    w.fake.create({ argv: ["/bin/sh"] });
    await w.synchronize();
    const outcome = await launchCore(
      w.lease(),
      {
        workspaceId: CORE_UNPLACED_WORKSPACE,
        kind: "codex",
        label: "Builder",
        text: "",
      },
      { topology: w.topology, resolveExecutable },
    );
    expect((runs(w)[0]!.params as { labels: unknown }).labels).toEqual({
      "herdr.seen": "0",
    });
    expect(outcome).toMatchObject({
      workspace_id: expect.stringMatching(/^hc:space:/),
    });
    await w.synchronize();
    const rows = await w.rows();
    expect(rows.workspaces.map((r) => r.workspace_id)).toContain(
      CORE_FOLDER_ROOM,
    );
    expect(rows.panes.map((p) => p.workspace_id)).toEqual([
      CORE_FOLDER_ROOM,
      (outcome as { workspace_id: string }).workspace_id,
    ]);
  });
  test("a launch into an app space commits a distinct tab before reporting placement", async () => {
    const w = await world();
    const app = w.fake.create({ argv: ["/bin/sh"], cwd: "/srv/example/web" });
    await appLayout(w, [appSpace("s1", "web", [app])]);
    await w.synchronize();
    const outcome = await launchCore(
      w.lease(),
      { workspaceId: "hc:space:s1", kind: "codex", label: "Builder", text: "" },
      { topology: w.topology, resolveExecutable },
    );
    // Adoption hints for the app; they place nothing.
    const params = runs(w)[0]!.params as {
      cwd: string;
      labels: Record<string, string>;
    };
    expect(params.cwd).toBe("/srv/example/web");
    expect(w.fake.terminal("t2")!.labels).toMatchObject({
      "herdr.space": "s1",
      "herdr.tab": expect.stringMatching(/^world-b[0-9a-f]{12}$/),
      where: "web / Builder",
    });
    // The acknowledged shared document owns the new desk placement.
    expect(outcome).toMatchObject({
      status: "started",
      placed: true,
      workspace_id: "hc:space:s1",
      tab_id: expect.stringMatching(/^hc:space:s1:tab:world-/),
    });
    await w.synchronize();
    expect(
      (await w.rows()).panes.map((p) => [p.pane_id, p.workspace_id]),
    ).toEqual([
      [app, "hc:space:s1"],
      ["t2", "hc:space:s1"],
    ]);
    // The app adopts it; then its own first terminal ends. The space keeps
    // the app's name, without a reconnect.
    const generation = w.lease().generation;
    await appLayout(w, [appSpace("s1", "web", [app, "t2"])]);
    w.fake.remove(app);
    await w.synchronize();
    const rows = await w.rows();
    expect(rows.workspaces).toEqual([
      expect.objectContaining({ workspace_id: "hc:space:s1", label: "web" }),
    ]);
    expect(rows.panes.map((p) => [p.pane_id, p.workspace_id])).toEqual([
      ["t2", "hc:space:s1"],
    ]);
    expect(w.lease().generation).toBe(generation);
  });
  test("a launch into an unnamed app space never writes World's derived name to core", async () => {
    const w = await world();
    const app = w.fake.create({ argv: ["/bin/sh"], cwd: "/srv/example/api" });
    await appLayout(w, [appSpace("s1", "", [app])]);
    await w.synchronize();
    expect((await w.rows()).workspaces).toMatchObject([
      {
        workspace_id: "hc:space:s1",
        label: "api",
        label_derived_from: "folder",
      },
    ]);
    const outcome = await launchCore(
      w.lease(),
      { workspaceId: "hc:space:s1", kind: "codex", label: "Builder", text: "" },
      { topology: w.topology, resolveExecutable },
    );
    expect(outcome).toMatchObject({ status: "started", placed: true });
    // The caption takes Herdr's own derived name, never a placeholder.
    expect(w.fake.terminal("t2")!.labels.where).toBe("api / Builder");
    expect(w.lease().runtime.appLayout.layout!.spaces[0]!.name).toBe("");
    // The app adopts it and its first terminal ends: the room stays derived.
    await appLayout(w, [appSpace("s1", "", [app, "t2"])]);
    w.fake.remove(app);
    await w.synchronize();
    const [room] = (await w.rows()).workspaces;
    expect(room).toMatchObject({ workspace_id: "hc:space:s1" });
    expect(room).toMatchObject({ label: "api", label_derived_from: "folder" });
  });
  test("a core that offers no writes refuses without sending anything", async () => {
    const w = await world({ observeOnly: true });
    const outcome = await launchCore(
      w.lease(),
      {
        workspaceId: CORE_UNPLACED_WORKSPACE,
        kind: "codex",
        label: "x",
        text: "",
      },
      { topology: w.topology, resolveExecutable },
    );
    expect(outcome).toMatchObject({ status: "failed" });
    expect((outcome as { message: string }).message).toContain(
      "does not offer terminal.run",
    );
    expect(runs(w)).toHaveLength(0);
  });
});

describe("kills name every native descendant (M7)", () => {
  /** A parent in one room; a child that dies with it and one that outlives it, in another. */
  async function family() {
    const w = await world();
    const a = await folderRoom(w, "A");
    const b = await folderRoom(w, "B");
    const launch = (workspaceId: string, label: string) =>
      launchCore(
        w.lease(),
        { workspaceId, kind: "claude", label, text: "" },
        { topology: w.topology, resolveExecutable },
      );
    await launch(a.workspace_id, "Lead");
    // The lead's own sub-agents, started with `hc run` inside it.
    // They work in the lead's folder, so they show in its room.
    const cwd = "/srv/example/a";
    const dies = w.fake.create({
      parent: "t1",
      die_with_parent: true,
      name: "helper",
      cwd,
    });
    const outlives = w.fake.create({
      parent: "t1",
      die_with_parent: false,
      name: "server",
      cwd,
    });
    const grandchild = w.fake.create({
      parent: dies,
      die_with_parent: true,
      name: "tests",
      cwd,
    });
    await launch(b.workspace_id, "Other");
    await w.synchronize();
    return { w, a, b, dies, outlives, grandchild };
  }

  test("the plan names dying descendants with their rooms, not the one that outlives", async () => {
    const { w, dies, grandchild } = await family();
    const plan = await planCoreKill(w.lease(), ["t1"]);
    expect(plan.roots.map((r) => [r.address, r.label, r.room])).toEqual([
      ["t1", "lead", "A"],
    ]);
    expect(
      plan.descendants.map((d) => [d.address, d.parent, d.label, d.room]),
    ).toEqual([
      [dies, "t1", "helper", "a 2"],
      [grandchild, dies, "tests", "a 2"],
    ]);
  });

  test("a confirmed kill ends exactly the confirmed set", async () => {
    const { w, dies, outlives, grandchild } = await family();
    const plan = await planCoreKill(w.lease(), ["t1"]);
    const outcome = await killCore(w.lease(), ["t1"], confirmAll(plan));
    expect(outcome).toEqual({ killed: ["t1"], uncertain: [], alsoEnded: [] });
    const kills = w.fake.calls.filter((c) => c.method === "terminal.kill");
    expect(kills.map((c) => c.params)).toEqual([{ terminal: "t1" }]);
    for (const address of ["t1", dies, grandchild])
      expect(w.fake.terminal(address)!.state).toBe("finished");
    expect(w.fake.terminal(outlives)!.state).toBe("live");
    expect(w.fake.terminal("t5")!.state).toBe("live");
  });

  test("a child core starts while it handles the kill is named, not hidden (Q11)", async () => {
    // The review's repro: core has no conditional kill, so a die-with-parent
    // child started after World's last check ends with its parent.
    const { w, dies, grandchild } = await family();
    const plan = await planCoreKill(w.lease(), ["t1"]);
    let late = "";
    w.fake.onCall = (method) => {
      if (method !== "terminal.kill" || late) return;
      late = w.fake.create({
        parent: "t1",
        die_with_parent: true,
        name: "late",
      });
    };
    const outcome = await killCore(w.lease(), ["t1"], confirmAll(plan));
    w.fake.onCall = null;
    expect(outcome.killed).toEqual(["t1"]);
    expect(w.fake.terminal(late)!.state).toBe("finished");
    // Only the unconfirmed one is named; the confirmed cascade is not.
    expect(outcome.alsoEnded).toEqual([
      { address: late, name: "late", remote: false },
    ]);
    expect(outcome.alsoEnded.map((t) => t.address)).not.toContain(dies);
    expect(outcome.alsoEnded.map((t) => t.address)).not.toContain(grandchild);
  });

  test("a terminal that ended before the kill is never named as also ended", async () => {
    const { w, dies } = await family();
    const earlier = w.fake.create({
      parent: "t1",
      die_with_parent: true,
      name: "earlier",
    });
    w.fake.finish(earlier, "killed");
    await w.synchronize();
    const plan = await planCoreKill(w.lease(), ["t1"]);
    const outcome = await killCore(w.lease(), ["t1"], confirmAll(plan));
    expect(outcome.alsoEnded).toEqual([]);
    expect(w.fake.terminal(dies)!.state).toBe("finished");
  });

  test("a child started after the confirmation refuses the kill, with the new plan", async () => {
    const { w } = await family();
    const plan = await planCoreKill(w.lease(), ["t1"]);
    const late = w.fake.create({
      parent: "t1",
      die_with_parent: true,
      name: "late",
    });
    await w.synchronize();
    const refused = await killCore(w.lease(), ["t1"], confirmAll(plan)).catch(
      (error) => error,
    );
    expect(refused).toBeInstanceOf(CoreOperationRefused);
    expect(refused.message).toContain("late would end too");
    expect(
      (refused as CoreOperationRefused).plan!.descendants.map((d) => d.address),
    ).toContain(late);
    expect(w.fake.calls.some((c) => c.method === "terminal.kill")).toBe(false);
    expect(w.fake.terminal("t1")!.state).toBe("live");
  });

  test("a replaced program is not the one confirmed", async () => {
    const { w } = await family();
    const plan = await planCoreKill(w.lease(), ["t1"]);
    // Kept: its program was lost and core put a shell at the address.
    w.fake.replaceWithShell("t1");
    await w.synchronize();
    await expect(killCore(w.lease(), ["t1"], confirmAll(plan))).rejects.toThrow(
      "running a different program",
    );
    expect(w.fake.calls.some((c) => c.method === "terminal.kill")).toBe(false);
  });

  test("a replacement that reuses the pid is still not the one confirmed", async () => {
    const { w } = await family();
    const worker = w.fake.create({
      parent: "t1",
      die_with_parent: true,
      name: "worker",
      argv: ["/opt/example/bin/codex"],
    });
    await w.synchronize();
    const plan = await planCoreKill(w.lease(), ["t1"]);
    const pid = w.fake.terminal(worker)!.pid;
    // The sub-agent is lost; its kept shell happens to get the same pid.
    w.fake.replaceWithShell(worker, { reusePid: true });
    await w.synchronize();
    expect(w.fake.terminal(worker)!.pid).toBe(pid);
    await expect(killCore(w.lease(), ["t1"], confirmAll(plan))).rejects.toThrow(
      "worker is running a different program",
    );
    expect(w.fake.calls.some((c) => c.method === "terminal.kill")).toBe(false);
  });

  test("a replacement with the same pid and argv is still not the one confirmed", async () => {
    const { w } = await family();
    // A kept shell: its replacement is a shell too, with the same pid.
    const shell = w.fake.create({
      parent: "t1",
      die_with_parent: true,
      name: "shell",
      argv: ["/bin/sh"],
    });
    await w.synchronize();
    const plan = await planCoreKill(w.lease(), ["t1"]);
    const before = w.fake.terminal(shell)!;
    const [pid, argv] = [before.pid, [...before.argv]];
    w.fake.replaceWithShell(shell, { reusePid: true });
    await w.synchronize();
    expect(w.fake.terminal(shell)!.pid).toBe(pid);
    expect(w.fake.terminal(shell)!.argv).toEqual(argv);
    await expect(killCore(w.lease(), ["t1"], confirmAll(plan))).rejects.toThrow(
      "shell is running a different program",
    );
    expect(w.fake.calls.some((c) => c.method === "terminal.kill")).toBe(false);
  });

  test("a confirmation from another core is refused", async () => {
    const { w } = await family();
    const plan = await planCoreKill(w.lease(), ["t1"]);
    await expect(
      killCore(w.lease(), ["t1"], {
        ...confirmAll(plan),
        coreId: "another-core",
      }),
    ).rejects.toThrow("replaced");
  });

  test("closing a room confirms and ends everything it shows, then forgets it", async () => {
    const { w, a, outlives } = await family();
    const plan = await planCoreKill(
      w.lease(),
      (await w.rows()).panes
        .filter((p) => p.workspace_id === a.workspace_id)
        .map((p) => p.pane_id),
    );
    // The room shows the lead and all three of its sub-agents (same folder).
    expect(plan.roots.map((r) => r.address)).toEqual(["t1"]);
    const outcome = await closeCoreRoom(
      w.lease(),
      w.topology,
      a.workspace_id,
      confirmAll(plan),
    );
    expect(outcome.uncertain).toEqual([]);
    expect(w.fake.terminal(outlives)!.state).toBe("live");
    await w.synchronize();
    expect(
      (await w.rows()).workspaces.map((r) => r.workspace_id),
    ).not.toContain(a.workspace_id);
  });
});

describe("a core's rooms: Herdr's shared layout, else working folders", () => {
  test("concurrent opens of one checkout share one committed space", async () => {
    const w = await world();
    const checkout = {
      path: "/srv/example/web-wt",
      source: "/srv/example/web",
      branch: "topic",
    };
    const outcomes = await Promise.allSettled([
      coreCheckoutRoom(w.lease(), w.topology, checkout, "web-wt"),
      coreCheckoutRoom(w.lease(), w.topology, checkout, "web-wt"),
    ]);
    expect(outcomes.map((o) => o.status)).toEqual(["fulfilled", "fulfilled"]);
    const [first, second] = outcomes.map(
      (o) =>
        (o as PromiseFulfilledResult<{ workspace_id: string; opened: boolean }>)
          .value,
    );
    expect(second!.workspace_id).toBe(first!.workspace_id);
    expect([first!.opened, second!.opened]).toEqual([true, false]);
    const spaces = (w.fake.document("herdr-app").value as { spaces: unknown[] })
      .spaces;
    expect(spaces).toHaveLength(1);
    const saved = w.topology.get(w.fake.coreId);
    expect(saved.rooms.filter((r) => r.checkout)).toHaveLength(1);
    expect(saved.app_migration?.created_spaces).toHaveLength(1);
  });
  test("named spaces are shared; explicit renames retain their committed IDs", async () => {
    const w = await world();
    const one = await createCoreRoom(w.lease(), w.topology, "One");
    const two = await folderRoom(w, "Two");
    await renameCoreRoom(w.lease(), w.topology, one.workspace_id, "First");
    expect(
      (await w.rows()).workspaces.map((r) => [r.workspace_id, r.label]),
    ).toEqual([
      [one.workspace_id, "First"],
      [two.workspace_id, "Two"],
    ]);
    expect(w.topology.get(w.fake.coreId).rooms).toEqual([]);
  });
  test("an unreadable shared layout refuses an explicit rename without writing", async () => {
    const w = await world();
    await appLayout(w, [appSpace("s1", "web", [])]);
    w.fake.setDocument("herdr-app", { spaces: "bad" });
    await until(() => w.lease().runtime.appLayout.state.kind === "unavailable");
    const before = w.fake.calls.filter((c) => c.method === "doc.set").length;
    await expect(
      renameCoreRoom(w.lease(), w.topology, "hc:space:s1", "x"),
    ).rejects.toThrow("cannot be edited");
    expect(w.fake.calls.filter((c) => c.method === "doc.set")).toHaveLength(
      before,
    );
  });
  test("agent launches commit membership; plain shells stay in their folder", async () => {
    const w = await world();
    const agent = w.fake.create({ argv: ["claude"], cwd: "/srv/example/web" });
    await appLayout(w, [appSpace("s1", "web", [agent])]);
    await w.synchronize();
    await launchCore(
      w.lease(),
      { workspaceId: "hc:space:s1", kind: "codex", label: "Two", text: "" },
      { topology: w.topology, resolveExecutable },
    );
    await launchCore(
      w.lease(),
      { workspaceId: "hc:space:s1", kind: null, label: "Sh", text: "" },
      { topology: w.topology, resolveExecutable },
    );
    expect(runs(w)[0]!.params).toMatchObject({
      labels: { "herdr.seen": "0" },
    });
    expect(runs(w)[1]!.params).toMatchObject({ labels: {} });
    await w.synchronize();
    const folder = coreFolderWorkspaceId("/srv/example/web");
    const rows = await w.rows();
    expect(rows.panes.map((p) => [p.pane_id, p.workspace_id])).toEqual([
      [agent, "hc:space:s1"],
      ["t2", "hc:space:s1"],
      ["t3", folder],
    ]);
    // Nothing of World's layout records them.
    expect(w.topology.get(w.fake.coreId).rooms.flatMap((r) => r.tabs)).toEqual(
      [],
    );
  });
  test("an ended terminal leaves its shared tab and space intact", async () => {
    const w = await world();
    const room = await folderRoom(w, "R");
    await launchCore(
      w.lease(),
      { workspaceId: room.workspace_id, kind: "codex", label: "x", text: "" },
      { topology: w.topology, resolveExecutable },
    );
    await w.synchronize();
    expect((await w.rows()).tabs).toHaveLength(1);
    w.fake.finish("t1");
    await w.synchronize();
    expect((await w.rows()).tabs).toMatchObject([{ pane_count: 0 }]);
    // World's opened room for that folder stays, empty.
    expect((await w.rows()).workspaces.map((r) => r.workspace_id)).toEqual([
      room.workspace_id,
    ]);
  });
  test("agent launches into a folder or the main room write no space name", async () => {
    const w = await world();
    w.fake.create({ argv: ["bash"], cwd: "/srv/example/api" });
    await w.synchronize();
    for (const [workspaceId, label] of [
      [coreFolderWorkspaceId("/srv/example/api"), "Scout"],
      [CORE_UNPLACED_WORKSPACE, ""],
    ] as const)
      expect(
        await launchCore(
          w.lease(),
          { workspaceId, kind: "codex", label, text: "" },
          { topology: w.topology, resolveExecutable },
        ),
      ).toMatchObject({ status: "started", placed: true });
    const spaces = (
      w.fake.document("herdr-app").value as {
        spaces: Array<{ name: string; folder?: string; tabs: unknown[] }>;
      }
    ).spaces;
    // Herdr names each from its folder; World writes no placeholder. The
    // folder room's shell came along with its desk (#1841); the main room
    // had none.
    expect(spaces.map((s) => [s.name, s.folder, s.tabs.length])).toEqual([
      ["", "/srv/example/api", 2],
      ["", "/tmp/example", 1],
    ]);
  });
  test("a room created with a blank name keeps only its folder", async () => {
    const w = await world();
    const room = await createCoreRoom(
      w.lease(),
      w.topology,
      "  ",
      "/srv/example/site",
    );
    expect(room.label).toBe("site");
    const spaces = (
      w.fake.document("herdr-app").value as {
        spaces: Array<{ id: string; name: string; folder?: string }>;
      }
    ).spaces;
    expect(spaces.map((s) => [s.name, s.folder])).toEqual([
      ["", "/srv/example/site"],
    ]);
    expect((await w.rows()).workspaces).toContainEqual(
      expect.objectContaining({
        workspace_id: room.workspace_id,
        label: "site",
      }),
    );
    const sets = w.fake.calls.filter((c) => c.method === "doc.set").length;
    await expect(createCoreRoom(w.lease(), w.topology, "")).rejects.toThrow(
      "A room needs a name or a folder.",
    );
    expect(w.fake.calls.filter((c) => c.method === "doc.set")).toHaveLength(
      sets,
    );
  });
});
