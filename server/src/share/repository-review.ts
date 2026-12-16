/**
 * What a pull preview shows of the commits it would bring (openspec
 * share-world, D3a): per changed file, a bounded and sanitized text diff and
 * what deserves a second look. The objects come from the container, so
 * nothing about them is trusted, and nothing of them reaches the person's
 * checkout:
 *
 * - The branch's new commits are packed in the container, streamed out into
 *   World's temporary folder and fetched into a throwaway bare repository
 *   there (the quarantine). Its only link to the person's repository is a
 *   read-only list of object folders (`objects/info/alternates`), so the
 *   commits' parents resolve; no config, hook, attribute file or filter of
 *   the person's checkout or of the container is read.
 * - Every git call there is a fixed argv with `--no-ext-diff` and
 *   `--no-textconv`, hooks off, no color, and a literal pathspec, so no
 *   external diff, text conversion or filter runs.
 * - The bundle must name the previewed commit, and the quarantine's ref must
 *   be that commit, so what is shown is what the apply fetches (it checks the
 *   same commit again, in a quarantine of its own).
 * - Every incoming commit must descend from the receiving side's commit, read
 *   from the quarantined objects themselves, not from what the container
 *   says: history that starts somewhere else (an unrelated root merged in)
 *   is refused, not reviewed (review R3-5).
 * - The diffs are the net change between the two end commits; a path that
 *   only commits in between touch is listed with its flags too, since its
 *   content lands in the history (review R2-A7).
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  type ChangeReview,
  type IntermediatePath,
  MAX_DIFF_LINE_CHARS,
  MAX_DIFF_LINES,
  MAX_DIFFED_BLOB_BYTES,
  MAX_DIFFED_FILES,
  MAX_INTERMEDIATE_PATHS,
  MAX_REVIEW_FILES,
  MAX_REVIEW_LINES,
  type ReviewEntry,
  reviewAttention,
  reviewConfirm,
  reviewFlags,
} from "../../../shared/shareReview";
import type { CopyProcess } from "./copy-process";
import { refuse, runStep, textOf } from "./copy-step";
import {
  bundleNames,
  commitOf,
  GIT,
  GIT_BUNDLE_TIMEOUT_MS,
  GIT_TIMEOUT_MS,
  type GitRunner,
  localGit,
  OBJECT_ID,
  onlyDescendants,
  QUIET_WRITE,
} from "./git-history";
import type { PairBoxUpdate } from "./pair-box-update";

/** Most bytes of the raw and numeric change lists read from git. */
const MAX_LIST_BYTES = 8 * 1024 * 1024;
/** What every read of the quarantine gets: no external diff, text conversion or rename detection. */
const NO_FILTERS = ["--no-ext-diff", "--no-textconv", "--no-renames"] as const;
/** The ref the bundle is fetched into inside the quarantine. */
const REVIEW_REF = "refs/heads/review";
const SUBMODULE = "160000";

type RawChange = {
  path: string;
  oldMode: string | null;
  newMode: string | null;
  oldOid: string | null;
  newOid: string | null;
};

const ZERO = /^0+$/;

/** @internal Parses `git diff --raw -z --no-abbrev`: `:<old> <new> <oid> <oid> <status>\0<path>\0`. */
export function parseRaw(output: string): RawChange[] {
  const parts = output.split("\0");
  const changes: RawChange[] = [];
  for (let at = 0; at + 1 < parts.length; at += 2) {
    const header = (parts[at] ?? "").replace(/^\n+/, "");
    const path = parts[at + 1] ?? "";
    const match = /^:(\d{6}) (\d{6}) ([0-9a-f]+) ([0-9a-f]+) [A-Z]/.exec(
      header,
    );
    if (!match || !path) continue;
    const [, oldMode, newMode, oldOid, newOid] = match;
    changes.push({
      path,
      oldMode: oldMode === "000000" ? null : (oldMode ?? null),
      newMode: newMode === "000000" ? null : (newMode ?? null),
      oldOid: !oldOid || ZERO.test(oldOid) ? null : oldOid,
      newOid: !newOid || ZERO.test(newOid) ? null : newOid,
    });
  }
  return changes;
}

type Counts = { added: number; removed: number } | "binary";

/** @internal Parses `git diff --numstat -z`: `<added>\t<removed>\t<path>\0`; `-` counts mark a binary file. */
export function parseNumstat(output: string): Map<string, Counts> {
  const stats = new Map<string, Counts>();
  for (const record of output.split("\0")) {
    const first = record.indexOf("\t");
    const second = record.indexOf("\t", first + 1);
    if (first < 0 || second < 0) continue;
    const added = record.slice(0, first);
    const removed = record.slice(first + 1, second);
    stats.set(
      record.slice(second + 1),
      added === "-" || removed === "-"
        ? "binary"
        : { added: Number(added), removed: Number(removed) },
    );
  }
  return stats;
}

/**
 * C0 controls (an escape sequence, a carriage return that rewrites a line)
 * except tab, DEL, C1 controls, and the bidirectional controls and isolates
 * that make code read differently from how it runs.
 */
const UNSAFE =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point
  /[\u0000-\u0008\u000a-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/** One line of a diff, or a file name, for display: unsafe characters become a visible mark, a long line is cut. */
export function sanitizeDiffLine(line: string): string {
  const clean = line.replace(UNSAFE, "\ufffd");
  return clean.length > MAX_DIFF_LINE_CHARS
    ? `${clean.slice(0, MAX_DIFF_LINE_CHARS)}…`
    : clean;
}

/** @internal The hunks of one file's unified diff, sanitized and cut at `maxLines`; its header is dropped. */
export function diffLines(
  output: string,
  maxLines: number,
): { lines: string[]; cut: boolean } {
  const all = output.split("\n");
  const first = all.findIndex((line) => line.startsWith("@@"));
  if (first < 0) return { lines: [], cut: false };
  const body = all.slice(first);
  if (body.at(-1) === "") body.pop();
  return {
    lines: body.slice(0, maxLines).map(sanitizeDiffLine),
    cut: body.length > maxLines,
  };
}

/** The quarantine: a fresh bare repository in `dir` whose objects can see the person's. */
async function makeQuarantine(
  process: CopyProcess,
  local: GitRunner,
  dir: string,
): Promise<GitRunner> {
  const path = join(dir, "review.git");
  await runStep(
    process,
    [...GIT, "init", "--quiet", "--bare", "--template=", "--", path],
    { timeoutMs: GIT_TIMEOUT_MS },
    { tool: "Git", doing: "prepare the preview" },
  );
  const objects = textOf(
    await local(
      ["rev-parse", "--path-format=absolute", "--git-path", "objects"],
      "read the repository's objects",
    ),
  ).trim();
  if (!objects.startsWith("/") || /[\n\0]/.test(objects))
    refuse("World couldn't find this repository's objects for the preview.");
  await mkdir(join(path, "objects", "info"), { recursive: true });
  // Read-only: git only reads objects from an alternate and never writes there.
  await writeFile(join(path, "objects", "info", "alternates"), `${objects}\n`, {
    mode: 0o600,
  });
  return localGit(process, path);
}

/** The size of each blob in `oids`, from the quarantine. */
async function blobSizes(
  q: GitRunner,
  oids: readonly string[],
): Promise<Map<string, number>> {
  const sizes = new Map<string, number>();
  if (oids.length === 0) return sizes;
  const checked = await q(["cat-file", "--batch-check"], "measure the files", {
    stdin: { text: `${oids.join("\n")}\n` },
    maxOutputBytes: MAX_LIST_BYTES,
  });
  for (const line of textOf(checked).split("\n")) {
    const [oid = "", , size] = line.split(" ");
    if (OBJECT_ID.test(oid) && size !== undefined) sizes.set(oid, Number(size));
  }
  return sizes;
}

/**
 * Take the bundle `bundle`, which must name `to` as `branch`, into a fresh
 * quarantine in `dir`, and check from its objects that every commit after
 * `since` up to `to` descends from `since`. Refused otherwise; returns git in
 * the quarantine.
 */
export async function verifyIncoming(input: {
  process: CopyProcess;
  local: GitRunner;
  bundle: string;
  branch: string;
  since: string;
  to: string;
  dir: string;
}): Promise<GitRunner> {
  const { process, local, bundle, branch, since, to, dir } = input;
  const q = await makeQuarantine(process, local, dir);
  const stale = `"${branch}" changed while World read it from the container; try again.`;
  const heads = await q(["bundle", "list-heads", bundle], "check the commits");
  if (!bundleNames(heads, to, `refs/heads/${branch}`)) refuse(stale);
  await q(
    [
      ...QUIET_WRITE,
      "fetch",
      "--quiet",
      "--no-tags",
      "--no-write-fetch-head",
      "--no-recurse-submodules",
      "--",
      bundle,
      `refs/heads/${branch}:${REVIEW_REF}`,
    ],
    "take the commits in",
    { timeoutMs: GIT_BUNDLE_TIMEOUT_MS },
  );
  if ((await commitOf(q, REVIEW_REF)) !== to) refuse(stale);
  if (!(await onlyDescendants(q, since, to)))
    refuse(
      `The shared copy's "${branch}" brings history that doesn't follow ${since.slice(0, 12)} (another starting point was merged in); World pulls only commits that follow it.`,
    );
  return q;
}

/**
 * Every path an incoming commit changes, against each of its parents, with
 * the modes on each side: what `reviewFlags` reads.
 */
async function rangeChanges(
  q: GitRunner,
  since: string,
  to: string,
): Promise<RawChange[]> {
  const listed = await q(
    [
      "log",
      "--raw",
      "-z",
      "-m",
      "--no-abbrev",
      "--format=",
      ...NO_FILTERS,
      "--end-of-options",
      `${since}..${to}`,
    ],
    "list the changes of every commit",
    { maxOutputBytes: MAX_LIST_BYTES },
  );
  return parseRaw(textOf(listed));
}

/**
 * The paths commits in between change that the net change doesn't, each
 * once with the flags of every change to it, flagged ones first.
 */
function intermediatePaths(
  every: readonly RawChange[],
  net: ReadonlySet<string>,
): IntermediatePath[] {
  const byPath = new Map<string, IntermediatePath>();
  for (const change of every) {
    if (net.has(change.path)) continue;
    const entry = byPath.get(change.path) ?? {
      path: sanitizeDiffLine(change.path),
      flags: [],
    };
    for (const flag of reviewFlags(change.path, change.oldMode, change.newMode))
      if (!entry.flags.some((each) => each.label === flag.label))
        entry.flags.push(flag);
    byPath.set(change.path, entry);
  }
  return [...byPath.values()].sort(
    (a, b) => b.flags.length - a.flags.length || a.path.localeCompare(b.path),
  );
}

/**
 * Make the review of the commits after `since` up to `to` in the container's
 * branch. A bundle that doesn't name `to`, or history that doesn't follow
 * `since`, is refused, since it would show something else than the apply
 * fetches.
 */
export async function reviewPull(input: {
  process: CopyProcess;
  update: PairBoxUpdate;
  container: GitRunner;
  /** Git in the person's repository, only for where its objects are. */
  local: GitRunner;
  branch: string;
  since: string;
  to: string;
  commits: number;
  dir: string;
}): Promise<ChangeReview> {
  const { process, update, container, local, branch, since, to, dir } = input;
  if (!OBJECT_ID.test(since))
    refuse(`World can't tell which commit "${branch}" started from.`);
  const bundle = join(dir, "review.bundle");
  await update.bundleOut(container, { branch, since, localFile: bundle });
  const q = await verifyIncoming({
    process,
    local,
    bundle,
    branch,
    since,
    to,
    dir,
  });

  const range = [since, to, "--"] as const;
  const raw = parseRaw(
    textOf(
      await q(
        ["diff", "--raw", "-z", "--no-abbrev", ...NO_FILTERS, ...range],
        "list the changed files",
        { maxOutputBytes: MAX_LIST_BYTES },
      ),
    ),
  );
  const stats = parseNumstat(
    textOf(
      await q(
        ["diff", "--numstat", "-z", ...NO_FILTERS, ...range],
        "count the changed lines",
        { maxOutputBytes: MAX_LIST_BYTES },
      ),
    ),
  );
  const sizes = await blobSizes(
    q,
    [
      ...new Set(raw.flatMap((change) => [change.oldOid, change.newOid])),
    ].filter((oid): oid is string => oid !== null),
  );
  const sizeOf = (oid: string | null) => (oid ? (sizes.get(oid) ?? 0) : 0);

  const rows = raw
    .map((change) => {
      const stat = stats.get(change.path);
      const entry: ReviewEntry = {
        // Shown, never used as a path again: the diff reads `change.path`.
        path: sanitizeDiffLine(change.path),
        change:
          change.oldMode === null
            ? "added"
            : change.newMode === null
              ? "deleted"
              : "modified",
        old_mode: change.oldMode,
        new_mode: change.newMode,
        flags: reviewFlags(change.path, change.oldMode, change.newMode),
        binary: stat === "binary",
        added: stat && stat !== "binary" ? stat.added : null,
        removed: stat && stat !== "binary" ? stat.removed : null,
        diff: null,
        note: stat === "binary" ? "binary" : null,
      };
      return { entry, change };
    })
    // What deserves a look first (the more flags the earlier), then by path.
    .sort(
      (a, b) =>
        b.entry.flags.length - a.entry.flags.length ||
        a.entry.path.localeCompare(b.entry.path),
    );

  let diffed = 0;
  let lines = 0;
  for (const { entry, change } of rows) {
    if (entry.binary) continue;
    if (entry.old_mode === SUBMODULE || entry.new_mode === SUBMODULE) {
      entry.note = "skipped";
      continue;
    }
    const size = sizeOf(change.oldOid) + sizeOf(change.newOid);
    if (
      Math.max(sizeOf(change.oldOid), sizeOf(change.newOid)) >
      MAX_DIFFED_BLOB_BYTES
    ) {
      entry.note = "large";
      continue;
    }
    if (diffed >= MAX_DIFFED_FILES || lines >= MAX_REVIEW_LINES) {
      entry.note = "skipped";
      continue;
    }
    const shown = await q(
      [
        "diff",
        "--no-color",
        "--unified=3",
        "--src-prefix=a/",
        "--dst-prefix=b/",
        ...NO_FILTERS,
        since,
        to,
        "--",
        `:(literal)${change.path}`,
      ],
      "show the changes",
      { maxOutputBytes: 2 * size + 16 * 1024 },
    );
    diffed += 1;
    const result = diffLines(
      textOf(shown),
      Math.min(MAX_DIFF_LINES, MAX_REVIEW_LINES - lines),
    );
    lines += result.lines.length;
    entry.diff = result.lines;
    entry.note = result.cut ? "cut" : null;
  }
  const entries = rows.map(({ entry }) => entry);
  const between = intermediatePaths(
    await rangeChanges(q, since, to),
    new Set(raw.map((change) => change.path)),
  );
  const flaggedBetween = between.filter((each) => each.flags.length).length;
  const review = {
    entries: entries.slice(0, MAX_REVIEW_FILES),
    total: entries.length,
    commits: input.commits,
    intermediate: between.slice(0, MAX_INTERMEDIATE_PATHS),
    intermediate_total: between.length,
    attention: [
      ...reviewAttention(entries),
      ...(flaggedBetween
        ? [
            `Changed only by commits in between, not in the end result: ${flaggedBetween} flagged file${flaggedBetween === 1 ? "" : "s"}.`,
          ]
        : []),
    ],
  };
  return { ...review, confirm: reviewConfirm(review) };
}
