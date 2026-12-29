import { isAbsolute } from "node:path";
import {
  SHIPYARD_LIMITS as L,
  shipyardRepository,
  type ShipyardProblem,
  type ShipyardProject,
} from "../../../shared/shipyard";
import { powershellCommand } from "../terminal/ssh-windows";
import { sshReadCommandArgv } from "../terminal/ssh-command";
import type { RunProcess } from "../sources/github";
import type { TopologyConnection } from "../sources/links";
import { shQuote } from "../utils/process-utils";
import { parseReviewRemote } from "../workspace/pull-request";
import type { Scheduler } from "../service/clock";
import {
  folderName,
  folderProject,
  type WorldProject,
} from "./project-identity";
import { record } from "../shipyard/parse";

/**
 * World's one project finder: which project a folder on a host belongs to.
 * Shipyard's projects (#1226), the Library's projects and usage's project
 * names all come from here, so every view names the same project the same
 * way. A room is where agents sit; a project is what its folder holds:
 *
 * - inside a Git checkout, that repository: its GitHub remote (`origin`
 *   first) names it, linked worktrees included, else its main folder does;
 * - otherwise the folder itself, holding the Git repositories directly in it
 *   (one level, never deeper, and never a home folder's or a disk's).
 *
 * Only folders open in rooms, or that agents work in, are read: no disk is
 * searched. Reads are read-only Git on the connection's own host, qualified
 * by connection ID and runtime generation, bounded in number, time and
 * concurrency, and cached in memory only.
 */

export type OpenProjects = {
  projects: ShipyardProject[];
  /** Folders still being read when the wait ended. */
  pending: number;
  /** Folders past the limits, not read. */
  omitted: number;
};

type Room = NonNullable<ShipyardProblem["room"]>;
type Folder = {
  connectionId: string;
  generation: number;
  path: string;
  rooms: number;
  /** The first room open on it. */
  room: Room;
  /** Other folders its rooms' terminals work in, for one that is gone. */
  terminals: string[];
};
type Problem = ShipyardProblem["kind"];
type Checkout = { root: string; name: string; repo: string | null };
/** What one folder holds. */
export type FolderReading = {
  /** The checkout the folder is in, or null. */
  checkout: Checkout | null;
  /** Without one, the Git repositories directly inside the folder. */
  inside: Checkout[];
  /** Repositories inside past the limit. */
  more: number;
  /** Why it holds no GitHub repository, or null when it does. */
  problem: Problem | null;
};
/**
 * Where a connection's folders are read: this machine or an SSH host, each
 * running a POSIX shell or, on Windows, PowerShell.
 */
export type ProjectHost =
  | { kind: "local"; windows?: boolean }
  | { kind: "ssh"; destination: string; windows?: boolean };

const LOOKUP_TIMEOUT_MS = 6_000;
const LOOKUP_CONCURRENCY = 4;
const READING_TTL_MS = 60_000;
/** A retry reads an unresolved folder again, at most this often. */
const RETRY_MS = 5_000;
const MAX_READINGS = 512;
const MAX_PATH = 1_024;
/** Repositories read inside one folder. */
const MAX_INSIDE = 128;
/** How long an answer outlives failed reads of its folder. */
const KEPT_MS = 5 * 60_000;
/** Terminal folders tried for a room whose own folder is gone. */
const MAX_TERMINAL_FOLDERS = 4;

const REASONS: Record<Problem, string> = {
  folder_missing: "Its folder is no longer there.",
  not_git: "World found no Git repository in its folder.",
  no_github: "It has no GitHub remote.",
  git_missing: "Git is not installed on its host.",
  unreadable: "World could not read its folder.",
};

export type WorldProjectsOptions = {
  run: RunProcess;
  hostOf(connectionId: string): ProjectHost | null;
  topology(): Promise<TopologyConnection[]>;
  now(): number;
  scheduler: Scheduler;
  waitMs?: number;
};

export class WorldProjects {
  #cache = new Map<
    string,
    { at: number; reading: FolderReading; goodAt: number }
  >();
  #reading = new Map<string, Promise<void>>();
  #running = 0;
  #queue: (() => void)[] = [];
  constructor(private readonly options: WorldProjectsOptions) {}

  /**
   * The projects open in rooms now, one per GitHub repository; a folder that
   * resolves to none is a project with its `problem`, never dropped. `retry`
   * reads the unresolved folders again now.
   */
  async open(retry = false): Promise<OpenProjects> {
    const connections = await this.options.topology().catch(() => []);
    const { folders, omitted } = openFolders(connections, L.repositories);
    const wait = this.#deadline(this.options.waitMs ?? L.waitMs);
    const read = (folder: Folder, path: string) =>
      this.#ask(folder.connectionId, folder.generation, path, retry);
    const known = (folder: Folder, path: string) =>
      this.#known(folder.connectionId, folder.generation, path);
    await wait.for(folders.map((folder) => read(folder, folder.path)));
    // A room whose own folder is gone is read where its terminals work.
    const gone = (folder: Folder) =>
      known(folder, folder.path)?.problem === "folder_missing";
    await wait.for(
      folders
        .filter(gone)
        .flatMap((folder) =>
          folder.terminals.map((path) => read(folder, path)),
        ),
    );
    wait.end();

    const projects = new Map<string, ShipyardProject>();
    let pending = 0;
    let more = 0;
    for (const folder of folders) {
      const own = known(folder, folder.path);
      const readings: { path: string; reading: FolderReading | undefined }[] =
        own && gone(folder) && folder.terminals.length
          ? folder.terminals.map((path) => ({
              path,
              reading: known(folder, path),
            }))
          : [{ path: folder.path, reading: own }];
      if (readings.some((entry) => !entry.reading)) {
        pending++;
        continue;
      }
      // Repositories of this folder, each once however many worktrees.
      const repos = new Map<string, { name: string; within: string | null }>();
      for (const { path, reading } of readings) {
        more += reading!.more;
        const within = reading!.checkout ? null : folderName(path);
        for (const checkout of reading!.checkout
          ? [reading!.checkout]
          : reading!.inside)
          if (checkout.repo && repos.get(checkout.repo)?.within !== null)
            repos.set(checkout.repo, { name: checkout.name, within });
      }
      for (const [repo, { name, within }] of repos) {
        const project = projects.get(`repo\0${repo}`);
        if (project) {
          project.rooms += folder.rooms;
          if (within === null) project.within = null;
        } else
          projects.set(`repo\0${repo}`, {
            repo,
            name,
            rooms: folder.rooms,
            within,
            problem: null,
          });
      }
      if (repos.size) continue;
      // A checkout its terminals work in, else what the room's folder says.
      const told = readings.find((entry) => entry.reading!.checkout) ?? {
        path: folder.path,
        reading: own,
      };
      const root = told.reading!.checkout?.root ?? told.path;
      const id = `folder\0${folder.connectionId}\0${root}`;
      const project = projects.get(id);
      if (project) project.rooms += folder.rooms;
      else {
        const kind = told.reading!.problem ?? "no_github";
        projects.set(id, {
          repo: null,
          name: told.reading!.checkout?.name ?? folderName(root),
          rooms: folder.rooms,
          within: null,
          problem: { kind, reason: REASONS[kind], room: folder.room },
        });
      }
    }
    return {
      projects: [...projects.values()].sort((a, b) =>
        (a.repo ?? `\uffff${a.name}`).localeCompare(
          b.repo ?? `\uffff${b.name}`,
        ),
      ),
      pending,
      omitted: omitted + more,
    };
  }

  /**
   * The project each folder on one connection belongs to. A folder not read
   * within the wait, or not readable, is its own project meanwhile; one read
   * before answers at once while it is read again.
   */
  async of(
    connectionId: string,
    generation: number,
    paths: readonly string[],
  ): Promise<Map<string, WorldProject>> {
    const distinct = [...new Set(paths)];
    const asked = distinct.filter(usable).slice(0, MAX_READINGS / 2);
    const wait = this.#deadline(this.options.waitMs ?? LOOKUP_TIMEOUT_MS);
    await wait.for(
      asked.map((path) => {
        const known = this.#known(connectionId, generation, path);
        const task = this.#ask(connectionId, generation, path);
        return known ? undefined : task;
      }),
    );
    wait.end();
    return new Map(
      distinct.map((path) => [
        path,
        projectOfReading(path, this.#known(connectionId, generation, path)),
      ]),
    );
  }

  #key(connectionId: string, generation: number, path: string) {
    return JSON.stringify([
      connectionId,
      generation,
      this.options.hostOf(connectionId),
      path,
    ]);
  }

  #known(connectionId: string, generation: number, path: string) {
    return this.#cache.get(this.#key(connectionId, generation, path))?.reading;
  }

  /** Reads a folder that is due; undefined when its reading is recent. */
  #ask(
    connectionId: string,
    generation: number,
    path: string,
    retry = false,
  ): Promise<void> | undefined {
    const key = this.#key(connectionId, generation, path);
    const known = this.#cache.get(key);
    const ttl = retry && known?.reading.problem ? RETRY_MS : READING_TTL_MS;
    if (known && this.options.now() - known.at < ttl) return undefined;
    let task = this.#reading.get(key);
    if (!task) {
      task = this.#lookup(connectionId, path).then((reading) => {
        const at = this.options.now();
        // One failed read does not undo a recent answer.
        const failed = reading.problem === "unreadable";
        const kept =
          failed &&
          known?.reading.problem !== "unreadable" &&
          known !== undefined &&
          at - known.goodAt < KEPT_MS;
        this.#cache.delete(key);
        this.#cache.set(key, {
          at,
          reading: kept ? known.reading : reading,
          goodAt: failed ? (known?.goodAt ?? at) : at,
        });
        while (this.#cache.size > MAX_READINGS)
          this.#cache.delete(this.#cache.keys().next().value!);
      });
      this.#reading.set(key, task);
      void task.finally(() => this.#reading.delete(key));
    }
    return task;
  }

  async #lookup(connectionId: string, path: string): Promise<FolderReading> {
    const host = this.options.hostOf(connectionId);
    if (!host) return unresolved("unreadable");
    await this.#slot();
    try {
      const script = host.windows ? windowsScript(path) : posixScript(path);
      const argv =
        host.kind === "ssh"
          ? sshReadCommandArgv(
              host.destination,
              host.windows
                ? powershellCommand(script)
                : // The login shell may be zsh, fish or another; this is sh.
                  `sh -c ${shQuote(script)}`,
            )
          : host.windows
            ? powershellCommand(script).split(" ")
            : ["sh", "-c", script];
      const result = await this.options.run(argv, LOOKUP_TIMEOUT_MS);
      return result.code === 0
        ? parseFolderReading(result.stdout)
        : unresolved("unreadable");
    } catch {
      return unresolved("unreadable");
    } finally {
      this.#running--;
      this.#queue.shift()?.();
    }
  }

  /** One shared time limit over several waits. */
  #deadline(ms: number) {
    let timer: ReturnType<Scheduler["schedule"]> | undefined;
    const over = new Promise<void>((resolve) => {
      timer = this.options.scheduler.schedule(resolve, ms);
    });
    return {
      async for(tasks: (Promise<void> | undefined)[]) {
        const running = tasks.filter((task) => task !== undefined);
        if (running.length) await Promise.race([Promise.all(running), over]);
      },
      end: () => timer?.cancel(),
    };
  }

  async #slot() {
    if (this.#running >= LOOKUP_CONCURRENCY)
      await new Promise<void>((resolve) => this.#queue.push(resolve));
    this.#running++;
  }
}

const unresolved = (problem: Problem): FolderReading => ({
  checkout: null,
  inside: [],
  more: 0,
  problem,
});

/** The project a folder belongs to; without a reading, the folder itself. */
function projectOfReading(path: string, reading?: FolderReading): WorldProject {
  const checkout = reading?.checkout;
  if (!checkout) return folderProject(path);
  return {
    id: checkout.repo ? `github:${checkout.repo}` : `folder:${checkout.root}`,
    name: checkout.name,
    path: checkout.root,
  };
}

/**
 * Reads one folder with read-only Git. The answer is lines: `missing`,
 * `no-git`, `unreadable`, or `checkout <top folder>` and `common <Git
 * folder>` with its `git remote -v` (a bare repository, or a folder whose
 * `.git` names one beside its worktrees, is its own top folder; a worktree of
 * the latter adds `main <that folder>`, once Git confirms it), or a `child <folder>` with its remotes
 * per repository directly inside, then `more <count>` past the limit.
 */
function posixScript(path: string) {
  return `export GIT_TERMINAL_PROMPT=0 LC_ALL=C
p=${shQuote(path)}
if [ ! -d "$p" ]; then echo missing
elif ! command -v git >/dev/null 2>&1; then echo no-git
elif t=$(git -C "$p" rev-parse --show-toplevel 2>/dev/null); then
  printf 'checkout %s\n' "$t"
  c=$(git -C "$p" rev-parse --git-common-dir 2>/dev/null)
  printf 'common %s\n' "$c"
  m=\${c%/*}
  case "$c" in
  */.git) ;;
  /*/*) [ "$(git -C "$m" rev-parse --git-common-dir 2>/dev/null)" != "$c" ] || printf 'main %s\n' "$m" ;;
  esac
  git -C "$p" remote -v
elif c=$(git -C "$p" rev-parse --git-common-dir 2>/dev/null); then
  printf 'checkout %s\ncommon %s\n' "$p" "$c"
  git -C "$p" remote -v
else
  case "$(git -C "$p" rev-parse --show-toplevel 2>&1)" in
  *"not a git repository"*)
    n=0
    if ! [ "$p" -ef "$HOME" ] && ! [ "$p" -ef / ]; then
      for d in "$p"/*/; do
        d=\${d%/}
        [ -e "$d/.git" ] || continue
        n=$((n + 1))
        [ "$n" -le ${MAX_INSIDE} ] || continue
        printf 'child %s\n' "$d"
        git -C "$d" remote -v 2>/dev/null
      done
    fi
    [ "$n" -le ${MAX_INSIDE} ] || echo "more $((n - ${MAX_INSIDE}))" ;;
  *) echo unreadable ;;
  esac
fi
exit 0`;
}

/**
 * The same read in PowerShell. The path travels base64-encoded, so no quote
 * character in it can end the string.
 */
function windowsScript(path: string) {
  const encoded = Buffer.from(path, "utf8").toString("base64");
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    "$env:GIT_TERMINAL_PROMPT = '0'",
    "$env:LC_ALL = 'C'",
    `$p = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))`,
    "if (-not (Test-Path -LiteralPath $p -PathType Container)) { 'missing'; exit 0 }",
    "if (-not (Get-Command git)) { 'no-git'; exit 0 }",
    "$top = git -C $p rev-parse --show-toplevel 2>$null",
    'if ($LASTEXITCODE -eq 0 -and $top) { "checkout $top"; $c = git -C $p rev-parse --git-common-dir 2>$null; "common $c"; $m = $c -replace "/[^/]+$", ""; if ($c -match "^([A-Za-z]:)?/" -and $c -notmatch "/\\.git$" -and (git -C $m rev-parse --git-common-dir 2>$null) -eq $c) { "main $m" }; git -C $p remote -v 2>$null; exit 0 }',
    "$common = git -C $p rev-parse --git-common-dir 2>$null",
    'if ($LASTEXITCODE -eq 0 -and $common) { "checkout $p"; "common $common"; git -C $p remote -v 2>$null; exit 0 }',
    // Windows PowerShell may drop a program's errors under SilentlyContinue.
    "$ErrorActionPreference = 'Continue'",
    "$why = git -C $p rev-parse --show-toplevel 2>&1 | Out-String",
    "$ErrorActionPreference = 'SilentlyContinue'",
    "if ($why -notmatch 'not a git repository') { 'unreadable'; exit 0 }",
    "$full = (Get-Item -LiteralPath $p).FullName.TrimEnd('\\')",
    "if ($full -eq $HOME.TrimEnd('\\') -or $full -match '^[A-Za-z]:$') { exit 0 }",
    "$kids = @(Get-ChildItem -LiteralPath $p -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName '.git') })",
    `$kids | Select-Object -First ${MAX_INSIDE} | ForEach-Object { "child $($_.FullName)"; git -C $_.FullName remote -v 2>$null }`,
    `if ($kids.Count -gt ${MAX_INSIDE}) { "more $($kids.Count - ${MAX_INSIDE})" }`,
    "exit 0",
  ].join("\n");
}

/**
 * Where a connection's folders are read: on this machine, or over SSH, in
 * PowerShell on Windows. An unknown connection's folders are not read; its
 * projects show without a GitHub remote.
 */
export function profileCheckoutHost(
  profile:
    | { type?: string; remote_platform?: string; ssh_destination?: string }
    | undefined,
  localWindows = process.platform === "win32",
): ProjectHost | null {
  if (profile?.type === "local")
    return localWindows ? { kind: "local", windows: true } : { kind: "local" };
  if (profile?.type === "ssh" && profile.ssh_destination)
    return profile.remote_platform === "windows"
      ? { kind: "ssh", destination: profile.ssh_destination, windows: true }
      : { kind: "ssh", destination: profile.ssh_destination };
  return null;
}

/** @internal
 * The distinct folders of the rooms and spaces open on current connections:
 * a room's checkout, else its own folder, else its first terminal's.
 */
export function openFolders(
  connections: readonly TopologyConnection[],
  limit: number,
): { folders: Folder[]; omitted: number } {
  const folders = new Map<string, Folder>();
  let omitted = 0;
  for (const connection of connections) {
    if (connection.stale || !connection.snapshot) continue;
    const generation = connection.snapshot_generation ?? connection.generation;
    const terminals = new Map<string, string[]>();
    for (const pane of connection.snapshot.panes) {
      const id = pane.workspace_id;
      if (typeof id !== "string" || !usable(pane.cwd)) continue;
      const known = terminals.get(id);
      if (!known) terminals.set(id, [pane.cwd]);
      else if (!known.includes(pane.cwd)) known.push(pane.cwd);
    }
    for (const workspace of connection.snapshot.workspaces) {
      const id = workspace.workspace_id;
      if (typeof id !== "string") continue;
      const checkout = record(workspace.worktree).checkout_path;
      const working = terminals.get(id) ?? [];
      const path = usable(checkout)
        ? checkout
        : usable(workspace.cwd)
          ? workspace.cwd
          : working[0];
      if (!path) continue;
      const key = `${connection.connection_id}\0${path}`;
      let folder = folders.get(key);
      if (folder) folder.rooms++;
      else if (folders.size >= limit) {
        omitted++;
        continue;
      } else {
        folder = {
          connectionId: connection.connection_id,
          generation,
          path,
          rooms: 1,
          room: {
            connection_id: connection.connection_id,
            generation: connection.generation,
            workspace_id: id,
            name: String(workspace.name ?? workspace.label ?? id).slice(0, 200),
          },
          terminals: [],
        };
        folders.set(key, folder);
      }
      for (const other of working)
        if (
          other !== path &&
          !folder.terminals.includes(other) &&
          folder.terminals.length < MAX_TERMINAL_FOLDERS
        )
          folder.terminals.push(other);
    }
  }
  return { folders: [...folders.values()], omitted };
}

/** @internal What the scripts above answered. */
export function parseFolderReading(output: string): FolderReading {
  const blocks: { word: string; path: string; lines: string[] }[] = [];
  let common = "";
  let holder = "";
  let more = 0;
  for (const line of output.split(/\r?\n/u)) {
    if (line === "missing") return unresolved("folder_missing");
    if (line === "no-git") return unresolved("git_missing");
    if (line === "unreadable") return unresolved("unreadable");
    // Remotes separate their name with a tab, so none reads as one of these.
    const match = line.match(/^(checkout|common|main|child|more) (.*)$/u);
    if (!match) blocks.at(-1)?.lines.push(line);
    else if (match[1] === "common") common = match[2]!.trim();
    else if (match[1] === "main") holder = match[2]!.trim();
    else if (match[1] === "more") more = Number(match[2]) || 0;
    else if (absolute(match[2]!.trim()))
      blocks.push({ word: match[1]!, path: match[2]!.trim(), lines: [] });
  }
  const own = blocks.find((block) => block.word === "checkout");
  if (own) {
    // A linked worktree belongs to its repository's main folder: the one
    // that holds `.git`, whether that is the repository or names a bare one.
    const main = absolute(holder)
      ? holder
      : absolute(common)
        ? common.match(/^(.+)[\\/]\.git[\\/]?$/u)?.[1]
        : undefined;
    const checkout = checkoutOf(main ?? own.path, own.lines);
    return {
      checkout,
      inside: [],
      more: 0,
      problem: checkout.repo ? null : "no_github",
    };
  }
  const inside = blocks.map((block) => checkoutOf(block.path, block.lines));
  return {
    checkout: null,
    inside,
    more,
    problem: inside.some((checkout) => checkout.repo)
      ? null
      : inside.length
        ? "no_github"
        : "not_git",
  };
}

/** A checkout and its github.com remote, `origin` first. */
function checkoutOf(root: string, lines: readonly string[]): Checkout {
  const remotes: { name: string; repo: string }[] = [];
  for (const line of lines) {
    const match = line.match(/^(\S+)\s+(.+)\s+\(fetch\)$/u);
    if (!match) continue;
    const remote = parseReviewRemote(match[1]!, match[2]!);
    if (remote?.host !== "github.com") continue;
    try {
      remotes.push({
        name: remote.name,
        repo: shipyardRepository(remote.repository),
      });
    } catch {
      // Not an owner/repository name Shipyard can read.
    }
  }
  const repo =
    (remotes.find((remote) => remote.name === "origin") ?? remotes[0])?.repo ??
    null;
  return {
    root,
    name: repo ? repo.slice(repo.indexOf("/") + 1) : folderName(root),
    repo,
  };
}

/** POSIX, Windows drive (`C:\` or `C:/`) or UNC (`\\server\share`) paths. */
function absolute(path: string) {
  return (
    isAbsolute(path) ||
    /^[A-Za-z]:[\\/]/u.test(path) ||
    /^[\\/]{2}[^\\/]/u.test(path)
  );
}

function usable(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_PATH &&
    absolute(value) &&
    !/[\0\r\n]/u.test(value)
  );
}
