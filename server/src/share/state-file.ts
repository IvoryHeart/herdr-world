/**
 * A JSON file a shared container owns (openspec share-world, D2; tasks 2.5
 * and 5.1), in `/workspace/state/share/` on its state volume: the share's
 * source of record for what both Worlds must agree on (`tasks/file.ts`,
 * `drivers/file.ts`). World never keeps it in its own data folder: it reads
 * and writes it through the container's core host (`CoreHost.run`,
 * `runInput`), as the container's `box` account.
 *
 * Both scripts are fixed text: nothing a person typed is ever part of a
 * shell string. A write passes the digest World read and the new file on
 * standard input, framed by its length and its own digest. Under an
 * exclusive `flock` the script compares the digest World read with the
 * file's current one and, only if they match, writes a private temporary
 * file, checks that it holds exactly the framed bytes, and only then renames
 * it over the old one: compare-and-swap, so two Worlds never overwrite each
 * other, and a stream cut short never replaces the file (it is reported
 * `incomplete` and its temporary removed). World then checks the digest the
 * script reports is the one of the file it sent. A read takes the shared
 * lock, so it never sees half a write.
 *
 * A change re-reads the file, applies itself to what it just read, and is
 * written only if the file is still that version. When another World wrote
 * in between, World reads again and re-applies the change to the new version
 * (whose checks may now refuse it), a bounded number of times.
 */

import { ShareFileError } from "../../../shared/shareFields";
import type { CoreHost } from "../herdr-core/host";
import { createHash } from "node:crypto";

/** The folder the share's files live in, on the container's state volume. */
const SHARE_STATE_DIR = "/workspace/state/share";

/** What a container host must offer for World to read and write a file. */
export type ShareHost = Pick<CoreHost, "run"> &
  Required<Pick<CoreHost, "runInput">>;

/** A file as World read it: its digest (null: no file yet) and content. */
export type ShareFileVersion<F> = { digest: string | null; file: F };

/** A write's outcome: written with the new digest, or the file had changed. */
type ShareFileWrite =
  | { status: "written"; digest: string }
  | { status: "conflict" };

const sha256 = (text: string) =>
  createHash("sha256").update(text).digest("hex");

/** A change: the next file and what to report, or why it is refused. */
export type ShareFileChange<F, T> = (
  file: F,
) => { file: F; result: T } | { refused: string };

export type ShareFileUpdate<F, T> =
  | { status: "written"; version: ShareFileVersion<F>; result: T }
  | { status: "refused"; detail: string; version: ShareFileVersion<F> }
  /** Every attempt met a newer file; nothing was written. */
  | { status: "conflict" };

/** What makes one of the share's files. */
type ShareFileForm<F> = {
  /** `<name>.json`, with its lock `<name>.lock` beside it. */
  name: "tasks" | "drivers";
  /** The most bytes World reads or writes. */
  limit: number;
  /** The file, or a `ShareFileError` saying plainly why World refuses it. */
  parse(text: string): F;
  serialize(file: F): string;
  /** What the share holds before its first write. */
  empty(): F;
};

const TIMEOUT_MS = 15_000;
const ABSENT = "absent";
const DIGEST = /^[0-9a-f]{64}$/;

/** How many times World re-reads after a conflict before it gives up. */
const ATTEMPTS = 3;

/**
 * Read: prints `absent`, or the file's SHA-256 on the first line and then at
 * most one byte more than the limit (so a longer file is refused, never cut).
 * Write: standard input is the digest World read (or `absent`) on one line,
 * `<bytes> <sha256>` of the new file on the next, then the new file; prints
 * `conflict`, `incomplete` (the file did not arrive whole: nothing changed),
 * or `written` and the new digest.
 */
function scripts(name: string, limit: number) {
  const prelude = (lock: "-s" | "-x") => [
    "set -eu",
    `d='${SHARE_STATE_DIR}'`,
    `exec 9>>"$d/${name}.lock"`,
    `flock ${lock} -w 10 9 || { echo busy; exit 75; }`,
  ];
  return {
    read: [
      `[ -d '${SHARE_STATE_DIR}' ] || { echo ${ABSENT}; exit 0; }`,
      ...prelude("-s"),
      `if [ -f "$d/${name}.json" ]; then`,
      `  sha256sum "$d/${name}.json" | cut -d' ' -f1`,
      `  head -c ${limit + 1} "$d/${name}.json"`,
      `else echo ${ABSENT}; fi`,
    ].join("\n"),
    write: [
      `mkdir -p '${SHARE_STATE_DIR}'`,
      ...prelude("-x"),
      't=""',
      // A refused or cut-short write leaves no temporary behind.
      `trap '[ -z "$t" ] || rm -f "$t"' EXIT`,
      "IFS= read -r expected",
      "IFS= read -r frame || { echo incomplete; exit 0; }",
      "bytes=${frame%% *}; want=${frame#* }",
      'case "$bytes" in ""|*[!0-9]*) echo incomplete; exit 0;; esac',
      `[ "\${#bytes}" -le 9 ] && [ "$bytes" -le ${limit} ] || { echo incomplete; exit 0; }`,
      `if [ -f "$d/${name}.json" ]; then`,
      `  current=$(sha256sum "$d/${name}.json" | cut -d' ' -f1)`,
      `else current=${ABSENT}; fi`,
      '[ "$current" = "$expected" ] || { echo conflict; exit 0; }',
      `t="$d/.${name}.json.$$"`,
      'head -c "$bytes" > "$t"',
      `got=$(sha256sum "$t" | cut -d' ' -f1)`,
      '[ "$got" = "$want" ] || { echo incomplete; exit 0; }',
      `mv -f "$t" "$d/${name}.json"`,
      't=""',
      "echo written",
      `sha256sum "$d/${name}.json" | cut -d' ' -f1`,
    ].join("\n"),
  };
}

/** One of the share's files, read and written with compare-and-swap. */
export function shareStateFile<F extends { revision: number }>(
  form: ShareFileForm<F>,
) {
  const script = scripts(form.name, form.limit);
  const what = `The share's ${form.name} file`;
  const busy = (code: number) =>
    new ShareFileError(
      code === 75
        ? `${what} is busy; look again in a moment.`
        : `World could not reach the share's ${form.name} file (exit ${code}).`,
    );

  async function read(host: ShareHost): Promise<ShareFileVersion<F>> {
    const { code, stdout } = await host.run(script.read, TIMEOUT_MS);
    if (code !== 0) throw busy(code);
    const newline = stdout.indexOf("\n");
    const head = newline < 0 ? stdout.trim() : stdout.slice(0, newline);
    if (head === ABSENT) return { digest: null, file: form.empty() };
    if (!DIGEST.test(head))
      throw new ShareFileError(`${what} could not be read.`);
    return { digest: head, file: form.parse(stdout.slice(newline + 1)) };
  }

  async function write(
    host: ShareHost,
    expected: string | null,
    file: F,
  ): Promise<ShareFileWrite> {
    const text = form.serialize(file);
    form.parse(text);
    const want = sha256(text);
    const bytes = Buffer.byteLength(text);
    const { code, stdout } = await host.runInput(
      script.write,
      `${expected ?? ABSENT}\n${bytes} ${want}\n${text}`,
      TIMEOUT_MS,
    );
    if (code !== 0) throw busy(code);
    const [status, digest] = stdout.trim().split("\n");
    if (status === "conflict") return { status: "conflict" };
    if (status === "incomplete")
      throw new ShareFileError(
        `${what} did not arrive whole, so nothing was changed; try again.`,
      );
    // Only the digest of the very file World sent confirms its write.
    if (status === "written" && digest === want)
      return { status: "written", digest };
    throw new ShareFileError(
      `${what} did not confirm the write; look again before retrying.`,
    );
  }

  return {
    /** The fixed scripts, for the container fake in tests. */
    script,
    /** Read the file through the container's core host. */
    read,
    /**
     * Write `file` only if the container still holds the version whose
     * digest World read (`expected`; null: there was none). The file is
     * checked against the same bounds a read applies before it is sent.
     */
    write,
    /** Read, change and compare-and-swap; see the module note. */
    async update<T>(
      host: ShareHost,
      change: ShareFileChange<F, T>,
    ): Promise<ShareFileUpdate<F, T>> {
      for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
        const current = await read(host);
        const outcome = change(current.file);
        if ("refused" in outcome)
          return {
            status: "refused",
            detail: outcome.refused,
            version: current,
          };
        const file = { ...outcome.file, revision: current.file.revision + 1 };
        const written = await write(host, current.digest, file);
        if (written.status === "written")
          return {
            status: "written",
            version: { digest: written.digest, file },
            result: outcome.result,
          };
      }
      return { status: "conflict" };
    },
  };
}
