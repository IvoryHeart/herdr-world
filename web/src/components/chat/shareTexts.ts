/**
 * Shared files' text this browser read from World's copies (#1983): a
 * preview stays readable after its copy expires or the agent's folder
 * changes (#1975), while this page stays open. A few files at most; the
 * oldest read goes first. Presentation only: World's record of the share
 * is the replica's.
 */
const TEXTS = new Map<string, string>();
const TEXTS_KEPT = 12;

export function keepSharedText(id: string, text: string) {
  TEXTS.delete(id);
  TEXTS.set(id, text);
  while (TEXTS.size > TEXTS_KEPT) TEXTS.delete(TEXTS.keys().next().value!);
}

export const sharedText = (id: string) => TEXTS.get(id);
