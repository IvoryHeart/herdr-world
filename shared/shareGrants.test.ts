import { expect, test } from "bun:test";
import {
  olderRevokedLine,
  RECENT_REVOKED_SHARES,
  windowShares,
} from "./shareGrants";

const row = (n: number, state: "active" | "revoked", updatedAt: number) => ({
  uid: `s-${String(n).padStart(26, "0")}`,
  state,
  updatedAt,
});

test("the snapshot keeps every live share and the most recently revoked, in stored order", () => {
  const live = [row(1, "active", 1), row(2, "active", 2)];
  // Revoked rows changed at times 100..(100 + window + 3), stored oldest first.
  const revoked = Array.from({ length: RECENT_REVOKED_SHARES + 4 }, (_, n) =>
    row(10 + n, "revoked", 100 + n),
  );
  const stored = [live[0]!, ...revoked, live[1]!];
  const { shown, older } = windowShares(stored);
  expect(shown).toHaveLength(2 + RECENT_REVOKED_SHARES);
  expect(shown[0]).toBe(live[0]!);
  expect(shown.at(-1)).toBe(live[1]!);
  // The four changed longest ago are the older ones, most recent first.
  expect(older.map(({ updatedAt }) => updatedAt)).toEqual([103, 102, 101, 100]);
  expect([...shown, ...older]).toHaveLength(stored.length);
  // The same stored rows always give the same window.
  expect(windowShares([...stored].reverse()).older).toEqual(older);
  expect(olderRevokedLine(1)).toContain("1 older revoked share is kept");
});
