import { knownHarness } from "../../../shared/harnessRegistry";
import type { Vault } from "./vault";

/**
 * Each person's harness token for shared runs, kept in the Vault. Views learn
 * only whether one is set and its kind; the value reaches nothing but the
 * service, which reads it with `harnessToken` to put into a run's environment.
 */

const HARNESS_TOKEN_KINDS = ["oauth", "api_key"] as const;
export type HarnessTokenKind = (typeof HARNESS_TOKEN_KINDS)[number];

/** Any harness in World's registry can hold a token for shared runs. */
export type HarnessTokenHarness = string;

const tokenNames = (harness: string) =>
  ({
    token: `harness.${harness}.token`,
    kind: `harness.${harness}.token.kind`,
  }) as const;

/** @internal */
export const MAX_HARNESS_TOKEN = 1_024;

export class HarnessTokenError extends Error {}

export function isHarnessTokenHarness(
  value: unknown,
): value is HarnessTokenHarness {
  return typeof value === "string" && knownHarness(value);
}

function isHarnessTokenKind(value: unknown): value is HarnessTokenKind {
  return (HARNESS_TOKEN_KINDS as readonly unknown[]).includes(value);
}

/** The trimmed token, or null for empty or absent; throws on an invalid one. */
/** @internal */
export function normalizeHarnessToken(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string")
    throw new HarnessTokenError("The token must be text");
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (
    trimmed.length > MAX_HARNESS_TOKEN ||
    // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting them is the point.
    /[\u0000-\u001f\u007f-\u009f\s]/u.test(trimmed)
  )
    throw new HarnessTokenError("The token is not valid");
  return trimmed;
}

export type HarnessTokenStatus = {
  harness: HarnessTokenHarness;
  set: boolean;
  kind?: HarnessTokenKind;
};

export function harnessTokenStatus(
  vault: Pick<Vault, "get">,
  harness: HarnessTokenHarness,
): HarnessTokenStatus {
  const names = tokenNames(harness);
  if (!vault.get(names.token)) return { harness, set: false };
  const kind = vault.get(names.kind);
  return {
    harness,
    set: true,
    ...(isHarnessTokenKind(kind) ? { kind } : {}),
  };
}

/** Store a token and its kind, or clear both with a null token. Never returns the value. */
export function setHarnessToken(
  vault: Pick<Vault, "get" | "set">,
  harness: HarnessTokenHarness,
  value: unknown,
  kind: unknown,
): HarnessTokenStatus {
  const names = tokenNames(harness);
  const token = normalizeHarnessToken(value);
  if (token === null) {
    vault.set(names.token, undefined);
    vault.set(names.kind, undefined);
    return harnessTokenStatus(vault, harness);
  }
  if (!isHarnessTokenKind(kind))
    throw new HarnessTokenError("The token kind is oauth or api_key");
  vault.set(names.token, token);
  vault.set(names.kind, kind);
  return harnessTokenStatus(vault, harness);
}

/**
 * For the service only, to place in a run's environment. Not exposed over any
 * route. Undefined when no token is set or its kind is unknown.
 */
export function harnessToken(
  vault: Pick<Vault, "get">,
  harness: HarnessTokenHarness,
): { token: string; kind: HarnessTokenKind } | undefined {
  const names = tokenNames(harness);
  const token = vault.get(names.token);
  const kind = vault.get(names.kind);
  return token && isHarnessTokenKind(kind) ? { token, kind } : undefined;
}
