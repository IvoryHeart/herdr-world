/** Process evidence for already-running headless agents; never directory recency. */
export type ProcessAgentSession = {
  kind: "path" | "id";
  value: string;
  /** Codex: the home its held thread lock lives in. */
  home?: string;
};

export const PROCESS_TRANSCRIPT_LIMIT = 262_144;
const FD_LIMIT = 512;
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const CODEX = new RegExp(
  `^rollout-\\d{4}-\\d{2}-\\d{2}T[\\d-]+-(${UUID})(?:_${UUID})?\\.jsonl$`,
  "i",
);
const CLAUDE = new RegExp(`^(${UUID})\\.jsonl$`, "i");
const CODEX_LOCK = new RegExp(`^(${UUID})\\.lock$`, "i");
/** Bytes of a Codex rollout's first line read for its thread source. */
const CODEX_HEADER = 4096;
/**
 * A Codex sub-agent thread's rollout header: codex-cli 0.170–0.172 writes
 * `"thread_source":"subagent"` and `"source":{"subagent":` within its first
 * kilobyte, before the instructions. The host reports `hs` for one, `hm` for
 * any other rollout.
 */
/** The session ID a Codex rollout path names (`codex resume <id>`), if any. */
export function codexRolloutId(path: string): string | null {
  return CODEX.exec(path.split("/").at(-1) ?? "")?.[1] ?? null;
}
const CLAUDE_DEBUG = new RegExp(`^(${UUID})\\.txt$`, "i");

/**
 * Linux exposes writable descriptors through procfs. macOS exposes the same
 * evidence through lsof's NUL-delimited field format (f/a/t/n). Fence both
 * reads with the process start time. No descendant search: a shell wrapper
 * is not evidence for any particular agent. Exit 44 means no evidence.
 */
export function processTranscriptCommand(pid: number): string {
  if (!Number.isSafeInteger(pid) || pid <= 1)
    throw new Error("Expected a process ID.");
  return `set -eu
set -f
pid=${pid}
start() {
  if [ -r /proc/self/stat ]; then
    stat="$(cat "/proc/$pid/stat" 2>/dev/null)" || return 0
    set -- \${stat##*) }
    [ "$#" -ge 20 ] && shift 19 && printf '%s' "$1"
  else
    LC_ALL=C TZ=UTC ps -o lstart= -p "$pid" 2>/dev/null | sed 's/^[[:space:]]*//;s/[[:space:]]*$//'
  fi
  return 0
}
before="$(start)"
[ -n "$before" ] || exit 44
printf '%s\\0' "$before"
config="\${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
if [ -d "$config" ]; then
  config="$(cd -P "$config" && printf '%s.' "$PWD")"
  config=\${config%.}
else
  config=''
fi
printf 'c%s\\0' "$config"
if [ -d /proc/self/fd ]; then
  [ -r "/proc/$pid/fd" ] || exit 44
  set +f
  count=0
  {
  for fd in /proc/"$pid"/fd/*; do
    count=$((count + 1))
    [ "$count" -le ${FD_LIMIT} ] || { printf '!overflow\\0'; break; }
    [ -f "$fd" ] || continue
    flags="$(sed -n 's/^flags:[[:space:]]*//p' "/proc/$pid/fdinfo/\${fd##*/}" 2>/dev/null)" || continue
    case "$flags" in ''|*[!0-7]*) continue ;; esac
    mode=$((0$flags & 3))
    [ "$mode" -eq 1 ] || [ "$mode" -eq 2 ] || continue
    # The marker preserves trailing newlines in a filename.
    path="$(readlink -n "$fd" 2>/dev/null && printf '.')" || continue
    path=\${path%.}
    printf 'f%s\\0au\\0tREG\\0n%s\\0' "\${fd##*/}" "$path"
    # A Codex rollout's header says whether a sub-agent writes it; only that
    # verdict leaves the host, never the header.
    case "\${path##*/}" in
      rollout-*.jsonl)
        if head -c ${CODEX_HEADER} "$path" 2>/dev/null | head -n 1 | grep -qF -e '"thread_source":"subagent"' -e '"source":{"subagent":'; then
          printf 'hs\\0'
        else
          printf 'hm\\0'
        fi ;;
    esac
  done
  } | head -c ${PROCESS_TRANSCRIPT_LIMIT + 1}
else
  command -v lsof >/dev/null 2>&1 || exit 44
  lsof -nP -a -p "$pid" -F0fatn 2>/dev/null | head -c ${PROCESS_TRANSCRIPT_LIMIT + 1}
fi
printf 's%s\\0' "$(start)"
`;
}

/**
 * A complete read of a Codex process that names no single current thread:
 * World keeps the agent's conversation unknown for this reason and never
 * falls back to an older claim (world-agent-identity 2.4).
 */
export type ProcessUnknown = { kind: "unknown"; reason: string };

/**
 * The agent-record field that carries a ProcessUnknown's reason to Chat, so
 * Chat keeps the conversation unknown instead of inferring one.
 */
export const PROCESS_UNKNOWN_FIELD = "agent_session_unknown";

/**
 * Several main threads are held. Codex keeps every thread it took, and a
 * `/resume` of a held thread changes no file, so nothing the process holds
 * says which one is current (evidence.md, task 2.4).
 * @internal exported for the tests.
 */
export const CODEX_SEVERAL_THREADS =
  "the process holds several Codex threads and nothing shows which one is current";
/**
 * No thread is held by the TUI itself, as when a shared app-server holds them.
 * @internal exported for the tests.
 */
export const CODEX_NO_THREAD =
  "the process holds no Codex thread: a shared Codex app-server may hold it, and World cannot tell which thread is this agent's";

/**
 * Only one native session may own the writable files. Multiple descriptors
 * for the same transcript are fine; multiple sessions, truncated output,
 * deleted files, read-only history and a disappearing/reused pid are not.
 * A canonical Claude debug file can name an ID even between transcript writes.
 *
 * Codex holds one `thread-writer-locks/<id>.lock` and one rollout per thread,
 * its sub-agents' too, and keeps every thread it took: `/new` and `/resume`
 * leave the earlier locks held (codex-cli 0.171–0.172, evidence.md). A
 * rollout whose header names a sub-agent is not the conversation. With one
 * main thread, it is that thread, by its rollout or, before the rollout is
 * written, by its lock. Several main threads are unknown: a `/resume` of a
 * held thread changes no lock or rollout, so not even the newest write says
 * which is current. No main thread is unknown too (world-agent-identity 2.1,
 * 2.4).
 */
export function processTranscriptSession(
  agent: "claude" | "codex",
  output: Buffer,
): ProcessAgentSession | ProcessUnknown | null {
  if (output.length > PROCESS_TRANSCRIPT_LIMIT) return null;
  const fields = output.toString("utf8").split("\0");
  if (fields.pop() !== "") return null;
  const before = fields.shift();
  const config = fields.shift();
  if (!config?.startsWith("c")) return null;
  const claudeRoot = config.slice(1);
  if (!before || fields.pop()?.replace(/^\n(?=s)/, "") !== `s${before}`)
    return null;
  const sessions = new Map<string, ProcessAgentSession>();
  /** Codex threads by held lock: ID → home. */
  const locks = new Map<string, string>();
  /** Codex threads whose rollout header names a sub-agent. */
  const subagents = new Set<string>();
  let access = "",
    type = "",
    path = "",
    header: string | null = null,
    descriptors = 0;
  const save = () => {
    if (!["w", "u"].includes(access) || type !== "REG" || !path.startsWith("/"))
      return;
    const parts = path.split("/");
    if (parts.some((part) => part === "." || part === "..")) return;
    const name = parts.at(-1)!;
    if (agent === "codex" && parts.at(-2) === "thread-writer-locks") {
      const lock = CODEX_LOCK.exec(name)?.[1]?.toLowerCase();
      const home = parts.slice(0, -2).join("/");
      if (lock && home) locks.set(lock, home);
      return;
    }
    const id =
      agent === "codex"
        ? CODEX.exec(name)?.[1]
        : parts.at(-3) === "projects"
          ? CLAUDE.exec(name)?.[1]
          : claudeRoot.startsWith("/") && path === `${claudeRoot}/debug/${name}`
            ? CLAUDE_DEBUG.exec(name)?.[1]
            : undefined;
    if (!id) return;
    if (agent === "codex" && header === "s") {
      subagents.add(id.toLowerCase());
      return;
    }
    const session: ProcessAgentSession =
      agent === "claude" && parts.at(-2) === "debug"
        ? { kind: "id", value: id }
        : { kind: "path", value: path };
    const previous = sessions.get(id);
    // Two distinct rollout files for one ID are ambiguous too.
    if (
      previous?.kind === "path" &&
      session.kind === "path" &&
      previous.value !== path
    )
      sessions.set(path, session);
    else if (!previous || session.kind === "path") sessions.set(id, session);
  };
  for (const raw of fields) {
    // lsof inserts a newline before the next file/process record.
    const field = raw.replace(/^\n(?=[fp])/, "");
    if (field.startsWith("f")) {
      save();
      access = "";
      type = "";
      path = "";
      header = null;
      if (++descriptors > FD_LIMIT) return null;
    } else if (field.startsWith("a")) access = field.slice(1);
    else if (field.startsWith("t")) type = field.slice(1);
    else if (field.startsWith("n")) path = field.slice(1);
    else if (field.startsWith("h")) header = field.slice(1);
    else if (!/^p\d+$/.test(field) && field !== "\n") return null;
  }
  save();
  if (agent === "codex") return codexCurrentThread(sessions, locks, subagents);
  return sessions.size === 1 ? sessions.values().next().value! : null;
}

/**
 * The current Codex thread among held locks and open rollouts: the one main
 * thread, else unknown with the reason.
 */
function codexCurrentThread(
  sessions: Map<string, ProcessAgentSession>,
  locks: Map<string, string>,
  subagents: Set<string>,
): ProcessAgentSession | ProcessUnknown {
  const several: ProcessUnknown = {
    kind: "unknown",
    reason: CODEX_SEVERAL_THREADS,
  };
  const main = new Map<string, ProcessAgentSession>();
  for (const [key, session] of sessions) {
    const id = (codexRolloutId(session.value) ?? key).toLowerCase();
    if (main.has(id)) return several;
    main.set(id, session);
  }
  for (const [id, home] of locks) {
    if (subagents.has(id)) continue;
    const rollout = main.get(id);
    main.set(
      id,
      rollout ? { ...rollout, home } : { kind: "id", value: id, home },
    );
  }
  if (main.size === 0) return { kind: "unknown", reason: CODEX_NO_THREAD };
  return main.size === 1 ? main.values().next().value! : several;
}
