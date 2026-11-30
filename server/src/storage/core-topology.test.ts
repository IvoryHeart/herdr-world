import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  CoreTopologyConflict,
  memoryCoreTopologyPort,
  parseCoreTopology,
  readCoreTopologies,
  writeCoreTopology,
} from "./core-topology";
import { migrateWorldDatabase, worldMigrations } from "./world-schema";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

function database() {
  const root = mkdtempSync(join(tmpdir(), "hcw-topo-"));
  roots.push(root);
  const path = join(root, "world.sqlite");
  const db = new Database(path);
  migrateWorldDatabase(db, path, worldMigrations, 0);
  return db;
}

const doc = (revision: number, label = "Review") => ({
  core_id: "c0ffee0000000001",
  revision,
  rooms: [
    {
      id: "main",
      label: "",
      tabs: [{ id: "b1", label: "Builder", terminals: ["t1"] }],
    },
    { id: "r1", label, tabs: [] },
    {
      id: "r2",
      label: "",
      app_space: "s1",
      tabs: [{ id: "b2", label: "Sh", terminals: ["t4"] }],
    },
  ],
});

describe("retained legacy core import and schema-2 migration metadata", () => {
  test("migration/provenance round trips without dropping legacy records or trimming IDs", () => {
    const db = database();
    try {
      const value = {
        ...doc(0),
        app_migration: {
          schema: 2 as const,
          terminals: ["t1", "t1b"],
          rooms: { r1: "shared" },
          tabs: { b1: "shared-tab" },
          created_spaces: ["world-r2"],
          created_tabs: ["world-b2"],
        },
      };
      const saved = writeCoreTopology(db, 0, value);
      expect(readCoreTopologies(db)).toEqual([saved]);
      expect(saved.rooms).toEqual(value.rooms);
      expect(saved.app_migration).toEqual(value.app_migration);
      for (const patch of [
        { schema: 3 },
        { terminals: ["t1", "t1"] },
        { rooms: { r1: null } },
        { created_tabs: null },
      ])
        expect(() =>
          parseCoreTopology({
            ...value,
            app_migration: { ...value.app_migration, ...patch },
          }),
        ).toThrow("migration");
    } finally {
      db.close();
    }
  });
  test("native alphabet placement survives a durable round trip", () => {
    const db = database();
    try {
      const value = doc(0);
      value.rooms[0]!.tabs[0]!.terminals = ["t19", "t1b", "t1z", "t100"];
      const saved = writeCoreTopology(db, 0, value);
      expect(readCoreTopologies(db)).toEqual([saved]);
      expect(saved.rooms[0]!.tabs[0]!.terminals).toEqual(
        value.rooms[0]!.tabs[0]!.terminals,
      );
      value.rooms[0]!.tabs[0]!.terminals = ["box/t1b"];
      expect(() => parseCoreTopology(value)).toThrow("terminal");
    } finally {
      db.close();
    }
  });

  test("written with compare-and-set and read back in order", () => {
    const db = database();
    expect(readCoreTopologies(db)).toEqual([]);
    expect(writeCoreTopology(db, 0, doc(0))).toMatchObject({ revision: 1 });
    expect(writeCoreTopology(db, 1, doc(1, "Renamed")).revision).toBe(2);
    expect(() => writeCoreTopology(db, 1, doc(1, "Stale"))).toThrow(
      CoreTopologyConflict,
    );
    const [saved] = readCoreTopologies(db);
    expect(saved).toEqual({ ...doc(2, "Renamed") });
    db.close();
  });

  test("a terminal is in one tab, IDs are unique, addresses are local", () => {
    const twice = doc(0);
    twice.rooms[1]!.tabs.push({ id: "b3", label: "x", terminals: ["t1"] });
    expect(() => parseCoreTopology(twice)).toThrow("terminal");
    const clash = doc(0);
    clash.rooms[1]!.id = "main";
    expect(() => parseCoreTopology(clash)).toThrow("room id");
    const remote = doc(0);
    remote.rooms[0]!.tabs[0]!.terminals = ["mac/t1"];
    expect(() => parseCoreTopology(remote)).toThrow("terminal");
    const space = doc(0);
    space.rooms[1]!.app_space = "s1";
    expect(() => parseCoreTopology(space)).toThrow("app space");
  });

  test("a plain room keeps an absolute folder; app spaces and checkouts take none", () => {
    const placed = doc(0) as ReturnType<typeof doc> & {
      rooms: Array<Record<string, unknown>>;
    };
    // A Unix host's path, or a Windows host's drive or UNC path.
    for (const folder of [
      "/srv/example/site",
      "C:\\Projects\\site",
      "C:/Projects/site",
      "D:\\",
      "\\\\fileserver.example\\share\\site",
    ]) {
      placed.rooms[1]!.folder = folder;
      expect(parseCoreTopology(placed).rooms[1]).toMatchObject({ folder });
    }
    for (const [index, folder] of [
      [1, "relative/site"],
      [1, "C:relative"],
      [1, "~/site"],
      [1, ""],
      [2, "/srv/example/site"],
    ] as const) {
      const bad = doc(0) as typeof placed;
      bad.rooms[index]!.folder = folder;
      expect(() => parseCoreTopology(bad)).toThrow("folder");
    }
  });

  test("the port applies one change per core at a time", async () => {
    const port = memoryCoreTopologyPort();
    const core = "c0ffee0000000001";
    const add = (id: string) =>
      port.update(core, (current) => ({
        ...current,
        rooms: [...current.rooms, { id, label: id, tabs: [] }],
      }));
    await Promise.all([add("ra"), add("rb"), add("rc")]);
    expect(port.get(core)).toMatchObject({
      revision: 3,
      rooms: [{ id: "ra" }, { id: "rb" }, { id: "rc" }],
    });
    // A failed change leaves the next one free to run.
    await expect(
      port.update(core, () => {
        throw new Error("refused");
      }),
    ).rejects.toThrow("refused");
    await add("rd");
    expect(port.get(core).revision).toBe(4);
    expect(port.get("another").rooms).toEqual([]);
  });
});
