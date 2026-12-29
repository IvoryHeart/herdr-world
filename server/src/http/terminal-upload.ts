import { open, lstat, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sshCommandArgv } from "../terminal/ssh-command";
import { trackSshProcess } from "../terminal/ssh-metrics";
import { bindSshCommand, holdSshSession } from "../terminal/ssh-sessions";
import { worldEnv } from "../config/environment";
import { shQuote } from "../utils/process-utils";
import { terminalPathText } from "./terminal-path-text";
import {
  windowsRemoteCleanupCommand,
  windowsRemoteUploadCommand,
  windowsUploadPath,
} from "./terminal-upload-windows";

const DEFAULT_MAX_BYTES = 100 * 1024 * 1024;
const DEFAULT_RETENTION_HOURS = 24;
export const TERMINAL_UPLOAD_TIMEOUT_MS = 300_000;
const CLEANUP_TIMEOUT_MS = 30_000;

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/** The upload store's per-file limit (answer attachments and shared files). */
export function terminalUploadMaxBytes() {
  return positiveInteger(worldEnv("UPLOAD_MAX_BYTES"), DEFAULT_MAX_BYTES);
}

/** How long a copy stays in the upload store. */
export function terminalUploadRetentionHours() {
  return positiveInteger(
    worldEnv("UPLOAD_RETENTION_HOURS"),
    DEFAULT_RETENTION_HOURS,
  );
}

/** This machine's private upload store (answer attachments, shared files). */
export function localUploadRoot(tempRoot: string = tmpdir()) {
  return join(tempRoot, `herdr-world-uploads-${process.getuid?.() ?? "user"}`);
}

/**
 * Opens the private upload store, refusing one that is a link, another
 * user's or readable by others, and removes its `upload-*` folders older
 * than the retention. Only World's own copies live there.
 */
export async function openPrivateUploadRoot(
  root: string,
  retentionMs: number,
  now: number,
  platform: NodeJS.Platform = process.platform,
) {
  await mkdir(root, { mode: 0o700, recursive: true });
  const info = await lstat(root);
  if (
    !info.isDirectory() ||
    info.isSymbolicLink() ||
    (platform !== "win32" &&
      (info.uid !== process.getuid?.() || (info.mode & 0o077) !== 0))
  ) {
    throw new Error("unsafe terminal upload directory");
  }
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.name.startsWith("upload-") || !entry.isDirectory()) continue;
    const path = join(root, entry.name);
    const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (info && now - info.mtimeMs > retentionMs) {
      await rm(path, { recursive: true, force: true });
    }
  }
  return root;
}

export function terminalUploadRequestBodyLimit() {
  return Math.max(128 * 1024 * 1024, terminalUploadMaxBytes());
}

/** @internal */
export function sanitizeTerminalUploadName(
  input: string,
  platform: NodeJS.Platform = process.platform,
) {
  const basename = input.split(/[\\/]/).pop() ?? "";
  const safe = basename.replace(/[^A-Za-z0-9._+-]/g, "_");
  const dot = safe.lastIndexOf(".");
  const extension = dot > 0 ? safe.slice(dot).slice(0, 24) : "";
  const stem = (dot > 0 ? safe.slice(0, dot) : safe).slice(
    0,
    120 - extension.length,
  );
  const name =
    stem && stem !== "." && stem !== ".."
      ? stem + extension
      : `file${extension}`;
  if (platform !== "win32") return name;
  const windowsName = name.replace(/\.+$/, "") || "file";
  return /^(CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])$/i.test(
    windowsName.split(".")[0] ?? "",
  )
    ? `_${windowsName}`
    : windowsName;
}

/** @internal */
export function remoteTerminalCleanupScript(retentionMinutes: number) {
  return `set -eu
umask 077
case "\${TMPDIR:-/tmp}" in /*) temp_root="\${TMPDIR:-/tmp}" ;; *) temp_root=/tmp ;; esac
while [ "\${temp_root%/}" != "$temp_root" ]; do temp_root=\${temp_root%/}; done
root="$temp_root/herdr-world-uploads-$(id -u)"
[ ! -L "$root" ] || exit 1
mkdir -m 700 -p "$root"
[ -d "$root" ] && [ ! -L "$root" ] || exit 1
owner=$(stat -c %u "$root" 2>/dev/null || stat -f %u "$root")
mode=$(stat -c %a "$root" 2>/dev/null || stat -f %Lp "$root")
[ "$owner" = "$(id -u)" ] && [ "$mode" = 700 ] || exit 1
find "$root" -mindepth 1 -maxdepth 1 -type d -name 'upload-*' -mmin +${retentionMinutes} -exec rm -rf -- {} +`;
}

/** @internal */
export function remoteTerminalUploadScript(
  name: string,
  retentionMinutes: number,
) {
  return `${remoteTerminalCleanupScript(retentionMinutes)}
directory=$(mktemp -d "$root/upload-XXXXXXXX")
trap 'rm -rf -- "$directory"' EXIT
path="$directory/"${shQuote(name)}
cat > "$path"
chmod 600 "$path"
printf '%s' "$path"
trap - EXIT`;
}

export function createTerminalUploadHandler(args: {
  sshHost: () => string | undefined;
  sshControlPath?: string;
  runtimeSignal?: AbortSignal;
  tempRoot?: () => string;
  platform?: NodeJS.Platform;
  /** The SSH host runs Windows: stage there through Windows PowerShell. */
  remoteWindows?: boolean;
  maxBytes?: number;
  retentionHours?: number;
  rejectEmpty?: boolean;
  /** Test seam for the bounded SSH transfer deadline. */
  uploadTimeoutMs?: number;
  onCleanupError?: (error: unknown) => void;
}) {
  const platform = args.platform ?? process.platform;
  const maxBytes = args.maxBytes ?? terminalUploadMaxBytes();
  const retentionHours = args.retentionHours ?? terminalUploadRetentionHours();
  const retentionMs = retentionHours * 60 * 60 * 1000;
  const root = localUploadRoot(args.tempRoot?.());
  let cleanupTimer: ReturnType<typeof setInterval> | undefined;
  let cleanupTask: Promise<void> | undefined;

  const privateRoot = () =>
    openPrivateUploadRoot(root, retentionMs, Date.now(), platform);

  function sweepExpired() {
    cleanupTask ??= (async () => {
      await privateRoot();
      const host = args.sshHost();
      if (!host) return;
      const argv = bindSshCommand(
        sshCommandArgv(
          host,
          args.remoteWindows
            ? windowsRemoteCleanupCommand(retentionHours * 60)
            : `sh -c ${shQuote(remoteTerminalCleanupScript(retentionHours * 60))}`,
          [],
          "upload.cleanup",
        ),
        args.sshControlPath,
        args.runtimeSignal,
      );
      const session = await holdSshSession(argv, {
        timeoutMs: CLEANUP_TIMEOUT_MS,
        signal: args.runtimeSignal,
      });
      let code: number;
      let stderr: string;
      try {
        session.signal?.throwIfAborted();
        const proc = Bun.spawn(argv, {
          signal: session.signal,
          killSignal: "SIGKILL",
          stdin: "ignore",
          stdout: "ignore",
          stderr: "pipe",
          timeout: session.remainingMs ?? CLEANUP_TIMEOUT_MS,
        });
        const stderrText = new Response(proc.stderr).text();
        trackSshProcess(argv, proc.exited, stderrText);
        [code, stderr] = await Promise.all([proc.exited, stderrText]);
      } finally {
        session.release();
      }
      if (code !== 0) {
        throw new Error(
          `ssh upload cleanup failed: ${stderr.trim() || `exit ${code}`}`,
        );
      }
    })().finally(() => {
      cleanupTask = undefined;
    });
    return cleanupTask;
  }

  async function handleTerminalUpload(
    req: Request,
    filename: string | null,
    isCurrent: () => boolean = () => true,
  ): Promise<Response> {
    if (!filename) {
      return Response.json({ error: "filename is required" }, { status: 400 });
    }
    if (!req.body) {
      return Response.json({ error: "empty body" }, { status: 400 });
    }
    const name = sanitizeTerminalUploadName(
      filename,
      args.remoteWindows && args.sshHost() ? "win32" : platform,
    );
    let directory: string | undefined;
    try {
      directory = await mkdtemp(join(await privateRoot(), "upload-"));
      const localPath = join(directory, name);
      const file = await open(localPath, "wx", 0o600);
      let size = 0;
      try {
        for await (const chunk of req.body) {
          size += chunk.byteLength;
          if (size > maxBytes) {
            return Response.json(
              { error: `file too large (>${maxBytes} bytes)` },
              { status: 413 },
            );
          }
          await file.writeFile(chunk);
        }
      } finally {
        await file.close();
      }
      if (!size && args.rejectEmpty) {
        return Response.json({ error: "empty body" }, { status: 400 });
      }
      req.signal.throwIfAborted();
      if (!isCurrent())
        return Response.json(
          { error: "connection runtime retired" },
          { status: 409 },
        );
      const host = args.sshHost();
      if (host) {
        const argv = bindSshCommand(
          sshCommandArgv(
            host,
            args.remoteWindows
              ? windowsRemoteUploadCommand(name, retentionHours * 60)
              : `sh -c ${shQuote(remoteTerminalUploadScript(name, retentionHours * 60))}`,
            [],
            "upload",
          ),
          args.sshControlPath,
          args.runtimeSignal,
        );
        const uploadTimeoutMs =
          args.uploadTimeoutMs ?? TERMINAL_UPLOAD_TIMEOUT_MS;
        // The wait for a session slot ends with the request and counts
        // against the upload's own timeout.
        const session = await holdSshSession(argv, {
          timeoutMs: uploadTimeoutMs,
          signal: req.signal,
        });
        let code: number;
        let output: string;
        let stderr: string;
        try {
          session.signal?.throwIfAborted();
          if (!isCurrent()) throw new Error("connection runtime retired");
          const proc = Bun.spawn(argv, {
            stdin: Bun.file(localPath),
            stdout: "pipe",
            stderr: "pipe",
            signal: session.signal,
            timeout: session.remainingMs ?? uploadTimeoutMs,
            killSignal: "SIGKILL",
          });
          const stderrText = new Response(proc.stderr).text();
          trackSshProcess(argv, proc.exited, stderrText);
          [code, output, stderr] = await Promise.all([
            proc.exited,
            new Response(proc.stdout).text(),
            stderrText,
          ]);
        } finally {
          session.release();
        }
        const path = args.remoteWindows
          ? windowsUploadPath(output)
          : output.startsWith("/")
            ? output
            : undefined;
        if (code !== 0 || path === undefined) {
          return Response.json(
            { error: `ssh upload failed: ${stderr.trim() || `exit ${code}`}` },
            { status: 502 },
          );
        }
        return Response.json({
          path,
          text: terminalPathText(path, args.remoteWindows ? "win32" : "linux"),
          remote: true,
        });
      }

      // The local staging directory remains until retention cleanup.
      directory = undefined;
      return Response.json({
        path: localPath,
        text: terminalPathText(localPath, platform),
        remote: false,
      });
    } catch (error) {
      return Response.json(
        { error: (error as Error).message },
        { status: 500 },
      );
    } finally {
      if (directory) await rm(directory, { recursive: true, force: true });
    }
  }

  handleTerminalUpload.startCleanup = () => {
    if (cleanupTimer) return cleanupTask ?? Promise.resolve();
    cleanupTimer = setInterval(
      () => {
        void sweepExpired().catch(args.onCleanupError ?? (() => {}));
      },
      Math.min(retentionMs, 60 * 60 * 1000),
    );
    cleanupTimer.unref?.();
    return sweepExpired();
  };
  handleTerminalUpload.stopCleanup = () => {
    if (cleanupTimer) clearInterval(cleanupTimer);
    cleanupTimer = undefined;
  };
  return handleTerminalUpload;
}
