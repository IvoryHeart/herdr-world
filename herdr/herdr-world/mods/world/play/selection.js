// What this window has selected, kept in the module's memory only. An agent or
// room is held by its key with the connection and runtime generation it was
// selected on, so an order never reaches an agent that ended, or another that
// took its key after a reconnect.

/** Whether two refs name the same thing on the same connection and generation. */
export const sameRef = (a, b) =>
  a.kind === b.kind &&
  a.key === b.key &&
  (a.kind === "place" ||
    b.kind === "place" ||
    (a.connectionId === b.connectionId && a.generation === b.generation));

/** One selection: what is selected. */
export function createSelection() {
  let selected = [];
  return {
    get: () => selected,
    set(refs) {
      selected = refs.length ? refs : [];
    },
  };
}

/** The ref of an agent or room `find` knows; null when it has none. */
export function refOf(find, kind, key) {
  const at = find(kind, key);
  return at
    ? { kind, key, connectionId: at.connectionId, generation: at.generation }
    : null;
}

/** The refs still there on the connection and generation they were selected on. */
export const liveRefs = (refs, find) =>
  refs.filter((ref) => {
    if (ref.kind === "place") return true;
    const now = refOf(find, ref.kind, ref.key);
    return now !== null && sameRef(ref, now);
  });
