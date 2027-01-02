/**
 * The desk last moved to another room from Town: its new tab, which a
 * folded room draws among its first desks, and which Town scrolls into view
 * and pulses once its room shows it (useTownCanvasSearch.ts). Page memory
 * only: a reload shows the room as it always does.
 */

import { useCallback, useState } from "react";
import { tabCardKey } from "../../../../shared/terminalColor";
import type { OfficeRoom } from "../herdrOfficeProjection";
import { officeDeskKey } from "../officeRoom";

export type TownMovedDesk = {
  /** The moved desk's Town key. */
  key: string;
  /** Its tab card key, as Town admits pinned tabs (useTownOffice.ts). */
  tabKey: string;
  seq: number;
};

function townMovedDesk(
  room: Pick<OfficeRoom, "workspaceRef">,
  tabId: string,
  seq: number,
): TownMovedDesk {
  const { connectionId, nativeId } = room.workspaceRef;
  return {
    key: officeDeskKey(connectionId, tabId),
    tabKey: tabCardKey(connectionId, tabId, new Set([nativeId])),
    seq,
  };
}

export function useTownMovedDesk() {
  const [moved, setMoved] = useState<TownMovedDesk | null>(null);
  const showMoved = useCallback(
    (room: OfficeRoom, tabId: string) =>
      setMoved((last) => townMovedDesk(room, tabId, (last?.seq ?? 0) + 1)),
    [],
  );
  return { moved, showMoved };
}
