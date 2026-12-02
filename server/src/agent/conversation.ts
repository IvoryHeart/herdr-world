import type { AgentUsageStop } from "../../../shared/usageStop";
import type { ConversationDelivery } from "./conversation-delivery";
import type { PendingPrompt } from "./pending-prompt";
import type { ConversationIdentity } from "./conversation-watch";
import type { ConversationStep } from "./conversation-steps";
import type { AgentQuest, Quest } from "./quest";
import type { HistoryEntry } from "./session-history";

// The conversation read model is the one contract Chat and other consumers
// (briefings, docks) read. A source owns how it finds a conversation; Herdr
// is the first source, and another runtime (ACP, say) can implement the same
// interface without changing consumers.

export type ConversationMessage = {
  id: string;
  role: "user" | "assistant" | "tool";
  /**
   * `activity` summarises a run of tool calls between two messages; `notice`
   * marks an event in the conversation, such as a compaction.
   */
  kind: "message" | "error" | "activity" | "notice";
  text: string;
  sent_at: string;
  /** Native working folder when this message was written, if recorded. */
  cwd?: string;
  tools?: { name: string; calls: number }[];
  failed?: number;
};

export type ConversationUnavailableReason =
  | "no_agent"
  | "unsupported_harness"
  | "unsupported_platform"
  | "remote_lookup"
  | "no_session"
  | "codex_unlinked"
  | "no_messages_yet"
  | "ambiguous"
  | "file_missing"
  | "read_failed";

/**
 * How the shown session is tied to the pane: `reported` by the harness's
 * Herdr integration, named in the pane's Codex `title`, or `guessed` from the
 * pane's directory. Only a reported or titled conversation can be sent to.
 */
export type ConversationBinding = "reported" | "title" | "guessed" | null;

export type Conversation = {
  conversation_version: 1;
  source: string;
  pane_id: string;
  agent: string | null;
  agent_status: string | null;
  /** Additive runtime evidence; legacy status and Send qualification remain separate. */
  field_claims?: import("../../../shared/fieldClaims").AgentFieldClaims;
  session_binding: ConversationBinding;
  /** The bound session; null for a guess. Send refuses when it changes. */
  session_fingerprint: string | null;
  /** A plain name for the session shown, such as "claude session <id>". */
  session_label: string | null;
  /**
   * What the harness shows as its terminal title, such as the task it is on.
   * Null when Herdr reports none.
   */
  terminal_title: string | null;
  /**
   * The tool call the agent has started and not finished: a call in the
   * transcript with no result yet. Null when none is open.
   */
  running_tool: RunningTool | null;
  /**
   * The agent stopped on a subscription or usage limit, read from its own
   * transcript, while that stop still holds; null otherwise.
   */
  usage_stop?: AgentUsageStop | null;
  /**
   * The first line of the newest message the user sent the agent, so a
   * glance (Town's bubble words) can say what it was last asked. Absent
   * when the transcript is not read.
   */
  latest_request?: string | null;
  updated_at: string | null;
  messages: ConversationMessage[];
  latest: ConversationMessage | null;
  /** What the agent is working through, from its own todos, plan or goal. */
  quest: Quest | null;
  /**
   * Messages Chat sent from this pane that are not yet settled: pending ones
   * belong to the conversation whose fingerprint they carry; misdelivered and
   * unverified ones are notices for the pane until dismissed.
   */
  deliveries: ConversationDelivery[];
  /**
   * The question the agent is waiting on, read from its screen while Herdr
   * reports it blocked; null otherwise.
   */
  pending_prompt: PendingPrompt | null;
  /** Measured size for this session's unreadable command menu; grants no input authority. */
  menu_unreadable?: { reason: "terminal_too_small"; rows: number };
} & (
  | { status: "ok"; unavailable: null }
  | {
      status: "unavailable";
      unavailable: {
        reason: ConversationUnavailableReason;
        detail: string;
        command?: string;
        issue?: string;
      };
    }
);

export type ConversationLatest = Omit<Conversation, "messages">;

export type RunningTool = {
  /** The harness's tool-call ID. */
  id: string;
  name: string;
  /** Its description, command or path, when the call names one. */
  summary: string | null;
  started_at: string;
};

const SUMMARY_FIELDS = [
  "description",
  "command",
  "file_path",
  "path",
  "pattern",
  "url",
  "query",
];

/**
 * The newest tool call with no result after it. A harness writes the call
 * when it starts and the result when it ends, so this is the step running
 * now. Reads the whole projection, not the visible window.
 */
export function newestOpenCall(
  entries: readonly HistoryEntry[],
): HistoryEntry | null {
  const finished = new Set<string>();
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]!;
    if (!entry.source_call_id) continue;
    if (entry.kind === "tool_result") finished.add(entry.source_call_id);
    else if (entry.kind === "tool_call" && !finished.has(entry.source_call_id))
      return entry;
  }
  return null;
}

export function runningTool(
  entries: readonly HistoryEntry[],
): RunningTool | null {
  const entry = newestOpenCall(entries);
  if (!entry) return null;
  let summary: string | null = null;
  try {
    const input = JSON.parse(entry.text) as Record<string, unknown>;
    const field = SUMMARY_FIELDS.find(
      (name) => typeof input?.[name] === "string" && input[name],
    );
    if (field) summary = String(input[field]).split("\n")[0]!.slice(0, 160);
  } catch {
    // Arguments that are not JSON name nothing.
  }
  return {
    id: entry.source_call_id!,
    name: entry.tool_name || "tool",
    summary,
    started_at: entry.sent_at,
  };
}

export type ConversationSendResult =
  | { status: "sent"; delivery: ConversationDelivery }
  | {
      status: "refused";
      reason:
        | "changed"
        | "blocked"
        | "unavailable"
        | "empty"
        | "command"
        | "unsettled"
        /** A harness menu is open: typed text would go into it as keys. */
        | "menu"
        /** The same command already waits for the busy agent to reach it. */
        | "duplicate"
        /** Another World input to this pane is in flight. */
        | "busy";
      message: string;
    };

export type ConversationTarget = { pane_id: string };
export type { AgentQuest };

/**
 * What kept an answer from being acknowledged: Herdr no longer reports the
 * agent, the pane has another session, Herdr's status is not one that shows
 * progress (such as "unknown"), the screen could not be read, or the same
 * question still shows.
 */
export type AnswerUnconfirmedReason =
  | "agent_missing"
  | "session_changed"
  | "unknown_status"
  | "unreadable"
  | "still_showing"
  | "no_progress";

export type ConversationAnswerResult =
  | {
      /** The key was pressed in the pane. */
      status: "sent";
      key: string;
      number: string;
      label: string;
      /** Literal text submitted for a text option, when present. */
      text?: string;
      /**
       * Herdr showed this agent move on from this prompt after the key: the
       * same session, and a status other than blocked or a new question.
       */
      acknowledged: boolean;
      /** Why the answer is not acknowledged; null when it is. */
      unconfirmed_reason: AnswerUnconfirmedReason | null;
      prompt_fingerprint: string;
    }
  | {
      status: "refused";
      reason:
        | "not_blocked"
        | "changed"
        | "unknown_option"
        | "invalid_text"
        | "busy";
      message: string;
      pending_prompt: PendingPrompt | null;
    };

export type ConversationKeyResult =
  | {
      /** The key, or the field's text, was sent to the pane. */
      status: "sent";
      key: string;
      text?: string;
      /** The command menu shown after the key, or null once it closed. */
      menu: PendingPrompt | null;
    }
  | {
      status: "refused";
      reason: "changed" | "unknown_option" | "invalid_text" | "busy";
      message: string;
      /** The command menu now shown, if any. */
      menu: PendingPrompt | null;
    };

export interface ConversationSource {
  readonly id: string;
  read(target: ConversationTarget): Promise<Conversation>;
  /**
   * With `menus`, a command menu shown while the agent is idle or done is
   * read from its screen into `pending_prompt` (Chat asks; Town does not).
   */
  latest(
    target: ConversationTarget & { menus?: boolean },
  ): Promise<ConversationLatest>;
  /** A cheap key for change notification, without reading the transcript. */
  identity(target: ConversationTarget): Promise<ConversationIdentity>;
  /** Latest for the named panes, or for every agent the source sees. */
  latestAll(paneIds?: readonly string[]): Promise<ConversationLatest[]>;
  /**
   * Quests for the named panes, or every agent the source sees, without
   * settling deliveries or projecting messages.
   */
  quests(paneIds?: readonly string[]): Promise<AgentQuest[]>;
  send(
    target: ConversationTarget & {
      text: string;
      session_fingerprint: string;
      /** IDs of the user messages Chat showed; saves a reread over SSH. */
      baseline?: readonly string[];
      /** Internal durable consumers admit immediately before native submission. */
      beforeSubmit?: () => Promise<boolean>;
      /** Rechecked synchronously against the final native agent observation. */
      guard?: (info: Record<string, unknown>) => boolean;
      /** Actual native queued-recipient evidence, never an execution/read receipt. */
      submitted?: (fingerprint: string | null) => void;
    },
  ): Promise<ConversationSendResult>;
  /**
   * The step model for the named tool calls, by the harness's call ID, read
   * from the same transcript as `read`. Calls it cannot find are left out.
   */
  steps(
    target: ConversationTarget & { call_ids: readonly string[] },
  ): Promise<ConversationStep[]>;
  /** Forget a delivery notice the user has seen. */
  dismiss(target: ConversationTarget & { delivery_id: string }): boolean;
  /**
   * Answer the agent's pending prompt by pressing one option's key, only if
   * the agent is still blocked on that same prompt.
   */
  answer(
    target: ConversationTarget & {
      key: string;
      prompt_fingerprint: string;
      text?: string;
    },
  ): Promise<ConversationAnswerResult>;
  /**
   * Answer Claude's folder-trust question before any session exists, with
   * the choice the user picked, under the source's pre-session witness.
   */
  trust?(
    target: ConversationTarget & {
      prompt_fingerprint: string;
      choice: string;
    },
  ): Promise<import("./trust-prompt").TrustResult>;
  /**
   * Press one key in the pane for the Chat session that asked: a key the
   * shown command menu names (with `menu_fingerprint`), text for that menu's
   * field, or one of the composer's key controls.
   */
  press(
    target: ConversationTarget & {
      key: string;
      session_fingerprint: string;
      menu_fingerprint?: string;
      text?: string;
    },
  ): Promise<ConversationKeyResult>;
}

function plural(name: string, calls: number) {
  return calls > 1 ? `${name} ×${calls}` : name;
}

/**
 * Turn History entries into conversation messages: user and assistant text
 * stays, errors stay, and each run of tool calls and results between them
 * becomes one activity line that names the tools.
 */
export function conversationMessages(
  entries: readonly HistoryEntry[],
): ConversationMessage[] {
  const messages: ConversationMessage[] = [];
  let activity: ConversationMessage | null = null;
  const counts = new Map<string, number>();
  const close = () => {
    if (!activity) return;
    // Results without a recorded call (a cut window) still count as one.
    if (counts.size === 0) counts.set("tool", 1);
    activity.tools = [...counts].map(([name, calls]) => ({ name, calls }));
    activity.text = `Used ${[...counts].map(([name, calls]) => plural(name, calls)).join(", ")}`;
    messages.push(activity);
    activity = null;
    counts.clear();
  };
  for (const entry of entries) {
    if (entry.role === "tool") {
      activity ??= {
        id: entry.id,
        role: "tool",
        kind: "activity",
        text: "",
        sent_at: entry.sent_at,
        tools: [],
        failed: 0,
      };
      if (entry.kind === "tool_call") {
        const name = entry.tool_name || "tool";
        counts.set(name, (counts.get(name) ?? 0) + 1);
      } else if (entry.is_error) {
        activity.failed = (activity.failed ?? 0) + 1;
      }
      continue;
    }
    close();
    messages.push({
      id: entry.id,
      role: entry.role,
      kind:
        entry.kind === "error" ? "error" : entry.notice ? "notice" : "message",
      text: entry.text,
      sent_at: entry.sent_at,
      ...(entry.cwd ? { cwd: entry.cwd } : {}),
    });
  }
  close();
  return messages;
}

/** A line that is only markup, such as the tag a pasted block opens with. */
const MARKUP_LINE = /^(?:<\/?[A-Za-z][\w:-]*(?:\s[^<>]*)?\/?>\s*)+$/;

/**
 * The first line of words in the newest user message, at most 160
 * characters: a pasted block's opening tag is passed over.
 */
export function latestRequest(
  messages: readonly ConversationMessage[],
): string | null {
  const message = messages.findLast(
    (candidate) => candidate.role === "user" && candidate.kind === "message",
  );
  const line = message?.text
    .split("\n")
    .map((text) => text.trim())
    .find((text) => text && !MARKUP_LINE.test(text));
  return line ? line.slice(0, 160) : null;
}

export function latestAssistantMessage(
  messages: readonly ConversationMessage[],
) {
  return (
    messages.findLast(
      (message) => message.role === "assistant" && message.kind === "message",
    ) ?? null
  );
}
