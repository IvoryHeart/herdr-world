/**
 * What the one search box asks of the map it is opened over (SpatialPlay.tsx
 * offers it while Town or the World view shows): to look at a result as the
 * highlight moves, to select a chosen one, and what the selection can do.
 */

import type { ShortcutId } from "../../../shortcutBindings";
import type { WorldSearchResult } from "../../worldSearch";

export type PlaySearch = {
  /** Whether the map can select it: an agent or a room it draws. */
  takes(result: WorldSearchResult): boolean;
  /** Brings the camera to it; the selection stays as it is. */
  look(result: WorldSearchResult): void;
  /** Selects it and brings the camera to it. */
  choose(result: WorldSearchResult): void;
  /** After a choice the card has the focus; false when none was made. */
  focus(): boolean;
  /** The selected thing and its actions, or null. */
  selected(): {
    name: string;
    actions: readonly {
      id: string;
      label: string;
      shortcut: ShortcutId;
      why: string | null;
      run(): void;
    }[];
  } | null;
};

let offered: PlaySearch | null = null;

export const playSearch = {
  get: () => offered,
  /** Offers the map; the returned function takes it back. */
  offer(next: PlaySearch) {
    offered = next;
    return () => {
      if (offered === next) offered = null;
    };
  },
};
