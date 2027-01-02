/** Private host data. Never store these responses in Board documents or telemetry. */
export const MEMORY_LIMITS = {
  projects: 32,
  agents: 128,
  sources: 256,
  entries: 512,
  depth: 4,
  file_bytes: 256 * 1024,
  search_bytes: 2 * 1024 * 1024,
  search_results: 100,
  query_chars: 200,
  stale_ms: 30 * 24 * 60 * 60 * 1000,
  timeout_ms: 15_000,
} as const;

export const WINDOWS_MEMORY_READ_ONLY_REASON =
  "Editing on this Windows host needs herdr-core's safe file operations (requested upstream)";

export const MEMORY_ACTIONS = [
  "list",
  "search",
  "read",
  "create",
  "update",
  "delete",
] as const;
export type MemoryAction = (typeof MEMORY_ACTIONS)[number];
/** The adapter registry's browser-safe capability list; never infer support from a count. */
export const MEMORY_HARNESSES = [
  "claude",
  "codex",
  "pi",
  "opencode",
  "copilot",
  "cursor",
  "qwen",
  "droid",
  "kimi",
  "omp",
  "kilo",
  "hermes",
  "qodercli",
  "antigravity-cli",
  "grok",
  "devin",
  "mastracode",
] as const;
export type MemoryHarness = (typeof MEMORY_HARNESSES)[number];

const MEMORY_HARNESS_ALIASES: Record<string, string> = {
  "claude-code": "claude",
  "pi-agent": "pi",
  "pi-coding-agent": "pi",
  "oh-my-pi": "omp",
  "github-copilot": "copilot",
  "cursor-agent": "cursor",
  "kimi-code": "kimi",
  kimicodecli: "kimi",
  "kilo-code": "kilo",
  "hermes-agent": "hermes",
  qoder: "qodercli",
  qoderclicn: "qodercli",
  qodercn: "qodercli",
  antigravity: "antigravity-cli",
  agy: "antigravity-cli",
  "grok-build": "grok",
};

export function memoryHarness(value: unknown): MemoryHarness | null {
  if (typeof value !== "string") return null;
  const name = value
    .trim()
    .split(/[\\/]/)
    .pop()!
    .replace(/\.exe$/i, "")
    .toLowerCase();

  const canonical = MEMORY_HARNESS_ALIASES[name] ?? name;
  return MEMORY_HARNESSES.includes(canonical as MemoryHarness)
    ? (canonical as MemoryHarness)
    : null;
}

/** Rules in MDC format are browse-only; existing management accepts Markdown .md. */
export const memoryEntryEditable = (name: string) => /\.md$/i.test(name);
export type MemoryTarget = {
  connection_id: string;
  connection_generation: number;
};
/**
 * A project agents work in, from World's one project finder
 * (server/src/world/projects.ts): a repository, linked worktrees included,
 * or a plain folder. Never a room: a room's agents can work in several.
 */
export type MemoryProject = { id: string; label: string; path: string };
export type MemoryAgent = {
  id: string;
  project_id: string;
  harness: string | null;
  path: string;
};
export type MemorySource = {
  id: string;
  harnesses: MemoryHarness[];
  kind: "instructions" | "rules" | "memory";
  scope: "user" | "project" | "agent";
  path: string;
  shape: "file" | "directory";
  /** Candidate load timing, never a receipt from a running harness. */
  load: "startup-candidate" | "on-demand";
  description: string;
  details: Partial<Record<MemoryHarness, string>>;
  project_ids: string[];
  agent_ids: string[];
  state: "available" | "missing" | "refused";
  reason?: string;
};
/**
 * An entry's absolute path on its host: a file source's own path, or the
 * entry under a folder source. The entry's ID is derived from it, and the
 * file viewer holds a Library entry's tab by it, so a file opened from the
 * Library and from Files is one tab.
 */
export function memoryEntryPath(
  source: Pick<MemorySource, "shape" | "path">,
  entry: string,
): string {
  return source.shape === "file" ? source.path : `${source.path}/${entry}`;
}
export type MemoryEntry = {
  /** Native core reads can lack modification metadata. */
  metadata_known?: boolean;
  /** Connection-local identity derived from the absolute path, not contents. */
  id: string;
  source_id: string;
  path: string;
  size: number;
  modified_at: number;
  age_ms: number;
  stale: boolean;
  state: "available" | "refused";
  reason?: string;
  load: MemorySource["load"];
  harness_loads: Partial<
    Record<
      MemoryHarness,
      { mode: MemorySource["load"] | "shadowed" | "empty"; reason?: string }
    >
  >;
};
/** A file's load for one harness, or refused. */
export type MemoryLoadMode =
  MemorySource["load"] | "shadowed" | "empty" | "refused";
/**
 * What one observed agent with a memory adapter would load next, by kind
 * (shared/memoryReaders.ts). Hidden, empty and refused files are listed with
 * their mode and not counted.
 */
export type MemoryReadingList = {
  agent_id: string;
  harness: MemoryHarness;
  counts: Record<MemorySource["kind"], number>;
  files: {
    entry_id: string;
    kind: MemorySource["kind"];
    mode: MemoryLoadMode;
  }[];
  /** Sources it would read that hold no file yet (state "missing"). */
  missing_source_ids: string[];
};
/**
 * One thing that changes what agents start with (Library, To fix), derived
 * from the catalog by shared/memoryReaders.ts. Each names the live agents it
 * affects:
 * - `no-instructions`: a project whose agents read no project instructions;
 *   `source_id` is the missing file to create, when one is known.
 * - `hidden`: a file `harness` does not load, because of `reason`.
 * - `empty`: an empty file its readers skip.
 * - `old`: available files unchanged in 30 days (by date only).
 */
export type MemoryFix = {
  kind: "no-instructions" | "hidden" | "empty" | "old";
  project_id: string | null;
  source_id: string | null;
  entry_ids: string[];
  agent_ids: string[];
  harness: MemoryHarness | null;
  reason: string | null;
};
/**
 * An Apartments resident of this host whose harness has a memory adapter.
 * It adds no sources: `source_ids` are the user-scope ones of its harness the
 * catalog holds and, while live agents keep its project in the catalog
 * (`project_id`), that project's.
 */
export type MemoryPastReader = {
  /** Its Apartments resident ID. */
  id: string;
  name: string;
  harness: MemoryHarness;
  project_id: string | null;
  /** Its live project's label, else the room it sat in, when known. */
  project_label: string | null;
  moved_out_at: number;
  source_ids: string[];
};
export type MemoryCatalog = MemoryTarget & {
  /** Host authority, displayed by every Library client; never inferred in a view. */
  read_only_reason?: string;
  observed_at: number;
  projects: MemoryProject[];
  /** Each room's (workspace's) project, by its own folder. */
  room_projects: Record<string, string>;
  agents: MemoryAgent[];
  sources: MemorySource[];
  entries: MemoryEntry[];
  unsupported: { agent_id: string; harness: string | null; reason: string }[];
  /** Each supported agent's reading list by kind, in `agents` order. */
  readers: MemoryReadingList[];
  /** Past readers on this host, newest first and bounded. */
  past_readers: MemoryPastReader[];
  /** What to fix, most telling first and bounded. */
  fixes: MemoryFix[];
  warnings: string[];
  truncated: boolean;
  limits: typeof MEMORY_LIMITS;
};
export type MemoryRead = MemoryTarget & {
  source_id: string;
  path: string;
  content: string;
  revision: string;
  size: number;
  modified_at: number;
};
export type MemorySearch = MemoryTarget & {
  query: string;
  matches: { entry: MemoryEntry; line: number; excerpt: string }[];
  scanned_bytes: number;
  skipped: number;
  truncated: boolean;
};
export type MemoryMutation = MemoryTarget & {
  source_id: string;
  path: string;
  status: "created" | "updated" | "deleted";
  revision: string | null;
};
export type MemoryFailure =
  | "invalid"
  | "unavailable"
  | "not_found"
  | "refused"
  | "conflict"
  | "too_large"
  | "uncertain";
export class MemoryError extends Error {
  constructor(
    public readonly code: MemoryFailure,
    message: string,
  ) {
    super(message);
    this.name = "MemoryError";
  }
}

/** Cursor ignores .md rules; do not offer creation of an ineffective Markdown note. */
export const memorySourceEditable = (
  source: Pick<MemorySource, "kind" | "harnesses">,
) =>
  !(source.kind === "rules" && source.harnesses.every((h) => h === "cursor"));
