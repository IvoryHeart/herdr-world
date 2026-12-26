import {
  folderPaths,
  hostPaths,
  folderVariables,
} from "../agent/harness-folders";
import { harnessEntry } from "../../../shared/harnessRegistry";
import { nativeReadOnlyRequest } from "./windows";
/**
 * The Library's file rules, run in World over a host's file port
 * (`files.ts`): nothing runs on the host but plain standard commands, or
 * herdr-core's own file calls (towns-per-host design D3a, tasks 1.5-1.7).
 *
 * - A link is followed only while it stays inside its project (the
 *   deepest project root holding the source, else the harness folder that
 *   holds it): `CLAUDE.md` linked to `AGENTS.md` reads and saves the
 *   latter; a link that leads out is refused.
 * - Each read checks type, link count and identity of every folder on the
 *   way before and after it; a file changed meanwhile is a conflict.
 * - A save rechecks the revision just before it publishes a private copy
 *   by one rename (`ln` for a new file, which never replaces one).
 */
import { createHash } from "node:crypto";
import { posix as path } from "node:path";
import {
  MEMORY_LIMITS,
  MemoryError,
  type MemoryEntry,
  type MemorySource,
} from "../../../shared/memory";
import type { HostFileInfo } from "../host-access/stat";
import {
  MEMORY_ADAPTERS,
  type FolderHost,
  type HostEnvironment,
} from "./adapters";
import { MemoryFilesError, type MemoryFiles } from "./files";

type Limits = typeof MEMORY_LIMITS;
type Source = Pick<
  MemorySource,
  "id" | "harnesses" | "kind" | "path" | "shape" | "load"
>;
type Entry = Omit<MemoryEntry, "age_ms" | "stale">;

const SMALL_BYTES = 64 * 1024;
/** Rule metadata is read from the head of a rule only. */
const FRONT_BYTES = 16 * 1024;
/** Reads in flight at once against one host. */
const PARALLEL = 4;

const refused = (message: string) => new MemoryError("refused", message);
const changed = () =>
  new MemoryError("conflict", "Memory changed while reading; refresh it");
const sha256 = (value: string | Buffer) =>
  createHash("sha256").update(value).digest("hex");

const inside = (root: string, value: string) =>
  value === root || value.startsWith(root === "/" ? "/" : `${root}/`);
/** Every path strictly below `root` down to `value`, in order. */
function below(root: string, value: string): string[] {
  if (!inside(root, value) || value === root) return [];
  const rest = value.slice(root === "/" ? 1 : root.length + 1);
  const out: string[] = [];
  let at = root;
  for (const part of rest.split("/")) {
    at = at === "/" ? `/${part}` : `${at}/${part}`;
    out.push(at);
  }
  return out;
}

async function pool<T, R>(
  items: readonly T[],
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const at = next++;
      results[at] = await work(items[at]!);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, run));
  return results;
}

function relative(value: unknown, rule = false): string {
  if (
    typeof value !== "string" ||
    value.length > 1024 ||
    value.startsWith("/") ||
    value.includes("\\") ||
    [...value].some((c) => c.charCodeAt(0) < 32) ||
    value.split("/").some((p) => p === "" || p === "." || p === "..") ||
    !(
      value.toLowerCase().endsWith(".md") ||
      (rule && value.toLowerCase().endsWith(".mdc"))
    )
  )
    throw new MemoryError(
      "invalid",
      "Entry must be a relative Markdown filename without traversal",
    );
  return value;
}

function target(source: Source, entry: string, limits: Limits): string {
  relative(
    entry,
    source.kind === "rules" &&
      source.harnesses.some((h) => h === "cursor" || h === "omp"),
  );
  if (source.shape === "file") {
    if (entry !== path.basename(source.path))
      throw refused("Entry is outside this instruction source");
    return source.path;
  }
  if (entry.split("/").length > limits.depth + 1)
    throw refused("Entry exceeds the directory depth limit");
  return `${source.path}/${entry}`;
}

/** The project a source's links must stay in: its deepest root, else its folder. */
function boundary(source: Source, roots: readonly string[]) {
  let best: string | null = null;
  for (const root of roots)
    if (
      inside(root, source.path) &&
      root !== source.path &&
      (!best || root.length > best.length)
    )
      best = root;
  return best ?? path.dirname(source.path);
}

/**
 * What must not change while a file is read or saved: a folder's identity
 * and mode (its times change with every sibling written), a file's all.
 */
const identity = (info: HostFileInfo) => {
  if (info.kind !== "directory") return `${info.signature}:${info.links}`;
  const [device, inode] = info.signature.split(":");
  return `${device}:${inode}:${info.mode}`;
};

type Located = {
  /** The path to open: the asked one, or where its links lead. */
  real: string;
  /** Each path whose identity must not change while it is read. */
  seen: Map<string, string>;
  info: HostFileInfo;
  /** The asked path itself, when it is a link. */
  link: boolean;
};

/**
 * Where `asked` leads inside `bound`; null when it does not exist. A link
 * that leads out, or nowhere, is refused.
 */
async function locate(
  files: MemoryFiles,
  asked: string,
  bound: string,
  known?: Map<string, HostFileInfo>,
): Promise<Located | null> {
  const chain = below(bound, asked);
  if (!chain.length) throw refused("Entry is outside this instruction source");
  const infos = known ?? (await files.stat(chain));
  let linked = false;
  for (const [at, step] of chain.entries()) {
    const info = infos.get(step);
    if (!info) return null;
    if (info.kind === "link") {
      linked = true;
      break;
    }
    if (at < chain.length - 1 && info.kind !== "directory") return null;
  }
  const own = infos.get(asked);
  if (!own) return null;
  const seen = new Map<string, string>();
  for (const step of chain) {
    const info = infos.get(step);
    if (info) seen.set(step, identity(info));
  }
  if (!linked) return { real: asked, seen, info: own, link: false };
  const [real, root] = await Promise.all([
    files.realpath(asked),
    files.realpath(bound),
  ]);
  if (!real || !root) throw refused("Memory link leads nowhere");
  if (!inside(root, real) || real === root)
    throw refused("Memory link leads outside its project");
  const resolved = below(root, real);
  const more = await files.stat(resolved);
  for (const [at, step] of resolved.entries()) {
    const info = more.get(step);
    if (
      !info ||
      info.kind === "link" ||
      (at < resolved.length - 1 && info.kind !== "directory")
    )
      throw changed();
    seen.set(step, identity(info));
  }
  return { real, seen, info: more.get(real)!, link: own.kind === "link" };
}

async function unchanged(files: MemoryFiles, seen: Map<string, string>) {
  const now = await files.stat([...seen.keys()]);
  for (const [step, known] of seen) {
    const info = now.get(step);
    if (!info || identity(info) !== known) return false;
  }
  return true;
}

const utf8 = new TextDecoder("utf-8", { fatal: true });

/** Type and link-count checks before and after; World checks the bytes. */
async function readVerified(
  files: MemoryFiles,
  located: Located,
  limit: number,
) {
  const { info } = located;
  if (info.kind !== "file" || info.links !== 1)
    throw refused("Only regular files with one link are supported");
  if (info.size > limit)
    throw new MemoryError("too_large", "Memory entry exceeds the byte limit");
  const got = await files.read(located.real, limit);
  if (got === null)
    throw new MemoryError("not_found", "Memory path no longer exists");
  if (got === "not_text") throw refused("Memory entries must be UTF-8 text");
  if (
    got.info &&
    (got.info.signature !== info.signature ||
      got.info.kind !== "file" ||
      got.info.links !== 1)
  )
    throw changed();
  if (!(await unchanged(files, located.seen))) throw changed();
  if (got.data.length > limit)
    throw new MemoryError("too_large", "Memory entry exceeds the byte limit");
  if (got.data.length !== info.size) throw changed();
  if (got.data.includes(0)) throw refused("Binary memory entries are refused");
  let text: string;
  try {
    text = utf8.decode(got.data);
  } catch {
    throw refused("Memory entries must be UTF-8 text");
  }
  return {
    text,
    info,
    revision: sha256(
      Buffer.concat([Buffer.from(`${info.signature}:`), got.data]),
    ),
  };
}

/** A small file's text, links followed; "" when it is not one. */
async function readSmall(files: MemoryFiles, file: string) {
  try {
    const real = await files.realpath(file);
    if (!real) return "";
    const got = await files.read(real, SMALL_BYTES);
    if (!got || got === "not_text" || got.data.length > SMALL_BYTES) return "";
    return got.data.toString("utf8");
  } catch {
    return "";
  }
}

async function environment(
  files: MemoryFiles,
  paths: readonly string[],
): Promise<HostEnvironment> {
  const folders = MEMORY_ADAPTERS.flatMap((adapter) =>
    adapter.folders ? [adapter.folders] : [],
  );
  const names = [
    ...new Set([
      "HOME",
      ...folderVariables(MEMORY_ADAPTERS.map((a) => a.harness)),
      ...folders.flatMap((one) => one.variables),
    ]),
  ];
  // The core host bounds simultaneous machine.exec calls. A variable takes
  // one such call. Leave capacity for other readers on the same connection.
  const variables: Record<string, string | undefined> = {};
  for (let i = 0; i < names.length; i += 4)
    Object.assign(variables, await files.variables(names.slice(i, i + 4)));
  const declared = variables.HOME;
  if (!declared?.startsWith("/"))
    throw new MemoryError("unavailable", "This host has no home folder");
  const home = (await files.realpath(declared)) ?? path.normalize(declared);
  const host: FolderHost = {
    home,
    root: home,
    variable: (name) => variables[name],
    readSmall: (file) => readSmall(files, file),
  };
  const found: Partial<HostEnvironment> = {
    home,
    claude_memory: null,
    claude_project_name: null,
  };
  const byHarness: NonNullable<HostEnvironment["folders"]> = {};
  const ctx = { home, env: variables };
  for (const adapter of MEMORY_ADAPTERS) {
    const id = adapter.harness;
    if (!harnessEntry(id).folders) continue;
    const roots = files.folderShell
      ? await hostPaths(files.folderShell, id, ctx)
      : folderPaths(id, ctx);
    const choices: Partial<HostEnvironment>[] = [];
    for (const root of roots) {
      const additional = await adapter.folders?.discover({ ...host, root });
      choices.push({ root, [id]: root, ...additional });
    }
    byHarness[id] = choices;
    const first = choices[0]!;
    if (id in first) Object.assign(found, { [id]: roots[0] });
  }
  found.folders = byHarness;
  found.config_home = variables.XDG_CONFIG_HOME?.startsWith("/")
    ? variables.XDG_CONFIG_HOME
    : undefined;

  return {
    ...found,
    contexts: await contexts(files, paths),
  } as HostEnvironment;
}

/** Each path's real place, its Git root and the main checkout's root. */
async function contexts(files: MemoryFiles, paths: readonly string[]) {
  const unique = [...new Set(paths)];
  const reals = await pool(
    unique,
    async (one) => (await files.realpath(one)) ?? path.normalize(one),
  );
  const climbs = reals.map((real) => {
    const levels: string[] = [];
    for (let at = real; levels.length < 64; at = path.dirname(at)) {
      levels.push(at);
      if (at === path.dirname(at)) break;
    }
    return levels;
  });
  const markers = await files.stat([
    ...new Set(climbs.flat().map((level) => path.join(level, ".git"))),
  ]);
  const result: HostEnvironment["contexts"] = {};
  await pool(
    unique.map((one, at) => [one, at] as const),
    async ([one, at]) => {
      const real = reals[at]!;
      let root = real;
      let memoryRoot = real;
      for (const level of climbs[at]!) {
        const marker = markers.get(path.join(level, ".git"));
        if (!marker) continue;
        root = memoryRoot = level;
        if (marker.kind === "file") {
          const raw = (await readSmall(files, path.join(level, ".git"))).trim();
          if (raw.startsWith("gitdir: ")) {
            const named = path.resolve(level, raw.slice(8));
            const gitdir = (await files.realpath(named)) ?? named;
            const pointer = (
              await readSmall(files, path.join(gitdir, "commondir"))
            ).trim();
            const common = pointer
              ? ((await files.realpath(path.resolve(gitdir, pointer))) ??
                path.resolve(gitdir, pointer))
              : gitdir;
            if (path.basename(common) === ".git")
              memoryRoot = path.dirname(common);
          }
        }
        break;
      }
      result[one] = { path: real, root, memory_root: memoryRoot };
    },
  );
  return result;
}

function ruleName(source: Source, name: string) {
  const lower = name.toLowerCase();
  const { harnesses } = source;
  if (source.kind === "rules" && lower.endsWith(".mdc"))
    return harnesses.some((h) => h === "cursor" || h === "omp");
  if (
    source.kind === "rules" &&
    harnesses.length === 1 &&
    harnesses[0] === "copilot"
  )
    return lower.endsWith(".instructions.md");
  // Cursor's rules system ignores plain .md files; other adapters accept them.
  return (
    lower.endsWith(".md") &&
    !(harnesses.length === 1 && harnesses[0] === "cursor")
  );
}

const FRONT = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const ALWAYS = /^alwaysApply:\s*['"]?true['"]?\s*(?:#.*)?$/m;
const PATHS = /^paths\s*:/m;
const ALWAYS_ON = /^trigger:\s*['"]?always_on['"]?\s*(?:#.*)?$/m;

/** Bounded rule metadata only; YAML tags, imports and globs are never read. */
async function ruleLoads(files: MemoryFiles, source: Source, real: string) {
  const harnesses = source.harnesses.filter(
    (h) =>
      h === "cursor" || h === "omp" || h === "qwen" || h === "antigravity-cli",
  );
  if (source.kind !== "rules" || !harnesses.length) return {};
  let text: string;
  try {
    const got = await files.read(real, FRONT_BYTES);
    if (!got || got === "not_text" || got.data.includes(0)) return {};
    const head = got.data.subarray(0, FRONT_BYTES);
    text =
      got.data.length > FRONT_BYTES ? head.toString("utf8") : utf8.decode(head);
  } catch {
    return {};
  }
  const front = FRONT.exec(text)?.[1] ?? "";
  const always = ALWAYS.test(front);
  const modes: Entry["harness_loads"] = {};
  for (const harness of harnesses) {
    const startup =
      harness === "qwen"
        ? !PATHS.test(front)
        : harness === "antigravity-cli"
          ? ALWAYS_ON.test(front)
          : always;
    modes[harness] = { mode: startup ? "startup-candidate" : "on-demand" };
  }
  return modes;
}

function entryOf(
  source: Source,
  entry: string,
  info: HostFileInfo,
  limits: Limits,
): Entry {
  const normal = info.kind === "file" && info.links === 1;
  const sized = info.size <= limits.file_bytes;
  const full =
    source.shape === "file" ? source.path : `${source.path}/${entry}`;
  return {
    id: sha256(full).slice(0, 24),
    source_id: source.id,
    path: entry,
    size: info.size,
    harness_loads: {},
    modified_at: Math.floor(info.modifiedMs),
    state: normal && sized ? "available" : "refused",
    ...(normal && sized
      ? {}
      : { reason: normal ? "too_large" : "unsupported_file" }),
    load:
      source.shape === "directory" &&
      source.kind === "memory" &&
      entry !== "MEMORY.md"
        ? "on-demand"
        : source.load,
  };
}

const unreadable = (error: unknown) =>
  (error instanceof MemoryError &&
    (error.code === "refused" ||
      error.code === "conflict" ||
      error.code === "not_found")) ||
  (error instanceof MemoryFilesError && error.code === "refused");

async function listing(
  files: MemoryFiles,
  sources: readonly Source[],
  roots: readonly string[],
  limits: Limits,
) {
  const entries: Entry[] = [];
  const loads: { entry: Entry; source: Source; real: string }[] = [];
  const states: { id: string; state: string; reason?: string }[] = [];
  let truncated = false;
  let visited = 0;
  const plans = sources.map((source) => ({
    source,
    bound: boundary(source, roots),
  }));
  const known = await files.stat([
    ...new Set(plans.flatMap(({ source, bound }) => below(bound, source.path))),
  ]);
  const realRoots = new Map<string, Promise<string | null>>();
  const realRoot = (bound: string) => {
    let real = realRoots.get(bound);
    if (!real) realRoots.set(bound, (real = files.realpath(bound)));
    return real;
  };
  const add = (
    source: Source,
    entry: string,
    info: HostFileInfo,
    real: string,
  ) => {
    const made = entryOf(source, entry, info, limits);
    entries.push(made);
    if (made.state === "available") loads.push({ entry: made, source, real });
  };
  for (const { source, bound } of plans) {
    const state: (typeof states)[number] = {
      id: source.id,
      state: "available",
    };
    states.push(state);
    try {
      let located: Located | null;
      try {
        located = await locate(files, source.path, bound, known);
      } catch (error) {
        const own = known.get(source.path);
        // A link file that leads out is listed, refused, as it always was.
        if (
          source.shape === "file" &&
          own?.kind === "link" &&
          unreadable(error)
        ) {
          if (entries.length >= limits.entries) truncated = true;
          else add(source, path.basename(source.path), own, source.path);
          continue;
        }
        throw error;
      }
      if (!located) {
        state.state = "missing";
        continue;
      }
      if (source.shape === "file") {
        if (entries.length >= limits.entries) truncated = true;
        else
          add(source, path.basename(source.path), located.info, located.real);
        continue;
      }
      if (located.info.kind !== "directory")
        throw refused("Source is not a folder");
      // Antigravity's default rules scan is flat; extras are not expanded.
      const flat =
        source.harnesses.length === 1 &&
        source.harnesses[0] === "antigravity-cli";
      const depth = flat ? 1 : limits.depth + 1;
      const budget = limits.entries * 4 - visited;
      if (budget <= 0) {
        truncated = true;
        continue;
      }
      const listed = await files.list([located.real], depth, budget);
      visited += listed.entries.size;
      truncated ||= listed.truncated;
      for (const item of [...listed.entries.keys()].sort()) {
        const info = listed.entries.get(item)!;
        const entry = item.slice(located.real.length + 1);
        if (info.kind === "directory") {
          if (!flat && entry.split("/").length >= depth) truncated = true;
          continue;
        }
        if (!ruleName(source, entry)) continue;
        if (entries.length >= limits.entries) {
          truncated = true;
          break;
        }
        let shown = info;
        let real = item;
        if (info.kind === "link") {
          const [to, root] = await Promise.all([
            files.realpath(item),
            realRoot(bound),
          ]);
          if (to && root && inside(root, to) && to !== root) {
            const at = (await files.stat([to])).get(to);
            if (at?.kind === "file") {
              shown = at;
              real = to;
            }
          }
        }
        add(source, entry, shown, real);
      }
    } catch (error) {
      if (!unreadable(error)) throw error;
      state.state = "refused";
      state.reason = "Source is unreadable or contains a refused path";
    }
  }
  await pool(loads, async ({ entry, source, real }) => {
    entry.harness_loads = await ruleLoads(files, source, real);
  });
  return { states, entries, truncated };
}

type SearchRequest = {
  query: string;
  sources: Source[];
  entries: Entry[];
  truncated?: boolean;
};

async function search(
  files: MemoryFiles,
  request: SearchRequest,
  roots: readonly string[],
  limits: Limits,
) {
  const sources = new Map(request.sources.map((source) => [source.id, source]));
  const result = {
    query: request.query,
    matches: [] as { entry: Entry; line: number; excerpt: string }[],
    scanned_bytes: 0,
    skipped: 0,
    truncated: request.truncated ?? false,
  };
  const query = request.query.toLowerCase();
  const seen = new Set<string>();
  const items = request.entries.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  // Read ahead only what the byte budget can scan.
  let planned = 0;
  const ahead = items.filter((item) => {
    if (item.state !== "available" || planned + item.size > limits.search_bytes)
      return false;
    planned += item.size;
    return true;
  });
  const texts = new Map<string, { text: string; size: number } | null>();
  await pool(ahead, async (item) => {
    const source = sources.get(item.source_id);
    try {
      if (!source) throw refused("Unknown source");
      const located = await locate(
        files,
        target(source, item.path, limits),
        boundary(source, roots),
      );
      if (!located) throw refused("Missing");
      const read = await readVerified(files, located, limits.file_bytes);
      texts.set(item.id, { text: read.text, size: read.info.size });
    } catch (error) {
      if (
        !unreadable(error) &&
        !(error instanceof MemoryError && error.code === "too_large")
      )
        throw error;
      texts.set(item.id, null);
    }
  });
  for (const item of items) {
    if (item.state !== "available") {
      result.skipped++;
      continue;
    }
    if (result.scanned_bytes + item.size > limits.search_bytes) {
      result.truncated = true;
      break;
    }
    const read = texts.get(item.id);
    if (!read) {
      result.skipped++;
      continue;
    }
    if (result.scanned_bytes + read.size > limits.search_bytes) {
      result.truncated = true;
      break;
    }
    result.scanned_bytes += read.size;
    for (const [index, line] of read.text.split("\n").entries()) {
      const match = line.toLowerCase().indexOf(query);
      if (match < 0) continue;
      const start = Math.max(0, match - 60);
      result.matches.push({
        entry: item,
        line: index + 1,
        excerpt: line.slice(start, start + 240),
      });
      if (result.matches.length >= limits.search_results) {
        result.truncated = true;
        return result;
      }
    }
  }
  return result;
}

const uncertain = () =>
  new MemoryError(
    "uncertain",
    "Memory write outcome is unknown; read the entry before any retry",
  );

async function mutate(
  files: MemoryFiles,
  request: Record<string, unknown>,
  roots: readonly string[],
  limits: Limits,
) {
  const action = request.action as "create" | "update" | "delete";
  if (request.user_action !== true)
    throw refused("An explicit user action is required");
  if (action === "delete" && request.confirmed !== true)
    throw refused("Deletion requires confirmation");
  files.checkWrite?.(action);
  const source = request.source as Source;
  relative(request.path); // MDC rules remain browse-only.
  const asked = target(source, request.path as string, limits);
  const bound = boundary(source, roots);
  let data = Buffer.alloc(0);
  if (action !== "delete") {
    const content = request.content;
    if (typeof content !== "string" || content.includes("\0"))
      throw new MemoryError(
        "invalid",
        "Memory content must be UTF-8 text without NUL",
      );
    data = Buffer.from(content, "utf8");
    if (data.length > limits.file_bytes)
      throw new MemoryError("too_large", "Memory entry exceeds the byte limit");
  }
  let dispatched = false;
  const settle = async (at: string) => {
    const located = await locate(files, at, bound);
    if (!located) throw uncertain();
    return (await readVerified(files, located, limits.file_bytes)).revision;
  };
  try {
    if (action === "create") {
      const folder = path.dirname(asked);
      const dirs = below("/", folder);
      const infos = await files.stat([...dirs, asked]);
      let deepest = -1;
      while (deepest + 1 < dirs.length && infos.has(dirs[deepest + 1]!))
        deepest++;
      const last = deepest < 0 ? "/" : dirs[deepest]!;
      const linked = dirs
        .slice(0, deepest + 1)
        .some(
          (dir) =>
            inside(bound, dir) &&
            dir !== bound &&
            infos.get(dir)!.kind === "link",
        );
      let real = last;
      if (linked) {
        const [to, root] = await Promise.all([
          files.realpath(last),
          files.realpath(bound),
        ]);
        if (!to || !root || !inside(root, to))
          throw refused("Memory link leads outside its project");
        real = to;
      }
      if (infos.has(asked))
        throw new MemoryError("conflict", "Memory already exists; refresh it");
      const lastInfo =
        last === "/"
          ? null
          : linked
            ? (await files.stat([real])).get(real)
            : infos.get(last);
      if (lastInfo && lastInfo.kind !== "directory")
        throw refused("Memory filesystem operation refused or unavailable");
      const rest = dirs
        .slice(deepest + 1)
        .map((dir) =>
          path.join(real, dir.slice(last === "/" ? 1 : last.length + 1)),
        );
      const into = rest.at(-1) ?? real;
      dispatched = true;
      await files.mkdir(rest);
      const staged = await files.stage(into, data, 0o600);
      try {
        await files.publishNew(staged, path.join(into, path.basename(asked)));
      } catch (error) {
        if (error instanceof MemoryFilesError && error.code === "exists")
          throw new MemoryError(
            "conflict",
            "Memory already exists; refresh it",
          );
        throw error;
      }
      return { status: "created", revision: await settle(asked) };
    }
    const located = await locate(files, asked, bound);
    if (!located)
      throw new MemoryError("not_found", "Memory path no longer exists");
    const read = await readVerified(files, located, limits.file_bytes);
    if (request.revision !== read.revision)
      throw new MemoryError(
        "conflict",
        "Memory changed; read it again before editing",
      );
    if (action === "delete") {
      if (!(await unchanged(files, located.seen)))
        throw new MemoryError("conflict", "Memory changed before deletion");
      dispatched = true;
      // A link is removed itself, never the file it leads to.
      await files.remove(located.link ? asked : located.real);
      return { status: "deleted", revision: null };
    }
    const staged = await files.stage(
      path.dirname(located.real),
      data,
      read.info.mode & 0o777,
    );
    try {
      const latest = await locate(files, asked, bound);
      if (
        !latest ||
        latest.real !== located.real ||
        (await readVerified(files, latest, limits.file_bytes)).revision !==
          read.revision ||
        !(await unchanged(files, located.seen))
      )
        throw new MemoryError("conflict", "Memory changed before replacement");
    } catch (error) {
      await staged.discard();
      throw error;
    }
    dispatched = true;
    await files.publishOver(staged, located.real);
    return { status: "updated", revision: await settle(asked) };
  } catch (error) {
    if (
      dispatched &&
      !(error instanceof MemoryError && error.code !== "unavailable") &&
      !(error instanceof MemoryFilesError && error.code !== "unavailable")
    )
      throw uncertain();
    throw error;
  }
}

/** One Library request against one host's files. */
export async function runMemoryRequest(
  files: MemoryFiles,
  request: Record<string, unknown>,
  limits: Limits = MEMORY_LIMITS,
): Promise<unknown> {
  if (files.nativeReadOnly)
    return nativeReadOnlyRequest(
      files.nativeReadOnly,
      request,
      limits,
      (source, entry) => target(source, entry, limits),
    );
  const roots = Array.isArray(request.roots)
    ? request.roots.filter((root): root is string => typeof root === "string")
    : [];
  switch (request.action) {
    case "environment":
      return environment(files, request.paths as string[]);
    case "list":
      return listing(files, request.sources as Source[], roots, limits);
    case "search":
      return search(files, request as unknown as SearchRequest, roots, limits);
    case "read": {
      const source = request.source as Source;
      const located = await locate(
        files,
        target(source, request.path as string, limits),
        boundary(source, roots),
      );
      if (!located)
        throw new MemoryError("not_found", "Memory path no longer exists");
      const read = await readVerified(files, located, limits.file_bytes);
      return {
        content: read.text,
        size: read.info.size,
        modified_at: Math.floor(read.info.modifiedMs),
        revision: read.revision,
      };
    }
    case "create":
    case "update":
    case "delete":
      return mutate(files, request, roots, limits);
    default:
      throw new MemoryError("invalid", "Unknown memory action");
  }
}
