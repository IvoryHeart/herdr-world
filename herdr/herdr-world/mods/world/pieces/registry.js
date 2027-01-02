// Every piece of World this mod draws, by name. A piece is written once: a
// view draws it, or it stands alone in a block, tab or window as
// `{mod: "world", props: {piece: "library"}}`. main.js fills the list, so no
// piece imports another's module to nest it.
export const PIECES = {};

/** Layouts from before #1994 name a block's piece `role`. */
const OLD = { sign: "strip" };

/** The piece a block's props name; the Town when they name none it knows. */
export function pieceOf(given) {
  const named = given?.piece ?? given?.role;
  const name = OLD[named] ?? named;
  return PIECES[name] ? name : "town";
}
