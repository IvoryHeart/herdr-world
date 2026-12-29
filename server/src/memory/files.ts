/**
 * The Library's file port (towns-per-host design D3a): the few file facts
 * the engine (`engine.ts`) needs, on World's own computer through Bun and
 * on another host through its runtime, with nothing installed there.
 *
 * | Fact | This computer | herdr-core host | Herdr-TUI-only host |
 * | --- | --- | --- | --- |
 * | type, links, identity | `lstat` | `stat` (argv) | `stat` |
 * | folder listing | `readdir` + `lstat` | `find … -exec stat` | same |
 * | where a link leads | `realpath` | `realpath` | `realpath` |
 * | bytes | no-follow open | `file.read` | `od` |
 * | new private file | exclusive open | `mkdir -m 700` + `file.write` | `mkdir -m 700` + `dd` |
 * | publish | `link` / `rename` | `ln` / `mv` | `ln` / `mv` |
 *
 * Each remote fact is one plain command with quoted arguments (argv on
 * herdr-core), never a script. The engine checks type and link count
 * before and after each read, so a port only reports what it sees.
 */
import { randomBytes } from "node:crypto";
import { WINDOWS_MEMORY_READ_ONLY_REASON } from "../../../shared/memory";
import * as fs from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { posix } from "node:path";
import {
  HostUnavailableError,
  NOT_TEXT,
  onlyMissing,
  unixReach,
  type HostShell,
} from "../host-access/host";
import {
  kindOfMode,
  parseOd,
  listArgv,
  parseStatLines,
  statArgv,
  type HostFileInfo,
} from "../host-access/stat";

/** A file operation's answer that is not a fact about the file. */
export class MemoryFilesError extends Error {
  constructor(
    readonly code: "refused" | "unavailable" | "capability" | "exists",
    message: string,
  ) {
    super(message);
    this.name = "MemoryFilesError";
  }
}

export type MemoryFiles = {
  folderShell?: HostShell;
  checkWrite?(action: string): void;
  /** Stock Windows core currently offers text reads, without safe file primitives. */
  nativeReadOnly?: {
    read(path: string): Promise<string | null | typeof NOT_TEXT>;
    reason: string;
  };
  /** HOME and these variables as the host's login shell sees them. */
  variables(
    names: readonly string[],
  ): Promise<Record<string, string | undefined>>;
  /** `lstat` of each path; a missing path is left out. */
  stat(paths: readonly string[]): Promise<Map<string, HostFileInfo>>;
  /**
   * Every entry below each folder to `depth` levels, as `lstat` sees it;
   * a missing folder lists nothing. `truncated` when more than `limit`.
   */
  list(
    folders: readonly string[],
    depth: number,
    limit: number,
  ): Promise<{ entries: Map<string, HostFileInfo>; truncated: boolean }>;
  /** Where a path leads with every link resolved; null when nowhere. */
  realpath(path: string): Promise<string | null>;
  /**
   * At most `limit + 1` bytes of a file, following no link at its end;
   * null when missing, "not_text" when the host refuses non-UTF-8 text.
   * `info`, when the port can, is the opened file's own `fstat`.
   */
  read(
    path: string,
    limit: number,
  ): Promise<{ data: Buffer; info?: HostFileInfo } | null | "not_text">;
  /**
   * Writes `data` with `mode` into a new private file in `folder`, whose
   * name no one else can take, and returns its path; `discard` removes it.
   */
  stage(folder: string, data: Buffer, mode: number): Promise<Staged>;
  /** Publishes a staged file at `target`, failing with "exists". */
  publishNew(staged: Staged, target: string): Promise<void>;
  /** Replaces `target` with a staged file in one rename. */
  publishOver(staged: Staged, target: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** Creates each folder in order, private (0700). */
  mkdir(folders: readonly string[]): Promise<void>;
};

type Staged = { path: string; discard(): Promise<void> };

const tempName = () => `.world-memory-${randomBytes(16).toString("hex")}`;

const signatureOf = (info: import("node:fs").BigIntStats) =>
  [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs, info.mode].join(
    ":",
  );
const infoOf = (info: import("node:fs").BigIntStats): HostFileInfo => ({
  kind: kindOfMode(Number(info.mode)),
  mode: Number(info.mode) & 0o7777,
  links: Number(info.nlink),
  size: Number(info.size),
  modifiedMs: Number(info.mtimeMs),
  signature: signatureOf(info),
});
const code = (error: unknown) => (error as { code?: string })?.code;
const missingCode = (error: unknown) =>
  code(error) === "ENOENT" || code(error) === "ENOTDIR";
const localRefusal = () =>
  new MemoryFilesError(
    "refused",
    "Memory filesystem operation refused or unavailable",
  );

/**
 * World's own computer, through Bun: `lstat`, no-follow opens and
 * exclusive creates. `environment` replaces the process's own for tests.
 */
export function localMemoryFiles(
  options: { environment?: Record<string, string | undefined> } = {},
): MemoryFiles {
  const env = options.environment ?? process.env;
  const lstat = async (path: string) => {
    try {
      return infoOf(await fs.lstat(path, { bigint: true }));
    } catch (error) {
      if (missingCode(error)) return null;
      throw localRefusal();
    }
  };
  return {
    async variables(names) {
      return Object.fromEntries(
        names.map((name) => [
          name,
          (name === "HOME" ? env.HOME || homedir() : env[name]) || undefined,
        ]),
      );
    },
    async stat(paths) {
      const found = new Map<string, HostFileInfo>();
      for (const path of paths) {
        const info = await lstat(path);
        if (info) found.set(path, info);
      }
      return found;
    },
    async list(folders, depth, limit) {
      const entries = new Map<string, HostFileInfo>();
      let truncated = false;
      const walk = async (folder: string, level: number) => {
        let names: string[];
        try {
          names = (await fs.readdir(folder)).sort();
        } catch (error) {
          if (missingCode(error) && level === 1) return;
          throw localRefusal();
        }
        for (const name of names) {
          if (entries.size >= limit) {
            truncated = true;
            return;
          }
          const path = posix.join(folder, name);
          const info = await lstat(path);
          if (!info) continue;
          entries.set(path, info);
          if (info.kind === "directory" && level < depth)
            await walk(path, level + 1);
        }
      };
      for (const folder of folders) await walk(folder, 1);
      return { entries, truncated };
    },
    async realpath(path) {
      try {
        return await fs.realpath(path);
      } catch (error) {
        if (missingCode(error) || code(error) === "ELOOP") return null;
        throw localRefusal();
      }
    },
    async read(path, limit) {
      let handle: fs.FileHandle;
      try {
        // O_NONBLOCK: a FIFO put in its place cannot hang the read.
        handle = await fs.open(
          path,
          constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
        );
      } catch (error) {
        if (missingCode(error)) return null;
        throw localRefusal();
      }
      try {
        const info = infoOf(await handle.stat({ bigint: true }));
        if (info.kind !== "file") return { data: Buffer.alloc(0), info };
        const data = Buffer.alloc(limit + 1);
        let length = 0;
        while (length <= limit) {
          const { bytesRead } = await handle.read(
            data,
            length,
            limit + 1 - length,
            length,
          );
          if (!bytesRead) break;
          length += bytesRead;
        }
        return { data: data.subarray(0, length), info };
      } finally {
        await handle.close();
      }
    },
    async stage(folder, data, mode) {
      const path = posix.join(folder, tempName());
      let handle: fs.FileHandle;
      try {
        handle = await fs.open(
          path,
          constants.O_WRONLY |
            constants.O_CREAT |
            constants.O_EXCL |
            constants.O_NOFOLLOW,
          mode,
        );
      } catch {
        throw localRefusal();
      }
      const discard = async () => {
        await fs.rm(path, { force: true });
      };
      try {
        await handle.chmod(mode);
        await handle.writeFile(data);
        await handle.sync();
      } catch {
        await handle.close().catch(() => {});
        await discard();
        throw localRefusal();
      }
      await handle.close();
      return { path, discard };
    },
    async publishNew(staged, target) {
      try {
        await fs.link(staged.path, target);
      } catch (error) {
        if (code(error) === "EEXIST")
          throw new MemoryFilesError("exists", "Memory already exists");
        throw localRefusal();
      }
      await staged.discard();
    },
    async publishOver(staged, target) {
      try {
        await fs.rename(staged.path, target);
      } catch {
        throw localRefusal();
      }
    },
    async remove(path) {
      try {
        await fs.unlink(path);
      } catch (error) {
        if (missingCode(error))
          throw new MemoryFilesError("refused", "Memory path no longer exists");
        throw localRefusal();
      }
    },
    async mkdir(folders) {
      for (const folder of folders)
        try {
          await fs.mkdir(folder, { mode: 0o700 });
        } catch (error) {
          if (code(error) !== "EEXIST") throw localRefusal();
        }
    },
  };
}

/** Each command's own bound; the service's request bound still rules. */
const COMMAND_MS = 15_000;
/** Paths per `stat` command, well below any host's argument limit. */
const STAT_BATCH = 256;

/**
 * Another host, through its runtime: hc's `file.*` and argv `machine.exec`
 * on a herdr-core host, one plain command per fact on a Herdr-TUI-only one.
 */
export function remoteMemoryFiles(shell: HostShell): MemoryFiles {
  if (shell.windows && shell.route === "core" && shell.readText) {
    const reason = WINDOWS_MEMORY_READ_ONLY_REASON;
    const unsupported = async (): Promise<never> => {
      throw new MemoryFilesError("refused", reason);
    };
    return {
      nativeReadOnly: {
        read: (path) => shell.readText!(path, COMMAND_MS),
        reason,
      },
      variables: unsupported,
      stat: unsupported,
      list: unsupported,
      realpath: unsupported,
      read: unsupported,
      stage: unsupported,
      publishNew: unsupported,
      publishOver: unsupported,
      remove: unsupported,
      mkdir: unsupported,
    };
  }
  const unavailable = () =>
    new MemoryFilesError("unavailable", "Memory host is unavailable");
  const unavailableFor = (error: unknown) =>
    new MemoryFilesError(
      error instanceof HostUnavailableError && error.fix
        ? "capability"
        : "unavailable",
      error instanceof HostUnavailableError
        ? error.message
        : "Memory host is unavailable",
    );
  const refused = () =>
    new MemoryFilesError(
      "refused",
      "Memory filesystem operation refused or unavailable",
    );
  const exec = async (argv: string[], input?: Buffer) => {
    try {
      return await shell.exec(argv, COMMAND_MS, input);
    } catch (error) {
      if (error instanceof HostUnavailableError) throw unavailableFor(error);
      throw unavailable();
    }
  };
  /** A command that must succeed; "missing" when it only names absent paths. */
  const must = async (argv: string[], input?: Buffer) => {
    const result = await exec(argv, input);
    if (result.code === 127) throw unavailable();
    if (result.code !== 0) {
      if (onlyMissing(result.stderr))
        throw new MemoryFilesError("refused", "Memory path no longer exists");
      throw refused();
    }
    return result;
  };
  const reach = async () => {
    try {
      return await unixReach(shell);
    } catch (error) {
      throw unavailableFor(error);
    }
  };
  const stat = async (paths: readonly string[]) => {
    const { stat: dialect } = await reach();
    const found = new Map<string, HostFileInfo>();
    for (let at = 0; at < paths.length; at += STAT_BATCH) {
      const batch = paths.slice(at, at + STAT_BATCH);
      const result = await exec(statArgv(dialect, batch));
      if (result.code === 127 || result.code < 0) throw unavailable();
      // stat answers every path it can and names each one it cannot.
      if (result.code !== 0 && !onlyMissing(result.stderr)) throw refused();
      const listing = parseStatLines(result.stdout.toString("utf8"));
      if (listing.malformed) throw refused();
      for (const path of batch) {
        const info = listing.entries.get(posix.normalize(path));
        if (info) found.set(path, info);
      }
    }
    return found;
  };
  return {
    checkWrite(action) {
      try {
        shell.checkWrite?.(action);
      } catch (error) {
        throw unavailableFor(error);
      }
    },
    folderShell: shell,
    variables: (names) =>
      shell.variables(names, COMMAND_MS).catch((error: unknown) => {
        throw unavailableFor(error);
      }),
    stat,
    async list(folders, depth, limit) {
      const entries = new Map<string, HostFileInfo>();
      if (!folders.length) return { entries, truncated: false };
      const { stat: dialect } = await reach();
      let truncated = false;
      for (const folder of folders) {
        const result = await exec(listArgv(dialect, folder, depth));
        // Cut at core's output limit: what came whole is still a listing.
        if (result.code < 0) truncated = true;
        else if (result.code === 127) throw unavailable();
        else if (result.code !== 0 && !onlyMissing(result.stderr))
          throw refused();
        const listing = parseStatLines(result.stdout.toString("utf8"));
        // A name with a line break is never guessed at.
        if (listing.malformed && result.code >= 0) throw refused();
        for (const [path, info] of listing.entries) {
          if (!path.startsWith(`${folder}/`)) throw refused();
          if (entries.size >= limit) {
            truncated = true;
            break;
          }
          entries.set(path, info);
        }
      }
      return { entries, truncated };
    },
    async realpath(path) {
      const { realpath } = await reach();
      const result = await exec([...realpath, "--", path]);
      if (result.code === 127 || result.code < 0) throw unavailable();
      // A missing path, or a link to one, or a loop: it leads nowhere.
      if (result.code !== 0) return null;
      const real = result.stdout.toString("utf8").replace(/\n$/, "");
      if (!real.startsWith("/") || real.includes("\n")) throw refused();
      return posix.normalize(real);
    },
    async read(path, limit) {
      if (shell.readText) {
        let text: string | null | typeof NOT_TEXT;
        try {
          text = await shell.readText(path, COMMAND_MS);
        } catch (error) {
          throw unavailableFor(error);
        }
        if (text === null) return null;
        if (text === NOT_TEXT) return "not_text";
        return { data: Buffer.from(text, "utf8") };
      }
      const result = await exec([
        "od",
        "-A",
        "n",
        "-t",
        "x1",
        "-v",
        "-N",
        String(limit + 1),
        "--",
        path,
      ]);
      if (result.code === 127 || result.code < 0) throw unavailable();
      if (result.code !== 0) {
        if (onlyMissing(result.stderr)) return null;
        throw refused();
      }
      const data = parseOd(result.stdout.toString("utf8"));
      if (!data) throw refused();
      return { data };
    },
    async stage(folder, data, mode) {
      // mkdir is exclusive: a private folder no one else can have made, so
      // the file inside is never readable by others, even for a moment.
      const box = posix.join(folder, tempName());
      const path = posix.join(box, "entry");
      await must(["mkdir", "-m", "700", "--", box]);
      const staged: Staged = {
        path,
        async discard() {
          await exec(["rm", "-f", "--", staged.path]).catch(() => undefined);
          await exec(["rmdir", "--", box]).catch(() => undefined);
        },
      };
      try {
        if (shell.writeBytes) await shell.writeBytes(path, data, COMMAND_MS);
        else await must(["dd", `of=${path}`], data);
        await must(["chmod", (mode & 0o7777).toString(8), "--", path]);
      } catch (error) {
        await staged.discard();
        throw error instanceof MemoryFilesError ? error : unavailableFor(error);
      }
      return staged;
    },
    async publishNew(staged, target) {
      // Link into the parent under the requested basename. Passing the full
      // target would let ln descend a directory that appeared after the check.
      const named = posix.join(
        posix.dirname(staged.path),
        posix.basename(target),
      );
      if (named !== staged.path) {
        try {
          await must(["mv", "--", staged.path, named]);
          staged.path = named;
        } catch (error) {
          await staged.discard();
          throw error;
        }
      }
      const result = await exec([
        "ln",
        "--",
        staged.path,
        posix.dirname(target),
      ]);
      if (result.code !== 0) {
        await staged.discard();
        if (
          result.code !== 127 &&
          /\b(?:file|already) exists\b/i.test(result.stderr)
        )
          throw new MemoryFilesError("exists", "Memory already exists");
        throw result.code === 127 || result.code < 0
          ? unavailable()
          : refused();
      }
      await staged.discard();
    },
    async publishOver(staged, target) {
      const result = await exec(["mv", "-f", "--", staged.path, target]);
      if (result.code !== 0) {
        await staged.discard();
        throw result.code === 127 || result.code < 0
          ? unavailable()
          : refused();
      }
      await staged.discard();
    },
    async remove(path) {
      await must(["rm", "--", path]);
    },
    async mkdir(folders) {
      if (folders.length) await must(["mkdir", "-m", "700", "--", ...folders]);
    },
  };
}
