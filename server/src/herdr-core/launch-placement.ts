import {
  appIntentIds,
  appSpaceId,
  captionAppPlacement,
  CoreLayoutPartial,
  CoreLayoutRefused,
  type CoreLayoutLease,
  editAppDocument,
  serializeCoreLayout,
} from "./app-layout-edit";
import { CoreOperationFence } from "./fence";
import { coreSpaceWorkspaceId } from "./room-identity";
import { type CoreRoomKind, corePlaceOfRecord, coreRoomOf } from "./topology";

export type LaunchedDesk = {
  /** The room the launch was asked for, as World's read model names it. */
  room: CoreRoomKind;
  workspaceId: string;
  address: string;
  /** World's ID for the new tab; the app tab is `world-<tabId>`. */
  tabId: string;
  tabLabel: string;
  /** The folder the launch started in, and the one core reported. */
  cwd: string | undefined;
  recordCwd: unknown;
};

/**
 * Adopts a terminal World just started into Herdr's shared app document, as
 * a desk of its own in the room it was started in, and reads back where it
 * shows. An app space gains a tab. A folder or unplaced room is not in the
 * document yet: the same write turns it into one new space, its terminals
 * coming along as one desk as they do when a move joins it, so the new desk
 * sits beside them instead of in a second room of the same name (#1841).
 * A resident another editor placed meanwhile stays where it was put.
 */
export async function placeLaunchedDesk(
  lease: CoreLayoutLease,
  desk: LaunchedDesk,
): Promise<{
  place: { workspaceId: string; tabId: string };
  notPlaced: string | null;
}> {
  const { room, address, cwd } = desk;
  const ids = appIntentIds();
  const spaceId = room.kind === "app" ? room.space.id : appSpaceId();
  const appTab = `world-${desk.tabId}`;
  const app = lease.runtime.appLayout.layout;
  const terminals = lease.runtime.core.mirror.terminals();
  const residents =
    room.kind === "app"
      ? []
      : terminals
          .map((terminal) => terminal.address)
          .filter(
            (resident) =>
              resident !== address &&
              coreRoomOf(terminals, resident, app) === desk.workspaceId,
          );
  const residentTab = appSpaceId();
  const residentIds = residents.map(() => appIntentIds());
  // The residents the last attempt adopted: only they are kept and captioned.
  let adopted: string[] = [];
  // Where it shows: before the write, then as read back after it.
  let place = corePlaceOfRecord({ address, cwd: desk.recordCwd ?? cwd }, app);
  try {
    const program = CoreOperationFence.admit(lease, address, null, {
      foreground: false,
    });
    const layout = await serializeCoreLayout(lease, () =>
      editAppDocument(
        lease,
        (initial) => {
          if (room.kind === "app" && !initial.space(spaceId))
            throw new CoreLayoutRefused("The requested space disappeared.");
          return (document) => {
            if (room.kind === "app" && !document.space(spaceId))
              throw new CoreLayoutRefused("The requested space disappeared.");
            const at = document.place(address);
            if (at && (at.space !== spaceId || at.tab !== appTab))
              throw new CoreLayoutRefused(
                "Herdr already adopted the new terminal elsewhere.",
              );
            adopted = residents.filter(
              (resident) => document.place(resident) === null,
            );
            for (const resident of adopted)
              document.adopt(
                spaceId,
                residentTab,
                resident,
                residentIds[residents.indexOf(resident)]!,
                "",
                "",
                cwd ?? "",
              );
            document.adopt(
              spaceId,
              appTab,
              address,
              ids,
              desk.tabLabel,
              // No placeholder space name: Herdr names it from its folder.
              "",
              typeof desk.recordCwd === "string" ? desk.recordCwd : cwd,
            );
          };
        },
        [...residents, address],
        () => [...adopted, address],
      ),
    );
    program.check("publication");
    place = corePlaceOfRecord({ address, cwd }, layout);
    const workspaceId = coreSpaceWorkspaceId(spaceId);
    if (
      place.workspaceId !== workspaceId ||
      place.tabId !== `${workspaceId}:tab:${appTab}`
    )
      throw new CoreLayoutPartial(
        "The new desk changed in Herdr before readback.",
      );
    await captionAppPlacement(lease, [...adopted, address], layout, () =>
      program.check("dispatch"),
    );
    return { place, notPlaced: null };
  } catch (error) {
    return {
      place,
      notPlaced: `Started, but shared placement did not finish: ${(error as Error).message}`,
    };
  }
}
