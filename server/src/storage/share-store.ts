/**
 * World's shares and grants (openspec share-world, D15): two tables in
 * `world.sqlite`. A share is one container shared between two people's
 * Worlds, under one id both hold; its grant names the other person and what
 * they may do. They change together, in one compare-and-set write.
 *
 * Neither table holds a token, private key, address or host name: the other
 * person's computer is kept only as Tailscale's own node id, and its address
 * is asked for on every call. The two public keys of the container's login
 * are kept, each in both Worlds: the container's host key, which the person
 * it was shared with pins, and their own login key, which the sharer's World
 * lets in. A revoked share keeps its row; nothing is trimmed.
 */
import type { Database } from "bun:sqlite";
import {
  type ContainerEngineId,
  parseContainerEngine,
} from "../../../shared/containerEngine";
import {
  parseShareNetwork,
  SHARE_ID,
  type ShareNetwork,
} from "../../../shared/containerShare";
import {
  parseShareAccess,
  parseShareRole,
  type ShareAccess,
  type ShareRole,
} from "../../../shared/hostShare";
import {
  GRANT_STATES,
  type GrantState,
  isCount,
  isShareUid,
  parseLogin,
  parseScopes,
  SHARE_STATES,
  type ShareScope,
  type ShareState,
} from "../../../shared/shareGrants";
import { type Person, parsePerson } from "../../../shared/shareTasks";
import { parseHostKey, parseLoginKey } from "../containers/public-keys";
import { migrateFactoryReviewer } from "./reviewer-profile-upgrade";
import { type StorageRequest, StorageWriteRejected } from "./world-protocol";

/** @internal The most shares that may be active at once; revoked ones don't count. */
export const MAX_ACTIVE_SHARES = 32;

/** Tailscale's stable node id: an opaque word, never an address or name. */
export const NODE_ID = /^[A-Za-z0-9]{1,64}$/;

/** What the other person may do, and the computer it is bound to. */
type ShareGrant = {
  /** The other person's Tailscale login, lower case. */
  person: string;
  scopes: ShareScope[];
  /** Live only while this equals the share's own generation. */
  generation: number;
  state: GrantState;
  /** The other World's node id; null until the person accepts. */
  node: string | null;
  /** The other World's person, as tasks and drivers name them; null until told. */
  member: Person | null;
  /** The invited person's public login key; null until they give one. */
  loginKey: string | null;
  /** The container's public host key; null until the sharer's World read it. */
  hostKey: string | null;
};

/**
 * What World still owes a container after a person was shut out of it
 * (openspec share-world D15, review R2-A2/R2-C1): stop it, or remove it,
 * and which instance (the engine's id; null when the engine couldn't say).
 * Written with the grant change that shut them out, cleared only once that
 * instance is known stopped, removed or gone; a replacement under the same
 * name is never acted on.
 */
export type ContainmentDue = {
  how: "stop" | "destroy";
  instance: string | null;
};

/** An engine's container id, as World keeps one. */
const INSTANCE = /^[0-9a-f]{12,64}$/;

/** A containment that is exactly one, or null. */
function parseContainment(value: unknown): ContainmentDue | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const how = Reflect.get(value, "how");
  const instance = Reflect.get(value, "instance");
  if (how !== "stop" && how !== "destroy") return null;
  if (
    instance !== null &&
    !(typeof instance === "string" && INSTANCE.test(instance))
  )
    return null;
  return Object.keys(value).length === 2 ? { how, instance } : null;
}

/** A share as a change writes it; the store adds revision and times. */
export type ShareChange = {
  uid: string;
  role: ShareRole;
  engine: ContainerEngineId;
  shareId: string;
  access: ShareAccess;
  /**
   * The container's outbound network, as the other person accepted it or
   * was last told (D11); changed only by the sharer's `network` command.
   */
  network: ShareNetwork;
  /** Starts at 1 and only rises; revoking raises it. */
  generation: number;
  state: ShareState;
  /** The port of the sharer's peer listener. */
  port: number;
  grant: ShareGrant;
  /** What World still owes the container; only an own share has any. */
  containment?: ContainmentDue | null;
};

export type ShareRecord = ShareChange & {
  revision: number;
  createdAt: number;
  updatedAt: number;
};

/** Schema 23: each share records its container's outbound network (D11); every earlier one had none. */
export const shareNetworkMigration = `ALTER TABLE shares ADD COLUMN network TEXT NOT NULL DEFAULT 'none'
 CHECK(network IN ('none','internet'));`;

/** Whether the grant allows anything now. */
export const isLiveGrant = (share: ShareRecord): boolean =>
  share.state === "active" &&
  share.grant.state === "accepted" &&
  share.grant.generation === share.generation;

/** @internal The share tables as schema 21 makes them; tests build older databases from it. */
export const shareStoreMigration = `CREATE TABLE shares (
 uid TEXT PRIMARY KEY NOT NULL CHECK(length(uid)=28),
 role TEXT NOT NULL CHECK(role IN ('owner','recipient')),
 engine TEXT NOT NULL,
 share_id TEXT NOT NULL CHECK(length(share_id) BETWEEN 1 AND 40),
 access TEXT NOT NULL,
 generation INTEGER NOT NULL CHECK(generation>=1),
 state TEXT NOT NULL CHECK(state IN ('active','revoked')),
 port INTEGER NOT NULL CHECK(port BETWEEN 1 AND 65535),
 revision INTEGER NOT NULL CHECK(revision>=1),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX shares_active_container ON shares(engine,share_id)
 WHERE role='owner' AND state='active';
CREATE TABLE grants (
 share_uid TEXT NOT NULL REFERENCES shares(uid),
 person TEXT NOT NULL CHECK(length(person)>0),
 scopes TEXT NOT NULL CHECK(json_valid(scopes)),
 generation INTEGER NOT NULL CHECK(generation>=1),
 state TEXT NOT NULL CHECK(state IN ('offered','accepted','revoked')),
 node TEXT,
 PRIMARY KEY(share_uid,person),
 CHECK(state<>'accepted' OR node IS NOT NULL)
);
CREATE UNIQUE INDEX grants_one_live ON grants(share_uid) WHERE state<>'revoked';`;

/**
 * @internal What joining the container needs of a grant (D14): two public
 * keys and who the other person is (schema 22).
 */
export const grantKeysMigration = `ALTER TABLE grants ADD COLUMN member TEXT
 CHECK(member IS NULL OR json_valid(member));
ALTER TABLE grants ADD COLUMN login_key TEXT
 CHECK(login_key IS NULL OR length(login_key)<=512);
ALTER TABLE grants ADD COLUMN host_key TEXT
 CHECK(host_key IS NULL OR length(host_key)<=512);`;

const hasTable = (db: Database, name: string) =>
  db
    .query("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
    .get(name) !== null;
const hasColumn = (db: Database, table: string, name: string) =>
  db
    .query("SELECT 1 FROM pragma_table_info(?) WHERE name=?")
    .get(table, name) !== null;

/**
 * Schema 21. Before main took schema 20, this change's own databases had the
 * share tables at 20 and its key columns at 21. A database already holding
 * them skips this step and gets main's schema 20 step, which it never ran.
 */
export function shareStoreUpgrade(db: Database) {
  if (hasTable(db, "shares")) migrateFactoryReviewer(db);
  else db.exec(shareStoreMigration);
}

/**
 * Schema 24 (after the shared network's 23): a share's containment, written
 * with the grant change that shut a person out. A database that already has
 * the column took it at another number while the two were being merged.
 */
const shareContainmentMigration = `ALTER TABLE shares ADD COLUMN containment TEXT
 CHECK(containment IS NULL OR json_valid(containment));`;
export function shareContainmentUpgrade(db: Database) {
  if (!hasColumn(db, "shares", "containment"))
    db.exec(shareContainmentMigration);
}

/** Schema 22; a database that already has the key columns came from this change's earlier numbering, as above. */
export function grantKeysUpgrade(db: Database) {
  if (hasColumn(db, "grants", "member")) migrateFactoryReviewer(db);
  else db.exec(grantKeysMigration);
}

const invalid = (why: string): never => {
  throw new Error(`invalid share: ${why}`);
};
const need = <T>(value: T | null | undefined, why: string): T =>
  value ?? invalid(why);
const object = (value: unknown, why: string): object =>
  value && typeof value === "object" && !Array.isArray(value)
    ? value
    : invalid(why);
const count = (value: unknown, least: number, why: string): number =>
  isCount(value, least) ? value : invalid(why);

/** A field that may be empty, or is exactly what `parse` makes of it. */
const optional = <T>(
  value: unknown,
  parse: (value: unknown) => T | null,
  why: string,
): T | null =>
  value === null || value === undefined ? null : need(parse(value), why);

/** @internal Validates a whole change; the worker trusts nothing it is sent. */
export function parseShareChange(value: unknown): ShareChange {
  const share = object(value, "not an object");
  const grant = object(Reflect.get(share, "grant"), "grant");
  const of = (name: string): unknown => Reflect.get(share, name);
  const granted = (name: string): unknown => Reflect.get(grant, name);
  const uid = of("uid");
  const shareId = of("shareId");
  const port = count(of("port"), 1, "port");
  const node = granted("node");
  if (!isShareUid(uid)) return invalid("uid");
  if (typeof shareId !== "string" || !SHARE_ID.test(shareId))
    return invalid("share id");
  if (port > 65_535) return invalid("port");
  if (node !== null && !(typeof node === "string" && NODE_ID.test(node)))
    return invalid("node");
  const change: ShareChange = {
    uid,
    role: need(parseShareRole(of("role")), "role"),
    engine: need(parseContainerEngine(of("engine")), "engine"),
    shareId,
    access: need(parseShareAccess(of("access")), "access"),
    network: need(parseShareNetwork(of("network")), "network"),
    generation: count(of("generation"), 1, "generation"),
    state: need(
      SHARE_STATES.find((each) => each === of("state")),
      "state",
    ),
    port,
    grant: {
      person: need(parseLogin(granted("person")), "person"),
      scopes: need(parseScopes(granted("scopes")), "scopes"),
      generation: count(granted("generation"), 1, "grant generation"),
      state: need(
        GRANT_STATES.find((each) => each === granted("state")),
        "grant state",
      ),
      node,
      member: optional(granted("member"), parsePerson, "member"),
      loginKey: optional(granted("loginKey"), parseLoginKey, "login key"),
      hostKey: optional(granted("hostKey"), parseHostKey, "host key"),
    },
  };
  const containment = optional(
    of("containment"),
    parseContainment,
    "containment",
  );
  if (containment) change.containment = containment;
  if (change.containment && change.role !== "owner")
    invalid("only an own container is contained");
  if (change.grant.generation > change.generation) invalid("grant generation");
  if (change.grant.state === "accepted" && node === null)
    invalid("an accepted grant names its computer");
  if ((change.state === "revoked") !== (change.grant.state === "revoked"))
    invalid("a share and its grant are revoked together");
  return change;
}

type Row = {
  uid: string;
  role: string;
  engine: string;
  share_id: string;
  access: string;
  network: string;
  generation: number;
  state: string;
  port: number;
  revision: number;
  created_at: number;
  updated_at: number;
  person: string;
  scopes: string;
  grant_generation: number;
  grant_state: string;
  node: string | null;
  member: string | null;
  login_key: string | null;
  host_key: string | null;
  containment: string | null;
};

const decode = (row: Row): ShareRecord => ({
  ...parseShareChange({
    uid: row.uid,
    role: row.role,
    engine: row.engine,
    shareId: row.share_id,
    access: row.access,
    network: row.network,
    generation: row.generation,
    state: row.state,
    port: row.port,
    grant: {
      person: row.person,
      scopes: JSON.parse(row.scopes),
      generation: row.grant_generation,
      state: row.grant_state,
      node: row.node,
      member: row.member === null ? null : JSON.parse(row.member),
      loginKey: row.login_key,
      hostKey: row.host_key,
    },
    containment: row.containment === null ? null : JSON.parse(row.containment),
  }),
  revision: row.revision,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const SELECT = `SELECT s.*, g.person, g.scopes, g.generation AS grant_generation,
 g.state AS grant_state, g.node, g.member, g.login_key, g.host_key FROM shares s JOIN grants g ON g.share_uid=s.uid`;

/** Every share with its grant, oldest first. */
export function readShares(db: Database): ShareRecord[] {
  return db
    .query<Row, []>(`${SELECT} ORDER BY s.created_at, s.uid`)
    .all()
    .map(decode);
}

/** @internal Refused when the share changed since the change was made. */
export const SHARE_CONFLICT = "This share changed since; look again.";

/** The share without its containment, to compare two of them. */
const withoutContainment = ({
  uid,
  role,
  engine,
  shareId,
  access,
  generation,
  state,
  port,
  network,
  grant,
}: ShareChange) =>
  JSON.stringify([
    uid,
    role,
    engine,
    shareId,
    access,
    generation,
    state,
    port,
    network,
    grant,
  ]);

/** What a change may never do to the share it replaces. */
function checkStep(previous: ShareRecord, next: ShareChange) {
  if (previous.state === "revoked") {
    // All that is left to do is end its container, once.
    if (
      !previous.containment ||
      next.containment ||
      withoutContainment(previous) !== withoutContainment(next)
    )
      invalid("a revoked share never changes");
    return;
  }
  for (const key of ["role", "engine", "shareId", "access"] as const)
    if (previous[key] !== next[key]) invalid(`${key} never changes`);
  if (previous.grant.person !== next.grant.person)
    invalid("the person never changes");
  if (previous.grant.node && previous.grant.node !== next.grant.node)
    invalid("the accepted computer never changes");
  if (
    previous.grant.member &&
    previous.grant.member.world !== next.grant.member?.world
  )
    invalid("the accepted World never changes");
  if (previous.grant.hostKey && previous.grant.hostKey !== next.grant.hostKey)
    invalid("the pinned host key never changes");
  if (previous.grant.state === "accepted" && next.grant.state === "offered")
    invalid("an accepted grant is never offered again");
  if (next.generation < previous.generation) invalid("generation fell");
  if (next.state === "revoked" && next.generation <= previous.generation)
    invalid("revoking raises the generation");
}

/** Compare-and-set: `expected` is the revision the change was made from, 0 for a new share. */
export function writeShare(
  db: Database,
  expected: number,
  value: unknown,
  at: number,
): ShareRecord {
  const next = parseShareChange(value);
  return db.transaction(() => {
    const row = db
      .query<Row, [string]>(`${SELECT} WHERE s.uid=?`)
      .get(next.uid);
    const previous = row ? decode(row) : null;
    if ((previous?.revision ?? 0) !== expected) throw new Error(SHARE_CONFLICT);
    if (previous) checkStep(previous, next);
    else if (next.state === "active") {
      const active = db
        .query<{ n: number }, []>(
          "SELECT COUNT(*) AS n FROM shares WHERE state='active'",
        )
        .get();
      if ((active?.n ?? 0) >= MAX_ACTIVE_SHARES)
        throw new Error(
          `World keeps at most ${MAX_ACTIVE_SHARES} active shares; revoke one first.`,
        );
    }
    const saved: ShareRecord = {
      ...next,
      revision: expected + 1,
      createdAt: previous?.createdAt ?? at,
      updatedAt: at,
    };
    db.query(
      `INSERT INTO shares(uid,role,engine,share_id,access,generation,state,port,revision,created_at,updated_at,network,containment)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET
       generation=excluded.generation, state=excluded.state, port=excluded.port,
       revision=excluded.revision, updated_at=excluded.updated_at, network=excluded.network,
       containment=excluded.containment`,
    ).run(
      saved.uid,
      saved.role,
      saved.engine,
      saved.shareId,
      saved.access,
      saved.generation,
      saved.state,
      saved.port,
      saved.revision,
      saved.createdAt,
      saved.updatedAt,
      saved.network,
      saved.containment ? JSON.stringify(saved.containment) : null,
    );
    db.query(
      `INSERT INTO grants(share_uid,person,scopes,generation,state,node,member,login_key,host_key)
       VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(share_uid,person) DO UPDATE SET
       scopes=excluded.scopes, generation=excluded.generation,
       state=excluded.state, node=excluded.node, member=excluded.member,
       login_key=excluded.login_key, host_key=excluded.host_key`,
    ).run(
      saved.uid,
      saved.grant.person,
      JSON.stringify(saved.grant.scopes),
      saved.grant.generation,
      saved.grant.state,
      saved.grant.node,
      saved.grant.member && JSON.stringify(saved.grant.member),
      saved.grant.loginKey,
      saved.grant.hostKey,
    );
    return saved;
  })();
}

/** Committed reads and compare-and-set writes of World's shares. */
export type SharesPort = {
  /** Every share, revoked ones included: one copy of the whole history. */
  list(): readonly ShareRecord[];
  get(uid: string): ShareRecord | null;
  /**
   * The active share this World made of its own container, or null: by an
   * index, so it never reads the retained history (R3-15).
   */
  activeOwned(engine: ContainerEngineId, shareId: string): ShareRecord | null;
  /** Rejects when the stored revision is not `expected`. */
  put(expected: number, change: ShareChange): Promise<ShareRecord>;
  close(): void;
};

/** The service's side of the two tables, over the storage worker. */
export function createSharesPort(
  initial: readonly ShareRecord[],
  request: <T>(operation: StorageRequest) => Promise<T>,
): SharesPort {
  const cache = new Map(initial.map((share) => [share.uid, share]));
  /** Each active own share's uid, by its container. */
  const owned = new Map<string, string>();
  const containerKey = (engine: string, shareId: string) =>
    `${engine}\u0000${shareId}`;
  const index = (share: ShareRecord) => {
    const key = containerKey(share.engine, share.shareId);
    if (share.role === "owner" && share.state === "active")
      owned.set(key, share.uid);
    else if (owned.get(key) === share.uid) owned.delete(key);
  };
  for (const share of cache.values()) index(share);
  let closed = false;
  return {
    list: () => [...cache.values()].map((share) => structuredClone(share)),
    get: (uid) => structuredClone(cache.get(uid) ?? null),
    activeOwned(engine, shareId) {
      const uid = owned.get(containerKey(engine, shareId));
      return uid ? structuredClone(cache.get(uid) ?? null) : null;
    },
    async put(expected, share) {
      if (closed) throw new StorageWriteRejected("World storage is closed");
      const saved = await request<ShareRecord>({
        type: "share",
        expected,
        share,
      });
      if ((cache.get(saved.uid)?.revision ?? 0) < saved.revision) {
        cache.set(saved.uid, saved);
        index(saved);
      }
      return structuredClone(saved);
    },
    close: () => {
      closed = true;
    },
  };
}
