import type { Database } from "bun:sqlite";

/**
 * Verify-then-retire (world-agent-identity task 7.4, design §4): an old table
 * folded into `entities` and `facts` is retired only when a check shows every
 * one of its rows copied and none pending. Retiring renames it `retired_<name>`
 * in the same file; nothing is deleted, and rolling back renames it back. Each
 * table names here how a row counts as copied; a World-as-one step that moves
 * a table's last reader adds its entry and sends `retire`.
 */
const folded = {
  /** A resident is copied once a `resident` link names it (task 7.5 retires). */
  apartment_residents: `SELECT count(*) AS rows,
      sum(NOT EXISTS (SELECT 1 FROM facts f WHERE f.field='resident' AND f.item=r.id)) AS pending
    FROM apartment_residents r`,
} as const;
export type FoldedTable = keyof typeof folded;
export type RetirementOperation =
  | { type: "retire"; table: FoldedTable }
  | { type: "restore-retired"; table: FoldedTable };

const exists = (db: Database, name: string) =>
  !!db
    .query("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
    .get(name);

/** How many of a live table's rows are copied, and how many are pending. */
function retirementCheck(db: Database, table: FoldedTable) {
  if (!exists(db, table)) return { rows: 0, pending: 0, retired: true };
  const { rows, pending } = db.query(folded[table]).get() as {
    rows: number;
    pending: number | null;
  };
  return { rows, pending: pending ?? 0, retired: false };
}

/**
 * Renames a table `retired_<name>` once none of its rows is pending; while any
 * is, the table and its reader stay and the call is refused. `restore-retired`
 * renames it back, as a rollback of the retiring step does.
 */
export function writeRetirement(db: Database, operation: RetirementOperation) {
  const { table } = operation;
  if (!(table in folded)) throw new Error("not a folded table");
  if (operation.type === "restore-retired") {
    if (exists(db, table)) throw new Error(`${table} is not retired`);
    db.exec(`ALTER TABLE retired_${table} RENAME TO ${table}`);
    return retirementCheck(db, table);
  }
  const check = retirementCheck(db, table);
  if (check.retired) return check;
  if (check.pending)
    throw new Error(`${table} keeps ${check.pending} pending rows`);
  db.exec(`ALTER TABLE ${table} RENAME TO retired_${table}`);
  return { ...check, retired: true };
}
