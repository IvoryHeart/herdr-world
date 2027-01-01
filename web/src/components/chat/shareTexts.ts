/**
 * Shared files' text this browser read from World's copies (#1983): a
 * preview stays readable after its copy expires or the agent's folder
 * changes (#1975), while this page stays open. A share Chat shows (its
 * card or viewer) holds its text; only texts nothing holds count toward
 * the few kept, and the oldest read of those goes first. Presentation
 * only: World's record of the share is the replica's.
 */
const TEXTS = new Map<string, string>();
const HOLDS = new Map<string, number>();
const TEXTS_KEPT = 12;

function trim() {
  let unheld = 0;
  for (const id of TEXTS.keys()) if (!HOLDS.has(id)) unheld++;
  for (const id of [...TEXTS.keys()]) {
    if (unheld <= TEXTS_KEPT) return;
    if (HOLDS.has(id)) continue;
    TEXTS.delete(id);
    unheld--;
  }
}

export function keepSharedText(id: string, text: string) {
  TEXTS.delete(id);
  TEXTS.set(id, text);
  trim();
}

export const sharedText = (id: string) => TEXTS.get(id);

/**
 * Keeps the share's text, read now or later, while Chat shows it; the
 * returned function lets it go again.
 */
export function holdSharedText(id: string): () => void {
  HOLDS.set(id, (HOLDS.get(id) ?? 0) + 1);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    const count = (HOLDS.get(id) ?? 1) - 1;
    if (count > 0) HOLDS.set(id, count);
    else HOLDS.delete(id);
    trim();
  };
}
