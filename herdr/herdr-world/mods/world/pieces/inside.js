// The open building's inside, as a piece of its own: the Town holds one for
// its life, and nests it where the building opens.
import { div } from "gpui-kit";
import { state } from "../feeds.js";
import { memory } from "../play/memory.js";
import { PIECES } from "./registry.js";

/** The piece that draws a lot's inside, and its props. */
function insideOf(key) {
  return key.startsWith("office-")
    ? {
        piece: "office",
        props: { host: key.slice("office-".length), inside: true },
      }
    : { piece: key, props: {} };
}

/**
 * The open building's inside, as one piece the Town holds for its life. It
 * reads which building is open from the window's memory when it draws, so a
 * building opened by any block (the strip, Needs you, a key) is drawn in this
 * piece's own call.
 */
export class Inside {
  follows = true;
  key = null;
  piece = null;

  current() {
    if (memory.open !== this.key) {
      this.key = memory.open;
      const shown = this.key ? insideOf(this.key) : null;
      this.piece = shown
        ? new PIECES[shown.piece]({ ...shown.props, nested: true })
        : null;
    }
    return this.piece;
  }

  feeds() {
    return this.current()?.feeds() ?? [];
  }

  tick(cx) {
    this.current()?.tick?.(cx);
  }

  /** What the open building draws, when it says; else each answer of World's. */
  shape() {
    const piece = this.current();
    return `${this.key} ${piece?.shape ? piece.shape() : state.revision}`;
  }

  heard(cx) {
    const piece = this.current();
    if (piece?.follows) piece.heard?.(cx);
  }

  render() {
    return this.current()?.render() ?? div().size_full();
  }
}
