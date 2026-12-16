import {
  createSharesPort,
  parseShareChange,
  type ShareChange,
  type ShareRecord,
  type SharesPort,
} from "../../../storage/share-store";
import { revokedChange } from "../../grants/share-record";

export const SHARE_UID = "s-0123456789abcdefghijklmnop";
/** The endpoint ids of Dev A's and Dev B's Worlds, and of a stranger's. */
export const DEV_A = "a".repeat(64);
export const DEV_B = "b".repeat(64);
export const DEV_C = "c".repeat(64);

/** Dev A's active share of the container `demo`, accepted by Dev B. */
export const acceptedShare = (
  grant: Partial<ShareChange["grant"]> = {},
): ShareChange => ({
  uid: SHARE_UID,
  role: "owner",
  engine: "docker",
  shareId: "demo",
  access: "shared-account",
  network: "none",
  generation: 1,
  state: "active",
  grant: {
    person: DEV_B,
    scopes: ["ask"],
    generation: 1,
    state: "accepted",
    node: DEV_B,
    member: null,
    loginKey: null,
    hostKey: null,
    invite: null,
    pending: null,
    ...grant,
  },
});

/** A share store in memory with the tables' compare-and-set rule. */
export function memoryShares(...initial: ShareChange[]): SharesPort {
  const rows = new Map<string, ShareRecord>(
    initial.map((share) => [
      share.uid,
      { ...share, revision: 1, createdAt: 0, updatedAt: 0 },
    ]),
  );
  return createSharesPort([...rows.values()], async <T>(operation: unknown) => {
    const { expected, share } = operation as {
      expected: number;
      share: ShareChange;
    };
    const next = parseShareChange(share);
    if ((rows.get(next.uid)?.revision ?? 0) !== expected)
      throw new Error("This share changed since; look again.");
    const saved = {
      ...next,
      revision: expected + 1,
      createdAt: 0,
      updatedAt: 0,
    };
    rows.set(next.uid, saved);
    return structuredClone(saved) as T;
  });
}

/** The stored share revoked, as the sharer's World writes it. */
export async function revokeShare(shares: SharesPort, uid = SHARE_UID) {
  const share = shares.get(uid);
  if (!share) throw new Error("no such share");
  await shares.put(share.revision, revokedChange(share));
}
