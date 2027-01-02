import {
  sourceFileBases,
  sourceFileCandidates,
  type SourceFileFolders,
} from "./sourceFileLinks";

// Windows hosts print drive paths and backslash separators; match them too.
const FILE_PATH_CANDIDATE_RE =
  /(?:[A-Za-z]:[\\/][A-Za-z0-9._~:@%+=,-]+(?:[\\/][A-Za-z0-9._~:@%+=,-]+)*|\/[A-Za-z0-9._~:@%+=,/-]+|\.[\\/][A-Za-z0-9._~:@%+=,-]+(?:[\\/][A-Za-z0-9._~:@%+=,-]+)*|[A-Za-z0-9._~@%+=,-]+(?:[\\/][A-Za-z0-9._~:@%+=,-]+)+)/g;
const ABSOLUTE_PATH_RE = /^(?:\/|[A-Za-z]:[\\/])/;
const TRAILING_PROSE_RE = /[.,;:!?]+$/;
const TRAILING_LOCATION_RE = /:\d+(?::\d+)?$/;
const PATH_BOUNDARY_RE = /[\s"'`([{<]/;
export const MAX_CANDIDATES_PER_LINE = 32;
const DEFAULT_POSITIVE_TTL_MS = 30_000;
const DEFAULT_NEGATIVE_TTL_MS = 5_000;

export type TextRange = { start: number; end: number };

export type TerminalFileLinkCandidate = {
  path: string;
  start: number;
  end: number;
  absolute: boolean;
  line?: number;
};

export type ResolvedTerminalFile = {
  candidate: string;
  path: string;
};

function overlapsRange(start: number, end: number, ranges: TextRange[]) {
  return ranges.some((range) => start < range.end && end > range.start);
}

function isSafePath(value: string) {
  const path = value.replace(/\\/g, "/").replace(/^[A-Za-z]:(?=\/)/, "");
  if (path.startsWith("~/")) return false;
  const absolute = path.startsWith("/");
  const explicitlyRelative = path.startsWith("./");
  const relative = path.startsWith("/")
    ? path.slice(1)
    : explicitlyRelative
      ? path.slice(2)
      : path;
  const parts = relative.split("/");
  return (
    parts.length >= (absolute || explicitlyRelative ? 1 : 2) &&
    // Dot-only parts cover ".", "..", and elided "..." display paths.
    parts.every((part) => part && !/^\.+$/.test(part))
  );
}

export function findTerminalFileLinkCandidates(
  text: string,
  excludedRanges: TextRange[] = [],
): TerminalFileLinkCandidate[] {
  const candidates: TerminalFileLinkCandidate[] = [];
  FILE_PATH_CANDIDATE_RE.lastIndex = 0;
  for (const match of text.matchAll(FILE_PATH_CANDIDATE_RE)) {
    const start = match.index ?? 0;
    const previous = start > 0 ? (text[start - 1] ?? "") : "";
    if (previous && !PATH_BOUNDARY_RE.test(previous)) continue;
    const path = match[0]
      .replace(TRAILING_PROSE_RE, "")
      .replace(TRAILING_LOCATION_RE, "");
    if (!isSafePath(path)) continue;
    const end = start + path.length;
    if (overlapsRange(start, end, excludedRanges)) continue;
    const location = match[0]
      .replace(TRAILING_PROSE_RE, "")
      .match(/:(\d+)(?::\d+)?$/);
    const line = location ? Number(location[1]) : undefined;
    candidates.push({
      path,
      start,
      end,
      absolute: ABSOLUTE_PATH_RE.test(path),
      ...(line !== undefined && Number.isSafeInteger(line) && line > 0
        ? { line }
        : {}),
    });
    if (candidates.length >= MAX_CANDIDATES_PER_LINE) break;
  }
  return candidates;
}

/** Where a terminal's relative paths may be relative to (#1875). */
export type TerminalFileScope = SourceFileFolders & {
  /**
   * The workspace checkout `file.resolve` and Files read under. Candidates
   * inside it stay checkout-relative, so the existence check applies the same
   * canonical-path confinement as the read that opens the winner.
   */
  root?: string;
};

/**
 * A relative terminal path (#1875; agent text opens only from its own folder,
 * #1981) resolves under the pane's folder, that folder's repository root, then the pane's starting
 * folder, and last under the workspace root as before. Each path maps to the
 * first candidate that exists. A candidate inside the checkout is asked as a
 * checkout-relative path, never as an absolute one: an absolute path would skip
 * the checkout confinement that opening it applies, so an escaping candidate
 * could win over a valid later one. Without a known checkout only the
 * workspace-root path is tried. `resolve` answers at most
 * MAX_CANDIDATES_PER_LINE paths per call with the existing ones.
 */
export async function resolveTerminalFileCandidates(
  paths: readonly string[],
  scope: TerminalFileScope,
  resolve: (candidates: string[]) => Promise<Map<string, string>>,
): Promise<Map<string, string>> {
  const lookup = async (asked: readonly string[]) => {
    const found = new Map<string, string>();
    const unique = [...new Set(asked)];
    for (let i = 0; i < unique.length; i += MAX_CANDIDATES_PER_LINE) {
      const batch = await resolve(unique.slice(i, i + MAX_CANDIDATES_PER_LINE));
      for (const [candidate, path] of batch) found.set(candidate, path);
    }
    return found;
  };
  const root = scope.root?.trim() || undefined;
  const bases =
    root && paths.some((path) => !ABSOLUTE_PATH_RE.test(path))
      ? await sourceFileBases(
          root,
          scope,
          async (asked) => new Set((await lookup(asked)).keys()),
        )
      : [];
  const tries = new Map(
    paths.map((path) => [
      path,
      ABSOLUTE_PATH_RE.test(path)
        ? [path]
        : [
            ...new Set([
              ...sourceFileCandidates(root, { path }, bases).map(
                (file) => file.path,
              ),
              path,
            ]),
          ],
    ]),
  );
  const found = await lookup([...tries.values()].flat());
  const resolved = new Map<string, string>();
  for (const [path, candidates] of tries) {
    const hit = candidates.find((candidate) => found.has(candidate));
    if (hit) resolved.set(path, found.get(hit)!);
  }
  return resolved;
}

type CacheEntry = { path: string | null; expiresAt: number };
type BatchResolver = (
  scopeId: string,
  workspaceId: string,
  candidates: string[],
) => Promise<ResolvedTerminalFile[]>;

export class TerminalFileResolutionCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<string | null>>();

  constructor(
    private readonly resolveBatch: BatchResolver,
    private readonly options: {
      positiveTtlMs?: number;
      negativeTtlMs?: number;
      maxEntries?: number;
      now?: () => number;
      isScopeCurrent?: (scopeId: string) => boolean;
    } = {},
  ) {}

  private key(scopeId: string, workspaceId: string, candidate: string) {
    return `${scopeId}\0${workspaceId}\0${candidate}`;
  }

  private remember(key: string, path: string | null) {
    const now = this.options.now?.() ?? Date.now();
    const ttl = path
      ? (this.options.positiveTtlMs ?? DEFAULT_POSITIVE_TTL_MS)
      : (this.options.negativeTtlMs ?? DEFAULT_NEGATIVE_TTL_MS);
    this.entries.delete(key);
    this.entries.set(key, { path, expiresAt: now + ttl });
    const maxEntries = this.options.maxEntries ?? 5_000;
    while (this.entries.size > maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (typeof oldest !== "string") break;
      this.entries.delete(oldest);
    }
  }

  async resolve(scopeId: string, workspaceId: string, rawCandidates: string[]) {
    const candidates = Array.from(new Set(rawCandidates)).slice(
      0,
      MAX_CANDIDATES_PER_LINE,
    );
    const resolved = new Map<string, string>();
    const pending = new Map<string, Promise<string | null>>();
    const missing: string[] = [];
    const now = this.options.now?.() ?? Date.now();

    for (const candidate of candidates) {
      const key = this.key(scopeId, workspaceId, candidate);
      const cached = this.entries.get(key);
      if (cached && cached.expiresAt > now) {
        if (cached.path) resolved.set(candidate, cached.path);
        continue;
      }
      if (cached) this.entries.delete(key);
      const running = this.inFlight.get(key);
      if (running) pending.set(candidate, running);
      else missing.push(candidate);
    }

    if (missing.length > 0) {
      const request = this.resolveBatch(scopeId, workspaceId, missing).then(
        (files) => {
          if (this.options.isScopeCurrent?.(scopeId) === false) {
            return new Map<string, string>();
          }
          const byCandidate = new Map(
            files
              .filter((file) => missing.includes(file.candidate) && file.path)
              .map((file) => [file.candidate, file.path]),
          );
          for (const candidate of missing) {
            this.remember(
              this.key(scopeId, workspaceId, candidate),
              byCandidate.get(candidate) ?? null,
            );
          }
          return byCandidate;
        },
      );
      for (const candidate of missing) {
        const key = this.key(scopeId, workspaceId, candidate);
        const item = request.then((files) => files.get(candidate) ?? null);
        this.inFlight.set(key, item);
        item.then(
          () => this.inFlight.delete(key),
          () => this.inFlight.delete(key),
        );
        pending.set(candidate, item);
      }
    }

    await Promise.all(
      Array.from(pending, async ([candidate, promise]) => {
        const path = await promise;
        if (path) resolved.set(candidate, path);
      }),
    );
    return this.options.isScopeCurrent?.(scopeId) === false
      ? new Map<string, string>()
      : resolved;
  }
}
