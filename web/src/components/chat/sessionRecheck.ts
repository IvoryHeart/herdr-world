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
export const SESSION_LOST_DETAIL =
  "Herdr stopped reporting this agent's session. It reported one before, so its integration is installed; Chat reads the conversation again when the agent changes. Refresh checks now.";

// Panes this page saw bound, so a Chat opened after a reconnect still knows.
const PANE_LIMIT = 256;
const seenBound = new Set<string>();
const paneKey = (connectionId: string, paneId: string) =>
  JSON.stringify([connectionId, paneId]);

function bound(conversation: Conversation | null | undefined) {
  return !!(
    conversation &&
    (conversation.session_binding || conversation.session_fingerprint)
  );
}

/** @internal Exported for tests. */
export type SessionWitness = {
  connectionId: string;
  paneId: string;
  /** The conversation Chat shows now, if any. */
  shown: Conversation | null;
  /** The session fingerprint World's leaf or the work item carries. */
  leafFingerprint?: string | null;
  /** The session Herdr reported for the pane in World's last read. */
  paneSession?: string | null;
};

/** World saw this pane bound: in the shown conversation, its leaf or before. */
function sawBound(witness: SessionWitness): boolean {
  return (
    // Chat may still hold the previous pane's answer when its pane changes.
    (witness.shown?.pane_id === witness.paneId && bound(witness.shown)) ||
    !!witness.leafFingerprint ||
    !!witness.paneSession ||
    seenBound.has(paneKey(witness.connectionId, witness.paneId))
  );
}

export type ConversationAdmission =
  /** Show this answer. */
  | { kind: "show"; conversation: Conversation }
  /** Keep what is shown, say it is re-checking, read again after a delay. */
  | { kind: "recheck"; delayMs: number };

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
  if (bound(next) && next.status === "ok") {
    const key = paneKey(witness.connectionId, witness.paneId);
    seenBound.delete(key);
    seenBound.add(key);
    if (seenBound.size > PANE_LIMIT)
      seenBound.delete(seenBound.values().next().value!);
  }
  if (
    next.status !== "unavailable" ||
    next.unavailable?.reason !== "no_session" ||
    // A named binding without its record is a real error, shown as is.
    bound(next) ||
    !sawBound(witness)
  )
    return { kind: "show", conversation: next };
  const delayMs = SESSION_RECHECK_DELAYS_MS[attempt];
  if (delayMs !== undefined) return { kind: "recheck", delayMs };
  // Still none after every re-check: say so, without the install advice
  // meant for a pane that never reported a session.
  return {
    kind: "show",
    conversation: {
      ...next,
      unavailable: { reason: "session_lost", detail: SESSION_LOST_DETAIL },
    },
  };
}

/**
 * Chat's admission of conversation answers for one connection and pane:
 * `admit` returns the conversation to show, or null while it re-checks a
 * transient `no_session`; `reread` (set by the caller) runs each re-check.
 */
export function useSessionRecheck(
  connectionId: string,
  paneId: string,
  leafFingerprint: string | null | undefined,
  paneSession: string | null | undefined,
) {
  const [rechecking, setRechecking] = useState(false);
  const state = useRef({ attempt: 0, timer: undefined as number | undefined });
  const witness = useRef({ leafFingerprint, paneSession });
  witness.current = { leafFingerprint, paneSession };
  const reread = useRef<() => void>(() => undefined);
  useEffect(() => {
    const current = state.current;
    current.attempt = 0;
    setRechecking(false);
    return () => {
      clock.clearTimeout(current.timer);
      current.timer = undefined;
    };
  }, [connectionId, paneId]);
  const admit = useCallback(
    (next: Conversation, shown: Conversation | null) => {
      const current = state.current;
      const admitted = admitConversation(
        next,
        { connectionId, paneId, shown, ...witness.current },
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
      current.attempt = 0;
      setRechecking(false);
      return admitted.conversation;
    },
    [connectionId, paneId],
  );
  return { admit, rechecking, reread };
}

/** @internal Forget the panes this page saw bound (tests). */
export function forgetSeenBound() {
  seenBound.clear();
}
