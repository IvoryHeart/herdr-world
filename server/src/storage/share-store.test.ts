import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HOST_KEY, LOGIN_KEY, OTHER_HOST_KEY } from "../share/testing/keys";
import {
  createSharesPort,
  grantKeysMigration,
  grantKeysUpgrade,
  isLiveGrant,
  MAX_ACTIVE_SHARES,
  parseShareChange,
  readShares,
  SHARE_CONFLICT,
  type ShareChange,
  shareContainmentUpgrade,
  shareNetworkMigration,
  shareStoreMigration,
  shareStoreUpgrade,
  writeShare,
} from "./share-store";
import { migrateWorldDatabase, worldMigrations } from "./world-schema";

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const each of cleanup.splice(0).reverse()) each();
});

function database(migrations: number = worldMigrations.length) {
  const root = mkdtempSync(join(tmpdir(), "hw-shares-"));
  const path = join(root, "world.sqlite");
  const db = new Database(path);
  cleanup.push(
    () => rmSync(root, { recursive: true, force: true }),
    () => db.close(),
  );
  migrateWorldDatabase(db, path, worldMigrations.slice(0, migrations), 0);
  return { db, path };
}

const MEMBER = { world: "worlddevb", name: "Dev B" };
const uid = (n: number) => `s-${String(n).padStart(26, "0")}`;
const offered = (n = 1): ShareChange => ({
  uid: uid(n),
  role: "owner",
  engine: "docker",
  shareId: `demo-${n}`,
  access: "shared-account",
  network: "none",
  generation: 1,
  state: "active",
  port: 4100,
  grant: {
    person: "dev-b@example.test",
    scopes: ["ask"],
    generation: 1,
    state: "offered",
    node: null,
    member: null,
    loginKey: null,
    hostKey: null,
  },
});
const accepted = (n = 1): ShareChange => ({
  ...offered(n),
  grant: {
    ...offered(n).grant,
    state: "accepted",
    node: "nB1",
    member: MEMBER,
    loginKey: LOGIN_KEY,
    hostKey: HOST_KEY,
  },
});
const revoked = (n = 1): ShareChange => ({
  ...accepted(n),
  generation: 2,
  state: "revoked",
  grant: { ...accepted(n).grant, state: "revoked" },
});

describe("shares and grants", () => {
  test("a share round trips through offer, accept and revoke, and stays after it", () => {
    const { db } = database();
    expect(readShares(db)).toEqual([]);
    const first = writeShare(db, 0, offered(), 10);
    expect(first).toMatchObject({ revision: 1, createdAt: 10, updatedAt: 10 });
    expect(isLiveGrant(first)).toBe(false);
    const second = writeShare(db, 1, accepted(), 20);
    expect(isLiveGrant(second)).toBe(true);
    const third = writeShare(db, 2, revoked(), 30);
    expect(isLiveGrant(third)).toBe(false);
    expect(readShares(db)).toEqual([
      { ...revoked(), revision: 3, createdAt: 10, updatedAt: 30 },
    ]);
  });

  test("a grant of an older generation is not live", () => {
    expect(
      isLiveGrant({
        ...accepted(),
        generation: 2,
        revision: 1,
        createdAt: 0,
        updatedAt: 0,
      }),
    ).toBe(false);
  });

  test("a change from an older revision is refused and changes nothing", () => {
    const { db } = database();
    writeShare(db, 0, offered(), 1);
    writeShare(db, 1, accepted(), 2);
    expect(() => writeShare(db, 1, revoked(), 3)).toThrow(SHARE_CONFLICT);
    expect(() => writeShare(db, 0, offered(), 3)).toThrow(SHARE_CONFLICT);
    expect(readShares(db)[0]).toMatchObject({ revision: 2, state: "active" });
  });

  test("a step that widens, rebinds or revives a share is refused", () => {
    const { db } = database();
    writeShare(db, 0, accepted(), 1);
    const grant = accepted().grant;
    const steps: [ShareChange, string][] = [
      [{ ...accepted(), shareId: "other" }, "shareId never changes"],
      [{ ...accepted(), role: "recipient" }, "role never changes"],
      [{ ...accepted(), access: "per-person" }, "access never changes"],
      [
        { ...accepted(), grant: { ...grant, person: "dev-c@example.test" } },
        "person never changes",
      ],
      [
        { ...accepted(), grant: { ...grant, node: "nOther" } },
        "computer never changes",
      ],
      [
        { ...accepted(), grant: { ...grant, state: "offered" } },
        "never offered again",
      ],
      [{ ...revoked(), generation: 1 }, "revoking raises the generation"],
      [
        {
          ...accepted(),
          grant: { ...grant, member: { ...MEMBER, world: "worlddevc" } },
        },
        "accepted World never changes",
      ],
      [
        { ...accepted(), grant: { ...grant, hostKey: OTHER_HOST_KEY } },
        "pinned host key never changes",
      ],
      [
        { ...accepted(), grant: { ...grant, hostKey: null } },
        "pinned host key never changes",
      ],
    ];
    for (const [change, why] of steps)
      expect(() => writeShare(db, 1, change, 2)).toThrow(why);
    writeShare(db, 1, revoked(), 3);
    expect(() =>
      writeShare(db, 2, { ...accepted(), generation: 3 }, 4),
    ).toThrow("a revoked share never changes");
  });

  test("a container has one active share, and may be shared again once revoked", () => {
    const { db } = database();
    writeShare(db, 0, accepted(1), 1);
    const again = { ...offered(2), shareId: "demo-1" };
    expect(() => writeShare(db, 0, again, 2)).toThrow();
    expect(readShares(db)).toHaveLength(1);
    writeShare(db, 1, revoked(1), 3);
    expect(writeShare(db, 0, again, 4).revision).toBe(1);
  });

  test("active shares are bounded and revoked ones don't count", () => {
    const { db } = database();
    for (let n = 1; n <= MAX_ACTIVE_SHARES; n++)
      writeShare(db, 0, accepted(n), n);
    expect(() => writeShare(db, 0, offered(99), 99)).toThrow("at most");
    writeShare(db, 1, revoked(1), 100);
    expect(writeShare(db, 0, offered(99), 101).revision).toBe(1);
  });

  test("malformed changes are refused whole", () => {
    const bad: unknown[] = [
      null,
      [],
      { ...offered(), uid: "demo" },
      { ...offered(), port: 0 },
      { ...offered(), port: 70_000 },
      { ...offered(), generation: 1.5 },
      { ...offered(), shareId: "../up" },
      { ...offered(), grant: { ...offered().grant, person: "tagged-devices" } },
      { ...offered(), grant: { ...offered().grant, scopes: ["ask", "root"] } },
      { ...offered(), grant: { ...offered().grant, scopes: [] } },
      { ...offered(), grant: { ...offered().grant, generation: 2 } },
      { ...offered(), grant: { ...offered().grant, node: "198.51.100.4" } },
      { ...accepted(), grant: { ...accepted().grant, node: null } },
      { ...accepted(), state: "revoked" },
      ...[
        { member: { world: "worlddevb" } },
        { member: { world: "worlddevb", name: "Dev\nB" } },
        { loginKey: `${LOGIN_KEY}\n${LOGIN_KEY}` },
        { loginKey: "-----BEGIN" },
        { hostKey: "ssh-ed25519 AAAA" },
      ].map((grant) => ({
        ...offered(),
        grant: { ...offered().grant, ...grant },
      })),
    ];
    for (const value of bad)
      expect(() => parseShareChange(value)).toThrow("invalid share");
  });

  test("the schema upgrade keeps existing data and adds empty tables", () => {
    const { db, path } = database(worldMigrations.indexOf(shareStoreUpgrade));
    db.query(
      "INSERT INTO core_topology VALUES('c0ffee0000000001',1,'{}')",
    ).run();
    migrateWorldDatabase(db, path, worldMigrations, 5);
    expect(readShares(db)).toEqual([]);
    expect(db.query("SELECT COUNT(*) AS n FROM core_topology").get()).toEqual({
      n: 1,
    });
  });

  test("a share made before keys were kept is read without them", () => {
    const { db, path } = database(worldMigrations.indexOf(grantKeysUpgrade));
    db.query(
      `INSERT INTO shares(uid,role,engine,share_id,access,generation,state,port,revision,created_at,updated_at)
       VALUES(?,'owner','docker','demo-1','shared-account',1,'active',4100,1,1,1)`,
    ).run(uid(1));
    db.query(
      `INSERT INTO grants VALUES(?,'dev-b@example.test','["ask"]',1,'offered',NULL)`,
    ).run(uid(1));
    migrateWorldDatabase(db, path, worldMigrations, 5);
    expect(readShares(db)).toEqual([
      { ...offered(1), revision: 1, createdAt: 1, updatedAt: 1 },
    ]);
  });
});

test("main's schema 20 upgrades: share tables at 21, key columns at 22, the network column at 23, and every existing row kept", () => {
  // Main's last step is the factory Reviewer at 20; this change follows it.
  expect(worldMigrations.indexOf(shareStoreUpgrade) + 1).toBe(21);
  expect(worldMigrations.indexOf(grantKeysUpgrade) + 1).toBe(22);
  expect(worldMigrations.indexOf(shareNetworkMigration) + 1).toBe(23);
  expect(worldMigrations.indexOf(shareContainmentUpgrade) + 1).toBe(24);
  expect(worldMigrations.length).toBe(24);
  const { db, path } = database(worldMigrations.indexOf(shareStoreUpgrade));
  const version = () =>
    (db.query("PRAGMA user_version").get() as { user_version: number })
      .user_version;
  expect(version()).toBe(20);
  const tables = () =>
    (
      db
        .query(
          "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
        )
        .all() as { name: string }[]
    ).map(({ name }) => name);
  const before = tables();
  expect(before).not.toContain("shares");
  expect(before).not.toContain("grants");
  // Rows of main's own tables, each of a different owner.
  db.query("INSERT INTO core_topology VALUES('c0ffee0000000001',1,'{}')").run();
  db.query(
    `INSERT INTO ledger_changes VALUES('change-1',1,'{"command":"room.rename"}')`,
  ).run();
  db.query("INSERT INTO world_ids VALUES('agent-1')").run();
  db.query("INSERT INTO entities VALUES('agent-1','agent',1,NULL)").run();
  const count = (table: string) =>
    (db.query(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  const kept = Object.fromEntries(
    before.map((table) => [table, count(table)] as const),
  );
  migrateWorldDatabase(db, path, worldMigrations, 5);
  expect(version()).toBe(24);
  // Nothing of main's went: every table is there with every row.
  expect(tables()).toEqual([...before, "grants", "shares"].sort());
  for (const [table, rows] of Object.entries(kept))
    expect(count(table)).toBe(rows);
  const columns = (table: string) =>
    (
      db.query("SELECT name FROM pragma_table_info(?)").all(table) as {
        name: string;
      }[]
    ).map(({ name }) => name);
  expect(columns("grants")).toEqual([
    "share_uid",
    "person",
    "scopes",
    "generation",
    "state",
    "node",
    "member",
    "login_key",
    "host_key",
  ]);
  expect(columns("shares")).toContain("port");
  expect(columns("shares")).toContain("network");
  // The new tables take a share with its keys and give it back.
  writeShare(db, 0, accepted(1), 7);
  expect(readShares(db)).toEqual([
    { ...accepted(1), revision: 1, createdAt: 7, updatedAt: 7 },
  ]);
});

test("a database this change made under its earlier numbering upgrades", () => {
  // Before main took schema 20: the share tables were 20, the key columns 21.
  for (const steps of [
    [shareStoreMigration],
    [shareStoreMigration, grantKeysMigration],
  ]) {
    const { db, path } = database(
      worldMigrations.indexOf(shareStoreUpgrade) - 1,
    );
    for (const step of steps) db.exec(step);
    db.exec(
      `PRAGMA user_version=${worldMigrations.indexOf(shareStoreUpgrade) - 1 + steps.length}`,
    );
    db.query(
      `INSERT INTO shares(uid,role,engine,share_id,access,generation,state,port,revision,created_at,updated_at)
       VALUES(?,'owner','docker','demo-1','shared-account',1,'active',4100,1,1,1)`,
    ).run(uid(1));
    db.query(
      `INSERT INTO grants(share_uid,person,scopes,generation,state,node)
       VALUES(?,'dev-b@example.test','["ask"]',1,'offered',NULL)`,
    ).run(uid(1));
    migrateWorldDatabase(db, path, worldMigrations, 5);
    expect(
      (db.query("PRAGMA user_version").get() as { user_version: number })
        .user_version,
    ).toBe(worldMigrations.length);
    expect(readShares(db).map((share) => share.uid)).toEqual([uid(1)]);
  }
});

test("the port serves committed shares, copies them out and refuses once closed", async () => {
  const { db } = database();
  const port = createSharesPort([], async <T>(operation: unknown) => {
    const { expected, share } = operation as {
      expected: number;
      share: ShareChange;
    };
    return writeShare(db, expected, share, 7) as T;
  });
  await port.put(0, offered());
  port.get(uid(1))!.grant.scopes.push("drive:approve");
  expect(port.list()[0]?.grant.scopes).toEqual(["ask"]);
  const race = await Promise.allSettled([
    port.put(1, accepted()),
    port.put(1, revoked()),
  ]);
  expect(race.map(({ status }) => status)).toEqual(["fulfilled", "rejected"]);
  expect(port.get(uid(1))?.grant.state).toBe("accepted");
  expect(port.get(uid(2))).toBeNull();
  port.close();
  await expect(port.put(2, revoked())).rejects.toThrow("closed");
});

test("what a revoke owes the container is kept across a restart, and cleared once, by a change of nothing else (R2-C1)", () => {
  const { db, path } = database();
  const owed = {
    ...revoked(),
    containment: { how: "destroy" as const, instance: "0123456789ab" },
  };
  writeShare(db, 0, accepted(), 10);
  writeShare(db, 1, owed, 20);
  db.close();
  const again = new Database(path);
  cleanup.push(() => again.close());
  const [kept] = readShares(again);
  expect(kept).toMatchObject({
    state: "revoked",
    containment: owed.containment,
  });
  // A revoked share changes once more only to clear what it owed.
  expect(() =>
    writeShare(again, 2, { ...owed, port: 4101, containment: null }, 30),
  ).toThrow("a revoked share never changes");
  writeShare(again, 2, { ...owed, containment: null }, 30);
  expect(readShares(again)[0]).not.toHaveProperty("containment");
  expect(() => writeShare(again, 3, owed, 40)).toThrow(
    "a revoked share never changes",
  );
  // Only an own container is contained, and only a stop or a removal.
  expect(() => parseShareChange({ ...owed, role: "recipient" })).toThrow();
  expect(() =>
    parseShareChange({ ...owed, containment: { how: "kill", instance: null } }),
  ).toThrow();
});
