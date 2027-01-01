import {
  appendTerminalComposerDraft,
  terminalComposerDraftKeyIsActive,
} from "../../terminalComposer";

/**
 * Text World hands to an agent's Chat ("Ask agent to fix"). Only Chat knows
 * which conversation its message box is for, and so its draft's key: the text
 * waits here, in memory, until that box opens and takes it. It is put after
 * what is typed there and never sent.
 */
type ChatTarget = {
  connectionId: string;
  generation: number;
  paneId: string;
  terminalId: string;
};

const waiting = new Map<string, string>();
const boxes = new Map<string, Set<() => void>>();

const keyOf = (target: ChatTarget) =>
  JSON.stringify([
    target.connectionId,
    target.generation,
    target.terminalId,
    target.paneId,
  ]);

export function handToChat(target: ChatTarget, text: string): void {
  const key = keyOf(target);
  const before = waiting.get(key);
  waiting.set(key, before ? `${before}\n\n${text}` : text);
  for (const take of boxes.get(key) ?? []) take();
}

/** An open message box takes what waits for it, now and while it is open. */
export function takeChatHandoffs(
  target: ChatTarget,
  draftKey: string,
): () => void {
  const key = keyOf(target);
  const take = () => {
    const text = waiting.get(key);
    if (text === undefined || !terminalComposerDraftKeyIsActive(draftKey))
      return;
    waiting.delete(key);
    appendTerminalComposerDraft(draftKey, text);
  };
  const open = boxes.get(key) ?? new Set();
  open.add(take);
  boxes.set(key, open);
  take();
  return () => {
    open.delete(take);
    if (!open.size && boxes.get(key) === open) boxes.delete(key);
  };
}
