/**
 * What a person may copy into a shared container (openspec share-world, D3,
 * task 2.4): a repository's branch or one regular file, chosen by path on
 * this computer. One schema serves the verb's admission and the service's own
 * parse, so the two can never disagree.
 */

import { posix } from "node:path";
import { type Static, Type } from "typebox";
import { Value } from "typebox/value";

/** Most items one copy may carry; each is scanned and copied on its own. */
const MAX_COPY_IN_ITEMS = 20;

/** A path on this computer, as a request names it. */
export const LOCAL_PATH = Type.String({ minLength: 1, maxLength: 1024 });
const path = LOCAL_PATH;
/** A branch name, as a request names it (checked further before git sees it). */
export const BRANCH_NAME = Type.String({ minLength: 1, maxLength: 200 });

/** One item of a copy-in request; a push names an item the same way. */
export const COPY_IN_ITEM = Type.Union([
  Type.Object(
    {
      kind: Type.Literal("repository"),
      /** The top folder of a git work tree on this computer. */
      path,
      branch: BRANCH_NAME,
    },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal("file"),
      /** A regular file on this computer. */
      path,
    },
    { additionalProperties: false },
  ),
]);

export type CopyInItem = Static<typeof COPY_IN_ITEM>;

/** The verb's `items` field. */
export const COPY_IN_ITEMS = Type.Array(COPY_IN_ITEM, {
  minItems: 1,
  maxItems: MAX_COPY_IN_ITEMS,
});

/** The items of a request, or null when they aren't a valid list. */
export function parseCopyInItems(value: unknown): CopyInItem[] | null {
  return Value.Check(COPY_IN_ITEMS, value) ? value : null;
}

/** How each item ended: copied, refused with its reason, or failed. */
export type CopyInResult = {
  item: CopyInItem;
  status: "copied" | "refused" | "failed";
  /** One plain sentence; never a secret, never an engine's raw text. */
  reason?: string;
  /** Where the item now is inside the container, once copied. */
  destination?: string;
};

/**
 * A plain name for a folder or file in the container: letters, digits, dots,
 * dashes and underscores, never starting with a dot or a dash.
 */
const PLAIN_NAME = /^[A-Za-z0-9][A-Za-z0-9_.+-]{0,99}$/;

/** Whether a name can be a folder or file name in the container. */
export function isPlainName(name: string): boolean {
  return PLAIN_NAME.test(name) && !name.includes("..");
}

/**
 * A branch name World passes to git: refs/heads/ shape only, no option
 * look-alike, no `..`, `@{`, control characters or trailing `.lock`.
 */
const BRANCH = /^[A-Za-z0-9_][A-Za-z0-9._/+-]{0,199}$/;

/** Whether a branch name is one World may name to git. */
export function isPlainBranch(branch: string): boolean {
  return (
    BRANCH.test(branch) &&
    !branch.includes("..") &&
    !branch.includes("//") &&
    !branch.endsWith("/") &&
    !branch.endsWith(".") &&
    !branch.endsWith(".lock") &&
    !branch.split("/").some((part) => part.startsWith("."))
  );
}

/** Whether a path is absolute and already normal: no `.`, `..`, `//` or trailing slash. */
export function isFullPath(path: string): boolean {
  return (
    path.startsWith("/") &&
    !path.includes("\0") &&
    posix.normalize(path) === path &&
    (path === "/" || !path.endsWith("/"))
  );
}
