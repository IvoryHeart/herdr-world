// A piece as a nested view of its own: news about it redraws it alone, never
// the view around it. The view that holds it makes it once, in its own `init`:
// a nested view made during another block's call (the strip's, say, when its
// click opens a building) belongs to that call and is released with it.
import { View } from "gpui-kit";
import { pull, state } from "../feeds.js";
import { drawing } from "../kit.js";
import { follow } from "../play/memory.js";
import { PIECES } from "./registry.js";

const TICK_MS = 500;

export class PieceView extends View {
  init(props, cx) {
    const { piece, ...rest } = props ?? {};
    this.piece = new PIECES[piece]({ ...rest, nested: true });
    // A piece that shows the selection or the open building hears of it here,
    // and redraws itself: its own task redraws it whoever told.
    if (this.piece.follows) follow(cx, (cx) => this.piece.heard?.(cx));
    // It reads what it shows itself, and redraws alone when World said more.
    this.seen = state.revision;
    cx.timer.every(TICK_MS, (cx) => {
      this.piece.tick?.(cx);
      pull(cx, this.piece.feeds());
      // A piece that says what it draws redraws when that changed, and only
      // then: news about one agent redraws that agent's desk alone.
      if (this.piece.shape) {
        const shape = this.piece.shape();
        if (shape === this.shape) return;
        this.shape = shape;
        cx.notify();
        return;
      }
      if (this.seen === state.revision) return;
      this.seen = state.revision;
      cx.notify();
    });
  }

  render() {
    drawing.nested = true;
    try {
      return this.piece.render();
    } finally {
      drawing.nested = false;
    }
  }
}

/** One nested piece, made in its holder's `init` and kept for the holder's life. */
export class Nested {
  constructor(piece) {
    this.piece = piece;
    this.entity = null;
  }

  /** Makes it, in the holder's `init` only. */
  make(cx) {
    this.entity = cx.new(PieceView, { piece: this.piece });
    return this.entity;
  }
}
