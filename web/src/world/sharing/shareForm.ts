/**
 * The share dialog's draft and its checks. The rules come from
 * `shared/containerShare.ts`, the same ones the service enforces.
 */

import {
  CONTAINER_LIMIT_BOUNDS,
  isLoginKey,
  loginKeyLines,
  MAX_SHARE_LOGINS,
  SHARE_ID,
  type ShareNetwork,
} from "../../../../shared/containerShare";
import type { StartShare } from "./containersClient";

export type ShareDraft = {
  shareId: string;
  keys: string;
  memoryMb: string;
  cpus: string;
  pids: string;
  /** No network unless the person chooses internet access (D11). */
  network: ShareNetwork;
};

export const EMPTY_DRAFT: ShareDraft = {
  shareId: "",
  keys: "",
  memoryMb: "",
  cpus: "",
  pids: "",
  network: "none",
};

export type LimitKey = keyof typeof CONTAINER_LIMIT_BOUNDS;

export const LIMIT_FIELDS: readonly {
  key: LimitKey;
  draft: "memoryMb" | "cpus" | "pids";
  label: string;
  integer: boolean;
}[] = [
  { key: "memoryMb", draft: "memoryMb", label: "Memory (MB)", integer: true },
  { key: "cpus", draft: "cpus", label: "Processors", integer: false },
  { key: "pids", draft: "pids", label: "Processes", integer: true },
];

export type ShareProblems = {
  shareId?: string;
  keys?: string;
  limits: Partial<Record<LimitKey, string>>;
};

export type ShareCheck =
  | { ok: true; share: Omit<StartShare, "engine"> }
  | { ok: false; problems: ShareProblems };

function checkLimit(
  value: string,
  key: LimitKey,
  integer: boolean,
): { value?: number; problem?: string } {
  const text = value.trim();
  if (!text) return {};
  const { min, max } = CONTAINER_LIMIT_BOUNDS[key];
  const number = Number(text);
  if (!Number.isFinite(number) || (integer && !Number.isInteger(number)))
    return { problem: integer ? "Use a whole number." : "Use a number." };
  if (number < min || number > max)
    return { problem: `Use a value from ${min} to ${max}.` };
  return { value: number };
}

/** Each field's problem, shown as the person types; blank fields are not yet a problem. */
export function checkShare(draft: ShareDraft, started: boolean): ShareCheck {
  const problems: ShareProblems = { limits: {} };
  const shareId = draft.shareId.trim();
  if (shareId ? !SHARE_ID.test(shareId) : started)
    problems.shareId = shareId
      ? "Use lowercase letters, digits and dashes, starting with a letter or digit, up to 40 characters."
      : "Name the share.";
  const logins = loginKeyLines(draft.keys);
  const bad = logins.findIndex((line) => !isLoginKey(line));
  if (bad >= 0)
    problems.keys = `Line ${bad + 1} is not an OpenSSH public key (ed25519 or ECDSA).`;
  else if (logins.length > MAX_SHARE_LOGINS)
    problems.keys = `A share takes at most ${MAX_SHARE_LOGINS} keys.`;
  else if (started && logins.length === 0)
    problems.keys = "Add at least one public key.";
  const limits: StartShare["limits"] = {};
  for (const field of LIMIT_FIELDS) {
    const checked = checkLimit(draft[field.draft], field.key, field.integer);
    if (checked.problem) problems.limits[field.key] = checked.problem;
    else if (checked.value !== undefined) limits[field.key] = checked.value;
  }
  if (
    problems.shareId ||
    problems.keys ||
    Object.keys(problems.limits).length ||
    !shareId ||
    logins.length === 0
  )
    return { ok: false, problems };
  return {
    ok: true,
    share: { shareId, logins, limits, network: draft.network },
  };
}
