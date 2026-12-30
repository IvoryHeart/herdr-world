import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ConnectionClient } from "../api";
import { clock } from "../clock";
import type { Conversation } from "../components/chat/types";
import { watchConversation } from "../conversationWatch";
import { connectionSnapshot, store } from "../store";
import type { Pane } from "../types";
import { useEffectCallback } from "../useEffectCallback";
import { harnessLabel } from "./agentProfiles";
import { worldRuntimeStore } from "./runtimeStore";
import {
  chatOpeningPane,
  type WorldInspectorConversation,
} from "./worldTerminalPresentation";

/**
 * How long a window opening on Chat shows Chat's placeholders while its
 * first read is out, before it shows Terminal. A bound conversation reads
 * well inside it; a slower read still switches the window to Chat when it
 * lands, as before.
 */
const CHAT_OPENING_WAIT_MS = 3_000;

/**
 * A window opening on Chat: it waits on Terminal (`awaitChatSession`) until
 * the agent's conversation reads, then switches to Chat unless a view was
 * chosen by hand. Until its first read answers it shows Chat's placeholders
 * (`chatPending`), so a readable agent opens straight on Chat (#1847).
 */
export function useChatOpening({
  conversation,
  historyPane,
  target,
  client: baseConnectionClient,
  patchConversation,
}: {
  conversation: WorldInspectorConversation;
  historyPane: Pane | undefined;
  target: Element | null;
  client: ConnectionClient;
  patchConversation(
    change: Partial<WorldInspectorConversation>,
    options?: { preserveFocus: boolean },
  ): void;
}) {
  const cancelChatOpen = useRef(() => {});
  const updateChatOpening = useEffectCallback(patchConversation);
  const openingReplaced =
    historyPane &&
    (historyPane.terminal_id !== conversation.terminalId ||
      historyPane.agent !== conversation.context.agent);
  const awaitingChat =
    Boolean(target) &&
    conversation.awaitChatSession === true &&
    conversation.view === "terminal" &&
    conversation.availableViews.includes("history") &&
    Boolean(historyPane) &&
    !openingReplaced;
  const reportedSession = historyPane?.agent_session?.value ?? null;
  // When this window began waiting for its Chat, and whether it has learned
  // that Chat cannot open yet (presentation only). Until it knows, the
  // window shows Chat's placeholders, not Terminal (#1847): an agent whose
  // conversation reads at once opens straight on Chat.
  const [awaitSince, setAwaitSince] = useState(0);
  const [chatRefused, setChatRefused] = useState(false);
  if (awaitingChat && !awaitSince) setAwaitSince(clock.now());
  if (!awaitingChat && awaitSince) setAwaitSince(0);
  if (!awaitingChat && chatRefused) setChatRefused(false);
  useEffect(() => {
    if (!awaitingChat || chatRefused || !awaitSince) return;
    const timer = clock.setTimeout(
      () => setChatRefused(true),
      Math.max(0, awaitSince + CHAT_OPENING_WAIT_MS - clock.now()),
    );
    return () => clock.clearTimeout(timer);
  }, [awaitingChat, chatRefused, awaitSince]);
  const chatPending =
    awaitingChat && !chatRefused && !!historyPane?.agent?.trim();
  const waitingName =
    conversation.context.label ||
    harnessLabel(conversation.context.agent ?? "") ||
    "the agent";
  useLayoutEffect(() => {
    if (conversation.awaitChatSession && openingReplaced) {
      updateChatOpening({ awaitChatSession: false });
      return;
    }
    if (!awaitingChat || !conversation.paneId) return;
    let current = true,
      pending = false,
      again = false;
    cancelChatOpen.current = () => {
      current = false;
    };
    const currentPane = () =>
      chatOpeningPane(
        conversation,
        connectionSnapshot(store.get(), conversation.connectionId).panes,
        worldRuntimeStore.get().connections,
      );
    const read = async () => {
      if (!current || !baseConnectionClient.isCurrent() || !currentPane())
        return;
      if (pending) {
        again = true;
        return;
      }
      pending = true;
      try {
        const reply = (await baseConnectionClient.call(
          "agent_conversation.latest",
          { pane_id: conversation.paneId },
        )) as Conversation | null;
        const pane = currentPane();
        if (
          current &&
          !again &&
          baseConnectionClient.isCurrent() &&
          pane &&
          reply?.conversation_version === 1 &&
          reply.pane_id === conversation.paneId &&
          reply.status === "ok" &&
          reply.unavailable === null &&
          // A title binding that names no thread yet reads "ok", but Chat has no
          // conversation to show and cannot tell where a message would go.
          !(reply.session_binding === "title" && !reply.session_fingerprint) &&
          (reply.session_binding !== "reported" ||
            !conversation.agentSessionFingerprint ||
            reply.session_fingerprint === conversation.agentSessionFingerprint)
        ) {
          current = false;
          updateChatOpening(
            { view: "history", awaitChatSession: undefined },
            { preserveFocus: true },
          );
        }
      } catch {
        /* Show Terminal; manual Chat owns its error presentation. */
      } finally {
        // A read that did not open Chat says it cannot open yet: Terminal.
        if (current && !again) setChatRefused(true);
        pending = false;
        if (again) {
          again = false;
          void read();
        }
      }
    };
    const stop = watchConversation(
      baseConnectionClient,
      conversation.paneId,
      () => void read(),
    );
    void read();
    return () => {
      current = false;
      stop();
    };
  }, [
    awaitingChat,
    openingReplaced,
    conversation.awaitChatSession,
    baseConnectionClient,
    conversation.connectionId,
    conversation.runtimeGeneration,
    conversation.workspaceId,
    conversation.tabId,
    conversation.paneId,
    conversation.terminalId,
    conversation.context.agent,
    conversation.agentSessionFingerprint,
    reportedSession,
    updateChatOpening,
  ]);
  return {
    awaitingChat,
    chatPending,
    waitingName,
    cancelChatOpen: () => cancelChatOpen.current(),
  };
}
