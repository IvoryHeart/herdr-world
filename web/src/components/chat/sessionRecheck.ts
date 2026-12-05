import { useCallback, useEffect, useRef, useState } from "react";
import { clock } from "../../clock";
import type { Conversation } from "./types";

/**
 * Herdr can briefly answer a bound pane without its agent session (seen
 * after a reconnect while the service was busy, #1669). That answer is
 * transient for a pane World saw bound: Chat keeps the last conversation,
 * says it is re-checking and reads again after each of these delays. The
 * integration-install advice is only for a pane that never reported one.
 * @internal Exported for tests.
 */
export const SESSION_RECHECK_DELAYS_MS = [1500, 3000, 6000, 12000] as const;

/** @internal Exported for tests. */
export const SESSION_LOST_NOTE =
  "Herdr still reports no session for this agent, so this is the last conversation read. Chat reads it again when the agent changes; Refresh checks now.";

/** @internal Exported for tests. */
export const SESSION_LOST_DETAIL =
  "Herdr stopped reporting this agent's session, which it reported before. Chat reads the conversation again when the agent changes; Refresh checks now.";

function bound(conversation: Conversation) {
  return !!(conversation.session_binding || conversation.session_fingerprint);
}

/**
 * The bound answer Chat shows, qualified by the connection, runtime
 * generation, pane and agent it was read from: a runtime restart that reuses
 * the pane ID, or another agent in the pane, is not the same occupant.
 * @internal Exported for tests.
 */
export type ShownBinding = {
  connectionId: string;
  runtimeGeneration: number | null;
  paneId: string;
  agent: string | null;
};

/** @internal Exported for tests. */
export type SessionWitness = Omit<ShownBinding, "agent"> & {
  /** The bound conversation Chat shows now, if any. */
  shown: ShownBinding | null;
  /** The session fingerprint World publishes on the pane's leaf. */
  leafFingerprint?: string | null;
};

/** Chat shows a bound answer from this same occupant. */
function shownBound(next: Conversation, witness: SessionWitness): boolean {
  const shown = witness.shown;
  return (
    !!shown &&
    shown.connectionId === witness.connectionId &&
    shown.runtimeGeneration === witness.runtimeGeneration &&
    shown.paneId === witness.paneId &&
    shown.paneId === next.pane_id &&
    shown.agent === next.agent
  );
}

export type ConversationAdmission =
  /** Show this answer. */
  | { kind: "show"; conversation: Conversation }
  /** Keep what is shown, say it is re-checking, read again after a delay. */
  | { kind: "recheck"; delayMs: number }
  /** Re-checks are spent: keep what is shown and say it is the last read. */
  | { kind: "keep" };

/**
 * What Chat does with a conversation answer. `attempt` counts the re-checks
 * already made for this pane since its last bound answer.
 * @internal Exported for tests; Chat uses `useSessionRecheck`.
 */
export function admitConversation(
  next: Conversation,
  witness: SessionWitness,
  attempt: number,
): ConversationAdmission {
  const kept = shownBound(next, witness);
  if (
    next.status !== "unavailable" ||
    next.unavailable?.reason !== "no_session" ||
    // A named binding without its record is a real error, shown as is.
    bound(next) ||
    // World saw this pane bound: its published leaf, or the answer shown.
    !(witness.leafFingerprint || kept)
  )
    return { kind: "show", conversation: next };
  const delayMs = SESSION_RECHECK_DELAYS_MS[attempt];
  if (delayMs !== undefined) return { kind: "recheck", delayMs };
  // Still none after every re-check. A conversation still shown stays shown;
  // with none, say so without the install advice meant for a pane that never
  // reported a session.
  if (kept) return { kind: "keep" };
  return {
    kind: "show",
    conversation: {
      ...next,
      unavailable: { reason: "session_lost", detail: SESSION_LOST_DETAIL },
    },
  };
}

/**
 * Chat's admission of conversation answers for one connection, runtime
 * generation and pane: `admit` returns the conversation to show, or null
 * while it keeps what is shown; `reread` (set by the caller) runs each
 * re-check. The evidence is this Chat's own shown answer and World's
 * published leaf fingerprint; nothing outlives the Chat.
 */
export function useSessionRecheck(
  connectionId: string,
  runtimeGeneration: number | null,
  paneId: string,
  leafFingerprint: string | null | undefined,
) {
  const [rechecking, setRechecking] = useState(false);
  const [lost, setLost] = useState(false);
  const state = useRef({
    attempt: 0,
    timer: undefined as number | undefined,
    shown: null as ShownBinding | null,
  });
  const leaf = useRef(leafFingerprint);
  leaf.current = leafFingerprint;
  const reread = useRef<() => void>(() => undefined);
  useEffect(() => {
    const current = state.current;
    current.attempt = 0;
    current.shown = null;
    setRechecking(false);
    setLost(false);
    return () => {
      clock.clearTimeout(current.timer);
      current.timer = undefined;
    };
  }, [connectionId, runtimeGeneration, paneId]);
  const admit = useCallback(
    (next: Conversation) => {
      const current = state.current;
      const admitted = admitConversation(
        next,
        {
          connectionId,
          runtimeGeneration,
          paneId,
          shown: current.shown,
          leafFingerprint: leaf.current,
        },
        current.attempt,
      );
      clock.clearTimeout(current.timer);
      current.timer = undefined;
      if (admitted.kind === "recheck") {
        current.attempt += 1;
        setRechecking(true);
        current.timer = clock.setTimeout(() => {
          current.timer = undefined;
          reread.current();
        }, admitted.delayMs);
        return null;
      }
      setRechecking(false);
      if (admitted.kind === "keep") {
        setLost(true);
        return null;
      }
      const shown = admitted.conversation;
      current.attempt = 0;
      current.shown =
        shown.status === "ok" && bound(shown) && shown.pane_id === paneId
          ? { connectionId, runtimeGeneration, paneId, agent: shown.agent }
          : null;
      setLost(false);
      return shown;
    },
    [connectionId, runtimeGeneration, paneId],
  );
  return { admit, rechecking, lost, reread };
}
