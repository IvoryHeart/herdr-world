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
