/**
 * The replies of `world.containers.push_preview`, `push`, `pull_preview` and
 * `pull` (server/src/features/containers/share-update.ts), read into typed
 * values. Nothing here decides what may change; it only reads what the
 * service answered, and refuses a reply that is not the expected shape.
 */

import type {
  ChangeReview,
  ReviewEntry,
  ReviewFlag,
} from "../../../../shared/shareReview";
import type { CopyInItem } from "./containersReply";
import { fields, list, ReplyError, text } from "./replyReading";

/** What a person pulls: a shared item and where it lands on this computer. */
type PullItem =
  | {
      kind: "repository";
      /** The repository's folder under /workspace in the container. */
      folder: string;
      branch: string;
      /** The top folder of a git work tree on this computer. */
      path: string;
    }
  | {
      kind: "file";
      /** The file's name under /workspace/shared in the container. */
      name: string;
      /** An existing folder on this computer. */
      folder: string;
    };

/** One item to move, with the direction that says which shape it has. */
export type UpdateRequest =
  | { direction: "push"; item: CopyInItem }
  | { direction: "pull"; item: PullItem };

export type UpdateDirection = UpdateRequest["direction"];

export type TextSummary = {
  added: number;
  removed: number;
  /** The first changed lines, each starting with "+ " or "- ". */
  lines: string[];
  truncated: boolean;
  /** Both sides have too many lines to compare; nothing is counted or shown. */
  tooLarge: boolean;
};

export type UpdateChange =
  | {
      kind: "repository";
      branch: string;
      ref: string;
      /** The receiving branch's commit now; null when it does not exist yet. */
      from: string | null;
      to: string;
      commits: number;
      files: string[];
      filesTotal: number;
      /** A pull preview only: each file's diff and what to look at. */
      review?: ChangeReview;
    }
  | {
      kind: "file";
      /** The receiving side's size now; null when nothing is there yet. */
      sizeBefore: number | null;
      sizeAfter: number;
      differs: boolean;
      text: TextSummary | null;
    };

/** The values a preview read, sent back unchanged with the confirmation. */
export type UpdateExpected = { readonly [key: string]: string | null };

export type UpdatePreview = {
  request: UpdateRequest;
  status: "ready" | "unchanged" | "refused" | "failed";
  /** The service's own sentence. */
  reason?: string;
  /** What a pull leaves behind in the container, in the service's words. */
  note?: string;
  change?: UpdateChange;
  /** Present on a `ready` preview. */
  expected?: UpdateExpected;
};

export type UpdateOutcome = {
  request: UpdateRequest;
  status: "done" | "unchanged" | "refused" | "failed";
  reason?: string;
  note?: string;
  change?: UpdateChange;
  destination?: string;
};

export type UpdateApplied = {
  outcome: UpdateOutcome;
  historyRecorded: boolean;
};

const optional = <T>(value: unknown, read: (item: unknown) => T) =>
  value === undefined ? undefined : read(value);

function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)
    throw new ReplyError();
  return value;
}

function commit(value: unknown): string | null {
  return value === null ? null : text(value);
}

function readPullItem(value: unknown): PullItem {
  const row = fields(value);
  if (row.kind === "repository")
    return {
      kind: "repository",
      folder: text(row.folder),
      branch: text(row.branch),
      path: text(row.path),
    };
  if (row.kind === "file")
    return { kind: "file", name: text(row.name), folder: text(row.folder) };
  throw new ReplyError();
}

function readPushItem(value: unknown): CopyInItem {
  const row = fields(value);
  if (row.kind === "repository")
    return {
      kind: "repository",
      path: text(row.path),
      branch: text(row.branch),
    };
  if (row.kind === "file") return { kind: "file", path: text(row.path) };
  throw new ReplyError();
}

function readRequest(
  direction: UpdateDirection,
  value: unknown,
): UpdateRequest {
  return direction === "push"
    ? { direction, item: readPushItem(value) }
    : { direction, item: readPullItem(value) };
}

function readTextSummary(value: unknown): TextSummary | null {
  if (value === null) return null;
  const row = fields(value);
  if (typeof row.truncated !== "boolean") throw new ReplyError();
  if (row.too_large !== undefined && row.too_large !== true)
    throw new ReplyError();
  return {
    added: count(row.added),
    removed: count(row.removed),
    lines: list(row.lines, text),
    truncated: row.truncated,
    tooLarge: row.too_large === true,
  };
}

const REVIEW_KINDS = ["executable", "mode", "symlink", "submodule", "auto"];
const REVIEW_NOTES = ["binary", "large", "cut", "skipped"];
const modeOf = (value: unknown) => (value === null ? null : text(value));

function readReviewEntry(value: unknown): ReviewEntry {
  const row = fields(value);
  if (
    (row.change !== "added" &&
      row.change !== "modified" &&
      row.change !== "deleted") ||
    typeof row.binary !== "boolean" ||
    (row.note !== null && !REVIEW_NOTES.includes(text(row.note)))
  )
    throw new ReplyError();
  return {
    path: text(row.path),
    change: row.change,
    old_mode: modeOf(row.old_mode),
    new_mode: modeOf(row.new_mode),
    flags: list(row.flags, readFlag),
    binary: row.binary,
    added: row.added === null ? null : count(row.added),
    removed: row.removed === null ? null : count(row.removed),
    diff: row.diff === null ? null : list(row.diff, text),
    note: row.note as ReviewEntry["note"],
  };
}

function readFlag(item: unknown): ReviewFlag {
  const flag = fields(item);
  if (!REVIEW_KINDS.includes(text(flag.kind))) throw new ReplyError();
  return { kind: flag.kind as ReviewFlag["kind"], label: text(flag.label) };
}

function readReview(value: unknown): ChangeReview {
  const row = fields(value);
  return {
    entries: list(row.entries, readReviewEntry),
    total: count(row.total),
    commits: count(row.commits),
    intermediate: list(row.intermediate, (item) => {
      const each = fields(item);
      return { path: text(each.path), flags: list(each.flags, readFlag) };
    }),
    intermediate_total: count(row.intermediate_total),
    attention: list(row.attention, text),
    confirm: list(row.confirm, text),
    ...(row.unavailable === undefined
      ? {}
      : { unavailable: text(row.unavailable) }),
  };
}

function readChange(value: unknown): UpdateChange {
  const row = fields(value);
  if (row.kind === "repository")
    return {
      kind: "repository",
      branch: text(row.branch),
      ref: text(row.ref),
      from: commit(row.from),
      to: text(row.to),
      commits: count(row.commits),
      files: list(row.files, text),
      filesTotal: count(row.files_total),
      ...(row.review === undefined ? {} : { review: readReview(row.review) }),
    };
  if (row.kind === "file") {
    if (typeof row.differs !== "boolean") throw new ReplyError();
    return {
      kind: "file",
      sizeBefore: row.size_before === null ? null : count(row.size_before),
      sizeAfter: count(row.size_after),
      differs: row.differs,
      text: readTextSummary(row.text),
    };
  }
  throw new ReplyError();
}

function readExpected(value: unknown): UpdateExpected {
  return Object.fromEntries(
    Object.entries(fields(value)).map(([key, item]) => [key, commit(item)]),
  );
}

function readPreviewStatus(value: unknown): UpdatePreview["status"] {
  if (
    value === "ready" ||
    value === "unchanged" ||
    value === "refused" ||
    value === "failed"
  )
    return value;
  throw new ReplyError();
}

function readOutcomeStatus(value: unknown): UpdateOutcome["status"] {
  if (
    value === "done" ||
    value === "unchanged" ||
    value === "refused" ||
    value === "failed"
  )
    return value;
  throw new ReplyError();
}

/** The reply of a preview verb. A `ready` preview must carry its `expected`. */
export function parseUpdatePreview(
  reply: unknown,
  direction: UpdateDirection,
): UpdatePreview {
  const row = fields(fields(reply).preview);
  const status = readPreviewStatus(row.status);
  const expected = optional(row.expected, readExpected);
  if (status === "ready" && !expected) throw new ReplyError();
  const reason = optional(row.reason, text);
  const note = optional(row.note, text);
  const change = optional(row.change, readChange);
  return {
    request: readRequest(direction, row.item),
    status,
    ...(reason === undefined ? {} : { reason }),
    ...(note === undefined ? {} : { note }),
    ...(change ? { change } : {}),
    ...(expected ? { expected } : {}),
  };
}

/** The reply of an apply verb. */
export function parseUpdateApplied(
  reply: unknown,
  direction: UpdateDirection,
): UpdateApplied {
  const body = fields(reply);
  const row = fields(body.result);
  if (typeof body.history_recorded !== "boolean") throw new ReplyError();
  const reason = optional(row.reason, text);
  const note = optional(row.note, text);
  const change = optional(row.change, readChange);
  const destination = optional(row.destination, text);
  return {
    outcome: {
      request: readRequest(direction, row.item),
      status: readOutcomeStatus(row.status),
      ...(reason === undefined ? {} : { reason }),
      ...(note === undefined ? {} : { note }),
      ...(change ? { change } : {}),
      ...(destination === undefined ? {} : { destination }),
    },
    historyRecorded: body.history_recorded,
  };
}
