import type { HerdrOfficeProjection } from "../../herdrOfficeProjection";

/**
 * What the player has selected, shared by the spatial views and kept in the
 * page's memory only. An agent or room is held by its key with the
 * connection and runtime generation it was selected on.
 */
export type SpatialRef =
  | {
      kind: "agent" | "room";
      key: string;
      connectionId: string;
      generation: number;
    }
  | { kind: "place"; key: string };

const NONE: readonly SpatialRef[] = [];
const listeners = new Set<() => void>();
let selected: readonly SpatialRef[] = NONE;

const same = (a: SpatialRef, b: SpatialRef) =>
  a.kind === b.kind &&
  a.key === b.key &&
  (a.kind === "place" ||
    b.kind === "place" ||
    (a.connectionId === b.connectionId && a.generation === b.generation));

export const spatialSelection = {
  get: () => selected,
  set(refs: readonly SpatialRef[]) {
    const next = refs.length ? refs : NONE;
    if (
      next.length === selected.length &&
      next.every((ref, index) => same(ref, selected[index]!))
    )
      return;
    selected = next;
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

/** The ref of an agent or room the projection shows; null when it has none. */
export function spatialRef(
  office: Pick<HerdrOfficeProjection, "roster" | "rooms">,
  kind: "agent" | "room",
  key: string,
): SpatialRef | null {
  const at =
    kind === "agent"
      ? office.roster.find(({ agent }) => agent.key === key)?.agent
          .currentPaneRef
      : office.rooms.find((room) => room.key === key)?.workspaceRef;
  return at
    ? { kind, key, connectionId: at.connectionId, generation: at.generation }
    : null;
}

/**
 * The refs still there on the connection and generation they were selected
 * on: read before each action, so an order never reaches an agent that
 * ended, or another that took its key after a reconnect.
 * @internal
 */
export function liveSelection(
  refs: readonly SpatialRef[],
  office: Pick<HerdrOfficeProjection, "roster" | "rooms">,
): SpatialRef[] {
  return refs.filter((ref) => {
    if (ref.kind === "place") return true;
    const now = spatialRef(office, ref.kind, ref.key);
    return now !== null && same(ref, now);
  });
}
