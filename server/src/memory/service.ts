import { posix as path } from "node:path";
import {
  MEMORY_ACTIONS,
  MEMORY_LIMITS,
  MEMORY_HARNESSES,
  MemoryError,
  type MemoryAction,
  type MemoryAgent,
  type MemoryCatalog,
  type MemoryEntry,
  type MemoryProject,
  type MemoryRead,
  type MemorySearch,
  type MemorySource,
  type MemoryTarget,
} from "../../../shared/memory";
import {
  memoryReadings,
  type MemoryResident,
} from "../../../shared/memoryReaders";
import type { RuntimeOperations } from "../adapters/runtime-ports";
import { harnessName, harnessOfArgv } from "../herdr-core/harness";
import {
  MEMORY_ADAPTERS,
  memorySources,
  type HostEnvironment,
} from "./adapters";
import type { MemoryHost } from "./host";
import { memoryLoadEvidence } from "./load-evidence";
import { folderProject, type WorldProject } from "../world/project-identity";
import type { WorldProjects } from "../world/projects";

export type MemoryLease = {
  generation: number;
  isCurrent(): boolean;
  runtime: {
    operations: Pick<RuntimeOperations, "listWorkspaces" | "listTerminals">;
    memoryHost: MemoryHost;
  };
};
const required = (value: unknown, name: string, max = 256): string => {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > max ||
    /[\x00-\x1f]/.test(value)
  )
    throw new MemoryError("invalid", `Invalid ${name}`);
  return value;
};
function absolute(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value.startsWith("/") || /^[A-Za-z]:[\\/]/.test(value)) &&
    value.length <= 4096 &&
    !/[\x00-\x1f]/.test(value)
  );
}
function entryPath(value: unknown, rule = false): string {
  const result = required(value, "path", 1024);
  if (
    result.startsWith("/") ||
    result.includes("\\") ||
    result.split("/").some((part) => !part || part === "." || part === "..") ||
    !(rule ? /\.mdc?$/i : /\.md$/i).test(result) ||
    result.split("/").length > MEMORY_LIMITS.depth + 1
  )
    throw new MemoryError(
      "invalid",
      "Entry must be a relative Markdown filename without traversal",
    );
  return result;
}
export function memoryTarget(params: Record<string, unknown>): MemoryTarget {
  const id = required(params.connection_id, "connection_id");
  const generation = params.connection_generation;
  if (
    typeof generation !== "number" ||
    !Number.isSafeInteger(generation) ||
    generation < 0
  )
    throw new MemoryError(
      "invalid",
      "An observed connection_generation is required",
    );
  return { connection_id: id, connection_generation: generation };
}

/** No persisted content cache. Every call resolves the exact live owner anew. */
/** Holds every folder when no caller reads projects: no limit leaves one out. */
const UNNAMED_PROJECT: WorldProject = { id: "all", name: "", path: "" };

export class MemoryService {
  private tails = new Map<string, Promise<unknown>>();
  private active = 0;
  constructor(
    private readonly deps: {
      lease(id: string): MemoryLease | null;
      now?(): number;
      /** Apartments residents (past readers); none when Apartments is off. */
      residents?(): readonly MemoryResident[];
      /** World's project finder; without it each folder is its own project. */
      projects?: Pick<WorldProjects, "of">;
    },
  ) {}

  async call(
    action: MemoryAction,
    params: Record<string, unknown>,
    recheck: () => void = () => {},
    /** `projects: false`: a list whose projects nobody reads (a count). */
    options: { projects?: boolean } = {},
  ): Promise<unknown> {
    if (!MEMORY_ACTIONS.includes(action))
      throw new MemoryError("invalid", "Unknown memory action");
    const where = memoryTarget(params);
    const mutation =
      action === "create" || action === "update" || action === "delete";
    if (mutation) {
      if (params.user_action !== true)
        throw new MemoryError("refused", "An explicit user action is required");
      if (action === "delete" && params.confirmed !== true)
        throw new MemoryError("refused", "Deletion requires confirmation");
      if (
        action !== "create" &&
        !/^[a-f0-9]{64}$/.test(String(params.revision))
      )
        throw new MemoryError(
          "invalid",
          "A revision from memory read is required",
        );
      if (
        action !== "delete" &&
        (typeof params.content !== "string" || params.content.includes("\0"))
      )
        throw new MemoryError(
          "invalid",
          "Memory content must be UTF-8 text without NUL",
        );
      if (
        typeof params.content === "string" &&
        Buffer.byteLength(params.content) > MEMORY_LIMITS.file_bytes
      )
        throw new MemoryError(
          "too_large",
          "Memory entry exceeds the byte limit",
        );
    }
    if (this.active >= 8)
      throw new MemoryError(
        "unavailable",
        "Too many memory requests; finish existing calls first",
      );
    this.active++;
    try {
      // Finding projects asks the host's Git, so only a list that shows them
      // and a filter by one do it; a file is found by its agents' folders.
      const named =
        params.project_id !== undefined ||
        (action === "list" && options.projects !== false);
      const execute = () => this.execute(action, params, where, recheck, named);
      if (!mutation) return await execute();
      const previous = this.tails.get(where.connection_id) ?? Promise.resolve();
      const result = previous.catch(() => {}).then(execute);
      this.tails.set(where.connection_id, result);
      try {
        return await result;
      } finally {
        if (this.tails.get(where.connection_id) === result)
          this.tails.delete(where.connection_id);
      }
    } finally {
      this.active--;
    }
  }

  private async execute(
    action: MemoryAction,
    params: Record<string, unknown>,
    where: MemoryTarget,
    recheck: () => void,
    named: boolean,
  ) {
    let lease: MemoryLease | null;
    try {
      lease = this.deps.lease(where.connection_id);
    } catch {
      lease = null;
    }
    if (
      !lease ||
      lease.generation !== where.connection_generation ||
      !lease.isCurrent()
    )
      throw new MemoryError(
        "unavailable",
        "Memory connection is disconnected or its generation changed; refresh it",
      );
    const captured = lease;
    const current = () => {
      recheck();
      if (!captured.isCurrent())
        throw new MemoryError(
          "unavailable",
          "Memory connection changed; refresh it",
        );
    };
    const host = captured.runtime.memoryHost;
    const run = async <T>(request: Record<string, unknown>): Promise<T> => {
      current();
      const result = await host.execute<T>(request);
      current();
      return result;
    };
    current();
    const [workspaceResult, paneResult] = await Promise.all([
      captured.runtime.operations.listWorkspaces({}, { timeoutMs: 5000 }),
      captured.runtime.operations.listTerminals({}, { timeoutMs: 5000 }),
    ]);
    current();
    const workspaceRows = workspaceResult.workspaces ?? [];
    const paneRows = paneResult.panes ?? [];
    // Where each room and agent works; a room without a folder of its own
    // takes its first terminal's.
    const folder = (value: unknown) =>
      absolute(value) ? path.normalize(value.replace(/\\/g, "/")) : null;
    const rooms = new Map<string, string>();
    for (const row of workspaceRows.slice(0, MEMORY_LIMITS.agents)) {
      if (typeof row.workspace_id !== "string") continue;
      const pane = paneRows.find(
        (pane) =>
          pane.workspace_id === row.workspace_id &&
          (absolute(pane.foreground_cwd) || absolute(pane.cwd)),
      );
      const root = folder(
        row.worktree?.checkout_path ||
          row.cwd ||
          pane?.foreground_cwd ||
          pane?.cwd,
      );
      if (root) rooms.set(row.workspace_id, root);
    }
    const seated = paneRows.slice(0, MEMORY_LIMITS.agents).flatMap((row) => {
      const id = row.pane_id ?? row.terminal_id;
      const cwd = folder(
        row.foreground_cwd || row.cwd || rooms.get(String(row.workspace_id)),
      );
      return typeof id === "string" && cwd
        ? [
            {
              id,
              workspace: row.workspace_id,
              path: cwd,
              harness:
                harnessName(
                  row.agent_type ?? row.agent ?? row.harness ?? row.app,
                ) ?? harnessOfArgv(row.command ?? row.argv),
            },
          ]
        : [];
    });
    // The project each works in, as World names it for every view: the
    // agent's own folder decides, not the room it sits in.
    const folders = [
      ...new Set([...seated.map((agent) => agent.path), ...rooms.values()]),
    ];
    const found = named
      ? await this.deps.projects?.of(
          where.connection_id,
          captured.generation,
          folders,
        )
      : undefined;
    current();
    const projectOf = (at: string) =>
      named ? (found?.get(at) ?? folderProject(at)) : UNNAMED_PROJECT;
    const projects: MemoryProject[] = [];
    const projectIds = new Map<string, string>();
    let truncated =
      paneRows.length > MEMORY_LIMITS.agents ||
      workspaceRows.length > MEMORY_LIMITS.agents;
    for (const at of folders) {
      const { id, name, path } = projectOf(at);
      if (!projects.some((project) => project.id === id)) {
        if (projects.length >= MEMORY_LIMITS.projects) {
          truncated = true;
          continue;
        }
        projects.push({ id, label: name.slice(0, 200), path });
      }
      projectIds.set(at, id);
    }
    const agents: MemoryAgent[] = seated.flatMap(({ id, path, harness }) => {
      const project = projectIds.get(path);
      return project ? [{ id, project_id: project, path, harness }] : [];
    });
    const room_projects = Object.fromEntries(
      [...rooms].flatMap(([id, at]) => {
        const project = projectIds.get(at);
        return project ? [[id, project]] : [];
      }),
    );
    const inRoom = new Set(
      seated
        .filter((agent) => agent.workspace === params.workspace_id)
        .map((agent) => agent.id),
    );
    if (
      params.workspace_id !== undefined &&
      !rooms.has(String(params.workspace_id))
    )
      throw new MemoryError(
        "not_found",
        "Room is not in current bounded topology",
      );
    if (
      params.project_id !== undefined &&
      !projects.some((project) => project.id === params.project_id)
    )
      throw new MemoryError(
        "not_found",
        "Project is not in current bounded topology",
      );
    if (
      params.agent_id !== undefined &&
      !agents.some((agent) => agent.id === params.agent_id)
    )
      throw new MemoryError(
        "not_found",
        "Agent is not in current bounded topology",
      );
    const env = await run<HostEnvironment>({
      action: "environment",
      paths: folders,
    });
    const all = memorySources(projects, agents, env);
    // Links are followed only inside these projects (engine.ts).
    const roots = [
      ...new Set(Object.values(env.contexts ?? {}).map((at) => at.root)),
    ];
    truncated ||= all.length > MEMORY_LIMITS.sources;
    // The limit is a list's; a file it named is found again in any order.
    const listing = action === "list" || action === "search";
    const selected = (
      listing ? all.slice(0, MEMORY_LIMITS.sources) : all
    ).filter(
      (source) =>
        (params.workspace_id === undefined ||
          source.agent_ids.some((id) => inRoom.has(id))) &&
        (params.project_id === undefined ||
          source.project_ids.includes(String(params.project_id))) &&
        (params.agent_id === undefined ||
          source.agent_ids.includes(String(params.agent_id))) &&
        (params.harness === undefined ||
          source.harnesses.includes(params.harness as never)),
    );
    if (
      params.harness !== undefined &&
      !MEMORY_ADAPTERS.some((adapter) => adapter.harness === params.harness)
    )
      throw new MemoryError(
        "invalid",
        `Unsupported memory harness; use ${MEMORY_HARNESSES.join(", ")}`,
      );
    if (listing) {
      const listed = await run<{
        states: Pick<MemorySource, "id" | "state" | "reason">[];
        entries: MemoryEntry[];
        truncated: boolean;
      }>({ action: "list", sources: selected, roots });
      const now = this.deps.now?.() ?? Date.now();
      const entries = listed.entries.map((entry) => ({
        ...entry,
        age_ms:
          entry.metadata_known === false
            ? 0
            : Math.max(0, now - entry.modified_at),
        stale:
          entry.metadata_known !== false &&
          now - entry.modified_at >= MEMORY_LIMITS.stale_ms,
      }));
      memoryLoadEvidence(entries, selected);
      const sources = selected.map((source) => ({
        ...source,
        ...listed.states.find((state) => state.id === source.id),
      }));
      let residents: readonly MemoryResident[] = [];
      try {
        residents = this.deps.residents?.() ?? [];
      } catch {
        // Apartments unavailable: no past readers, the catalog still lists.
      }
      const supported = (harness: string) =>
        MEMORY_ADAPTERS.some((adapter) => adapter.harness === harness);
      const catalog: MemoryCatalog = {
        ...(env.read_only_reason
          ? { read_only_reason: env.read_only_reason }
          : {}),
        ...where,
        observed_at: now,
        projects,
        room_projects,
        agents,
        sources,
        entries,
        ...memoryReadings(
          { ...where, agents, projects, sources, entries },
          residents,
          supported,
          [...projectIds].map(([path, project_id]) => ({ path, project_id })),
        ),
        unsupported: agents
          .filter(
            (agent) =>
              !MEMORY_ADAPTERS.some(
                (adapter) => adapter.harness === agent.harness,
              ),
          )
          .map((agent) => ({
            agent_id: agent.id,
            harness: agent.harness,
            reason: "No memory adapter for this observed harness",
          })),
        warnings: [
          "Candidates describe the next load, not a running session's context. Restart or reload in the harness after editing.",
          "Per-process environment, trust, imports, additional directories, project settings and custom fallback names are not resolved. Rules may be conditional; Codex overrides take precedence; memory use may be disabled.",
          "Sharing covers current bounded topology on this connection only. Modification age is not semantic staleness; host clocks may differ.",
        ],
        truncated: truncated || listed.truncated,
        limits: MEMORY_LIMITS,
      };
      if (action === "list") return catalog;
      const query = required(
        params.query,
        "query",
        MEMORY_LIMITS.query_chars,
      ).trim();
      if (!query)
        throw new MemoryError("invalid", "Search query cannot be blank");
      return {
        ...where,
        ...(await run<Omit<MemorySearch, keyof MemoryTarget>>({
          action: "search",
          roots,
          query,
          sources: catalog.sources,
          entries: catalog.entries,
          truncated: catalog.truncated,
        })),
      };
    }
    const sourceId = required(params.source_id, "source_id");
    const source = selected.find((source) => source.id === sourceId);
    if (!source)
      throw new MemoryError(
        "not_found",
        "Source is no longer discoverable; list memory again",
      );
    const relative = entryPath(
      params.path,
      action === "read" &&
        source.kind === "rules" &&
        source.harnesses.some((h) => h === "cursor" || h === "omp"),
    );
    if (source.shape === "file" && relative !== path.basename(source.path))
      throw new MemoryError(
        "refused",
        "Entry is outside this instruction source",
      );
    if (action === "read") {
      const read = await run<
        Omit<MemoryRead, keyof MemoryTarget | "source_id" | "path">
      >({ action, source, roots, path: relative });
      return { ...where, source_id: source.id, path: relative, ...read };
    }
    current();
    const result = await host.execute<Record<string, unknown>>({
      action,
      source,
      roots,
      path: relative,
      content: params.content,
      revision: params.revision,
      user_action: true,
      confirmed: params.confirmed,
    });
    try {
      current();
    } catch {
      throw new MemoryError(
        "uncertain",
        "Connection changed after write dispatch; read before retrying",
      );
    }
    return { ...where, source_id: source.id, path: relative, ...result };
  }
}
