/**
 * Chat, History and Details read the conversation World publishes for an
 * agent (`world.snapshot` agents[].conversation, the same one
 * `herdr-world ls` names), on every runtime: the runtime only says which
 * process runs a terminal, and World alone resolves which conversation that
 * is (world/process-conversations.ts). Nothing here reads a runtime's
 * session report or a process record of its own.
 */
import { normalizeAgentName } from "./chat-harnesses";
import { reportedSessionId } from "./harness-session-id";
import { PROCESS_UNKNOWN_FIELD } from "./process-transcript";
import type { HerdrCall } from "./session-types";

type Row = Record<string, unknown>;

/** One live agent's conversation as World published it. */
export type PublishedConversation = {
  harness: string;
  harness_folder?: string;
  state: "known" | "empty" | "unknown" | "conflict";
  /** `<harness>/<conversation ID>`. */
  item: string | null;
  source?: string;
  reason?: string;
  /**
   * Where World found that conversation, when it holds more than the ID: the
   * transcript path or rollout the runtime's report or the process names.
   */
  session?: { kind: string; value: string };
};

/**
 * The seat a Chat read is for: its connection, generation and terminal (a
 * Herdr TUI row may name only its pane; World's seat carries both).
 */
type ConversationSeat = {
  connectionId: string;
  generation: number;
  terminalId?: string | null;
  paneId?: string | null;
};

/** World's published conversations, as Chat reads them. */
export type PublishedConversations = {
  /**
   * The live agent's conversation at this seat in World's newest
   * publication, or null while World has published none there under this
   * generation (a new agent before its first publication).
   */
  at(seat: ConversationSeat): PublishedConversation | null;
  /** Calls `listener` when a published conversation changes. */
  watch(listener: () => void): () => void;
};

/** @internal Why Chat shows no conversation while World has published none yet. */
export const WORLD_NOT_PUBLISHED =
  "World has not published this agent's conversation yet";

/**
 * The agent-row field that says the row carries World's publication: its
 * `agent_session` is World's conversation, or, when absent, World names none
 * (its reason in PROCESS_UNKNOWN_FIELD). Chat resolves such a row to that
 * conversation or that reason and derives nothing else (session-resolver.ts).
 */
export const PUBLISHED_FIELD = "agent_session_published";

/** Source of a Codex session the person linked for reading (herdr-core). */
export const LINKED_SOURCE = "world-link";

const text = (value: unknown) =>
  typeof value === "string" && value ? value : null;

/**
 * An agent row with World's published conversation as its session report:
 * the conversation's ID (or the runtime's own locator for that same
 * conversation, a transcript path), and when World names none, its reason
 * in PROCESS_UNKNOWN_FIELD. A Codex session the person linked for reading
 * stands: it is a reading choice, never World's claim.
 * @internal exported for tests.
 */
export function withPublishedSession(
  row: Row,
  connectionId: string,
  generation: number,
  conversations: PublishedConversations,
): Row {
  const report = row.agent_session as Row | undefined;
  if (report?.source === LINKED_SOURCE) return row;
  const terminalId = text(row.terminal_id);
  const paneId = text(row.pane_id);
  const harness = normalizeAgentName(String(row.agent ?? ""));
  const rest: Row = { ...row, [PUBLISHED_FIELD]: true };
  delete rest.agent_session;
  delete rest.harness_folder;
  delete rest[PROCESS_UNKNOWN_FIELD];
  if ((!terminalId && !paneId) || !harness)
    return { ...rest, [PROCESS_UNKNOWN_FIELD]: WORLD_NOT_PUBLISHED };
  const published = conversations.at({
    connectionId,
    generation,
    terminalId,
    paneId,
  });
  // Another harness took the terminal since World published it.
  if (!published || published.harness !== harness)
    return { ...rest, [PROCESS_UNKNOWN_FIELD]: WORLD_NOT_PUBLISHED };
  if (published.harness_folder) rest.harness_folder = published.harness_folder;
  const id =
    published.item?.startsWith(`${harness}/`) &&
    (published.state === "known" || published.state === "empty")
      ? published.item.slice(harness.length + 1)
      : null;
  if (!id)
    return {
      ...rest,
      [PROCESS_UNKNOWN_FIELD]:
        published.reason ?? "World cannot tell which conversation it is in",
    };
  // The runtime's own report of the same conversation stays as it is: its
  // locator and its fingerprint (task-summary.ts) do not change.
  if (report && reportedSessionId(harness, report) === id)
    return { ...rest, agent_session: report };
  const found =
    published.session && reportedSessionId(harness, published.session) === id
      ? published.session
      : { kind: "id", value: id };
  return {
    ...rest,
    agent_session: {
      kind: found.kind,
      value: found.value,
      source: published.source ?? "world",
      agent: harness,
    },
  };
}

/**
 * A runtime's call port whose agent rows (`agent.get`, `agent.list`) carry
 * World's published conversation in place of the runtime's own report.
 * Every other call passes through: a pane's own report (`pane.get`) is the
 * witness a task summary and Desk captured (task-summary.ts), not Chat's
 * reading.
 */
export function readingPublishedConversations(
  call: HerdrCall,
  scope: { connectionId: string; generation: number },
  conversations: PublishedConversations,
): HerdrCall {
  const seat = (row: unknown) =>
    row && typeof row === "object" && !Array.isArray(row)
      ? withPublishedSession(
          row as Row,
          scope.connectionId,
          scope.generation,
          conversations,
        )
      : row;
  return async (method, params) => {
    const result = (await call(method, params)) as Row | null | undefined;
    if (!result || typeof result !== "object") return result;
    if (method === "agent.get" && result.agent)
      return { ...result, agent: seat(result.agent) };
    if (method === "agent.list" && Array.isArray(result.agents))
      return { ...result, agents: result.agents.map(seat) };
    return result;
  };
}
