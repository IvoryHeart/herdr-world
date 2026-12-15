import { revokedChange } from "../../grants/share-record";
import {
  createSharesPort,
  parseShareChange,
  type ShareChange,
  type ShareRecord,
  type SharesPort,
} from "../../../storage/share-store";

export const SHARE_UID = "s-0123456789abcdefghijklmnop";
export const DEV_A = { login: "dev-a@example.test", node: "nDevA1" } as const;
export const DEV_B = { login: "dev-b@example.test", node: "nDevB1" } as const;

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
  port: 4100,
  grant: {
    person: DEV_B.login,
    scopes: ["ask"],
    generation: 1,
    state: "accepted",
    node: DEV_B.node,
    member: null,
    loginKey: null,
    hostKey: null,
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
