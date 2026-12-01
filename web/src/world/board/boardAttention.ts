import type { BoardTab } from "./boardModel";

/**
 * Native Board order, including panes beyond the currently rendered viewport,
 * over the leaves World says need you (`needsYouLeafIds`): a placed question
 * or a blocked agent World published. Board only skips what it cannot open.
 */
export function nextBoardAttention(
  tabs: readonly BoardTab[],
  selectedId: string | null,
  needsYou: { has(id: string): boolean },
) {
  let first: { tab: BoardTab; pane: BoardTab["panes"][number] } | null = null;
  let afterCurrent = false;
  for (const tab of tabs) {
    for (const pane of tab.panes) {
      if (
        tab.actionable &&
        !tab.stale &&
        pane.leaf.actionable &&
        !pane.leaf.stale &&
        needsYou.has(pane.leaf.id)
      ) {
        const candidate = { tab, pane };
        if (afterCurrent || selectedId === null) return candidate;
        first ??= candidate;
      }
      // Keep the cursor's position even after its question has been answered.
      if (pane.leaf.id === selectedId) afterCurrent = true;
    }
  }
  return first;
}
