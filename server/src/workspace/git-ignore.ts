import { sshCommandArgv } from "../terminal/ssh-command";
import { LIST_TIMEOUT_MS } from "./file-constants";

type ProcessRunner = (
  argv: string[],
  input: string,
  timeoutMs: number,
) => Promise<{ code: number; stdout: string; stderr: string }>;

// Directories outside a work tree make git exit 128 on every listing, which
// costs a full extra round trip per expand on SSH-backed workspaces. Cache
// that negative answer briefly so repeated expands skip the spawn; positive
// results are not cached because the ignored set depends on the entry names.
const NOT_A_REPO_TTL_MS = 4000;
const NOT_A_REPO_CACHE_LIMIT = 512;
const notARepoCache = new Map<string, number>();

export function clearNotARepoCache() {
  notARepoCache.clear();
}

function notARepoCacheKey(host: string | undefined, directory: string) {
  return `${host ?? "local"}\0${directory}`;
}

function readNotARepo(key: string) {
  const checkedAt = notARepoCache.get(key);
  if (checkedAt === undefined) return false;
  if (Date.now() - checkedAt >= NOT_A_REPO_TTL_MS) {
    notARepoCache.delete(key);
    return false;
  }
  return true;
}

function writeNotARepo(key: string) {
  notARepoCache.delete(key);
  notARepoCache.set(key, Date.now());
  while (notARepoCache.size > NOT_A_REPO_CACHE_LIMIT) {
    const oldest = notARepoCache.keys().next().value;
    if (oldest === undefined) break;
    notARepoCache.delete(oldest);
  }
}

// Returns the subset of entry names that Git ignores in the listed directory.
// Anything that prevents detection (not a repository, git missing, weird
// path) yields an empty set so listings never fail because of ignore checks.
export async function collectIgnoredNames({
  host,
  directory,
  names,
  shQuote,
  runProcess,
}: {
  host?: string;
  directory: string;
  names: string[];
  shQuote: (value: string) => string;
  runProcess: ProcessRunner;
}): Promise<Set<string>> {
  const unique = Array.from(new Set(names)).filter(
    (name) => name && !name.includes("\0"),
  );
  if (!unique.length) return new Set();
  const cacheKey = notARepoCacheKey(host, directory);
  if (readNotARepo(cacheKey)) return new Set();
  const argv = host
    ? sshCommandArgv(
        host,
        `git -C ${shQuote(directory)} check-ignore -z --stdin`,
      )
    : ["git", "-C", directory, "check-ignore", "-z", "--stdin"];
  const input = `${unique.join("\0")}\0`;
  let result: { code: number; stdout: string; stderr: string };
  try {
    result = await runProcess(argv, input, LIST_TIMEOUT_MS);
  } catch {
    // Spawn/transport failures are transient (SSH drops, missing git); do
    // not cache them, just skip ignore marks for this listing.
    return new Set();
  }
  // Exit 0: some paths are ignored. Exit 1: none are. Exit 128 means the
  // directory is not inside a work tree; cache that answer briefly. Other
  // failures mean "no ignore data" without caching.
  if (result.code === 128) {
    writeNotARepo(cacheKey);
    return new Set();
  }
  if (result.code !== 0 && result.code !== 1) return new Set();
  return new Set(result.stdout.split("\0").filter(Boolean));
}
