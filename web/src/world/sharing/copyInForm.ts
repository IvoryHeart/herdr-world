/**
 * The copy-in dialog's draft and its checks. These catch what a person can fix
 * while typing; the service still refuses anything else in its own words.
 */

import type { CopyInItem, CopyInOutcome } from "./containersReply";

/** The most items one copy carries (the service's limit). */
export const MAX_COPY_IN_ITEMS = 20;

const MAX_PATH = 1024;
const MAX_BRANCH = 200;

export type DraftItem = {
  /** Identifies the row while the list changes; never sent. */
  id: number;
  kind: CopyInItem["kind"];
  path: string;
  branch: string;
};

export type ItemProblems = { path?: string; branch?: string };

/** The state of one row: its draft, and how it last ended once sent. */
export type CopyInRow = { draft: DraftItem; outcome?: CopyInOutcome };

/** The rows still to send: everything not yet copied. */
export const pendingRows = (rows: readonly CopyInRow[]) =>
  rows.filter((row) => row.outcome?.status !== "copied");

export function checkPath(path: string, touched: boolean): string | undefined {
  if (!path)
    return touched ? "Enter the full path on this computer." : undefined;
  if (!path.startsWith("/")) return "Use the full path, starting with /.";
  if (path.length > MAX_PATH) return `Use at most ${MAX_PATH} characters.`;
  return undefined;
}

export function checkBranch(
  branch: string,
  touched: boolean,
): string | undefined {
  if (!branch) return touched ? "Name the branch." : undefined;
  if (branch.length > MAX_BRANCH)
    return `Use at most ${MAX_BRANCH} characters.`;
  if (/\s/.test(branch)) return "A branch name has no spaces.";
  return undefined;
}

/** One row's problems; blank fields only count once `touched` (after a send). */
export function checkItem(draft: DraftItem, touched: boolean): ItemProblems {
  const path = checkPath(draft.path.trim(), touched);
  const branch =
    draft.kind === "repository"
      ? checkBranch(draft.branch.trim(), touched)
      : undefined;
  return {
    ...(path ? { path } : {}),
    ...(branch ? { branch } : {}),
  };
}

export const hasProblems = (problems: ItemProblems) =>
  Boolean(problems.path || problems.branch);

/** The request item a draft stands for. */
export function toRequestItem(draft: DraftItem): CopyInItem {
  const path = draft.path.trim();
  return draft.kind === "repository"
    ? { kind: "repository", path, branch: draft.branch.trim() }
    : { kind: "file", path };
}
