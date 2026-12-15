/**
 * A person's harness token for shared runs (openspec share-world, D5): what
 * kind it is decides which variable a run receives it in. Shared by the
 * Vault, the harness adapters and the Vault tab.
 */
export const HARNESS_TOKEN_KINDS = ["oauth", "api_key"] as const;
export type HarnessTokenKind = (typeof HARNESS_TOKEN_KINDS)[number];

export const HARNESS_TOKEN_KIND_LABELS: Record<HarnessTokenKind, string> = {
  oauth: "Login token",
  api_key: "API key",
};

export function parseHarnessTokenKind(value: unknown): HarnessTokenKind | null {
  return HARNESS_TOKEN_KINDS.find((kind) => kind === value) ?? null;
}

/**
 * What the token means in a share with a shared account, the one access
 * mode there is (design D8): the same words in the Vault and in Share, so
 * neither promises more than the other.
 */
export const SHARED_RUN_TOKEN_NOTE =
  "The token stays in World and never enters the container, so no one in the share can read it. While a run you start goes on, though, everyone in the shared account can use that run's model access, and its spending is yours.";
