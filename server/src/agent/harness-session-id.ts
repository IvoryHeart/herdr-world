import { codexRolloutId } from "./process-transcript";

type Parts = readonly string[];
const stem = (name: string | undefined, extension: string) =>
  name?.endsWith(extension) ? name.slice(0, -extension.length) : null;
/** Pi and oh-my-pi name a transcript `<id>.jsonl` or `<time>_<id>.jsonl`. */
const piId = (parts: Parts) =>
  /(?:^|_)([^_]+)\.jsonl$/.exec(parts.at(-1) ?? "")?.[1] ?? null;
/** `<id>/<file>`: the session is the transcript's folder. */
const folderOf = (files: readonly string[]) => (parts: Parts) =>
  files.includes(parts.at(-1) ?? "") ? (parts.at(-2) ?? null) : null;

/**
 * Where each harness World reads (`SESSION_AGENTS`) keeps its session ID in
 * its transcript path, the same layouts the conversation readers search
 * (session-resolver.ts, grok-session.ts, muse-session.ts,
 * antigravity-session.ts). This is conversation-reader metadata: a new
 * harness adds its path layout with its reader. The store, seat resolver
 * and snapshot have no per-harness identity rules (design §3).
 * @internal
 */
export const transcriptSessionId: Readonly<
  Record<string, (parts: Parts) => string | null>
> = {
  claude: (parts) => stem(parts.at(-1), ".jsonl"),
  codex: (parts) => codexRolloutId(parts.join("/")),
  kimi: (parts) =>
    parts.slice(-3).join("/") === "agents/main/wire.jsonl"
      ? (parts.at(-4) ?? null)
      : null,
  grok: folderOf(["chat_history.jsonl", "summary.json"]),
  pi: piId,
  omp: piId,
  muse: folderOf(["session.jsonl"]),
  agy: (parts) => stem(parts.at(-1), ".db"),
};

/**
 * The conversation ID a runtime's own session report names for a harness:
 * the ID it reports, or the ID its transcript path carries. Anything else,
 * a harness without a row, or a path outside its layout is no ID: the
 * conversation stays unknown rather than guessed.
 */
export function reportedSessionId(
  harness: string,
  session: unknown,
): string | null {
  if (!session || typeof session !== "object") return null;
  const { kind, value } = session as { kind?: unknown; value?: unknown };
  if (typeof value !== "string" || !value) return null;
  const id =
    kind === "id"
      ? value
      : kind === "path" && Object.hasOwn(transcriptSessionId, harness)
        ? transcriptSessionId[harness]!(value.split("/").filter(Boolean))
        : null;
  return id &&
    id !== "." &&
    id !== ".." &&
    !/[\\/\u0000-\u001f\u007f]/.test(id) &&
    id.length <= 256
    ? id
    : null;
}
