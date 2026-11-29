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
    const programs = selected.map((p) =>
      CoreOperationFence.admit(lease, String(p.pane_id), null, {
        foreground: false,
      }),
    );
    const addresses = selected.map((p) => String(p.pane_id));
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
            for (const address of addresses) {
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
            const destinationFolder = (workspaces ?? []).find(
              (w) => w.workspace_id === targetWorkspace,
            )?.cwd;
            document.ensureSpace(
              destinationId,
              "",
              typeof destinationFolder === "string" ? destinationFolder : "",
            );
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
              const folder = (workspaces ?? []).find(
                (w) => w.workspace_id === targetWorkspace,
              )?.cwd;
              const destination = document.ensureSpace(
                destinationId,
                "",
                typeof folder === "string" ? folder : "",
              );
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
              addresses.forEach((address, index) => {
                if (sourceAppTab)
                  document.movePane(
                    address,
                    sourceAppTab.id,
                    tabId,
                    ids[index]!.container,
                  );
                else document.adopt(destinationId, tabId, address, ids[index]!);
              });
            }
          },
          addresses,
        );
      });
      committed = true;
      programs.forEach((p) => p.check("publication"));
      await captionAppPlacement(lease, addresses, layout, () =>
        programs.forEach((p) => p.check("dispatch")),
      );
      const place = corePlaceOfRecord({ address: addresses[0]! }, layout);
      if (
        addresses.some((address) => {
          const current = corePlaceOfRecord({ address }, layout);
          return (
            current.workspaceId !== coreSpaceWorkspaceId(destinationId) ||
            current.tabId !==
              `${coreSpaceWorkspaceId(destinationId)}:tab:${tabId}`
          );
        })
      )
        throw new CoreLayoutPartial(
          "The layout changed again before readback.",
        );
      return {
        status: "moved",
        workspace_id: place.workspaceId,
        tab_id: place.tabId,
        source_workspace_id: sourceWorkspace,
        panes: addresses.map((a) => ({ previous: a, current: a })),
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
