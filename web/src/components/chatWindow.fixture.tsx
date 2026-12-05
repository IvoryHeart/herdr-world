import { createRoot } from "react-dom/client";
import { bridge, type BridgeControlMsg } from "../api";
import type { Pane } from "../types";
import { agentStatus } from "../../../shared/agentStatus";
import { activateTerminalComposerDraftScope } from "../terminalComposer";
import { AgentChat } from "./AgentChat";
import type { HistoryEntry } from "./agentHistory";

/*
 * Chat over a full history window (#1741): the real AgentChat, with 200
 * conversation entries (markdown, code, tool blocks) answered by a synthetic
 * agent_history.get as the service sends it: a snapshot first, then
 * cursor-based deltas. Each new assistant message makes the window drop its
 * oldest entries, so every message after it moves up one place.
 */

/** Conversation entries the window holds (agent_history's window_limit). */
export const CHAT_WINDOW = 200;

let second = 0;
/** Each mount is its own pane: Chat keeps a pane's history between mounts. */
let mounts = 0;
/** Message numbers, unique across mounts, so a mark names one message. */
let step = 1000;
const at = () =>
  new Date(Date.UTC(2026, 11, 4, 9, 0, 0) + 1000 * second++).toISOString();

const answer = (step: number) =>
  `Here is what I found in **step ${step}**:\n\n` +
  "- The reception queue keeps the oldest waiting agent first.\n" +
  "- See `server/src/world/snapshot.ts` and [the notes](https://example.com/notes).\n\n" +
  `\`\`\`ts\nexport function derive${step}(value: number) {\n  return value * 2 + ${step};\n}\n\`\`\`\n\n` +
  "Then I ran the tests again. ".repeat(6);

/** The fixture's conversation: a user ask, the answer, and every other turn a tool call. */
function conversationEntries(): HistoryEntry[] {
  const entries: HistoryEntry[] = [];
  for (let turn = 0; turn < CHAT_WINDOW / 2; turn++) {
    entries.push({
      id: `u${turn}`,
      role: "user",
      kind: "message",
      text: `Please look at item ${turn} and fix the failing check.`,
      sent_at: at(),
    });
    entries.push({
      id: `a${turn}`,
      role: "assistant",
      kind: "message",
      text: answer(turn),
      sent_at: at(),
    });
    if (turn % 2 === 0)
      for (const kind of ["tool_call", "tool_result"] as const)
        entries.push({
          id: `t${turn}-${kind}`,
          role: "tool",
          kind,
          tool_name: "Bash",
          source_call_id: `t${turn}`,
          text: kind === "tool_call" ? "bun run test web/src" : "12 pass",
          sent_at: at(),
        });
  }
  return entries;
}

export type ChatWindowFixture = {
  /** Adds one assistant message; returns text only that message shows. */
  append(): string;
  unmount(): void;
};

export function mountChatWindow(container: HTMLElement): ChatWindowFixture {
  activateTerminalComposerDraftScope("spaces", 3, [
    { connectionId: "test", connectionGeneration: 1 },
  ]);
  const paneId = `chat-${++mounts}`;
  let entries = conversationEntries();
  let revision = 0;
  /** Entries the client has, and those it no longer should. */
  let sent = new Set<string>();
  const head = () => ({
    history_version: 2,
    cursor: { epoch: "fixture", revision },
    window_limit: CHAT_WINDOW,
    agent: "claude",
    pane_id: paneId,
    workspace_id: "Example",
    tab_id: "tab",
    updated_at: entries.at(-1)!.sent_at,
    path: "",
  });
  const history = (cursor: { revision: number } | null) => {
    const ids = new Set(entries.map((entry) => entry.id));
    if (cursor?.revision === revision && sent.size > 0) {
      const removed = [...sent].filter((id) => !ids.has(id));
      const upserts = entries.filter((entry) => !sent.has(entry.id));
      sent = ids;
      const base_revision = revision;
      revision += 1;
      return structuredClone({
        ...head(),
        mode: "delta",
        base_revision,
        upserts,
        removed,
        order: entries.map((entry) => entry.id),
      });
    }
    sent = ids;
    revision += 1;
    return structuredClone({ ...head(), mode: "snapshot", entries });
  };
  const controls = new Set<(control: BridgeControlMsg) => void>();
  bridge.onControl = (handler) => {
    controls.add(handler);
    return () => controls.delete(handler);
  };
  bridge.connection = () => ({
    connectionId: "test",
    generation: 1,
    serverRuntimeGeneration: null,
    isCurrent: () => true,
    acceptsServerGeneration: () => true,
    call: async (method: string, params: Record<string, unknown> = {}) => {
      if (method === "agent_session.get")
        return { status: "missing_session", detail: "Synthetic session" };
      if (method === "agent_conversation.latest")
        return {
          conversation_version: 1,
          pane_id: paneId,
          agent: "claude",
          agent_status: "idle",
          session_binding: "reported",
          session_fingerprint: "a".repeat(64),
          session_label: "claude session shown",
          status: "ok",
          unavailable: null,
          latest: null,
        };
      if (method === "agent_history.get")
        return history(params.cursor as { revision: number } | null);
      if (method === "agent_conversation.steps") return { steps: [] };
      if (
        method === "agent_conversation.watch" ||
        method === "agent_conversation.unwatch"
      )
        return { ok: true };
      throw new Error(`unexpected ${method}`);
    },
  });
  const pane: Pane = {
    pane_id: paneId,
    terminal_id: `terminal-${mounts}`,
    workspace_id: "Example",
    tab_id: "tab",
    focused: true,
    agent: "claude",
    agent_status: "idle",
    status: agentStatus("idle"),
    revision: 1,
  };
  const root = createRoot(container);
  root.render(<AgentChat pane={pane} active onClose={() => {}} />);
  return {
    append() {
      const mark = `step ${++step}`;
      entries = [
        ...entries,
        {
          id: `new-${step}`,
          role: "assistant",
          kind: "message",
          text: answer(step),
          sent_at: at(),
        },
      ];
      // The window keeps the newest 200 conversation entries; tool entries
      // before the first of them leave with it.
      let conversation = entries.filter(
        (entry) => entry.role !== "tool",
      ).length;
      while (conversation > CHAT_WINDOW || entries[0]?.role === "tool") {
        if (entries[0]!.role !== "tool") conversation -= 1;
        entries = entries.slice(1);
      }
      controls.forEach((handler) =>
        handler({
          type: "agent_conversation_changed",
          connection_id: "test",
          pane_id: paneId,
        }),
      );
      return mark;
    },
    unmount() {
      root.unmount();
    },
  };
}
