/**
 * One listing parser for another host's files (towns-per-host task 1.4):
 * the `stat` lines of GNU and busybox (`stat -c`) and of BSD and macOS
 * (`stat -f`), printed alone or through `find … -exec stat … {} +`. Both
 * dialects print the same fields in the same order, so one parser reads
 * both; fixtures for each live beside the test.
 *
 * Until herdr-core offers `file.list` and `file.stat` (design D6, asks A1
 * and A2), World lists a folder with plain `find` and `stat`, through
 * `machine.exec` on a herdr-core host and one plain command over SSH on a
 * Herdr-TUI-only host. Nothing is installed or scripted on the host.
 */
import { posix } from "node:path";

export type StatDialect = "gnu" | "bsd";

/** mode (hex), links, size, modified s, changed s, device, inode, path. */
const FORMATS: Record<StatDialect, readonly string[]> = {
  gnu: ["-c", "%f %h %s %Y %Z %d %i %n"],
  bsd: ["-f", "%Xp %l %z %m %c %d %i %N"],
};

/** `stat` without `-L`: a link is reported as the link itself. */
export const statArgv = (dialect: StatDialect, paths: readonly string[]) => [
  "stat",
  ...FORMATS[dialect],
  "--",
  ...paths,
];

/**
 * Every entry below `directory` to `depth` levels, as `lstat` sees it:
 * `find` without `-L` never descends a link.
 */
export const listArgv = (
  dialect: StatDialect,
  directory: string,
  depth: number,
) => [
  "find",
  directory,
  "-mindepth",
  "1",
  "-maxdepth",
  String(depth),
  "-exec",
  "stat",
  ...FORMATS[dialect],
  "{}",
  "+",
];

/** The probe each dialect answers: `stat` of `/` in its own format. */
export const dialectProbes: readonly [StatDialect, string[]][] = [
  ["gnu", statArgv("gnu", ["/"])],
  ["bsd", statArgv("bsd", ["/"])],
];

export type HostFileKind = "file" | "directory" | "link" | "other";

export type HostFileInfo = {
  kind: HostFileKind;
  /** Permission bits only. */
  mode: number;
  links: number;
  size: number;
  modifiedMs: number;
  /**
   * What changes when the file is replaced or rewritten: device, inode,
   * size, times and mode. Whole seconds on other hosts; a revision also
   * hashes the content, so two writes in one second still differ.
   */
  signature: string;
};

const LINE = /^([0-9a-fA-F]+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\/[^\0]*)$/;

export function kindOfMode(mode: number): HostFileKind {
  const type = mode & 0o170000;
  return type === 0o100000
    ? "file"
    : type === 0o040000
      ? "directory"
      : type === 0o120000
        ? "link"
        : "other";
}

export type StatListing = {
  entries: Map<string, HostFileInfo>;
  /**
   * Lines that are not one entry: a name with a line break in it prints as
   * two. World never guesses such a name; callers refuse or skip it.
   */
  malformed: number;
};

/** Parses `stat` lines of either dialect, keyed by the absolute path. */
export function parseStatLines(
  text: string,
  expectedPaths?: readonly string[],
): StatListing {
  const entries = new Map<string, HostFileInfo>();
  let malformed = 0;
  const records: string[] = expectedPaths ? [] : text.split("\n");
  if (expectedPaths) {
    // A stat command reports its arguments in order. Known names let us
    // delimit even a name containing newlines, without guessing its length.
    let remaining = text;
    for (const path of expectedPaths) {
      const fields = /^[0-9a-fA-F]+(?: \d+){6} /.exec(remaining)?.[0];
      if (!fields || !remaining.startsWith(`${path}\n`, fields.length))
        continue; // A missing argument produces stderr, not a record.
      const length = fields.length + path.length;
      records.push(remaining.slice(0, length));
      remaining = remaining.slice(length + 1);
    }
    if (remaining) malformed++;
  }
  for (const line of records) {
    if (!line) continue;
    const match = LINE.exec(line);
    if (!match) {
      malformed++;
      continue;
    }
    const mode = Number.parseInt(match[1]!, 16);
    const [links, size, modified, changed] = [2, 3, 4, 5].map((at) =>
      Number(match[at]),
    ) as [number, number, number, number];
    const path = match[8]!;
    // `find` prints `dir//name` for a root with a trailing slash.
    entries.set(posix.normalize(path), {
      kind: kindOfMode(mode),
      mode: mode & 0o7777,
      links,
      size,
      modifiedMs: modified * 1000,
      signature: [match[6], match[7], size, modified, changed, mode].join(":"),
    });
  }
  return { entries, malformed };
}

/** Hex dump bytes back: `od -A n -t x1 -v` on every Unix host. */
export function parseOd(text: string): Buffer | null {
  const hex = text.replace(/\s+/g, "");
  if (!/^(?:[0-9a-f]{2})*$/i.test(hex)) return null;
  return Buffer.from(hex, "hex");
}
