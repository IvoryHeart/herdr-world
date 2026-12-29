import { afterEach, expect, test } from "bun:test";
import { AppDocument, appIntentIds, editAppDocument } from "./app-layout-edit";
import { migrateCoreAppLayout } from "./app-layout-migration";
import { CoreWriteUncertainError } from "./client";
import { createCoreRoom, launchCore, renameCoreRoom } from "./operations";
import { moveCore } from "./town-move";
import { coreWorld } from "./testing/core-world";
import { coreFolderWorkspaceId } from "./room-identity";
import { memoryCoreTopologyPort } from "../storage/core-topology";

const worlds: Awaited<ReturnType<typeof coreWorld>>[] = [];
afterEach(async () => {
  for (const w of worlds.splice(0)) await w.dispose();
});
const block = (terminal: string) => ({
  id: `pane-${terminal}`,
  type: "block",
  content: { terminal },
  future: { color: "blue" },
});
const original = (): {
  future: { revision: number };
  mods: Array<{ name: string; future: boolean }>;
  spaces: import("./app-layout-edit").Raw[];
} => ({
  future: { revision: 19 },
  mods: [{ name: "calendar", future: true }],
  spaces: [
    {
      id: "a",
      name: "A",
      future: "source",
      tabs: [
        {
          id: "one",
          name: "One",
          future: 9,
          root: {
            id: "row",
            type: "column",
            padding: 12,
            children: [
              block("t1"),
              {
                id: "mod",
                type: "block",
                content: { mod: "files", props: { future: 3 } },
              },
            ],
            floating: [{ id: "float", content: { terminal: "t2" }, future: 4 }],
          },
        },
      ],
    },
    {
      id: "b",
      name: "B",
      tabs: [{ id: "two", name: "Two", root: block("t3") }],
    },
  ],
});
async function setup() {
  const w = await coreWorld();
  worlds.push(w);
  for (let i = 0; i < 3; i++) w.fake.create({ argv: ["/bin/sh"], keep: false });
  w.fake.setDocument("herdr-app", original());
  await w.connect();
  return w;
}
const writes = (w: Awaited<ReturnType<typeof setup>>) =>
  w.fake.calls.filter((c) => c.method === "doc.set");

test("raw tab moves preserve every unknown value, root, float, mod and emptied foreign source", () => {
  const value = original();
  const document = new AppDocument(value, 7);
  document.moveTab("one", "a", "b");
  expect(document.space("a")).toEqual({ ...value.spaces[0], tabs: [] });
  expect(document.space("b")!.tabs[1]).toEqual(value.spaces[0]!.tabs[0]);
  expect(document.raw.future).toEqual(value.future);
  expect(document.raw.mods).toEqual(value.mods);
  expect(value.spaces[0]!.tabs).toHaveLength(1);
});

test("individual blocks and floats move without moving inherited or unrelated panes", () => {
  const document = new AppDocument(original(), 2);
  document.movePane("t1", "one", "two", "new-row");
  expect(document.tab("one")!.tab.root.children).toEqual([
    original().spaces[0]!.tabs[0]!.root.children![1],
  ]);
  expect(document.tab("one")!.tab.root.floating).toEqual(
    original().spaces[0]!.tabs[0]!.root.floating,
  );
  document.movePane("t2", "one", "two", "unused");
  expect(document.tab("two")!.tab.root.floating[0]).toEqual(
    original().spaces[0]!.tabs[0]!.root.floating![0],
  );
});

test("a tab-level float moves with its geometry and unknown wrapper fields", () => {
  const value = original();
  const float = {
    pane: block("t4"),
    rect: { x: 1, y: 2, width: 3, height: 4 },
    future: { saved: true },
  };
  value.spaces[0]!.tabs[0]!.floating = [float];
  const document = new AppDocument(value, 1);
  document.movePane("t4", "one", "two", "unused");
  expect(document.tab("two")!.tab.floating).toEqual([float]);
  expect(document.tab("one")!.tab.floating).toEqual([]);
});

test("moving the last pane and removing a floated tab's main pane leave app-readable tabs", async () => {
  const w = await setup();
  const value = original();
  const floating = [{ pane: block("t4"), rect: { x: 1 }, future: 9 }];
  value.spaces[0]!.tabs.push({ id: "floats", root: block("gone"), floating });
  w.fake.setDocument("herdr-app", value);
  const result = await editAppDocument(w.lease(), () => (document) => {
    document.movePane("t3", "two", "one", "row-2");
    document.removeTerminal("gone");
  });
  const raw = result.raw as ReturnType<typeof original>;
  expect(raw.spaces[1]!.tabs).toEqual([{ id: "two", name: "Two" }]);
  expect(raw.spaces[0]!.tabs[1]).toEqual({ id: "floats", floating });
  expect(result.spaces[0]!.tabs[0]!.terminals).toContain("t3");
});

test("legacy null roots are repaired only on a real edit and a concurrent replacement wins", async () => {
  const w = await setup();
  const value = original();
  const tabs = value.spaces[0]!.tabs;
  tabs.push(
    { id: "empty", root: null, future: { root: null } },
    { id: "other", root: null },
  );
  w.fake.setDocument("herdr-app", value);
  await editAppDocument(w.lease(), () => () => {});
  expect(writes(w)).toHaveLength(0);
  expect(w.lease().runtime.appLayout.layout!.raw).toEqual(value);
  w.fake.onCall = (method) => {
    if (method !== "doc.set") return;
    w.fake.onCall = null;
    const concurrent = structuredClone(value);
    concurrent.spaces[0]!.tabs[2].root = block("new");
    w.fake.setDocument("herdr-app", concurrent);
  };
  await renameCoreRoom(w.lease(), w.topology, "hc:space:b", "Renamed");
  const attempts = writes(w).map(
    (c) =>
      (c.params as { value: ReturnType<typeof original> }).value.spaces[0]!
        .tabs,
  );
  expect(attempts).toHaveLength(2);
  for (const attempt of attempts) {
    expect(attempt[0]).toEqual(tabs[0]);
    expect(attempt[1]).toEqual({ id: "empty", future: { root: null } });
  }
  expect(attempts[0]![2]).toEqual({ id: "other" });
  expect(attempts[1]![2]).toEqual({ id: "other", root: block("new") });
});

test("a definite conflict rereads its version and preserves the simultaneous editor's change", async () => {
  const w = await setup();
  let conflict = true;
  w.fake.onCall = (method) => {
    if (method !== "doc.set" || !conflict) return;
    conflict = false;
    const concurrent = original();
    concurrent.spaces[1]!.name = "B edited elsewhere";
    concurrent.mods.push({ name: "notes", future: false });
    w.fake.setDocument("herdr-app", concurrent);
  };
  await renameCoreRoom(w.lease(), w.topology, "hc:space:a", "Renamed");
  expect(
    writes(w).map((c) => (c.params as { version: number }).version),
  ).toEqual([1, 2]);
  const raw = w.lease().runtime.appLayout.layout!.raw as ReturnType<
    typeof original
  >;
  expect(raw.spaces.map((s) => s.name)).toEqual([
    "Renamed",
    "B edited elsewhere",
  ]);
  expect(raw.mods).toHaveLength(2);
});

for (const mutation of ["rename", "remove", "move", "membership"] as const)
  test(`conflict refuses a changed ${mutation} target rather than undoing it`, async () => {
    const w = await setup();
    w.fake.onCall = (method) => {
      if (method !== "doc.set") return;
      w.fake.onCall = null;
      const concurrent = original();
      if (mutation === "rename")
        concurrent.spaces[0]!.name = "Someone else's name";
      if (mutation === "remove") concurrent.spaces.shift();
      if (mutation === "move")
        concurrent.spaces[1]!.tabs.push(concurrent.spaces[0]!.tabs.pop()!);
      if (mutation === "membership")
        concurrent.spaces[0]!.tabs[0]!.root.children!.push(block("t3"));
      w.fake.setDocument("herdr-app", concurrent);
    };
    if (mutation === "rename")
      await expect(
        renameCoreRoom(w.lease(), w.topology, "hc:space:a", "Mine"),
      ).rejects.toThrow("name changed");
    else
      expect(
        await moveCore(w.lease(), {
          kind: "desk",
          tab_id: "hc:space:a:tab:one",
          workspace_id: "hc:space:b",
        }),
      ).toMatchObject({ status: "refused" });
    expect(writes(w)).toHaveLength(1);
  });

test("contention is bounded by eight attempts and by the injected deadline", async () => {
  const w = await setup();
  let version = 1;
  w.fake.onCall = (method) => {
    if (method === "doc.set")
      version = w.fake.setDocument("herdr-app", original());
  };
  await expect(
    renameCoreRoom(w.lease(), w.topology, "hc:space:a", "Mine"),
  ).rejects.toThrow("kept changing");
  expect(writes(w)).toHaveLength(8);
  expect(version).toBe(9);
  let clock = 0;
  w.lease().runtime.now = () => clock;
  w.fake.onCall = (method) => {
    if (method === "doc.get") clock = 5001;
  };
  await expect(
    renameCoreRoom(w.lease(), w.topology, "hc:space:a", "Mine"),
  ).rejects.toThrow("kept changing");
  expect(writes(w)).toHaveLength(8);
});

// Exhaust each meaningful suspension cut of the actual CAS adapter. The wire
// only distinguishes definite conflicts, definite refusals and ambiguous writes.
for (const cut of ["read", "keep", "set", "readback"] as const)
  test(`retired authority at ${cut} never sends a later write`, async () => {
    const w = await setup();
    const lease = w.lease();
    let current = true;
    let sets = 0;
    const admitted = {
      ...lease,
      isCurrent: () => current && lease.isCurrent(),
    };
    const read = lease.runtime.documentRead.bind(lease.runtime);
    const keep = lease.runtime.keep.bind(lease.runtime);
    const set = lease.runtime.documentWrite.bind(lease.runtime);
    lease.runtime.documentRead = async (f) => {
      const r = await read(f);
      if (cut === "read") current = false;
      return r;
    };
    lease.runtime.keep = async (f) => {
      await keep(f);
      if (cut === "keep") current = false;
    };
    lease.runtime.documentWrite = async (f, value, version) => {
      sets++;
      const r = await set(f, value, version);
      if (cut === "set") current = false;
      return r;
    };
    const refresh = lease.runtime.appLayout.refresh;
    lease.runtime.appLayout.refresh = async () => {
      await refresh();
      if (cut === "readback") current = false;
    };
    const ids = appIntentIds();
    const address = w.fake.create({ argv: ["/bin/sh"] });
    await w.synchronize();
    await expect(
      editAppDocument(
        admitted,
        () => (document) => document.adopt("b", "two", address, ids),
        [address],
      ),
    ).rejects.toThrow();
    expect(sets).toBe(cut === "set" || cut === "readback" ? 1 : 0);
  });

for (const committed of [false, true])
  test(`an ambiguous write (${committed ? "committed" : "not committed"}) is reconciled but never replayed`, async () => {
    const w = await setup();
    const lease = w.lease();
    const set = lease.runtime.documentWrite.bind(lease.runtime);
    let calls = 0;
    lease.runtime.documentWrite = async (f, value, version) => {
      calls++;
      if (committed) await set(f, value, version);
      throw new CoreWriteUncertainError("doc.set");
    };
    await expect(
      renameCoreRoom(lease, w.topology, "hc:space:a", "Mine"),
    ).rejects.toThrow("uncertain");
    expect(calls).toBe(1);
    expect(lease.runtime.appLayout.layout!.spaces[0]!.name).toBe(
      committed ? "Mine" : "A",
    );
  });

test("adoption keeps both programs before doc.set and refreshes labels only after commit", async () => {
  const w = await setup();
  const room = await createCoreRoom(w.lease(), w.topology, "Crew");
  for (const label of ["Builder", "Reviewer"])
    await launchCore(
      w.lease(),
      { workspaceId: room.workspace_id, kind: "pi", label, text: "" },
      {
        topology: w.topology,
        resolveExecutable: async () => "/opt/example/pi",
      },
    );
  const space = w
    .lease()
    .runtime.appLayout.layout!.spaces.find((s) => s.name === "Crew")!;
  expect(space.tabs.map((t) => t.name)).toEqual(["Builder", "Reviewer"]);
  for (const tab of space.tabs) {
    const address = tab.terminals[0]!;
    expect(w.fake.terminal(address)).toMatchObject({
      keep: true,
      labels: { "herdr.space": space.id, "herdr.tab": tab.id },
    });
    const calls = w.fake.calls;
    const kept = calls.findIndex(
      (c) =>
        c.method === "terminal.keep" &&
        (c.params as { terminal: string }).terminal === address,
    );
    const set = calls.findIndex((c, i) => i > kept && c.method === "doc.set");
    const label = calls.findIndex(
      (c, i) =>
        i > set &&
        c.method === "terminal.label" &&
        (c.params as { terminal: string }).terminal === address,
    );
    expect(kept).toBeGreaterThan(-1);
    expect(set).toBeGreaterThan(kept);
    expect(label).toBeGreaterThan(set);
  }
});

test("legacy and Crew import is idempotent across missing acknowledgement and restart; app membership wins", async () => {
  const topology = memoryCoreTopologyPort([
    {
      core_id: "migration-core",
      revision: 0,
      rooms: [
        {
          id: "r1",
          label: "Legacy",
          tabs: [{ id: "b1", label: "Builder", terminals: ["t1"] }],
        },
        {
          id: "r2",
          label: "Empty",
          tabs: [{ id: "empty", label: "Notes", terminals: [] }],
        },
      ],
    },
  ]);
  const w = await coreWorld({ coreId: "migration-core", topology });
  worlds.push(w);
  w.fake.create({
    argv: ["/bin/sh"],
    labels: {
      "herdr.space": "crew",
      "herdr.tab": "crew-1",
      where: "WRONG / WRONG",
    },
  });
  w.fake.create({
    argv: ["/bin/sh"],
    labels: {
      "herdr.space": "crew",
      "herdr.tab": "crew-2",
      where: "WRONG / WRONG",
    },
  });
  await w.connect();
  await migrateCoreAppLayout(w.lease(), topology);
  const initial = w.lease().runtime.appLayout.layout!;
  expect(initial.spaces.find((s) => s.id === "world-r1")!.tabs[0]!.name).toBe(
    "Builder",
  );
  expect(initial.spaces.find((s) => s.id === "crew")!.name).toBe("Crew");
  expect(initial.spaces.find((s) => s.id === "world-r2")!.tabs).toMatchObject([
    { id: "world-empty", name: "Notes", terminals: [] },
  ]);
  expect(
    new AppDocument(initial.raw, initial.version).tab("world-empty")!.tab,
  ).toEqual({ id: "world-empty", name: "Notes" });
  const count = writes(w).length;
  await migrateCoreAppLayout(w.lease(), topology);
  expect(writes(w)).toHaveLength(count);
  const saved = topology.get("migration-core");
  expect(saved.app_migration!.rooms.r2).toBe("world-r2");
  // Crash after the document but before durable acknowledgement.
  const crash = memoryCoreTopologyPort([
    { ...saved, app_migration: undefined },
  ]);
  await migrateCoreAppLayout(w.lease(), crash);
  expect(writes(w)).toHaveLength(count);
  // Acknowledged content removed by the app must stay removed on reconnect.
  w.fake.setDocument("herdr-app", { spaces: [] });
  await w.lease().runtime.appLayout.refresh();
  await migrateCoreAppLayout(w.lease(), topology);
  expect(w.lease().runtime.appLayout.layout!.spaces).toEqual([]);
  expect(writes(w)).toHaveLength(count);
});

test("legacy room references and checkout metadata follow existing committed app membership", async () => {
  const topology = memoryCoreTopologyPort([
    {
      core_id: "adopted-core",
      revision: 0,
      rooms: [
        {
          id: "r1",
          label: "Legacy",
          checkout: {
            path: "/srv/example/review",
            source: "/srv/example/repo",
          },
          tabs: [{ id: "b1", label: "Legacy desk", terminals: ["t1"] }],
        },
      ],
    },
  ]);
  const w = await coreWorld({ coreId: "adopted-core", topology });
  worlds.push(w);
  w.fake.create({
    argv: ["/bin/sh"],
    labels: { "herdr.space": "crew", "herdr.tab": "crew-1" },
  });
  w.fake.setDocument("herdr-app", {
    spaces: [
      {
        id: "foreign",
        name: "Owner's app space",
        tabs: [{ id: "foreign-tab", name: "Owner's tab", root: block("t1") }],
      },
    ],
  });
  await w.connect();
  const mappings: unknown[] = [];
  await migrateCoreAppLayout(w.lease(), topology, async (values) => {
    mappings.push(...values);
  });
  const layout = w.lease().runtime.appLayout.layout!;
  expect(layout.spaces.map((s) => s.id)).toEqual(["foreign"]);
  expect(layout.spaces[0]!.name).toBe("Owner's app space");
  expect(topology.get("adopted-core").app_migration!.rooms.r1).toBe("foreign");
  expect(topology.get("adopted-core").app_migration!.created_spaces).toEqual(
    [],
  );
  expect(
    (await w.rows()).workspaces.find(
      (r) => r.workspace_id === "hc:space:foreign",
    )?.worktree,
  ).toMatchObject({ checkout_path: "/srv/example/review" });
  // Automatic synchronization may already have acknowledged it; neither path
  // creates a second room or uses the legacy label to rename the app's space.
});

test("a replaced program after keep cannot be adopted, even with a reused pid", async () => {
  const w = await setup();
  const address = w.fake.create({ argv: ["claude"], keep: false });
  await w.synchronize();
  const runtime = w.lease().runtime;
  const keep = runtime.keep.bind(runtime);
  runtime.keep = async (fence) => {
    await keep(fence);
    w.fake.replaceWithShell(address, { reusePid: true });
    await w.synchronize();
  };
  const ids = appIntentIds();
  await expect(
    editAppDocument(
      w.lease(),
      () => (document) => document.adopt("b", "two", address, ids),
      [address],
    ),
  ).rejects.toThrow();
  expect(writes(w)).toHaveLength(0);
  expect(
    new AppDocument(
      runtime.appLayout.layout!.raw,
      runtime.appLayout.layout!.version,
    ).place(address),
  ).toBeNull();
});

test("an acknowledged write with unavailable readback is partial, never stale success", async () => {
  const w = await setup();
  w.fake.onCall = (method) => {
    if (method !== "doc.set") return;
    w.fake.onCall = (next) => {
      if (next !== "doc.get") return;
      w.fake.onCall = null;
      w.fake.setDocument("herdr-app", { spaces: null });
    };
  };
  await expect(
    renameCoreRoom(w.lease(), w.topology, "hc:space:a", "Mine"),
  ).rejects.toThrow("could not be read back");
  expect(writes(w)).toHaveLength(1);
});

test("a conflict grants no foreign provenance and metadata acknowledgement preserves concurrent additions", async () => {
  const w = await setup();
  const coreId = w.lease().runtime.core.epoch!.coreId;
  const topology = memoryCoreTopologyPort([
    {
      core_id: coreId,
      revision: 0,
      rooms: [{ id: "legacy", label: "Legacy", tabs: [] }],
      app_migration: {
        schema: 2,
        terminals: [],
        rooms: {},
        tabs: {},
        created_spaces: ["already-deleted"],
        created_tabs: [],
      },
    },
  ]);
  w.fake.onCall = (method) => {
    if (method !== "doc.set") return;
    w.fake.onCall = null;
    const read = w.fake.document("herdr-app");
    const document = new AppDocument(read.value, read.version);
    document.ensureSpace("world-legacy", "External owner");
    w.fake.setDocument("herdr-app", document.raw);
  };
  await migrateCoreAppLayout(w.lease(), topology, async () => {
    await topology.update(coreId, (current) => ({
      ...current,
      app_migration: {
        ...current.app_migration!,
        rooms: { concurrent: "other-space" },
        created_spaces: [
          ...current.app_migration!.created_spaces,
          "other-space",
        ],
      },
    }));
  });
  expect(
    w
      .lease()
      .runtime.appLayout.layout!.spaces.find((s) => s.id === "world-legacy")!
      .name,
  ).toBe("External owner");
  expect(topology.get(coreId).app_migration).toMatchObject({
    rooms: { legacy: "world-legacy", concurrent: "other-space" },
    created_spaces: ["already-deleted", "other-space"],
  });
});

test("a no-op rename reads the latest name instead of reporting stale success", async () => {
  const w = await setup();
  const runtime = w.lease().runtime;
  const refresh = runtime.appLayout.refresh;
  runtime.appLayout.refresh = async () => {
    const value = original();
    value.spaces[0]!.name = "Edited elsewhere";
    w.fake.setDocument("herdr-app", value);
    await refresh();
  };
  await expect(
    renameCoreRoom(w.lease(), w.topology, "hc:space:a", "A"),
  ).rejects.toThrow("changed again");
  expect(writes(w)).toHaveLength(0);
});

test("folder references survive commit-before-ack and follow another connection after acknowledgement", async () => {
  const w = await setup();
  const address = w.fake.create({
    argv: ["claude"],
    cwd: "/srv/example/recover",
    labels: { "herdr.space": "crew", "herdr.tab": "recover" },
  });
  await w.synchronize();
  const topology = memoryCoreTopologyPort();
  await expect(
    migrateCoreAppLayout(w.lease(), topology, async () => {
      throw new Error("crash before acknowledgement");
    }),
  ).rejects.toThrow("crash before acknowledgement");
  expect(topology.get(w.fake.coreId).app_migration).toBeUndefined();
  const count = writes(w).length;
  const recovered: unknown[] = [];
  await migrateCoreAppLayout(w.lease(), topology, async (mappings) => {
    recovered.push(...mappings);
  });
  const folder = coreFolderWorkspaceId("/srv/example/recover");
  const expected = { kind: "workspace", from: folder, to: "hc:space:crew" };
  expect(recovered).toContainEqual(expected);
  expect(writes(w)).toHaveLength(count);
  await w.connect("second");
  const second: unknown[] = [];
  await migrateCoreAppLayout(w.lease("second"), topology, async (mappings) => {
    second.push(...mappings);
  });
  expect(second).toContainEqual(expected);
  expect(writes(w)).toHaveLength(count);
  expect(w.fake.terminal(address)!.keep).toBe(true);
});
