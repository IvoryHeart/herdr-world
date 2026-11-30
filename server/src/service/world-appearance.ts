import type { ProfilesDocument } from "../agent/profile-store";
import { readTerminalSettings, type PaneRow } from "../agent/terminal-tokens";
import { terminalKey } from "../../../shared/relations";
import type { SavedPins } from "../../../shared/worldPins";
import type { AppearanceInputs } from "../../../shared/worldAppearance";
import type { BoardDocument } from "../world/board-types";

/** The Board rows the shared resolver reads. */
export const boardAppearanceOf = (
  document: BoardDocument,
): AppearanceInputs["board"] => ({
  layout: { colors: document.layout.colors },
  appearance: document.appearance,
  relations: { spawns: document.relations.spawns, groups: [] },
});

/** The Board rows relations and interest derive from (shared/worldInterest.ts). */
export const boardRelationsOf = (document: BoardDocument) => ({
  relations: document.relations,
  interest: document.layout.interest,
  group_interest: document.layout.group_interest,
});

/**
 * The Board rows each publication reads (pins, the colours, appearance
 * and spawn claims the shared resolver reads, shared/worldAppearance.ts, and
 * the relations, groups and interest of shared/worldInterest.ts)
 * without reading the whole Board document every time: `refresh` after a
 * Board commit reports whether any of them changed, so World republishes
 * only then.
 */
export function savedBoardRows(board: () => { get(): BoardDocument }) {
  let current: {
    pins: SavedPins;
    appearance: AppearanceInputs["board"];
    relations: ReturnType<typeof boardRelationsOf>;
    fingerprint: string;
  } | null = null;
  const load = () => {
    const document = board().get();
    const appearance = boardAppearanceOf(document);
    const relations = boardRelationsOf(document);
    return {
      pins: document.layout.desk_pins,
      appearance,
      relations,
      fingerprint: JSON.stringify([
        document.layout.desk_pins,
        appearance,
        relations,
      ]),
    };
  };
  return {
    saved: () => (current ??= load()).pins,
    appearance: () => (current ??= load()).appearance,
    relations: () => (current ??= load()).relations,
    refresh() {
      const before = current?.fingerprint;
      current = load();
      return current.fingerprint !== before;
    },
  };
}

/**
 * The resolver's inputs: the Board's rows, and each terminal's profile from
 * World's assignment, else from its pane's World tokens (the assignment's
 * mirror on the runtime).
 */
export function appearanceInputs(
  board: AppearanceInputs["board"],
  profiles: Pick<ProfilesDocument, "profiles" | "assignments"> | null,
): AppearanceInputs {
  const assigned = new Map(
    (profiles?.assignments ?? []).map((assignment) => [
      terminalKey(assignment),
      assignment.profile_id,
    ]),
  );
  const byId = new Map(
    (profiles?.profiles ?? []).map((profile) => [profile.id, profile]),
  );
  return {
    board,
    profileOf(connection_id, terminal_id, pane) {
      const id =
        assigned.get(terminalKey({ connection_id, terminal_id })) ??
        readTerminalSettings(pane as PaneRow).profile_id;
      return id ? byId.get(id) : null;
    },
  };
}
