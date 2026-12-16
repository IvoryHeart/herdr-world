import {
  harnessEntry,
  harnessId,
  knownHarness,
} from "../../../shared/harnessRegistry";
import {
  type HarnessTokenKind,
  parseHarnessTokenKind,
} from "../../../shared/harnessToken";
import type { HarnessTokenRow } from "../../../shared/integrations";
import type { SharedRunToken } from "../share/harness/types";
import { fileVault, type Vault } from "./vault";

/**
 * Each person's harness token for shared runs, kept in the Vault. Views learn
 * only whether one is set and its kind; the value reaches nothing but the
 * service, which reads it with `harnessToken` for the model calls World makes
 * for a run (`share/broker/`); no run and no container is ever given it.
 */

/**
 * A harness's canonical registry id, never one of its aliases.
 * Only this form names a Vault entry, so one harness never has two.
 */
export type HarnessTokenHarness = string & { readonly canonical: true };

/** Whether the value is a registry id as-is, not an alias or an unknown name. */
export function isCanonicalHarness(
  value: unknown,
): value is HarnessTokenHarness {
  return (
    typeof value === "string" &&
    knownHarness(value) &&
    harnessId(value) === value
  );
}

const tokenNames = (harness: HarnessTokenHarness) =>
  ({
    token: `harness.${harness}.token`,
    kind: `harness.${harness}.token.kind`,
  }) as const;

/** @internal The longest token World stores. */
export const MAX_HARNESS_TOKEN = 1_024;

/** A token or kind World refuses; the message is safe to show. */
export class HarnessTokenError extends Error {}

/**
 * @internal The trimmed token, or null for empty or absent; throws on an
 * invalid one.
 */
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

/** Whether a harness's token is set, and its kind; never the value. */
export type HarnessTokenStatus = {
  harness: HarnessTokenHarness;
  set: boolean;
  kind?: HarnessTokenKind;
};

/** The status of one harness's token. */
export function harnessTokenStatus(
  vault: Pick<Vault, "get">,
  harness: HarnessTokenHarness,
): HarnessTokenStatus {
  const names = tokenNames(harness);
  if (!vault.get(names.token)) return { harness, set: false };
  const parsed = parseHarnessTokenKind(vault.get(names.kind));
  return {
    harness,
    set: true,
    ...(parsed ? { kind: parsed } : {}),
  };
}

/** Store a token and its kind, or clear both with a null token. Never returns the value. */
export function setHarnessToken(
  vault: Pick<Vault, "get" | "update">,
  harness: HarnessTokenHarness,
  value: unknown,
  kind: unknown,
): HarnessTokenStatus {
  const names = tokenNames(harness);
  const token = normalizeHarnessToken(value);
  if (token === null) {
    vault.update({ [names.token]: undefined, [names.kind]: undefined });
    return harnessTokenStatus(vault, harness);
  }
  const parsedKind = parseHarnessTokenKind(kind);
  if (!parsedKind)
    throw new HarnessTokenError("The token kind is oauth or api_key");
  vault.update({ [names.token]: token, [names.kind]: parsedKind });
  return harnessTokenStatus(vault, harness);
}

/**
 * For the service only, for the model calls it makes. Not exposed over any
 * route. Undefined when no token is set or its kind is unknown.
 */
export function harnessToken(
  vault: Pick<Vault, "get">,
  harness: HarnessTokenHarness,
): { token: string; kind: HarnessTokenKind } | undefined {
  const names = tokenNames(harness);
  const token = vault.get(names.token);
  const kind = parseHarnessTokenKind(vault.get(names.kind));
  return token && kind ? { token, kind } : undefined;
}

/**
 * This World's token for a harness by Herdr's id, read from the Vault file
 * at `path` when a run starts, in the shape a shared run receives it. A name
 * that isn't a canonical registry id has no token.
 */
export function vaultHarnessToken(
  path: string,
  harness: string,
): SharedRunToken | undefined {
  if (!isCanonicalHarness(harness)) return undefined;
  const found = harnessToken(fileVault(path), harness);
  return found ? { kind: found.kind, value: found.token } : undefined;
}

/**
 * One row per harness that can run in a share, set or not, so the Vault tab
 * can take the first token. `supported` is the service's list of harness ids.
 */
export function harnessTokenRows(
  vault: Pick<Vault, "get">,
  supported: readonly string[],
): HarnessTokenRow[] {
  return supported.flatMap((id) => {
    if (!isCanonicalHarness(id)) return [];
    const { set, kind } = harnessTokenStatus(vault, id);
    return [
      {
        harness: id,
        label: `${harnessEntry(id).name} token for shared runs`,
        set,
        ...(kind ? { kind } : {}),
      },
    ];
  });
}
