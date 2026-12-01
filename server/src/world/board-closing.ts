import { planBoardPatch } from "./board-plan";
import { pruneGoneAppearance } from "./appearance-prune";
import { serverLogger } from "../utils/logger";
import { checkAnchor } from "./board-anchor";
import { tabClosedOps, type BoardStorePort } from "./board-store";
import { closesTerminals, pruneGoneInterest } from "./interest-prune";

/** A host's current runtime, as the board's close handling reads it. */
type Host = {
  call: (method: string, params: Record<string, unknown>) => Promise<unknown>;
  isCurrent: () => boolean;
  changed: (revision: number) => void;
  /** World's place record for a room or tab the runtime proved closed. */
  placeClosed?: (kind: "room" | "tab", nativeId: string) => Promise<unknown>;
};

/**
 * What Board's saved state does after Herdr closes something on a host's
 * current runtime: a closed tab's colour and desk pin close (World keeps them
 * under a closed key, hidden), and mute or focus records for terminals that
 * are gone go. Appearance closes only when a complete current native read
 * proves all its terminal witnesses are gone.
 */
export function afterHerdrClose(
  board: BoardStorePort,
  connectionId: string,
  eventName: string | null | undefined,
  event: unknown,
  host: Host,
) {
  const name = eventName?.replaceAll("_", ".");
  const data = (
    event as { data?: { tab_id?: unknown; workspace_id?: unknown } }
  ).data;
  const closedTab = name === "tab.closed" ? data?.tab_id : undefined;
  const closedRoom =
    name === "workspace.closed" ? data?.workspace_id : undefined;
  if (closesTerminals(eventName))
    return (async () => {
      if (typeof closedTab === "string" && closedTab) {
        await dropClosedTabSettings(board, connectionId, closedTab, host);
        await closePlace(host, "tab", closedTab);
      }
      if (typeof closedRoom === "string" && closedRoom)
        await closePlace(host, "room", closedRoom);
      await pruneGoneAppearance(board, connectionId, host);
      await pruneGoneInterest(board, connectionId, host);
    })().catch((error) =>
      serverLogger.warn("Board could not prune closed terminal appearance", {
        detail: String(error),
      }),
    );
}

/** A room's or tab's place ends once a current read proves it absent. */
async function closePlace(host: Host, kind: "room" | "tab", nativeId: string) {
  if (!host.placeClosed || !host.isCurrent()) return;
  const anchor = await checkAnchor(host.call, {
    kind: kind === "room" ? "workspace" : "tab",
    native_id: nativeId,
    isCurrent: host.isCurrent,
  });
  if (anchor.state === "absent" && host.isCurrent())
    await host.placeClosed(kind, nativeId);
}

async function dropClosedTabSettings(
  board: BoardStorePort,
  connectionId: string,
  tabId: string,
  { call, isCurrent, changed }: Host,
) {
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (!isCurrent()) return;
      const before = board.get();
      const { colors, desk_pins: pins } = before.layout;
      const saved = (key: string) => Boolean(colors[key] || pins[key]);
      const plain = saved(`${connectionId}:${tabId}`);
      if (!plain && !saved(`${connectionId}:tab:${tabId}`)) return;
      if (
        (await checkAnchor(call, { kind: "tab", native_id: tabId, isCurrent }))
          .state !== "absent"
      )
        return;
      const absent =
        plain &&
        (
          await checkAnchor(call, {
            kind: "workspace",
            native_id: tabId,
            isCurrent,
          })
        ).state === "absent";
      if (!isCurrent()) return;
      const ops = tabClosedOps(before, connectionId, tabId, absent);
      if (!ops.length) return;
      const patched = await board.patchIf(
        before.revision,
        planBoardPatch([ops], () => (isCurrent() ? ops : null)),
      );
      if (patched) {
        changed(patched.revision);
        return;
      }
    }
  } catch (error) {
    serverLogger.warn("Board could not drop a closed tab's colour or pin", {
      detail: String(error),
    });
  }
}
