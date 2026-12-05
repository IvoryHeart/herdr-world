/**
 * Board's search (#159): the cards and rooms a query matches. Every word
 * matches, in any order, as World's search does (worldSearch.ts): a card on
 * its room, its name and each pane's searched text, task summary included,
 * so the cards agree with the results list.
 */

import {
  worldNodeSearchText,
  worldSearchWords,
  worldTextMatches,
} from "../worldSearch";
import type { BoardModel } from "./boardModel";

/** The matching card and room keys, or null when the query is empty. */
export function boardSearchMatches(model: BoardModel, query: string) {
  const words = worldSearchWords(query);
  if (!words.length) return null;
  const hit = new Set<string>();
  const spaceLabels = new Map(
    model.workspaces.map((space) => [
      space.key,
      space.label /* world-read-allow runtime_label: Published World projection */,
    ]),
  );
  for (const tab of model.tabs) {
    const text = [
      spaceLabels.get(tab.workspaceKey),
      tab.label /* world-read-allow runtime_label: Published World projection */,
      ...tab.panes.map((pane) => worldNodeSearchText(pane.leaf)),
    ]
      .join(" ")
      .toLocaleLowerCase();
    if (worldTextMatches(text, words)) {
      hit.add(tab.key);
      hit.add(tab.workspaceKey);
    }
  }
  for (const space of model.workspaces)
    if (worldTextMatches(space.label.toLocaleLowerCase(), words))
      hit.add(space.key);
  return hit;
}

/**
 * The card a chosen result goes to: a room's workspace card, or the tab card
 * that holds an agent or terminal. Null when Board draws no card for it, such
 * as a host.
 */
export function boardSearchKey(model: BoardModel, nodeId: string) {
  for (const space of model.workspaces)
    if (space.space.id === nodeId) return space.key;
  for (const tab of model.tabs)
    if (tab.panes.some((pane) => pane.leaf.id === nodeId)) return tab.key;
  return null;
}
