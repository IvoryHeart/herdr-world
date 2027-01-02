import {
  type Clock,
  type Scheduler,
  systemClock,
  systemScheduler,
} from "../service/clock";
import { sshReadCommandArgv } from "../terminal/ssh-command";
import { trackSshProcess } from "../terminal/ssh-metrics";
import { holdSshSession } from "../terminal/ssh-sessions";

export type FileSearchResult = {
  path: string;
  line?: number;
  snippet?: string;
};

const RESULT_LIMIT = 100;
const SEARCH_TIMEOUT_MS = 15000;

export async function searchWorkspaceFiles({
  root,
  host,
  query,
  mode,
  showHidden,
  shQuote,
  bindProcess,
  clock = systemClock,
  scheduler = systemScheduler,
}: {
  bindProcess: (argv: string[]) => string[];
  root: string;
  host?: string;
  query: string;
  mode: "files" | "content";
  showHidden: boolean;
  shQuote: (value: string) => string;
  clock?: Clock;
  scheduler?: Scheduler;
}) {
  const commands =
    mode === "files"
      ? [["ls-files", "--cached", "--others", "--exclude-standard", "-z"]]
      : [
          [
            "grep",
            "--no-color",
            "--no-column",
            "-n",
            "-z",
            "-I",
            "-i",
            "-F",
            "-e",
            query,
            "--",
            ".",
          ],
          [
            "grep",
            "--no-color",
            "--no-column",
            "-n",
            "-z",
            "-I",
            "--untracked",
            "--exclude-standard",
            "-i",
            "-F",
            "-e",
            query,
            "--",
            ".",
          ],
        ];
  const results: FileSearchResult[] = [];
  const seen = new Set<string>();
  const needle = query.toLowerCase();
  let truncated = false;
  const deadline = clock.monotonic() + SEARCH_TIMEOUT_MS;
  const shell = (script: string) =>
    bindProcess(
      host
        ? sshReadCommandArgv(host, script, [], "file.search")
        : ["sh", "-c", script],
    );
  /** Runs one command into `results`; a failure is returned, not thrown. */
  const run = async (
    argv: string[],
  ): Promise<{ code: number; error: Error } | undefined> => {
    let failure: { code: number; error: Error } | undefined;
    // Waiting for a session slot spends the search's own deadline.
    const session = await holdSshSession(argv, {
      timeoutMs: deadline - clock.monotonic(),
    });
    let proc: ReturnType<typeof Bun.spawn<"ignore", "pipe", "pipe">>;
    try {
      session.signal?.throwIfAborted();
      // Its own process group, so a stop reaches what it starts too: the
      // plain-folder shell's `find` would otherwise keep running and hold the
      // output open past the time limit.
      proc = Bun.spawn(argv, {
        detached: true,
        signal: session.signal,
        killSignal: "SIGKILL",
        stdin: "ignore",
        stdout: "pipe",
        stderr: "pipe",
      });
    } catch (error) {
      session.release();
      throw error;
    }
    const stop = () => {
      try {
        process.kill(-proc.pid, "SIGKILL");
      } catch {
        // The whole group has already exited.
        proc.kill();
      }
    };
    session.signal?.addEventListener("abort", stop, { once: true });
    const stderrText = new Response(proc.stderr).text();
    trackSshProcess(argv, proc.exited, stderrText);
    const decoder = new TextDecoder();
    let pending = "";
    let path = "";
    let pathVisible = true;
    let line = "";
    let snippet = "";
    let field: "path" | "line" | "snippet" = "path";
    let timedOut = false;
    const timer = scheduler.schedule(
      () => {
        timedOut = true;
        stop();
      },
      Math.max(0, deadline - clock.monotonic()),
    );
    try {
      const reader = proc.stdout.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        pending += decoder.decode(value, { stream: true });
        while (pending) {
          const delimiter = field === "snippet" ? "\n" : "\0";
          const end = pending.indexOf(delimiter);
          if (end < 0) {
            if (field === "snippet") {
              snippet += pending.slice(0, Math.max(0, 240 - snippet.length));
              pending = "";
            } else if (pending.length > 4096) {
              throw new Error("search result path is too long");
            }
            break;
          }
          const value = pending.slice(0, end);
          pending = pending.slice(end + 1);
          if (field === "path") {
            path = value.replace(/^\.\//, "");
            pathVisible =
              showHidden ||
              !path.split("/").some((part) => part.startsWith("."));
            if (mode === "content") {
              field = "line";
              continue;
            }
            if (
              path.toLowerCase().includes(needle) &&
              pathVisible &&
              !seen.has(path)
            ) {
              seen.add(path);
              results.push({ path });
            }
          } else if (field === "line") {
            line = value;
            field = "snippet";
            continue;
          } else {
            snippet += value.slice(0, Math.max(0, 240 - snippet.length));
            const key = `${path}\0${line}`;
            if (pathVisible && !seen.has(key)) {
              seen.add(key);
              results.push({
                path,
                line: Number(line),
                snippet: snippet.trim(),
              });
            }
            snippet = "";
          }
          field = "path";
          if (results.length > RESULT_LIMIT) {
            truncated = true;
            stop();
            break;
          }
        }
        if (truncated) break;
      }
      const [code, stderr] = await Promise.all([proc.exited, stderrText]);
      session.signal?.throwIfAborted();
      if (timedOut) throw new Error("File search timed out");
      if (!truncated && code !== 0 && !(mode === "content" && code === 1)) {
        failure = {
          code,
          error: new Error(
            stderr.trim().slice(0, 1000) || "File search failed",
          ),
        };
      }
    } finally {
      timer.cancel();
      session.signal?.removeEventListener("abort", stop);
      // Anything the command left behind stops with the search.
      stop();
      session.release();
    }
    return failure;
  };
  for (const args of commands) {
    const failure = await run(
      bindProcess(
        host
          ? sshReadCommandArgv(
              host,
              `git -C ${shQuote(root)} ${args.map(shQuote).join(" ")}`,
              [],
              "file.search",
            )
          : ["git", "-C", root, ...args],
      ),
    );
    if (
      failure &&
      failure.code === 128 &&
      results.length === 0 &&
      args === commands[0]
    ) {
      // A folder is enough; git is extra. Outside a git repository the same
      // folder is searched plainly: the script exits 3 when the folder is in
      // git after all, so git's own failure stands.
      const plain = await run(
        shell(plainSearchScript(root, query, mode, showHidden, shQuote)),
      );
      if (plain?.code === 3) throw failure.error;
      if (plain) throw plain.error;
      break;
    }
    if (failure) throw failure.error;
    if (truncated) break;
  }
  return { results: results.slice(0, RESULT_LIMIT), truncated };
}

/**
 * File search in a folder outside git: `find` for names, and
 * `git grep --no-index` (which needs no repository and still honours
 * `.gitignore` files) for content. Hidden files and folders are left out
 * unless shown, as in a checkout. Exits 2 when the folder can't be entered
 * and 3 when it is in git after all.
 */
function plainSearchScript(
  root: string,
  query: string,
  mode: "files" | "content",
  showHidden: boolean,
  shQuote: (value: string) => string,
) {
  const search =
    mode === "files"
      ? // An unreadable subfolder is skipped, not a failure.
        `find . ${showHidden ? "" : "-name '.?*' -prune -o "}-type f -print0 2>/dev/null; exit 0`
      : `exec git grep --no-index --exclude-standard --no-color --no-column -n -z -I -i -F -e ${shQuote(query)} -- .${showHidden ? "" : ` ${shQuote(":(exclude).*")} ${shQuote(":(exclude)**/.*")}`}`;
  return `cd ${shQuote(root)} || exit 2; if git rev-parse --git-dir >/dev/null 2>&1; then exit 3; fi; ${search}`;
}
