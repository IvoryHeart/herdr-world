import type { CoreLayoutRemap } from "./layout";
import { coreAppImportReferences } from "./app-layout-import-refs";
import { CoreOperationFence } from "./fence";
import { createHash } from "node:crypto";
import {
  AppDocument,
  captionAppPlacement,
  editAppDocument,
  serializeCoreLayout,
  type CoreLayoutLease,
} from "./app-layout-edit";
import type { CoreTopologyPort } from "./layout";
import { CORE_FLOAT_LABEL } from "./topology";

const stable = (kind: string, id: string) =>
  `world-${kind}-${createHash("sha256").update(id).digest("hex").slice(0, 24)}`;

/** Missing legacy content only. App membership wins, including after a crash. */
export function migrateCoreAppLayout(
  lease: CoreLayoutLease,
  topology: CoreTopologyPort,
  remap?: (mappings: CoreLayoutRemap[]) => Promise<void>,
): Promise<void> {
  return serializeCoreLayout(lease, async () => {
    const fence = CoreOperationFence.admit(lease);
    const coreId = lease.runtime.core.epoch!.coreId;
    const saved = topology.get(coreId);
    const old = saved.app_migration;
    const acknowledged = new Set(old?.terminals ?? []);
    const live = lease.runtime.core.mirror
      .terminals()
      .filter(
        (t) => !t.remote && t.state === "live" && !t.labels?.[CORE_FLOAT_LABEL],
      );
    const pendingRooms = saved.rooms.filter((r) => !old?.rooms[r.id]);
    const pending = live.filter(
      (t) =>
        !acknowledged.has(t.address) &&
        (t.labels?.["herdr.space"] ||
          pendingRooms.some((r) =>
            r.tabs.some((tab) => tab.terminals.includes(t.address)),
          )),
    );
    if (!pendingRooms.length && !pending.length) {
      if (old && remap) {
        await lease.runtime.appLayout.refresh();
        fence.check("publication");
        const state = lease.runtime.appLayout.state;
        if (state.kind !== "present")
          throw new Error(
            "The acknowledged app layout cannot be read for its references.",
          );
        await remap(coreAppImportReferences(saved, state.layout, live));
        fence.check("publication");
      }
      return;
    }
    const metadata = structuredClone(
      old ?? {
        schema: 2 as const,
        terminals: [],
        rooms: {},
        tabs: {},
        created_spaces: [],
        created_tabs: [],
      },
    );
    const plans = pending.map((t) => {
      const room = pendingRooms.find((r) =>
        r.tabs.some((tab) => tab.terminals.includes(t.address)),
      );
      const tab = room?.tabs.find((tab) => tab.terminals.includes(t.address));
      const spaceId =
        room?.app_space ||
        (room ? `world-${room.id}` : t.labels!["herdr.space"]!);
      const tabId = tab
        ? `world-${tab.id}`
        : t.labels?.["herdr.tab"] || stable("tab", t.address);
      return {
        address: t.address,
        spaceId,
        tabId,
        name:
          tab?.label ||
          (spaceId === "crew"
            ? typeof t.name === "string" && t.name
              ? t.name
              : tabId
            : ""),
        spaceName: room?.label || (spaceId === "crew" ? "Crew" : ""),
        // Herdr names an unnamed space from its folder: never drop it.
        folder:
          room?.checkout?.path ??
          room?.folder ??
          (typeof t.cwd === "string" ? t.cwd : ""),
      };
    });
    // Terminals Herdr already placed are not this import's: no keep, no
    // labels. Only the rest are admitted as programs and may be adopted.
    await lease.runtime.appLayout.refresh();
    fence.check("dispatch");
    const observed = lease.runtime.appLayout.layout;
    const adoptable = new Set(
      pending
        .map((t) => t.address)
        .filter(
          (address) =>
            !observed?.spaces.some((s) =>
              s.tabs.some((tab) => tab.terminals.includes(address)),
            ),
        ),
    );
    const programs = [...adoptable].map((address) =>
      CoreOperationFence.admit(lease, address, null, { foreground: false }),
    );
    const before = await lease.runtime.operations.listTerminals();
    // Only terminals the committed attempt placed itself get captions.
    let adopted: string[] = [];
    const layout = await editAppDocument(
      lease,
      (initial) => {
        // Capture missing membership once. A concurrent adoption is respected.
        const candidates = plans.filter(
          (p) => adoptable.has(p.address) && !initial.place(p.address),
        );
        const spaces = pendingRooms.map((room) => {
          const places = room.tabs
            .flatMap((t) => t.terminals)
            .map((a) => initial.place(a));
          const placed = new Set(
            places.filter((p) => p !== null).map((p) => p.space),
          );
          const adopted =
            places.length > 0 &&
            places.every((p) => p !== null) &&
            placed.size === 1;
          return {
            room,
            id: adopted
              ? [...placed][0]!
              : room.app_space || `world-${room.id}`,
          };
        });
        const liveAddresses = new Set(live.map((t) => t.address));
        const emptyTabs = spaces.flatMap(({ room, id }) =>
          room.tabs
            .filter(
              (tab) =>
                !tab.terminals.some((address) => liveAddresses.has(address)),
            )
            .map((tab) => ({
              space: id,
              id: `world-${tab.id}`,
              name: tab.label,
            })),
        );
        const initiallyPresent = new Set(
          initial.layout.spaces.map((s) => s.id),
        );
        for (const { room, id } of spaces) metadata.rooms[room.id] = id;
        return (document) => {
          // A failed CAS never grants creation provenance. Recompute only
          // this attempt's additions, retaining all prior acknowledged IDs.
          metadata.created_spaces = [...(old?.created_spaces ?? [])];
          metadata.created_tabs = [...(old?.created_tabs ?? [])];
          adopted = [];
          for (const { room, id } of spaces) {
            // Never recreate a target that another editor removed during conflict.
            if (initiallyPresent.has(id) && !document.space(id))
              throw new Error("A migration target space disappeared in Herdr.");
            if (!document.space(id)) metadata.created_spaces.push(id);
            document.ensureSpace(
              id,
              room.label,
              room.checkout?.path ?? room.folder ?? "",
            );
          }
          for (const tab of emptyTabs) {
            if (initial.tab(tab.id) && !document.tab(tab.id))
              throw new Error("A migration tab disappeared in Herdr.");
            if (!document.tab(tab.id)) metadata.created_tabs.push(tab.id);
            document.ensureTab(document.space(tab.space)!, tab.id, tab.name);
          }
          for (const p of candidates) {
            if (document.place(p.address)) continue;
            if (initial.space(p.spaceId) && !document.space(p.spaceId))
              throw new Error("A migration target space disappeared in Herdr.");
            if (initial.tab(p.tabId) && !document.tab(p.tabId))
              throw new Error("A migration target tab disappeared in Herdr.");
            if (!document.space(p.spaceId))
              metadata.created_spaces.push(p.spaceId);
            if (!document.tab(p.tabId)) metadata.created_tabs.push(p.tabId);
            adopted.push(p.address);
            document.adopt(
              p.spaceId,
              p.tabId,
              p.address,
              {
                pane: stable("pane", p.address),
                container: stable("row", p.address),
              },
              p.name,
              p.spaceName,
              p.folder,
            );
          }
        };
      },
      [...adoptable],
    );
    const committed = new AppDocument(layout.raw, layout.version);
    for (const room of pendingRooms)
      for (const tab of room.tabs) {
        if (committed.tab(`world-${tab.id}`))
          metadata.tabs[tab.id] = `world-${tab.id}`;
      }
    for (const p of plans) {
      const at = committed.place(p.address);
      if (!at)
        throw new Error(
          "Migration was not observed; legacy content was retained.",
        );
      metadata.terminals.push(p.address);
      for (const room of pendingRooms)
        for (const tab of room.tabs)
          if (tab.terminals.includes(p.address)) metadata.tabs[tab.id] = at.tab;
    }
    // A prior app adoption wins over the legacy room. Remap references only
    // where membership gives a single committed destination.
    for (const room of pendingRooms) {
      const places = room.tabs
        .flatMap((tab) => tab.terminals)
        .map((address) => committed.place(address))
        .filter((p) => p !== null);
      const spaces = new Set(places.map((p) => p.space));
      if (spaces.size === 1) metadata.rooms[room.id] = [...spaces][0]!;
    }
    const mappings = coreAppImportReferences(
      { ...saved, app_migration: metadata },
      layout,
      live,
      before.panes ?? [],
    );
    fence.check("publication");
    await remap?.(mappings);
    fence.check("publication");
    await topology.update(coreId, (current) => ({
      ...current,
      app_migration: {
        schema: 2,
        terminals: [
          ...new Set([
            ...metadata.terminals,
            ...(current.app_migration?.terminals ?? []),
          ]),
        ],
        rooms: { ...metadata.rooms, ...current.app_migration?.rooms },
        tabs: { ...metadata.tabs, ...current.app_migration?.tabs },
        created_spaces: [
          ...new Set([
            ...metadata.created_spaces,
            ...(current.app_migration?.created_spaces ?? []),
          ]),
        ],
        created_tabs: [
          ...new Set([
            ...metadata.created_tabs,
            ...(current.app_migration?.created_tabs ?? []),
          ]),
        ],
      },
    }));
    lease.runtime.layoutChanged();
    // Captions are output only. A failure cannot restore a pre-import document.
    await captionAppPlacement(lease, adopted, layout, () =>
      programs.forEach((p) => p.check("dispatch")),
    );
  });
}
