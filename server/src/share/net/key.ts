/**
 * This World's secret key for direct connections (openspec share-world,
 * D14): 32 random bytes kept in its Vault as `share.direct_key`, made the
 * first time it shares or joins and the same across restarts, so
 * invitations and the Worlds pinned to it stay valid. Its public half, the
 * endpoint id, is the World's identity to the people it shares with; the
 * key itself never leaves the Vault and the service.
 */
import type { Vault } from "../../integrations/vault";
import { newSecretKey } from "./direct-net";

const HEX = /^[0-9a-f]{64}$/;

type Verified<T> = { ok: true; value: T } | { ok: false; why: string };

export function directKey(
  vault: Pick<Vault, "get" | "set">,
): () => Promise<Verified<Uint8Array>> {
  return async () => {
    try {
      const kept = vault.get("share.direct_key");
      if (kept !== undefined) {
        if (!HEX.test(kept))
          return {
            ok: false,
            why: "World's key for direct connections in its Vault isn't one World made; remove it to make a new one, which ends every share.",
          };
        return { ok: true, value: Buffer.from(kept, "hex") };
      }
      const made = newSecretKey();
      vault.set("share.direct_key", Buffer.from(made).toString("hex"));
      return { ok: true, value: made };
    } catch {
      return {
        ok: false,
        why: "World couldn't keep its key for direct connections in its Vault.",
      };
    }
  };
}
