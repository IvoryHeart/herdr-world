import { Database } from "bun:sqlite";
import { join } from "node:path";
import {
  writeApartments,
  type ApartmentMoveIn,
} from "../../server/src/storage/apartments";
import { migrateWorldDatabase } from "../../server/src/storage/world-schema";

const HARNESSES = ["claude", "codex", "pi", "omp"] as const;

/**
 * Past agents found asleep over 90 days, as a long-used host's Apartments
 * hold them (#1740): synthetic names and example paths only.
 */
function pastResidents(count: number, now: number): ApartmentMoveIn[] {
  const span = 90 * 24 * 3_600_000;
  return Array.from({ length: count }, (_, n) => {
    const at = Math.floor(now - 7_200_000 - (span * (n + 1)) / count);
    const harness = HARNESSES[n % HARNESSES.length]!;
    return {
      name: `past-${n + 1}`,
      harness,
      cwd: `/srv/example/project-${(n % 7) + 1}`,
      room: null,
      tab: null,
      connection_id: "load-past",
      connection_label: "Past host",
      runtime: "herdr",
      terminal_id: `session:past-${n + 1}`,
      first_seen_at: at - 1_800_000,
      moved_out_at: at,
      move_out: "found",
      summary: `Found asleep: synthetic task ${n + 1}`,
      last_report: null,
      links: n % 9 ? [] : [{ kind: "pr", number: n + 1 }],
      session_id: `0f0e0d0c-0000-4000-9000-${String(n + 1).padStart(12, "0")}`,
      appearance: null,
    };
  });
}

/** Writes the residents into World's database before World opens it. */
export function seedApartments(dataDir: string, count: number, now: number) {
  const db = new Database(join(dataDir, "world.sqlite"), { create: true });
  try {
    migrateWorldDatabase(db, join(dataDir, "world.sqlite"), undefined, now);
    const residents = pastResidents(count, now);
    for (let from = 0; from < residents.length; from += 500)
      db.transaction(() =>
        writeApartments(
          db,
          { type: "found", residents: residents.slice(from, from + 500) },
          now,
        ),
      )();
  } finally {
    db.close();
  }
}
