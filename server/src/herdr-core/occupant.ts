import { createHash } from "node:crypto";

/**
 * The observed program at one core address: native identity plus the mirror's
 * occupancy token. A restarted event retires it even with identical pid/argv.
 * This evidence belongs to one connection generation; reconnects do not prove
 * asker continuity and therefore leave saved answers available through ask get.
 */
export function coreOccupantFingerprint(
  coreId: string,
  record: {
    address: string;
    pid?: unknown;
    argv?: unknown;
    template?: unknown;
  },
  occupancy = 1,
): string | null {
  if (typeof record.pid !== "number" || !Number.isSafeInteger(record.pid))
    return null;
  return createHash("sha256")
    .update(
      JSON.stringify([
        "herdr-core-occupant-v1",
        coreId,
        occupancy,
        record.address,
        record.pid,
        Array.isArray(record.argv) ? record.argv : [],
        typeof record.template === "string" ? record.template : null,
      ]),
    )
    .digest("hex");
}

/**
 * The program at one core address as every World start reads it: core's
 * identity, the address, pid, argv, template and whether it runs. Unlike
 * `coreOccupantFingerprint` it carries no mirror occupancy token, which a
 * fresh mirror numbers afresh, so it is the evidence a turn saved before a
 * World restart is taken over by (server/src/world/world-finishes.ts). A
 * restart core reports while World is down gets a new pid; one that reuses
 * pid and argv can't be told apart without the event, and is taken as the
 * same program.
 */
export function coreProgramPrint(
  coreId: string,
  record: {
    address: string;
    pid?: unknown;
    argv?: unknown;
    template?: unknown;
    state?: unknown;
  },
): string | null {
  if (typeof record.pid !== "number" || !Number.isSafeInteger(record.pid))
    return null;
  return createHash("sha256")
    .update(
      JSON.stringify([
        "herdr-core-program-v1",
        coreId,
        record.address,
        record.pid,
        Array.isArray(record.argv) ? record.argv : [],
        typeof record.template === "string" ? record.template : null,
        record.state === "live",
      ]),
    )
    .digest("hex");
}
