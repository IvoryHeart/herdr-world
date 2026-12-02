import type { AgentSessionIdentity } from "../types";
import type { InspectorView } from "../workspaceResource";
import type { WorldObject, WorldObjectNode } from "./worldObject";
import type { WorldInspectorConversation } from "./worldTerminalPresentation";
import {
  reconcileWorldInspectorConversation,
  worldInspectorWindowId,
} from "./worldTerminalPresentation";
import { requestChatInputFocus } from "../chatFocus";
import { clock } from "../clock";
import { store } from "../store";
import { focusWorldNode } from "./worldInspectorSelection";
import { takeInspectorFocusFailure } from "./inspectorFocusTrial";

/** Local presentation admits first; existing runtime authority remains in focusWorldNode. */
export function createInspectorOpening({
  intentRequestRef,
  inspectorConversationsRef,
  focusRequestsRef,
  onInspectorConversationsChange,
  setIntentError,
  setIntentOpening,
  bindSelectionIntentAbort,
  aggregateWorld,
  conversationFor,
  setSelection,
  raiseInspector,
  revealInspector,
  focusInspectorTerminal,
}: {
  intentRequestRef: { current: number };
  inspectorConversationsRef: { current: readonly WorldInspectorConversation[] };
  focusRequestsRef: { current: Map<string, number> };
  onInspectorConversationsChange(next: WorldInspectorConversation[]): void;
  setIntentError(error: string | null): void;
  setIntentOpening(opening: boolean): void;
  bindSelectionIntentAbort(
    signal: AbortSignal | undefined,
    requestId: number,
  ): () => void;
  aggregateWorld: WorldObject;
  conversationFor(
    node: WorldObjectNode,
    view: InspectorView | null,
  ): WorldInspectorConversation | null;
  setSelection(node: WorldObjectNode | null): void;
  raiseInspector(id: string): void;
  revealInspector(id: string): void;
  focusInspectorTerminal(id: string): void;
}) {
  const sameFocusTarget = (
    candidate: WorldInspectorConversation,
    conversation: WorldInspectorConversation,
  ) =>
    worldInspectorWindowId(candidate) ===
      worldInspectorWindowId(conversation) &&
    candidate.paneId === conversation.paneId &&
    candidate.terminalId === conversation.terminalId &&
    candidate.context.agent === conversation.context.agent &&
    (!conversation.agentSessionFingerprint ||
      candidate.agentSessionFingerprint ===
        conversation.agentSessionFingerprint);

  // Let the admitted frame reach paint before starting any runtime work.
  // Two frame callbacks leave a paint opportunity between them.
  const focusPresentedInspector = async (
    conversation: WorldInspectorConversation,
    node: WorldObjectNode,
    requestId: number,
    signal?: AbortSignal,
    agentSession?: string | AgentSessionIdentity,
  ) => {
    const windowId = worldInspectorWindowId(conversation);
    focusRequestsRef.current.set(windowId, requestId);
    const current = () =>
      !signal?.aborted &&
      intentRequestRef.current === requestId &&
      inspectorConversationsRef.current.some((candidate) =>
        sameFocusTarget(candidate, conversation),
      );
    try {
      await new Promise<void>((resolve) =>
        clock.requestAnimationFrame(() =>
          clock.requestAnimationFrame(() => resolve()),
        ),
      );
      if (!current()) throw new Error("Inspector activation was superseded");
      if (takeInspectorFocusFailure())
        throw new Error(
          "Synthetic preview focus failure. Reopen the agent to try again.",
        );
      await focusWorldNode(node, store, agentSession, current);
    } catch (cause) {
      if (current()) showFocusError(conversation, cause);
      throw cause;
    } finally {
      // Supersession cancels runtime authority, not this window's cleanup.
      // A retry in the same window owns its own pending state, even after render.
      if (focusRequestsRef.current.get(windowId) === requestId) {
        focusRequestsRef.current.delete(windowId);
        const previous = inspectorConversationsRef.current;
        const next = previous.map((candidate) =>
          sameFocusTarget(candidate, conversation) && candidate.focusPending
            ? {
                ...candidate,
                focusPending: false,
                focusedListAdmissionAt: clock.monotonic(),
              }
            : candidate,
        );
        if (next.some((candidate, index) => candidate !== previous[index])) {
          inspectorConversationsRef.current = next;
          onInspectorConversationsChange(next);
        }
      }
    }
  };
  const showFocusError = (
    conversation: WorldInspectorConversation,
    cause: unknown,
  ) => {
    const next = inspectorConversationsRef.current.map((candidate) =>
      sameFocusTarget(candidate, conversation)
        ? {
            ...candidate,
            focusPending: false,
            focusedListAdmissionAt: clock.monotonic(),
            focusError: cause instanceof Error ? cause.message : String(cause),
          }
        : candidate,
    );
    inspectorConversationsRef.current = next;
    onInspectorConversationsChange(next);
  };

  const focusFloatingInspector = async (
    conversation: WorldInspectorConversation,
    focusTarget = true,
    requestedView?: InspectorView,
    selectedNode?: WorldObjectNode,
    signal?: AbortSignal,
    reveal = true,
  ): Promise<boolean> => {
    if (signal?.aborted) return false;
    const target =
      selectedNode ?? aggregateWorld.nodeById.get(conversation.nodeId);
    if (!target) throw new Error("This Inspector is no longer available");
    const requestId = focusTarget
      ? intentRequestRef.current + 1
      : intentRequestRef.current;
    if (focusTarget) {
      intentRequestRef.current = requestId;
      setIntentError(null);
      setIntentOpening(true);
    }
    const unbindAbort = focusTarget
      ? bindSelectionIntentAbort(signal, requestId)
      : () => {};
    const chatFocusIntent =
      focusTarget && (requestedView ?? conversation.view) === "history"
        ? requestChatInputFocus(
            () => intentRequestRef.current === requestId && !signal?.aborted,
          )
        : null;
    let focusAdmitted = false;
    try {
      if (signal?.aborted || intentRequestRef.current !== requestId)
        return false;
      const current = inspectorConversationsRef.current;
      const observedConversation = current.find(
        (candidate) =>
          worldInspectorWindowId(candidate) ===
          worldInspectorWindowId(conversation),
      );
      if (!observedConversation) return false;
      const observed = conversationFor(target, requestedView ?? null);
      if (!observed) return false;
      const reconciled = reconcileWorldInspectorConversation(
        observedConversation,
        observed,
      );
      const viewed =
        requestedView && reconciled.availableViews.includes(requestedView)
          ? {
              ...reconciled,
              view: observed.view,
              awaitChatSession: observed.awaitChatSession,
            }
          : reconciled;
      const currentConversation = focusTarget
        ? {
            ...viewed,
            chatFocusIntent,
            focusError: undefined,
            focusPending: focusTarget,
          }
        : viewed;
      if (currentConversation !== observedConversation) {
        const nextConversations = current.map((candidate) =>
          worldInspectorWindowId(candidate) ===
          worldInspectorWindowId(conversation)
            ? currentConversation
            : candidate,
        );
        inspectorConversationsRef.current = nextConversations;
        onInspectorConversationsChange(nextConversations);
      }
      focusAdmitted = true;
      setSelection(target);
      raiseInspector(worldInspectorWindowId(conversation));
      if (focusTarget && reveal) {
        revealInspector(worldInspectorWindowId(conversation));
      }
      if (focusTarget && currentConversation.view === "terminal") {
        focusInspectorTerminal(worldInspectorWindowId(conversation));
      }
      if (focusTarget)
        await focusPresentedInspector(
          currentConversation,
          target,
          requestId,
          signal,
        );
      return true;
    } catch (cause) {
      if (intentRequestRef.current === requestId) {
        setIntentError(cause instanceof Error ? cause.message : String(cause));
      }
      throw cause;
    } finally {
      if (!focusAdmitted) chatFocusIntent?.cancel();
      unbindAbort();
      if (focusTarget && intentRequestRef.current === requestId) {
        setIntentOpening(false);
      }
    }
  };

  return { focusPresentedInspector, focusFloatingInspector };
}
