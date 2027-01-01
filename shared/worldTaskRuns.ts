import { sha256 } from "./worldDigest";

/**
 * A project task's run as World publishes it on its terminal (openspec
 * project-tasks). The run lives with the terminal, not in a World store:
 * the small wrapper World types into the new terminal reports the task's
 * name, start, exit code and seconds to that terminal itself, as Herdr
 * metadata tokens (Herdr TUI) or `herdr-world.task-*` labels (herdr-core,
 * shown here under the same token names). The service derives one
 * `task_run` fact from them on each read; Town, Board and Desk show it.
 * The result comes from the exit code, never from the output's words.
 */
type WorldTaskRunState = "running" | "passed" | "failed";

export type WorldTaskRun = {
  name: string;
  from: string;
  /**
   * A digest of the exact command and the folder it runs in, so Run again
   * knows both are unchanged.
   */
  id?: string;
  state: WorldTaskRunState;
  exit_code?: number;
  /** When it started, by the host's clock (epoch ms). */
  started_at?: number;
  /** How long it took, once it ended. */
  seconds?: number;
};

/** The terminal tokens the wrapper writes (Herdr token names). */
export const TASK_RUN_TOKENS = {
  name: "world_task",
  from: "world_task_from",
  id: "world_task_id",
  at: "world_task_at",
  exit: "world_task_exit",
  secs: "world_task_secs",
} as const;

/** herdr-core label of each token (`herdr-world.` labels World may write). */
export const CORE_TASK_RUN_LABELS: Record<string, string> = {
  [TASK_RUN_TOKENS.name]: "herdr-world.task-name",
  [TASK_RUN_TOKENS.from]: "herdr-world.task-from",
  [TASK_RUN_TOKENS.id]: "herdr-world.task-id",
  [TASK_RUN_TOKENS.at]: "herdr-world.task-at",
  [TASK_RUN_TOKENS.exit]: "herdr-world.task-exit",
  [TASK_RUN_TOKENS.secs]: "herdr-world.task-secs",
};

/** A run's digest of its command and folder as it reports it (16 hex digits). */
export function taskCommandId(command: string, folder = ""): string {
  return sha256(folder ? `${folder}\n${command}` : command).slice(0, 16);
}

/** A herdr-core terminal's task labels as Herdr-named tokens. */
export function coreTaskRunTokens(
  labels: Readonly<Record<string, unknown>> | undefined,
): Record<string, string> {
  const tokens: Record<string, string> = {};
  if (!labels) return tokens;
  for (const [token, label] of Object.entries(CORE_TASK_RUN_LABELS)) {
    const value = labels[label];
    if (typeof value === "string" && value) tokens[token] = value;
  }
  return tokens;
}

/** A core pane's tokens with its task-run labels added, or undefined if none. */
export function withCoreTaskRunTokens(
  tokens: unknown,
  labels: Readonly<Record<string, unknown>> | undefined,
): Record<string, unknown> | undefined {
  const run = coreTaskRunTokens(labels);
  if (!Object.keys(run).length) return undefined;
  return { ...(tokens && typeof tokens === "object" ? tokens : {}), ...run };
}

const text = (value: unknown, max: number) =>
  typeof value === "string" && value.trim()
    ? value.trim().slice(0, max)
    : undefined;

const whole = (value: unknown) =>
  typeof value === "string" && /^\d{1,12}$/u.test(value)
    ? Number(value)
    : undefined;

/** The run a terminal's tokens report, or none. */
export function taskRunOf(tokens: unknown): WorldTaskRun | undefined {
  if (!tokens || typeof tokens !== "object" || Array.isArray(tokens))
    return undefined;
  const row = tokens as Record<string, unknown>;
  const name = text(row[TASK_RUN_TOKENS.name], 100);
  const from = text(row[TASK_RUN_TOKENS.from], 64);
  if (!name || !from) return undefined;
  const id = text(row[TASK_RUN_TOKENS.id], 16);
  const at = whole(row[TASK_RUN_TOKENS.at]);
  const exit = whole(row[TASK_RUN_TOKENS.exit]);
  const secs = whole(row[TASK_RUN_TOKENS.secs]);
  const run: WorldTaskRun = {
    name,
    from,
    state: exit === undefined ? "running" : exit === 0 ? "passed" : "failed",
  };
  if (id && /^[a-f0-9]{16}$/u.test(id)) run.id = id;
  if (exit !== undefined) run.exit_code = exit;
  if (at !== undefined) run.started_at = at * 1000;
  if (exit !== undefined && secs !== undefined) run.seconds = secs;
  return run;
}

/** "3 s", "2 min 5 s", "1 h 4 min": how long a run took. */
function taskRunDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    const rest = seconds % 60;
    return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

/**
 * The words every view shows for a run: "test: running",
 * "test: passed in 3 s", "test: failed (exit 1) after 3 s", or, when World
 * lost contact with the host, "test: unknown".
 */
export function taskRunText(
  run: WorldTaskRun,
  contact: "ready" | "lost" = "ready",
): string {
  if (contact === "lost") return `${run.name}: unknown, World lost contact`;
  if (run.state === "running") return `${run.name}: running`;
  const took =
    run.seconds === undefined
      ? ""
      : ` ${run.state === "passed" ? "in" : "after"} ${taskRunDuration(run.seconds)}`;
  return run.state === "passed"
    ? `${run.name}: passed${took}`
    : `${run.name}: failed (exit ${run.exit_code})${took}`;
}

/** When a run ended (epoch ms), if its start and length are known. */
export function taskRunEndedAt(run: WorldTaskRun): number | null {
  if (run.started_at === undefined || run.seconds === undefined) return null;
  return run.started_at + run.seconds * 1000;
}
