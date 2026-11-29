/**
 * One synthetic session report per harness World reads (SESSION_AGENTS), as
 * a runtime reports it: the harness name it detects, and the session as an
 * ID and as the transcript path in the layout that harness's reader searches.
 * The agent identity tests run over every row, so a new harness needs one.
 */
export type HarnessSessionFixture = {
  /** World's harness name. */
  harness: string;
  /** The name a runtime may report for it. */
  reported: string;
  id: string;
  path: string;
};

const HOME = "/synthetic-home";

export const harnessSessionFixtures: HarnessSessionFixture[] = [
  {
    harness: "claude",
    reported: "claude-code",
    id: "0b9c5a52-6a77-4b3e-9a40-000000000001",
    path: `${HOME}/.claude/projects/-work-synthetic/0b9c5a52-6a77-4b3e-9a40-000000000001.jsonl`,
  },
  {
    harness: "codex",
    reported: "codex",
    id: "019a0000-0000-7000-8000-000000000002",
    path: `${HOME}/.codex/sessions/2026/11/28/rollout-2026-11-28T09-00-00-019a0000-0000-7000-8000-000000000002.jsonl`,
  },
  {
    harness: "kimi",
    reported: "kimi-code",
    id: "kimi-session-3",
    path: `${HOME}/.kimi-code/sessions/work-synthetic/kimi-session-3/agents/main/wire.jsonl`,
  },
  {
    harness: "grok",
    reported: "grok-build",
    id: "grok-session-4",
    path: `${HOME}/.grok/sessions/%2Fwork%2Fsynthetic/grok-session-4/chat_history.jsonl`,
  },
  {
    harness: "pi",
    reported: "pi-coding-agent",
    id: "pi-session-5",
    path: `${HOME}/.pi/agent/sessions/--work-synthetic--/2026-11-28T09-00-00_pi-session-5.jsonl`,
  },
  {
    harness: "omp",
    reported: "oh-my-pi",
    id: "omp-session-6",
    path: `${HOME}/.omp/agent/sessions/--work-synthetic--/2026-11-28T09-00-00_omp-session-6.jsonl`,
  },
  {
    harness: "muse",
    reported: "muse-code",
    id: "muse-session-7",
    path: `${HOME}/.local/share/muse/sessions/2026/11/28/muse-session-7/session.jsonl`,
  },
  {
    harness: "agy",
    reported: "antigravity",
    id: "agy-cascade-8",
    path: `${HOME}/.gemini/antigravity-cli/conversations/agy-cascade-8.db`,
  },
];
