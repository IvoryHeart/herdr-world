# Evidence: where the harnesses keep a folder's conversation

Read-only census on one Linux machine, 2026-11-23. Nothing was opened, started or
typed into. Versions: Claude Code 2.1.330, Codex CLI 0.171.0, Herdr 0.9.5 and the
herdr-core build then running. Counts only; no IDs, paths or names are recorded.
`<config>` is `${CLAUDE_CONFIG_DIR:-~/.claude}`; `<codex>` is `${CODEX_HOME:-~/.codex}`.

## Claude Code

| What | Where |
| --- | --- |
| The conversation a live process runs now | `<config>/sessions/<pid>.json`: `sessionId`, `cwd`, `procStart`, `kind`, `status` and more |
| The conversation's transcript | `<config>/projects/<cwd, every non-alphanumeric character as "-">/<sessionId>.jsonl` |

- The record is per process, so the folder never has to be guessed from. The
  existing reader (`server/src/agent/claude-process-session.ts`) already fences it
  with the process start time against pid reuse, and its comment says Claude
  rewrites `sessionId` on `/clear` and `/resume`.
- Herdr TUI: 2 of 2 Claude panes reported a session through Herdr's hook
  (`source: herdr:claude`). Both matched the process record's `sessionId` and
  `cwd`, and both transcripts existed.
- herdr-core: 18 of 18 Claude terminals had a process record.
- A Claude process held no file under `<config>` open, so the configuration folder
  cannot be read from open files. It comes from the process's `CLAUDE_CONFIG_DIR`
  (one variable, filtered on the host), falling back to `~/.claude`.

## Codex

| What | Where |
| --- | --- |
| The thread a live process owns | An open file descriptor on `<codex>/thread-writer-locks/<thread-id>.lock`, held for the life of the thread |
| The thread's row, after its first turn | `<codex>/state_5.sqlite`, table `threads(id, rollout_path, cwd, source, title, …)` |
| Sub-agent threads | `thread_spawn_edges(parent_thread_id, child_thread_id)` in the same database |
| The transcript, after its first turn | `<codex>/sessions/YYYY/MM/DD/rollout-<time>-<thread-id>.jsonl` (also `threads.rollout_path`) |
| Turn index | `<codex>/thread_history_1.sqlite`, table `thread_turns(thread_id, …)` |
| Names | `<codex>/session_index.jsonl`: `id`, `thread_name`, `updated_at` |

- Every live Codex process held exactly one non-sub-agent thread lock:
  7 of 7 on Herdr TUI and 6 of 6 on herdr-core. One process also held a second lock
  for a sub-agent thread, listed in `thread_spawn_edges`.
- Where a thread row existed, its `cwd` equalled the process's folder and its
  rollout file name contained the thread ID.

| Runtime | Codex processes | Herdr reported a session | Thread has turns (rollout open) | Thread empty (no row, rollout or turns) |
| --- | --- | --- | --- | --- |
| Herdr TUI | 7 | 1, equal to the lock | 1 | 6 |
| herdr-core | 6 | — | 3 | 3 |

- **Why World found no conversation for most Codex agents.** World's process reader
  (`server/src/agent/process-transcript.ts`) looks only for an open rollout file.
  Every process whose thread had turns held its rollout open, so the reader can
  find those. The 9 empty threads have no file to find, and the reader never looks
  at the lock, so it says "unknown" where the truth is "known, and empty". An
  empty thread has nothing to continue.
- The lock's full path names `<codex>`, so Codex's home needs no environment read.

## Finding the process

| Runtime | Foreground process of a pane or terminal |
| --- | --- |
| Herdr TUI 0.9.5 | `herdr pane process-info --pane <id>`: `foreground_processes[].pid` and `argv` |
| herdr-core | the terminal's `foreground: {pid, argv, cwd, name}` |

On other hosts, the same reads run over the connection's existing SSH read path.

## Not checked here

These needed an isolated Herdr session and scratch harness homes (task 2.4);
the results below answer them:
- whether Codex moves its lock to a new thread on `/new` and `/resume` (it does
  not: it keeps every lock it took);
- that Claude rewrites its record on `/clear` (it does);
- macOS (`ps` prints the start time; a Codex TUI attached to a shared
  `codex app-server` holds no lock or rollout itself).

## Isolated-session check (task 2.4)

Steps for a person with logged-in harnesses, on Linux and then on macOS. Each
harness runs in a scratch home inside a named Herdr session, so no real
session, setting or login changes. Record only versions and yes/no answers;
no IDs, paths or names.

The scratch folder has one fixed name, `$HOME/world-check-2-4`, so every
shell and pane finds it: each block below starts by setting `S` to it.

Setup, in a shell outside Herdr:

```sh
S="$HOME/world-check-2-4"           # refuses to start if it already exists
mkdir "$S" && mkdir "$S/codex" "$S/claude" "$S/work"
herdr --session check-2-4           # an isolated Herdr session
```

In a pane of that session:

```sh
S="$HOME/world-check-2-4"; cd "$S/work"
```

In a second shell outside Herdr, define the helpers. `mine` finds the
harness processes running in the scratch work folder only, never another
Codex or Claude on the machine:

```sh
S="$HOME/world-check-2-4"; W=$(cd "$S/work" && pwd -P)
# Linux
mine() { for p in $(pgrep -f "$1"); do [ "$(readlink /proc/$p/cwd)" = "$W" ] && echo "$p"; done; }
held() { ls -l /proc/$1/fd 2>/dev/null | grep -oE '(thread-writer-locks/[^ ]+|rollout-[^ ]+)'; }
# macOS: the same through lsof (define these instead of the two above)
mine() { for p in $(pgrep -f "$1"); do lsof -a -p "$p" -d cwd -Fn 2>/dev/null | grep -qx "n$W" && echo "$p"; done; }
held() { lsof -nP -a -p $1 -Fn 2>/dev/null | grep -oE '(thread-writer-locks/.+|rollout-.+)'; }
# both
started() { LC_ALL=C TZ=UTC ps -o lstart= -p $1; }
```

Codex (`codex --version`):

1. In the pane: `CODEX_HOME="$S/codex" codex login`, then `CODEX_HOME="$S/codex" codex`.
2. Outside: `for p in $(mine codex); do echo "$p"; held $p; done`. One
   process holds one `thread-writer-locks/<A>.lock`. Note `started` for it.
3. Send one message. The same process now also holds `rollout-…-<A>.jsonl`.
4. Type `/new`. Check: the lock is now `<B>.lock`, `<A>.lock` is no longer
   held, and `started` is unchanged (same process).
5. Type `/resume` and pick the first conversation. Check: the lock is `<A>.lock`
   again, `<B>.lock` is not held, and `started` is unchanged.
6. Quit, then in the pane `CODEX_HOME="$S/codex" codex resume <A>`: one lock,
   `<A>.lock` (World's own resume, task 9.2).

Claude Code (`claude --version`):

1. In the pane: `CLAUDE_CONFIG_DIR="$S/claude" claude`, and `/login`.
2. Outside: `P=$(mine claude | tail -1); cat "$S/claude/sessions/$P.json"`.
   Note `sessionId` (A) and `procStart`.
3. Send one message; `ls "$S"/claude/projects/*/` lists `<A>.jsonl`.
4. Type `/clear`. Check: the same `sessions/$P.json` now names a new
   `sessionId` (B) with the same `procStart`.
5. Quit, then in the pane `CLAUDE_CONFIG_DIR="$S/claude" claude --resume <A>`,
   and outside read the new process's record (step 2 again): does it name
   `<A>`, or a new ID (World's own resume, task 9.2)?

macOS only: on step 2 of each harness, `started $P` prints a date, and
`held` lists the same files as on Linux.

Clean up: quit the harnesses, `herdr session stop check-2-4`,
`herdr session delete check-2-4` and `rm -rf "$HOME/world-check-2-4"`.

Report per harness and platform: the version, and yes/no for each "Check".

### Results

Run by a person with logged-in harnesses, 2026-12-01, with the steps above.

| Check | Linux (codex-cli 0.172.0, Claude Code 2.1.333) | macOS 15.6 (codex-cli 0.171.0, Claude Code 2.1.333) |
| --- | --- | --- |
| Codex `/new`: new lock held | yes | yes (held by the app-server) |
| Codex `/new`: old lock released | **no, both held** | **no, both held** |
| Codex `/resume` A: A's lock held again | yes | yes |
| Codex `/resume`: B's lock released | **no, both held** | **no, both held** |
| Codex start time unchanged | yes | yes |
| Quit, `codex resume A`: one lock, A | yes | A held, no new lock |
| Claude `/clear`: same `sessions/<pid>.json`, new `sessionId`, same `procStart` | yes | yes |
| Claude `--resume A`: new record names | the old session A | the old session A |
| macOS `ps -o lstart=` start time | n/a | yes, prints a date |
| macOS `lsof` on the Codex TUI | n/a | **holds no lock or rollout** |

What the readers do with it:

- **Codex keeps every thread lock it took.** A held lock is not evidence that
  the thread is the current one. A `/resume` of a thread the process already
  holds changes no lock and writes no rollout, so after turns in A and B,
  `/resume A` leaves exactly the files a session still in B has: not even
  the newest write says which thread is current. The reader
  (`server/src/agent/process-transcript.ts`) therefore names a thread only
  when the process holds one main thread; several main threads are
  `unknown`, with the reason, whichever was written last. A Codex agent is
  known again once its process holds one thread, as after quitting and
  `codex resume <id>`.
- **A Codex TUI attached to a shared `codex app-server` holds nothing.** The
  daemon holds the locks and rollouts of every client's threads, and its
  files say which threads are loaded, not which client runs which. World has
  no reliable signal to attribute a daemon thread to a TUI, so a Codex
  process that holds no thread is `unknown` with that reason; World never
  guesses from folders or timing. The launch arguments of such a process are
  not used either, because `/new` would make them stale.
- **Claude's record is the current conversation.** `/clear` and `--resume`
  rewrite `sessions/<pid>.json` in place, fenced by the unchanged `procStart`,
  so the existing reader stands. World's own resume (task 9.2) names the old
  session on both harnesses.
- A published conversation whose recorded item no source confirms while the
  process read is `unknown` is shown as `unknown` with that reason, never as
  the older thread.
