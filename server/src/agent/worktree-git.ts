import { sshCommandArgv } from "../terminal/ssh-command";
import type { RunProcessWithCodeTimeout } from "../workspace/file-types";

export type WorktreeGitRoot = {
  canonicalRoot: string;
  /** Null for a plain folder that is not in Git. */
  gitCommonDir: string | null;
  gitIdentity?: string;
  branch: string | null;
  head?: string;
};
export type ListedWorktree = {
  path: string;
  branch: string | null;
  bare?: boolean;
  prunable?: boolean;
};

export function parseWorktreeList(output: string): ListedWorktree[] {
  const result: ListedWorktree[] = [];
  let current: ListedWorktree | undefined;
  for (const field of output.split("\0")) {
    if (field.startsWith("worktree ")) {
      current = { path: field.slice(9), branch: null };
      result.push(current);
    } else if (current) {
      if (field.startsWith("branch refs/heads/"))
        current.branch = field.slice(18);
      else if (field === "bare") current.bare = true;
      else if (field.startsWith("prunable")) current.prunable = true;
    }
  }
  return result;
}

/** Both canonical paths are computed by the target filesystem, including SSH. */
export function createWorktreeGit(args: {
  sshHost(): string | undefined;
  shQuote(value: string): string;
  runProcessWithCodeTimeout: RunProcessWithCodeTimeout;
}) {
  const run = (command: string) =>
    args.runProcessWithCodeTimeout(
      args.sshHost()
        ? sshCommandArgv(args.sshHost()!, command)
        : ["sh", "-lc", command],
      8_000,
    );
  return {
    /**
     * The folder at `path` as the target filesystem resolves it. A Git
     * checkout reports its root, common Git directory and branch; a plain
     * folder (Git says it is not a repository, or the host has no Git)
     * reports itself with `gitCommonDir: null`. Null means the folder is
     * missing or unreachable, or Git failed for another reason (#2025).
     */
    async inspect(path: string): Promise<WorktreeGitRoot | null> {
      if (!path.startsWith("/") || path.includes("\0")) return null;
      const result =
        await run(`cd -P ${args.shQuote(path)} 2>/dev/null || exit 1
stamp() { stat -Lc '%d:%i:%w' "$@" 2>/dev/null || stat -f '%d:%i:%B' "$@" 2>/dev/null; }
folder() {
  dir=$(pwd -P) || exit 1
  identity=$(stamp "$dir") || exit 1
  printf '%s\\0\\0\\0\\0%s\\0' "$dir" "$identity"
  exit 0
}
command -v git >/dev/null 2>&1 || folder
if ! root=$(LC_ALL=C git rev-parse --show-toplevel 2>&1); then
  case "$root" in *"not a git repository"*) folder ;; esac
  exit 1
fi
cd -P "$root" || exit 1
root=$(pwd -P) || exit 1
common=$(git rev-parse --git-common-dir) || exit 1
common=$(cd -P "$common" && pwd -P) || exit 1
branch=$(git symbolic-ref --quiet --short HEAD) || branch=
head=$(git rev-parse --verify HEAD 2>/dev/null) || head=
identity=$(stamp "$root" "$common") || exit 1
printf '%s\\0%s\\0%s\\0%s\\0%s\\0' "$root" "$common" "$branch" "$head" "$identity"`);
      if (result.code !== 0) return null;
      const [canonicalRoot, gitCommonDir, branch, head, gitIdentity] =
        result.stdout.split("\0");
      if (!canonicalRoot?.startsWith("/")) return null;
      if (gitCommonDir && !gitCommonDir.startsWith("/")) return null;
      return {
        canonicalRoot,
        gitCommonDir: gitCommonDir || null,
        ...(gitIdentity ? { gitIdentity } : {}),
        branch: branch || null,
        ...(head ? { head } : {}),
      };
    },
    async list(root: string): Promise<ListedWorktree[]> {
      const result = await run(
        `git -C ${args.shQuote(root)} worktree list --porcelain -z`,
      );
      if (result.code !== 0) return [];
      return parseWorktreeList(result.stdout);
    },
  };
}
