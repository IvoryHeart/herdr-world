// The desks a view draws as pieces of their own: one nested agent piece for
// each desk on show, so news about one agent redraws that desk alone. They
// are made and let go in the holder's own call (its `init` or its timer),
// never while it draws, and never in another block's call.
import { PieceView } from "./view.js";

export class Seats {
  constructor() {
    /** Each desk's nested view, by the agent's key. */
    this.views = new Map();
  }

  /** Makes a piece for each desk now on show and lets go of those gone. */
  keep(cx, keys) {
    if (!cx?.new) return;
    const wanted = new Set(keys);
    for (const [key, view] of this.views)
      if (!wanted.has(key)) {
        view.release();
        this.views.delete(key);
      }
    for (const key of wanted)
      if (!this.views.has(key))
        this.views.set(key, cx.new(PieceView, { piece: "agent", agent: key }));
  }

  /** The desk's nested view, or null until the holder's own call made it. */
  entity(key) {
    return this.views.get(key) ?? null;
  }
}
