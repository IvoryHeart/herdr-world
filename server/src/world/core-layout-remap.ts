import { appearanceKey } from "../../../shared/appearance";
import { cardKey } from "../../../shared/terminalColor";
import type { BoardDocument } from "./board-types";

import type { CoreLayoutRemap } from "../herdr-core/layout";
import type { BoardStorePort } from "./board-store";

/** Service publication of a committed import on its original generation. */
export function coreLayoutRemapper(deps: {
  generation(connectionId: string): number | undefined;
  board(): Pick<BoardStorePort, "patch">;
  publish(revision: number): void;
}) {
  return async (
    connectionId: string,
    generation: number,
    mappings: CoreLayoutRemap[],
  ) => {
    if (!mappings.length) return;
    if (deps.generation(connectionId) !== generation)
      throw new Error(
        "The core generation retired before migration references were committed.",
      );
    const result = await deps
      .board()
      .patch([
        { op: "core.layout.remap", connection_id: connectionId, mappings },
      ]);
    deps.publish(result.revision);
  };
}
/** A committed import changes native IDs, never terminal identity or user choices. */
export function remapCoreLayout(
  document: BoardDocument,
  connectionId: string,
  mappings: readonly CoreLayoutRemap[],
) {
  for (const { kind, from, to } of mappings) {
    if (from === to) continue;
    const oldKey = cardKey(connectionId, from),
      newKey = cardKey(connectionId, to);
    const layout = document.layout;
    for (const map of [
      layout.anchors,
      layout.offsets,
      layout.pinned,
      layout.colors,
      layout.desk_pins,
      layout.room_pins,
    ] as Array<Record<string, unknown>>) {
      if (Object.hasOwn(map, oldKey) && !Object.hasOwn(map, newKey)) {
        map[newKey] = map[oldKey];
        delete map[oldKey];
      }
    }
    layout.folded = [
      ...new Set(layout.folded.map((k) => (k === oldKey ? newKey : k))),
    ];
    for (const string of document.strings)
      for (const end of [string.from, string.to]) {
        if (
          "anchor" in end &&
          end.anchor.connection_id === connectionId &&
          end.anchor.kind === kind &&
          end.anchor.native_id === from
        ) {
          end.anchor.native_id = to;
          delete string.detached;
        }
      }
    for (const [key, appearance] of Object.entries(document.appearance ?? {})) {
      if (
        appearance.connection_id !== connectionId ||
        appearance.kind !== kind ||
        appearance.native_id !== from
      )
        continue;
      const next = {
        ...appearance,
        native_id: to,
        ...(appearance.kind === "tab" ? { color_key: newKey } : {}),
      };
      const target = appearanceKey(next);
      if (!document.appearance![target]) {
        document.appearance![target] = next;
        delete document.appearance![key];
      }
    }
    if (kind === "workspace")
      for (const element of document.elements ?? []) {
        const source = element.source as {
          connection_id?: string;
          workspace_id?: string;
        };
        if (
          source.connection_id === connectionId &&
          source.workspace_id === from
        )
          source.workspace_id = to;
      }
  }
}
