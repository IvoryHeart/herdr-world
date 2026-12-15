/**
 * World's shares and grants (openspec share-world, D15): two tables in
 * `world.sqlite`. A share is one container shared between two people's
 * Worlds, under one id both hold; its grant names the other World and what
 * they may do. They change together, in one compare-and-set write.
 *
 * Neither table holds a token, private key, address or host name: the other
 * World is kept only as its endpoint id, the public key its connections are
 * verified against (D14). An unused invitation is kept as the SHA-256 of its
 * secret and when it stops working, never the secret or the link. The two
 * public keys of the container's login are kept, each in both Worlds: the
 * container's host key, which the person it was shared with pins, and their
 * own login key, which the sharer's World lets in. A revoked share keeps its
 * row; nothing is trimmed.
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
  ENDPOINT_ID,
  GRANT_STATES,
  type GrantState,
  isCount,
  isShareUid,
  parseLegacyLogin,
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

/** The person of a grant nobody was let in to yet: `invite:` and 26 random characters. */
export const INVITE_PERSON = /^invite:[a-z2-7]{26}$/;

/** A SHA-256 digest in hex, as an invitation's secret is kept. */
const DIGEST = /^[0-9a-f]{64}$/;

/** An unused invitation, as the sharer's World keeps it: never its secret. */
export type InviteRecord = {
  /** SHA-256 of the secret, in hex. */
  hash: string;
  expiresAt: number;
};

/**
 * The World that opened an invitation and waits for the sharer to allow it:
 * what its connection verified and what it said of itself.
 */
export type PendingRecord = {
  endpoint: string;
  member: Person;
  loginKey: string | null;
  askedAt: number;
  /** The sharer said no, or it gave up; it is told so when it next asks. */
  refused: boolean;
};

/** What the other person may do, and the World it is bound to. */
type ShareGrant = {
  /**
   * Who the grant is for. On the sharer's side `invite:<random>` while it is
   * only offered, then the other World's endpoint id once allowed; on the
   * recipient's, the sharer's endpoint id. A share made under the earlier
   * Tailscale route keeps the login it named, and is only ever revoked.
   */
  person: string;
  scopes: ShareScope[];
  /** Live only while this equals the share's own generation. */
  generation: number;
  state: GrantState;
  /** The other World's endpoint id, pinned; null until the sharer allows it. */
  node: string | null;
  /** The other World's person, as tasks and drivers name them; null until told. */
  member: Person | null;
  /** The invited person's public login key; null until they give one. */
  loginKey: string | null;
  /** The container's public host key; null until the sharer's World read it. */
  hostKey: string | null;
  /** The sharer's unused invitation; null once used, denied or replaced. */
  invite: InviteRecord | null;
  /** The World waiting to be allowed in; only the sharer's side has one. */
  pending: PendingRecord | null;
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

/** A pending join that is exactly one, or null. */
export function parsePending(value: unknown): PendingRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const of = (name: string): unknown => Reflect.get(value, name);
  const endpoint = of("endpoint");
  const member = parsePerson(of("member"));
  const key = of("loginKey");
  const loginKey = key === null ? null : parseLoginKey(key);
  const askedAt = of("askedAt");
  const refused = of("refused");
  return typeof endpoint === "string" &&
    ENDPOINT_ID.test(endpoint) &&
    member &&
    (key === null || loginKey) &&
    isCount(askedAt, 0) &&
    typeof refused === "boolean" &&
    Object.keys(value).length === 5
    ? { endpoint, member, loginKey, askedAt, refused }
    : null;
}

/** Who a grant names, as stored: see `ShareGrant.person`. */
const parsePersonField = (value: unknown, revoked: boolean): string | null =>
  typeof value === "string" &&
  (INVITE_PERSON.test(value) || ENDPOINT_ID.test(value))
    ? value
    : revoked
      ? parseLegacyLogin(value)
      : null;

/** Whether a grant was made under the Tailscale route, before schema 25. */
export const isLegacyGrant = (grant: Pick<ShareGrant, "person">): boolean =>
  !INVITE_PERSON.test(grant.person) && !ENDPOINT_ID.test(grant.person);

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

/**
 * Schema 25 (after containment's 24): the share tables for direct
 * connections (D14). The peer port goes; a grant is keyed by its share alone,
 * since its person becomes the other World's endpoint id once allowed; it
 * gains an unused invitation's digest and expiry, and the World waiting to
 * be allowed in. Every share made under the Tailscale route is revoked here,
 * one generation on, with its login key forgotten; its rows stay. An own
 * container someone may have logged in to owes a stop, as any revoke would.
 */
export const shareDirectMigration = `DROP INDEX IF EXISTS shares_active_container;
DROP INDEX IF EXISTS grants_one_live;
ALTER TABLE grants RENAME TO grants_v24;
ALTER TABLE shares RENAME TO shares_v24;
CREATE TABLE shares (
 uid TEXT PRIMARY KEY NOT NULL CHECK(length(uid)=28),
 role TEXT NOT NULL CHECK(role IN ('owner','recipient')),
 engine TEXT NOT NULL,
 share_id TEXT NOT NULL CHECK(length(share_id) BETWEEN 1 AND 40),
 access TEXT NOT NULL,
 generation INTEGER NOT NULL CHECK(generation>=1),
 state TEXT NOT NULL CHECK(state IN ('active','revoked')),
 revision INTEGER NOT NULL CHECK(revision>=1),
 created_at INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 network TEXT NOT NULL DEFAULT 'none' CHECK(network IN ('none','internet')),
 containment TEXT CHECK(containment IS NULL OR json_valid(containment))
);
CREATE UNIQUE INDEX shares_active_container ON shares(engine,share_id)
 WHERE role='owner' AND state='active';
CREATE TABLE grants (
 share_uid TEXT PRIMARY KEY NOT NULL REFERENCES shares(uid),
 person TEXT NOT NULL CHECK(length(person) BETWEEN 1 AND 256),
 scopes TEXT NOT NULL CHECK(json_valid(scopes)),
 generation INTEGER NOT NULL CHECK(generation>=1),
 state TEXT NOT NULL CHECK(state IN ('offered','accepted','revoked')),
 node TEXT,
 member TEXT CHECK(member IS NULL OR json_valid(member)),
 login_key TEXT CHECK(login_key IS NULL OR length(login_key)<=512),
 host_key TEXT CHECK(host_key IS NULL OR length(host_key)<=512),
 invite_hash TEXT CHECK(invite_hash IS NULL OR length(invite_hash)=64),
 invite_expires_at INTEGER,
 pending TEXT CHECK(pending IS NULL OR (json_valid(pending) AND length(pending)<=2048)),
 CHECK(state<>'accepted' OR node IS NOT NULL),
 CHECK((invite_hash IS NULL)=(invite_expires_at IS NULL))
);
INSERT INTO shares(uid,role,engine,share_id,access,generation,state,revision,created_at,updated_at,network,containment)
 SELECT s.uid,s.role,s.engine,s.share_id,s.access,
  CASE WHEN s.state='active' THEN s.generation+1 ELSE s.generation END,
  'revoked',
  CASE WHEN s.state='active' THEN s.revision+1 ELSE s.revision END,
  s.created_at,s.updated_at,s.network,
  CASE WHEN s.state='active' AND s.role='owner' AND s.containment IS NULL AND EXISTS(
   SELECT 1 FROM grants_v24 g WHERE g.share_uid=s.uid AND g.login_key IS NOT NULL
    AND EXISTS(SELECT 1 FROM json_each(g.scopes) WHERE value='join'))
  THEN '{"how":"stop","instance":null}' ELSE s.containment END
 FROM shares_v24 s;
INSERT OR IGNORE INTO grants(share_uid,person,scopes,generation,state,node,member,login_key,host_key)
 SELECT share_uid,person,scopes,generation,'revoked',NULL,member,NULL,host_key
 FROM grants_v24 ORDER BY state<>'revoked' DESC;
DROP TABLE grants_v24;
DROP TABLE shares_v24;`;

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

/** An unused invitation that is exactly one, or null. */
function parseInviteRecord(value: unknown): InviteRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const hash = Reflect.get(value, "hash");
  const expiresAt = Reflect.get(value, "expiresAt");
  return typeof hash === "string" &&
    DIGEST.test(hash) &&
    isCount(expiresAt, 0) &&
    Object.keys(value).length === 2
    ? { hash, expiresAt }
    : null;
}

/** @internal Validates a whole change; the worker trusts nothing it is sent. */
export function parseShareChange(value: unknown): ShareChange {
  const share = object(value, "not an object");
  const grant = object(Reflect.get(share, "grant"), "grant");
  const of = (name: string): unknown => Reflect.get(share, name);
  const granted = (name: string): unknown => Reflect.get(grant, name);
  const uid = of("uid");
  const shareId = of("shareId");
  const node = granted("node");
  if (!isShareUid(uid)) return invalid("uid");
  if (typeof shareId !== "string" || !SHARE_ID.test(shareId))
    return invalid("share id");
  if (node !== null && !(typeof node === "string" && ENDPOINT_ID.test(node)))
    return invalid("node");
  const state = need(
    SHARE_STATES.find((each) => each === of("state")),
    "state",
  );
  const change: ShareChange = {
    uid,
    role: need(parseShareRole(of("role")), "role"),
    engine: need(parseContainerEngine(of("engine")), "engine"),
    shareId,
    access: need(parseShareAccess(of("access")), "access"),
    network: need(parseShareNetwork(of("network")), "network"),
    generation: count(of("generation"), 1, "generation"),
    state,
    grant: {
      person: need(
        parsePersonField(granted("person"), state === "revoked"),
        "person",
      ),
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
      invite: optional(granted("invite"), parseInviteRecord, "invitation"),
      pending: optional(granted("pending"), parsePending, "pending"),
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
    invalid("an accepted grant names its World");
  const { person, invite, pending } = change.grant;
  if (ENDPOINT_ID.test(person) && node !== person)
    invalid("a grant names the World it is pinned to");
  if (INVITE_PERSON.test(person) && (node !== null || change.role !== "owner"))
    invalid("only an offer of this World's own is an invitation");
  if ((invite || pending) && !INVITE_PERSON.test(person))
    invalid("only an offer has an invitation or a World waiting");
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
  invite_hash: string | null;
  invite_expires_at: number | null;
  pending: string | null;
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
    grant: {
      person: row.person,
      scopes: JSON.parse(row.scopes),
      generation: row.grant_generation,
      state: row.grant_state,
      node: row.node,
      member: row.member === null ? null : JSON.parse(row.member),
      loginKey: row.login_key,
      hostKey: row.host_key,
      invite:
        row.invite_hash === null || row.invite_expires_at === null
          ? null
          : { hash: row.invite_hash, expiresAt: row.invite_expires_at },
      pending: row.pending === null ? null : JSON.parse(row.pending),
    },
    containment: row.containment === null ? null : JSON.parse(row.containment),
  }),
  revision: row.revision,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const SELECT = `SELECT s.*, g.person, g.scopes, g.generation AS grant_generation,
 g.state AS grant_state, g.node, g.member, g.login_key, g.host_key,
 g.invite_hash, g.invite_expires_at, g.pending FROM shares s JOIN grants g ON g.share_uid=s.uid`;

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
  // An invitation becomes the World that was allowed in, once.
  if (
    previous.grant.person !== next.grant.person &&
    !(
      INVITE_PERSON.test(previous.grant.person) &&
      next.grant.state === "accepted"
    )
  )
    invalid("the person never changes");
  if (previous.grant.node && previous.grant.node !== next.grant.node)
    invalid("the pinned World never changes");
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
      `INSERT INTO shares(uid,role,engine,share_id,access,generation,state,revision,created_at,updated_at,network,containment)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(uid) DO UPDATE SET
       generation=excluded.generation, state=excluded.state,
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
      saved.revision,
      saved.createdAt,
      saved.updatedAt,
      saved.network,
      saved.containment ? JSON.stringify(saved.containment) : null,
    );
    db.query(
      `INSERT INTO grants(share_uid,person,scopes,generation,state,node,member,login_key,host_key,invite_hash,invite_expires_at,pending)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(share_uid) DO UPDATE SET
       person=excluded.person, scopes=excluded.scopes, generation=excluded.generation,
       state=excluded.state, node=excluded.node, member=excluded.member,
       login_key=excluded.login_key, host_key=excluded.host_key,
       invite_hash=excluded.invite_hash, invite_expires_at=excluded.invite_expires_at,
       pending=excluded.pending`,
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
      saved.grant.invite?.hash ?? null,
      saved.grant.invite?.expiresAt ?? null,
      saved.grant.pending && JSON.stringify(saved.grant.pending),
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
