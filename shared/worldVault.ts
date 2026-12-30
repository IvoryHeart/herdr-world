/**
 * World's vault as World publishes it (openspec world-vault): where the key
 * is, whether World can open it, and the names of the secrets it holds, never
 * their values. The service reads it (server/src/vault/vault-watch.ts) and
 * publishes it in `world.snapshot` as `vault`; Settings › Integrations › Vault
 * reads that one value from the browser's World replica.
 */

export type VaultSecretStatus = {
  name: string;
  label: string;
  /** The integration that uses it. */
  usedBy: string;
};

/** Where World keeps every secret it holds; never their values. */
export type VaultStatus = {
  /** Where the vault's key is: the system keychain or a file beside it. */
  backend: "file" | "keychain";
  label: string;
  /**
   * `locked`: the keychain holding its key is out of reach now;
   * `unreadable`: damaged, or its key is gone or different; kept as it is
   * and writes refused until the owner sets it aside (`herdr-world vault
   * reset`).
   */
  state?: "open" | "locked" | "unreadable";
  detail: string;
  secrets: VaultSecretStatus[];
  /** Secrets this start moved in from an older release's files (labels). */
  moved?: string[];
  /**
   * Secrets whose older file World couldn't read (damaged, or not a plain
   * file), so it was left in place and the secret is not in use (labels).
   */
  notMoved?: string[];
};

const text = (value: unknown) => (typeof value === "string" ? value : "");

/** The published vault, or null when the snapshot carries none. */
export function parseVaultStatus(value: unknown): VaultStatus | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const vault = value as Record<string, unknown>;
  const labels = (list: unknown) =>
    Array.isArray(list) ? list.map(text).filter(Boolean) : [];
  const moved = labels(vault.moved);
  const notMoved = labels(vault.notMoved);
  return {
    backend: vault.backend === "keychain" ? "keychain" : "file",
    label: text(vault.label) || "Encrypted file on this computer",
    ...(vault.state === "locked" || vault.state === "unreadable"
      ? { state: vault.state }
      : {}),
    detail: text(vault.detail),
    ...(moved.length ? { moved } : {}),
    ...(notMoved.length ? { notMoved } : {}),
    secrets: Array.isArray(vault.secrets)
      ? vault.secrets.flatMap((secret) => {
          const item =
            secret && typeof secret === "object"
              ? (secret as Record<string, unknown>)
              : null;
          return item && text(item.name)
            ? [
                {
                  name: text(item.name),
                  label: text(item.label) || text(item.name),
                  usedBy: text(item.usedBy),
                },
              ]
            : [];
        })
      : [],
  };
}
