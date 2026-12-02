import { Database } from "bun:sqlite";
import type { ApartmentResident } from "../../../../shared/apartments";
import {
  type ApartmentsPort,
  createApartmentsPort,
  readApartments,
  residentMoveIn,
  writeApartments,
} from "../apartments";
import type { StorageRequest } from "../world-protocol";
import { migrateWorldDatabase } from "../world-schema";

/**
 * The real Apartments store on a private in-memory World database, for tests
 * and the preview fixture: the same rules, no writer process. Initial
 * residents move in first, as observed ends.
 */
export function memoryApartmentsPort(
  initial: readonly ApartmentResident[] = [],
  now: () => number,
  bounds: { capacity?: number } = {},
): ApartmentsPort & { db: Database } {
  const db = new Database(":memory:");
  migrateWorldDatabase(db, ":memory:", undefined, 0);
  const write = (operation: Parameters<typeof writeApartments>[1]) =>
    db.transaction(() => writeApartments(db, operation, now(), bounds))();
  let residents: ApartmentResident[] = [];
  for (const resident of initial)
    residents = write({
      type: "move-in",
      resident: residentMoveIn(resident),
    }).residents;
  const port = createApartmentsPort(
    residents,
    async <T>(op: StorageRequest) => {
      if (op.type !== "apartments") throw new Error("unexpected request");
      return write(op.operation) as T;
    },
  );
  return Object.assign(port, { db });
}

/** One conversation an agent record holds, as the agent store writes it. */
export type RecordedConversation = {
  item: string;
  connection_id: string;
  first_seen: number;
  last_seen: number | null;
};

/**
 * Writes an agent record with its conversations into the port's store, as
 * the agent store would, and lists Apartments again from it (the agent
 * store's `onResidents`). Returns the agent's ID.
 */
export function recordAgent(
  port: ApartmentsPort & { db: Database },
  agent: {
    id: string;
    created_at?: number;
    ended_at?: number | null;
    harness?: string;
    folder?: string | null;
    name?: string | null;
    current?: string | null;
    conversations: readonly RecordedConversation[];
  },
): string {
  const { db } = port;
  const at = agent.created_at ?? 0;
  db.query("INSERT OR IGNORE INTO world_ids(id) VALUES(?)").run(agent.id);
  db.query(
    "INSERT OR REPLACE INTO entities(id,kind,created_at,ended_at) VALUES(?,'agent',?,?)",
  ).run(agent.id, at, agent.ended_at ?? null);
  const fact = (field: string, item: string, value: unknown) =>
    db
      .query(
        `INSERT INTO facts(entity_id,field,item,value,revision,updated_at) VALUES(?,?,?,?,1,?)
         ON CONFLICT(entity_id,field,item) DO UPDATE SET value=excluded.value`,
      )
      .run(agent.id, field, item, JSON.stringify(value), at);
  if (agent.harness) fact("harness", "", agent.harness);
  if (agent.folder !== undefined) fact("folder", "", agent.folder);
  if (agent.name) fact("name", "", { name: agent.name, mirror: null });
  for (const each of agent.conversations)
    fact("conversation", each.item, {
      connection_id: each.connection_id,
      source: null,
      first_seen: each.first_seen,
      last_seen: each.last_seen,
    });
  if (agent.current !== undefined)
    fact("conversation.current", "", agent.current);
  port.replace(readApartments(db));
  return agent.id;
}
