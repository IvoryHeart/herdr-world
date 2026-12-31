import { useEffect, useSyncExternalStore } from "react";
import {
  readTerminalComposerDraft,
  writeTerminalComposerDraft,
} from "../../terminalComposer";

/**
 * A message written for an agent from elsewhere (an order in a spatial
 * view): it waits here, in the page's memory, until that agent's chat is
 * open and has read which conversation it shows, then goes into its message
 * box. It is never sent: only Enter there sends. The newest replaces one
 * whose chat never opened.
 */
type Prefill = { target: string; text: string };

let waiting: Prefill | null = null;
const listeners = new Set<() => void>();
const set = (next: Prefill | null) => {
  waiting = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** One terminal of one runtime generation: a later agent there never gets it. */
export const chatPrefillTarget = (at: {
  connectionId: string;
  generation: number;
  terminalId: string;
}) => JSON.stringify([at.connectionId, at.generation, at.terminalId]);

export const prefillChat = (target: string, text: string) =>
  set({ target, text });

/**
 * Puts the message waiting for `target` into the box of its open chat
 * (`draftKey`; the box shows once its conversation is read), after what is
 * already written there.
 */
export function useChatPrefill(target: string, draftKey: string) {
  const prefill = useSyncExternalStore(
    subscribe,
    () => waiting,
    () => waiting,
  );
  useEffect(() => {
    if (prefill?.target !== target) return;
    set(null);
    const draft = readTerminalComposerDraft(draftKey).trimEnd();
    writeTerminalComposerDraft(
      draftKey,
      draft ? `${draft}\n\n${prefill.text}` : prefill.text,
    );
  }, [draftKey, prefill, target]);
}
