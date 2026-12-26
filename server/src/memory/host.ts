import { withAgentFolders } from "../agent/harness-folders";
import { MemoryError } from "../../../shared/memory";
import {
  commandHostShell,
  HostUnavailableError,
  type HostShell,
} from "../host-access/host";
import { sshCommandArgv, sshReadCommandArgv } from "../terminal/ssh-command";
import { runProcessWithInputTimeout } from "../workspace/process";
import { runMemoryRequest } from "./engine";
import {
  localMemoryFiles,
  MemoryFilesError,
  remoteMemoryFiles,
  type MemoryFiles,
} from "./files";

export type MemoryHost = {
  execute<T>(request: Record<string, unknown>): Promise<T>;
};

const MUTATIONS = new Set(["create", "update", "delete"]);

/**
 * The Library on one connection's host, through `files` (World's own
 * computer through Bun, another host through its runtime). A failed write
 * whose outcome World cannot know is `uncertain` and never retried.
 */
export function createMemoryHost(args: {
  files(): MemoryFiles;
  folders?(): import("../world/harness-folders").HarnessFolderCache | undefined;
}): MemoryHost {
  return {
    async execute<T>(request: Record<string, unknown>): Promise<T> {
      const mutation = MUTATIONS.has(String(request.action));
      try {
        return (await withAgentFolders(args.folders?.(), undefined, () =>
          runMemoryRequest(args.files(), request),
        )) as T;
      } catch (error) {
        if (error instanceof MemoryError) throw error;
        if (error instanceof HostUnavailableError && !mutation)
          throw new MemoryError("unavailable", error.message);
        if (error instanceof MemoryFilesError) {
          if (error.code === "capability")
            throw new MemoryError("unavailable", error.message);
          if (error.code === "refused")
            throw new MemoryError("refused", error.message);
          if (error.code === "exists")
            throw new MemoryError(
              "conflict",
              "Memory already exists; refresh it",
            );
          if (!mutation) throw new MemoryError("unavailable", error.message);
        }
        throw new MemoryError(
          mutation ? "uncertain" : "unavailable",
          mutation
            ? "Memory write outcome is unknown; read the entry before any retry"
            : "Memory host is unavailable",
        );
      }
    },
  };
}

/** World's own computer; the Library on a Windows computer is not out yet. */
function localFiles(): MemoryFiles {
  if (process.platform === "win32")
    throw new MemoryError(
      "unavailable",
      "The Library on a Windows computer is not out yet",
    );
  return localMemoryFiles();
}

/**
 * A Herdr TUI connection's files: World's own computer, or one plain
 * command per fact over this connection's SSH (Herdr has no file API).
 */
export function tuiMemoryFiles(args: {
  sshHost(): string | undefined;
  shell?: HostShell;
  remotePlatform?: "windows";
  run?: typeof runProcessWithInputTimeout;
}): () => MemoryFiles {
  let remote: { destination: string; files: MemoryFiles } | undefined;
  return () => {
    const destination = args.sshHost();
    if (!destination) return localFiles();
    if (remote?.destination !== destination) {
      const run = args.run ?? runProcessWithInputTimeout;
      remote = {
        destination,
        files: remoteMemoryFiles(
          args.shell ??
            commandHostShell({
              windows: args.remotePlatform === "windows",
              run: (line, timeoutMs, input, readOnly) =>
                run(
                  (readOnly ? sshReadCommandArgv : sshCommandArgv)(
                    destination,
                    line,
                    [],
                    "memory",
                  ),
                  input ?? "",
                  timeoutMs,
                ),
            }),
        ),
      };
    }
    return remote.files;
  };
}

/**
 * A herdr-core connection's files: World's own computer, or hc's
 * `file.read`, `file.write` and argv `machine.exec` on its host through
 * `shell`, made once per connection generation (so probed once).
 */
export function coreMemoryFiles(
  shell: HostShell | undefined,
): () => MemoryFiles {
  if (!shell) return localFiles;
  const files = remoteMemoryFiles(shell);
  return () => files;
}
