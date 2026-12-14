/**
 * A person's harness token for shared runs: the Settings requests. Kept out of
 * `integrations.ts` so World's startup does not carry it; only the Vault tab's
 * token field loads it.
 */
import type { HarnessTokenKind } from "../../shared/harnessToken";
import { parseHarnessTokenKind } from "../../shared/harnessToken";
import {
  type FetchLike,
  record,
  text,
  WORLD_INTEGRATIONS_PATH,
} from "./integrations";

export type HarnessTokenStatus = {
  harness: string;
  set: boolean;
  kind?: HarnessTokenKind;
};

/** Whether a Vault secret name is a harness's shared-run token. */
export function isHarnessTokenSecret(name: string): boolean {
  return /^harness\.[a-z0-9-]+\.token$/u.test(name);
}

function parseHarnessTokenStatus(
  value: unknown,
  harness: string,
): HarnessTokenStatus {
  const item = record(value);
  const kind = parseHarnessTokenKind(item?.kind);
  return {
    harness,
    set: item?.set === true,
    ...(item?.set === true && kind ? { kind } : {}),
  };
}

async function harnessTokenRequest(
  harness: string,
  init: RequestInit,
  fetchImpl: FetchLike,
): Promise<HarnessTokenStatus> {
  const response = await fetchImpl(
    `${WORLD_INTEGRATIONS_PATH}/harness-token/${encodeURIComponent(harness)}`,
    {
      ...init,
      headers: {
        accept: "application/json",
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
      signal: AbortSignal.timeout(15_000),
    },
  );
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      text(record(body)?.error) || "Could not reach the token settings",
    );
  return parseHarnessTokenStatus(body, harness);
}

/** Whether a shared-run token is set for the harness, and its kind. */
export function fetchHarnessToken(
  harness: string,
  fetchImpl: FetchLike = fetch,
): Promise<HarnessTokenStatus> {
  return harnessTokenRequest(harness, { method: "GET" }, fetchImpl);
}

/** Save (a string) or clear (null) the token; the value is never returned. */
export function saveHarnessToken(
  harness: string,
  token: string | null,
  kind: HarnessTokenKind,
  fetchImpl: FetchLike = fetch,
): Promise<HarnessTokenStatus> {
  return harnessTokenRequest(
    harness,
    {
      method: "PUT",
      body: JSON.stringify(token === null ? { token: null } : { token, kind }),
    },
    fetchImpl,
  );
}
