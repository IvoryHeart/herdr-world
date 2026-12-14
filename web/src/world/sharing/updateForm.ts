/**
 * The push and pull dialog's draft and its checks. These catch what a person
 * can fix while typing; the service still refuses anything else in its own
 * words.
 */

import { checkBranch, checkPath } from "./copyInForm";
import type { UpdateDirection, UpdateRequest } from "./updateReply";

export type UpdateKind = "repository" | "file";

/** Where one typed value lives: this computer, or the shared container. */
type FieldKey = "local" | "shared" | "branch";

export type UpdateDraft = Record<FieldKey, string>;

export const EMPTY_UPDATE_DRAFT: UpdateDraft = {
  local: "",
  shared: "",
  branch: "",
};

export type UpdateField = {
  key: FieldKey;
  label: string;
  placeholder: string;
};

const MAX_SHARED_NAME = 100;

const LOCAL_FIELD = (label: string, placeholder: string): UpdateField => ({
  key: "local",
  label,
  placeholder,
});

/** The fields a direction and kind ask for, in order. */
export function updateFields(
  direction: UpdateDirection,
  kind: UpdateKind,
): UpdateField[] {
  const branch: UpdateField = {
    key: "branch",
    label: "Branch",
    placeholder: "main",
  };
  if (direction === "push")
    return kind === "repository"
      ? [LOCAL_FIELD("Repository path", "/home/example/app"), branch]
      : [LOCAL_FIELD("File path", "/home/example/notes.txt")];
  return kind === "repository"
    ? [
        {
          key: "shared",
          label: "Repository folder in the container",
          placeholder: "app",
        },
        branch,
        LOCAL_FIELD("Local repository path", "/home/example/app"),
      ]
    : [
        {
          key: "shared",
          label: "File name in the container",
          placeholder: "notes.txt",
        },
        LOCAL_FIELD("Local folder", "/home/example/downloads"),
      ];
}

function checkShared(value: string, touched: boolean): string | undefined {
  if (!value) return touched ? "Name it as it is in the container." : undefined;
  if (value.length > MAX_SHARED_NAME)
    return `Use at most ${MAX_SHARED_NAME} characters.`;
  if (/[/\\]/.test(value) || value === "." || value === "..")
    return "Use a plain name, not a path.";
  return undefined;
}

export type UpdateProblems = Partial<Record<FieldKey, string>>;

/** The draft's problems; blank fields only count once `touched`. */
export function checkUpdate(
  direction: UpdateDirection,
  kind: UpdateKind,
  draft: UpdateDraft,
  touched: boolean,
): UpdateProblems {
  const problems: UpdateProblems = {};
  for (const { key } of updateFields(direction, kind)) {
    const value = draft[key].trim();
    const problem =
      key === "local"
        ? checkPath(value, touched)
        : key === "branch"
          ? checkBranch(value, touched)
          : checkShared(value, touched);
    if (problem) problems[key] = problem;
  }
  return problems;
}

/** The request a draft stands for; call only when it has no problems. */
export function toUpdateRequest(
  direction: UpdateDirection,
  kind: UpdateKind,
  draft: UpdateDraft,
): UpdateRequest {
  const local = draft.local.trim();
  const shared = draft.shared.trim();
  const branch = draft.branch.trim();
  if (direction === "push")
    return {
      direction,
      item:
        kind === "repository"
          ? { kind, path: local, branch }
          : { kind, path: local },
    };
  return {
    direction,
    item:
      kind === "repository"
        ? { kind, folder: shared, branch, path: local }
        : { kind, name: shared, folder: local },
  };
}
