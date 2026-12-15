/**
 * What a person may push into or pull out of a shared container after the
 * first copy (openspec share-world, D3 and decision 2, task 2.4a), what a
 * preview shows, and the values an apply call carries back from it. One
 * schema serves each verb's admission and the service's own parse.
 *
 * A push names an item as copy-in does (a repository's branch or one file on
 * this computer). A pull names the shared item in the container and where it
 * goes here: a repository's branch into a local work tree, or a shared file
 * into a local folder.
 */
import { type Static, Type } from "typebox";
import { Value } from "typebox/value";
import type { ChangeReview } from "../../../shared/shareReview";
import { BRANCH_NAME, COPY_IN_ITEM, LOCAL_PATH } from "./copy-in-items";
import { OBJECT_ID } from "./git-history";
import type { TextChange } from "./text-change";

/** A plain folder or file name in the container (checked further before use). */
const SHARED_NAME = Type.String({ minLength: 1, maxLength: 100 });

/** One item to push: the same shape as a copy-in item. */
export const PUSH_ITEM = COPY_IN_ITEM;
export type PushItem = Static<typeof PUSH_ITEM>;

/** One item to pull. */
export const PULL_ITEM = Type.Union([
  Type.Object(
    {
      kind: Type.Literal("repository"),
      /** The repository's folder name under `/workspace` in the container. */
      folder: SHARED_NAME,
      branch: BRANCH_NAME,
      /** The top folder of a git work tree on this computer. */
      path: LOCAL_PATH,
    },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal("file"),
      /** The file's name under `/workspace/shared` in the container. */
      name: SHARED_NAME,
      /** An existing folder on this computer to put it in. */
      folder: LOCAL_PATH,
    },
    { additionalProperties: false },
  ),
]);
export type PullItem = Static<typeof PULL_ITEM>;

const COMMIT = Type.String({ pattern: OBJECT_ID.source });
const SHA256 = Type.String({ pattern: "^[0-9a-f]{64}$" });

/** A repository update as previewed: the branch moves from `old_commit` (none yet: null) to `new_commit`. */
const REPOSITORY_EXPECTED = Type.Object(
  { old_commit: Type.Union([COMMIT, Type.Null()]), new_commit: COMMIT },
  { additionalProperties: false },
);
/** A file push as previewed: the container's file and this computer's, by content hash. */
const FILE_PUSH_EXPECTED = Type.Object(
  { container_sha256: SHA256, local_sha256: SHA256 },
  { additionalProperties: false },
);
/** A file pull as previewed: the container's file by content hash. */
const FILE_PULL_EXPECTED = Type.Object(
  { sha256: SHA256 },
  { additionalProperties: false },
);
export type RepositoryExpected = Static<typeof REPOSITORY_EXPECTED>;
export type FilePushExpected = Static<typeof FILE_PUSH_EXPECTED>;
export type FilePullExpected = Static<typeof FILE_PULL_EXPECTED>;

/** The `expected` field of an apply verb: whichever its item's kind needs. */
export const PUSH_EXPECTED = Type.Union([
  REPOSITORY_EXPECTED,
  FILE_PUSH_EXPECTED,
]);
export const PULL_EXPECTED = Type.Union([
  REPOSITORY_EXPECTED,
  FILE_PULL_EXPECTED,
]);

/** A push request with its expected values matched to the item's kind. */
export type PushRequest =
  | {
      kind: "repository";
      item: Extract<PushItem, { kind: "repository" }>;
      expected: RepositoryExpected;
    }
  | {
      kind: "file";
      item: Extract<PushItem, { kind: "file" }>;
      expected: FilePushExpected;
    };

/** A pull request with its expected values matched to the item's kind. */
export type PullRequest =
  | {
      kind: "repository";
      item: Extract<PullItem, { kind: "repository" }>;
      expected: RepositoryExpected;
    }
  | {
      kind: "file";
      item: Extract<PullItem, { kind: "file" }>;
      expected: FilePullExpected;
    };

/** A push item, or null when it isn't one. */
export function parsePushItem(value: unknown): PushItem | null {
  return Value.Check(PUSH_ITEM, value) ? value : null;
}

/** A pull item, or null when it isn't one. */
export function parsePullItem(value: unknown): PullItem | null {
  return Value.Check(PULL_ITEM, value) ? value : null;
}

/** A push item with the expected values its kind needs, or null. */
export function parsePushRequest(
  item: unknown,
  expected: unknown,
): PushRequest | null {
  const parsed = parsePushItem(item);
  if (
    parsed?.kind === "repository" &&
    Value.Check(REPOSITORY_EXPECTED, expected)
  )
    return { kind: parsed.kind, item: parsed, expected };
  if (parsed?.kind === "file" && Value.Check(FILE_PUSH_EXPECTED, expected))
    return { kind: parsed.kind, item: parsed, expected };
  return null;
}

/** A pull item with the expected values its kind needs, or null. */
export function parsePullRequest(
  item: unknown,
  expected: unknown,
): PullRequest | null {
  const parsed = parsePullItem(item);
  if (
    parsed?.kind === "repository" &&
    Value.Check(REPOSITORY_EXPECTED, expected)
  )
    return { kind: parsed.kind, item: parsed, expected };
  if (parsed?.kind === "file" && Value.Check(FILE_PULL_EXPECTED, expected))
    return { kind: parsed.kind, item: parsed, expected };
  return null;
}

/** What a repository update would change. */
export type RepositoryChange = {
  kind: "repository";
  branch: string;
  /** Where the branch moves: the ref it updates on the receiving side. */
  ref: string;
  /** The receiving branch's commit now; null when it doesn't exist yet. */
  from: string | null;
  to: string;
  commits: number;
  /** The first changed paths (or every path, for a new branch), bounded. */
  files: string[];
  files_total: number;
  /** A pull preview only: per file, a bounded sanitized diff and what deserves a look (shared/shareReview.ts). */
  review?: ChangeReview;
};

/** What a file update would change. */
export type FileChange = {
  kind: "file";
  /** The receiving side's size now; null when nothing is there yet. */
  size_before: number | null;
  size_after: number;
  differs: boolean;
  /** A bounded line summary when both sides are text; null otherwise. */
  text: TextChange | null;
};

export type UpdateChange = RepositoryChange | FileChange;

/**
 * A preview: `ready` (something differs and nothing refuses it; apply with
 * `expected`), `unchanged`, `refused` or `failed` with a plain reason.
 */
type UpdatePreview<Item, Expected> = {
  item: Item;
  status: "ready" | "unchanged" | "refused" | "failed";
  /** One plain sentence; never a secret, never an engine's raw text. */
  reason?: string;
  /** What a pull leaves behind in the container, when there is any. */
  note?: string;
  change?: UpdateChange;
  expected?: Expected;
};

/** How one applied update ended. */
export type UpdateResult<Item> = {
  item: Item;
  status: "done" | "unchanged" | "refused" | "failed";
  reason?: string;
  /** What a pull leaves behind in the container, when there is any. */
  note?: string;
  change?: UpdateChange;
  /** Where the item now is: a container path, a local file, or a local ref. */
  destination?: string;
};

export type PushPreview = UpdatePreview<
  PushItem,
  RepositoryExpected | FilePushExpected
>;
export type PullPreview = UpdatePreview<
  PullItem,
  RepositoryExpected | FilePullExpected
>;
