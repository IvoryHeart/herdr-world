import type { MoveOutcome } from "../world/desk-move";
import {
  appIntentIds,
  appSpaceId,
  captionAppPlacement,
  CoreLayoutPartial,
  CoreLayoutRefused,
  editAppDocument,
  serializeCoreLayout,
  type CoreLayoutLease,
} from "./app-layout-edit";
import { CoreOperationFence } from "./fence";
import { corePlaceOfRecord } from "./topology";
import { coreSpaceWorkspaceId } from "./room-identity";

export type CoreMoveRequest = {
  kind: "desk" | "pane";
  tab_id: string;
  pane_id?: string;
  workspace_id: string;
  expected_source_workspace_id?: string;
  allow_close_room?: boolean;
};

/** World moves the shared object, on the admitted connection and programs. */
export async function moveCore(
  lease: CoreLayoutLease,
  request?: CoreMoveRequest,
): Promise<MoveOutcome> {
  try {
    if (!request)
      throw new CoreLayoutRefused("Name the desk and its destination.");
    const fence = CoreOperationFence.admit(lease);
    const [{ panes }, { tabs }, { workspaces }] = await Promise.all([
      lease.runtime.operations.listTerminals(),
      lease.runtime.operations.listTabs(),
      lease.runtime.operations.listWorkspaces(),
    ]);
    const selected = (panes ?? []).filter((p) =>
      request.kind === "desk"
        ? p.tab_id === request.tab_id
        : p.pane_id === request.pane_id,
    );
    if (!selected.length)
      throw new CoreLayoutRefused(
        "The desk has changed. Look again before moving it.",
      );
    const sourceWorkspace = String(selected[0]!.workspace_id);
    const sourceTab = String(selected[0]!.tab_id);
    if (
      request.expected_source_workspace_id !== undefined &&
      request.expected_source_workspace_id !== sourceWorkspace
    )
      throw new CoreLayoutRefused(
        "The desk changed rooms since you read it; look again.",
      );
    if (
      request.kind === "desk" &&
      request.allow_close_room === false &&
      (tabs ?? []).filter((t) => t.workspace_id === sourceWorkspace).length <= 1
    )
      return {
        status: "refused",
        reason: "room_would_close",
        message:
          "Moving the last desk closes its room; use --allow-close-room to confirm.",
      };

    const sources = selected.map((p) => String(p.pane_id));
    const targetTab =
      request.kind === "pane"
        ? (tabs ?? []).find((t) => t.tab_id === request.tab_id)
        : null;
    const targetWorkspace =
      request.kind === "pane"
        ? String(targetTab?.workspace_id ?? "")
        : request.workspace_id;
    if (!(workspaces ?? []).some((w) => w.workspace_id === targetWorkspace))
      throw new CoreLayoutRefused("The destination room disappeared.");
    if (request.kind === "desk" && sourceWorkspace === targetWorkspace)
      return {
        status: "refused",
        reason: "same_room",
        message: "The desk is already in that room.",
      };
    if (request.kind === "pane" && sourceTab === request.tab_id)
      return {
        status: "refused",
        reason: "same_room",
        message: "The agent is already at that desk.",
      };
    const observed = lease.runtime.appLayout.layout;
    const sourceSpace = observed?.spaces.find(
      (s) => coreSpaceWorkspaceId(s.id) === sourceWorkspace,
    );
    const sourceAppTab = sourceSpace?.tabs.find(
      (t) => `${sourceWorkspace}:tab:${t.id}` === sourceTab,
    );
    const targetSpace = observed?.spaces.find(
      (s) => coreSpaceWorkspaceId(s.id) === targetWorkspace,
    );
    const targetAppTab = targetSpace?.tabs.find(
      (t) => `${targetWorkspace}:tab:${t.id}` === request.tab_id,
    );
    const destinationId = targetSpace?.id ?? appSpaceId();
    const tabId =
      request.kind === "desk"
        ? (sourceAppTab?.id ?? appSpaceId())
        : (targetAppTab?.id ?? appSpaceId());
    // A destination the document doesn't hold yet is a folder (or unnamed)
    // room of one desk. Joining it converts that desk into the same new
    // space, so its terminals come along instead of being left behind.
    const residents = targetSpace
      ? []
      : (panes ?? [])
          .filter(
            (p) =>
              String(p.workspace_id) === targetWorkspace &&
              (request.kind === "desk" || p.tab_id === request.tab_id),
          )
          .map((p) => String(p.pane_id))
          .filter((address) => !sources.includes(address));
    if (request.kind === "pane" && !targetSpace && !residents.length)
      throw new CoreLayoutRefused("The destination desk disappeared.");
    const residentTab = request.kind === "desk" ? appSpaceId() : tabId;
    const addresses = [...residents, ...sources];
    const programs = addresses.map((address) =>
      CoreOperationFence.admit(lease, address, null, {
        foreground: false,
      }),
    );
    const ids = addresses.map(() => appIntentIds());
    let committed = false;
    try {
      const layout = await serializeCoreLayout(lease, async () => {
        fence.check("dispatch");
        programs.forEach((p) => p.check("dispatch"));
        return editAppDocument(
          lease,
          () => (document) => {
            programs.forEach((p) => p.check("dispatch"));
            if (
              request.kind === "desk" &&
              request.allow_close_room === false &&
              sourceSpace &&
              (document.space(sourceSpace.id)?.tabs?.length ?? 0) <= 1
            )
              throw new CoreLayoutRefused(
                "Moving the last desk closes its room; confirm with --allow-close-room.",
              );
            if (targetSpace && !document.space(destinationId))
              throw new CoreLayoutRefused(
                "The destination space disappeared in Herdr.",
              );
            if (
              targetAppTab &&
              document.tab(targetAppTab.id)?.space.id !== destinationId
            )
              throw new CoreLayoutRefused(
                "The destination desk changed in Herdr.",
              );
            for (const address of residents)
              if (document.place(address) !== null)
                throw new CoreLayoutRefused(
                  "The destination desk changed in Herdr. Look again before moving.",
                );
            const destinationFolder = (workspaces ?? []).find(
              (w) => w.workspace_id === targetWorkspace,
            )?.cwd;
            const folder =
              typeof destinationFolder === "string" ? destinationFolder : "";
            const destination = document.ensureSpace(destinationId, "", folder);
            residents.forEach((address, index) =>
              document.adopt(destinationId, residentTab, address, ids[index]!),
            );
            for (const address of sources) {
              const at = document.place(address);
              if (
                sourceSpace
                  ? at?.space !== sourceSpace.id || at?.tab !== sourceAppTab?.id
                  : at !== null
              )
                throw new CoreLayoutRefused(
                  "The source desk changed in Herdr. Look again before moving it.",
                );
            }
            // Desk membership is part of the original intent, including linked references.
            if (request.kind === "desk" && sourceAppTab) {
              const now = document.layout.spaces
                .flatMap((s) => s.tabs)
                .find((t) => t.id === sourceAppTab.id);
              if (
                JSON.stringify(now?.terminals) !==
                  JSON.stringify(sourceAppTab.terminals) ||
                JSON.stringify(now?.linked) !==
                  JSON.stringify(sourceAppTab.linked)
              )
                throw new CoreLayoutRefused(
                  "The desk's panes changed in Herdr.",
                );
              document.moveTab(sourceAppTab.id, sourceSpace!.id, destinationId);
            } else {
              document.ensureTab(
                destination,
                tabId,
                request.kind === "desk"
                  ? String(
                      (tabs ?? []).find((t) => t.tab_id === sourceTab)?.label ??
                        "",
                    )
                  : "",
              );
              sources.forEach((address, index) => {
                const intent = ids[residents.length + index]!;
                if (sourceAppTab)
                  document.movePane(
                    address,
                    sourceAppTab.id,
                    tabId,
                    intent.container,
                  );
                else document.adopt(destinationId, tabId, address, intent);
              });
            }
          },
          addresses,
        );
      });
      committed = true;
      programs.forEach((p) => p.check("publication"));
      // Captions only on terminals this move adopted, never on placed panes.
      await captionAppPlacement(
        lease,
        sourceAppTab ? residents : addresses,
        layout,
        () => programs.forEach((p) => p.check("dispatch")),
      );
      const place = corePlaceOfRecord({ address: sources[0]! }, layout);
      const at = (address: string, tab: string) => {
        const current = corePlaceOfRecord({ address }, layout);
        return (
          current.workspaceId === coreSpaceWorkspaceId(destinationId) &&
          current.tabId === `${coreSpaceWorkspaceId(destinationId)}:tab:${tab}`
        );
      };
      if (
        sources.some((address) => !at(address, tabId)) ||
        residents.some((address) => !at(address, residentTab))
      )
        throw new CoreLayoutPartial(
          "The layout changed again before readback.",
        );
      return {
        status: "moved",
        workspace_id: place.workspaceId,
        tab_id: place.tabId,
        source_workspace_id: sourceWorkspace,
        panes: sources.map((a) => ({ previous: a, current: a })),
      };
    } catch (error) {
      if (committed || error instanceof CoreLayoutPartial)
        return {
          status: "failed",
          message: `Shared placement may have changed: ${(error as Error).message}`,
          rolled_back: false,
          topology_known: false,
          topology: [],
        };
      throw error;
    }
  } catch (error) {
    return {
      status: "refused",
      reason: "desk_changed",
      message: (error as Error).message,
    };
  }
}
