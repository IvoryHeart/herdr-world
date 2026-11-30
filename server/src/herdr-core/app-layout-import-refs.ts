import type { CoreLayoutRemap, CoreTopologyDocument } from "./layout";
import type { CoreAppLayout } from "./app-layout";
import type { CoreMirrorTerminal } from "./mirror";
import { AppDocument } from "./app-layout-edit";
import { corePlaceOfRecord } from "./topology";
import { coreSpaceWorkspaceId } from "./room-identity";

/** Reconstruct original identities even after document commit or another
 * connection's acknowledgement. This is presentation migration, never layout. */
export function coreAppImportReferences(
  saved: CoreTopologyDocument,
  layout: CoreAppLayout,
  terminals: readonly CoreMirrorTerminal[],
  before: ReadonlyArray<Record<string, unknown>> = [],
): CoreLayoutRemap[] {
  const committed = new AppDocument(layout.raw, layout.version);
  const metadata = saved.app_migration;
  const mappings: CoreLayoutRemap[] = [];
  for (const room of saved.rooms) {
    const space = metadata?.rooms[room.id];
    if (!space || !committed.space(space)) continue;
    mappings.push({
      kind: "workspace",
      from: `hc:room:${room.id}`,
      to: coreSpaceWorkspaceId(space),
    });
    for (const tab of room.tabs) {
      const destinations = new Set(
        tab.terminals
          .map((address) => committed.place(address))
          .filter((p) => p !== null)
          .map((p) => `${coreSpaceWorkspaceId(p.space)}:tab:${p.tab}`),
      );
      const id = metadata?.tabs[tab.id];
      const empty = id && committed.tab(id);
      if (!destinations.size && empty)
        destinations.add(
          `${coreSpaceWorkspaceId(empty.space.id)}:tab:${empty.tab.id}`,
        );
      if (destinations.size === 1)
        mappings.push({
          kind: "tab",
          from: `hc:room:${room.id}:tab:${tab.id}`,
          to: [...destinations][0]!,
        });
    }
  }
  // Terminal launch folders are stable source data. Reconstruct their old
  // folder/tab IDs even if a previous process already committed adoption.
  const oldPanes = [
    ...before,
    ...terminals.map((record) => {
      const place = corePlaceOfRecord(record, null);
      return {
        pane_id: record.address,
        workspace_id: place.workspaceId,
        tab_id: place.tabId,
      };
    }),
  ];
  for (const field of ["workspace_id", "tab_id"] as const) {
    for (const id of new Set(oldPanes.map((p) => String(p[field])))) {
      const targets = new Set(
        oldPanes
          .filter((p) => p[field] === id)
          .map((p) => {
            const at = committed.place(String(p.pane_id));
            return at
              ? field === "workspace_id"
                ? coreSpaceWorkspaceId(at.space)
                : `${coreSpaceWorkspaceId(at.space)}:tab:${at.tab}`
              : id;
          }),
      );
      if (targets.size === 1 && !targets.has(id))
        mappings.push({
          kind: field === "workspace_id" ? "workspace" : "tab",
          from: id,
          to: [...targets][0]!,
        });
    }
  }
  return [...new Map(mappings.map((m) => [JSON.stringify(m), m])).values()];
}
