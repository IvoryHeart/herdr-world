/**
 * The share's tasks file in its container (openspec share-world, D2; task
 * 2.5): `/workspace/state/share/tasks.json`, the container's source of record
 * for its tasks, owners, handovers, helpers and runs. World never keeps it in
 * its own data folder: it reads and writes it through the container's core
 * host (`CoreHost.run`, `runInput`), as the container's `box` account.
 *
 * Both scripts are fixed text: nothing a person typed is ever part of a
 * shell string. A write passes the digest World read and the new file on
 * standard input. Under an exclusive `flock` the script compares that digest
 * with the file's current one and, only if they match, writes a temporary
 * file and renames it over the old one: compare-and-swap, so two Worlds never
 * overwrite each other. A read takes the shared lock, so it never sees half
 * a write.
 */

import type { CoreHost } from "../../herdr-core/host";
import {
  emptyShareTasksFile,
  parseShareTasksFile,
  SHARE_TASK_LIMITS,
  type ShareTasksFile,
  ShareTasksFileError,
  serializeShareTasksFile,
} from "../../../../shared/shareTasks";

/** The folder the tasks file lives in, on the container's state volume. */
const SHARE_TASKS_DIR = "/workspace/state/share";

/** What a container host must offer for World to read and write the file. */
export type ShareTasksHost = Pick<CoreHost, "run"> &
  Required<Pick<CoreHost, "runInput">>;

/** The file as World read it: its digest (null: no file yet) and content. */
export type ShareTasksVersion = {
  digest: string | null;
  file: ShareTasksFile;
};

/** A write's outcome: written with the new digest, or the file had changed. */
export type ShareTasksWrite =
  | { status: "written"; digest: string }
  | { status: "conflict" };

const TIMEOUT_MS = 15_000;
const ABSENT = "absent";
const DIGEST = /^[0-9a-f]{64}$/;

const prelude = (lock: "-s" | "-x") => [
  "set -eu",
  `d='${SHARE_TASKS_DIR}'`,
  `exec 9>>"$d/tasks.lock"`,
  `flock ${lock} -w 10 9 || { echo busy; exit 75; }`,
];

/**
 * Prints `absent`, or the file's SHA-256 on the first line and then at most
 * one byte more than the limit (so a longer file is refused, never cut).
 * @internal exported for the container fake in its tests
 */
export const SHARE_TASKS_READ_SCRIPT = [
  `[ -d '${SHARE_TASKS_DIR}' ] || { echo ${ABSENT}; exit 0; }`,
  ...prelude("-s"),
  'if [ -f "$d/tasks.json" ]; then',
  `  sha256sum "$d/tasks.json" | cut -d' ' -f1`,
  `  head -c ${SHARE_TASK_LIMITS.fileBytes + 1} "$d/tasks.json"`,
  `else echo ${ABSENT}; fi`,
].join("\n");

/**
 * Standard input: the digest World read (or `absent`) on one line, then the
 * new file. Prints `conflict`, or `written` and the new digest.
 * @internal exported for the container fake in its tests
 */
export const SHARE_TASKS_WRITE_SCRIPT = [
  `mkdir -p '${SHARE_TASKS_DIR}'`,
  ...prelude("-x"),
  "IFS= read -r expected",
  'if [ -f "$d/tasks.json" ]; then',
  `  current=$(sha256sum "$d/tasks.json" | cut -d' ' -f1)`,
  `else current=${ABSENT}; fi`,
  '[ "$current" = "$expected" ] || { echo conflict; exit 0; }',
  't="$d/.tasks.json.$$"',
  'cat > "$t"',
  'mv -f "$t" "$d/tasks.json"',
  "echo written",
  `sha256sum "$d/tasks.json" | cut -d' ' -f1`,
].join("\n");

const busy = (code: number) =>
  code === 75
    ? new ShareTasksFileError(
        "The share's tasks file is busy; look again in a moment.",
      )
    : new ShareTasksFileError(
        `World could not reach the share's tasks file (exit ${code}).`,
      );

/** Read the tasks file through the container's core host. */
export async function readShareTasks(
  host: ShareTasksHost,
): Promise<ShareTasksVersion> {
  const { code, stdout } = await host.run(SHARE_TASKS_READ_SCRIPT, TIMEOUT_MS);
  if (code !== 0) throw busy(code);
  const newline = stdout.indexOf("\n");
  const head = newline < 0 ? stdout.trim() : stdout.slice(0, newline);
  if (head === ABSENT) return { digest: null, file: emptyShareTasksFile() };
  if (!DIGEST.test(head))
    throw new ShareTasksFileError("The share's tasks file could not be read.");
  return { digest: head, file: parseShareTasksFile(stdout.slice(newline + 1)) };
}

/**
 * Write `file` only if the tasks file is still the version whose digest
 * World read (`expected`; null: there was none). The file is checked against
 * the same bounds a read applies before it is sent.
 */
export async function writeShareTasks(
  host: ShareTasksHost,
  expected: string | null,
  file: ShareTasksFile,
): Promise<ShareTasksWrite> {
  const text = serializeShareTasksFile(file);
  parseShareTasksFile(text);
  const { code, stdout } = await host.runInput(
    SHARE_TASKS_WRITE_SCRIPT,
    `${expected ?? ABSENT}\n${text}`,
    TIMEOUT_MS,
  );
  if (code !== 0) throw busy(code);
  const [status, digest] = stdout.trim().split("\n");
  if (status === "conflict") return { status: "conflict" };
  if (status === "written" && digest && DIGEST.test(digest))
    return { status: "written", digest };
  throw new ShareTasksFileError(
    "The share's tasks file did not confirm the write; look again before retrying.",
  );
}
