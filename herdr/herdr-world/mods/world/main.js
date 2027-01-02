// Herdr World in this window. Each block of the layout shows one piece, named
// by its `piece` prop (pieces/registry.js): the strip, a view of the window's
// stack, the dock's plates, or one building, room or drawer standing alone in
// a tab. Everything shown is World's own answer.
import { View, div } from "gpui-kit";
import { checking, props } from "herdr";
import { Apartments } from "./apartments.js";
import { Center } from "./center.js";
import { pull, reloaded, setExample, showing, state } from "./feeds.js";
import { Library } from "./library.js";
import { Observatory } from "./observatory.js";
import { Office, Plate } from "./office.js";
import { AgentPiece } from "./pieces/agent.js";
import { Card } from "./pieces/card.js";
import { Inside } from "./pieces/inside.js";
import { Needs } from "./pieces/needs.js";
import { PIECES, pieceOf } from "./pieces/registry.js";
import { RoomPiece } from "./pieces/room.js";
import { follow } from "./play/memory.js";
import { Post } from "./post.js";
import { Shipyard } from "./shipyard.js";
import { Sign } from "./sign.js";
import { Town } from "./town.js";
import { University } from "./university.js";
import { Board, Desk } from "./views/notes.js";
import { Warehouse } from "./warehouse.js";

const TICK_MS = 500;
/** How often one picture that did not finish is tried again. */
const TRIES = 3;
/** The blocks this window has started; one that starts again was reloaded. */
const started = new Set();

class Empty {
  feeds() {
    return [];
  }

  render() {
    return div().size_full();
  }
}

Object.assign(PIECES, {
  strip: Sign,
  town: Town,
  inside: Inside,
  board: Board,
  desk: Desk,
  office: Office,
  room: RoomPiece,
  agent: AgentPiece,
  post: Post,
  warehouse: Warehouse,
  shipyard: Shipyard,
  library: Library,
  university: University,
  observatory: Observatory,
  apartments: Apartments,
  center: Center,
  needs: Needs,
  card: Card,
  plate: Plate,
  empty: Empty,
});

/** The views of the window's stack: drawn and read only while on show. */
const VIEWS = new Set(["town", "board", "desk"]);

export default class World extends View {
  init(_props, cx) {
    const given = props() ?? {};
    const name = pieceOf(given);
    if (checking() || given.example) setExample(true);
    if (checking()) {
      // The app's check draws one block; every piece is drawn in it.
      this.pieces = Object.values(PIECES).map((Piece) => new Piece({}));
      return;
    }
    const block = `${name} ${given.terminal ?? given.room ?? given.agent ?? ""}`;
    if (started.has(block)) reloaded();
    started.add(block);
    this.place = new PIECES[name](given);
    // A view of the stack waits while another is on show; a piece standing
    // alone in a tab or the dock is always on show.
    this.view = VIEWS.has(name) && given.view !== false;
    this.name = name;
    this.place.init?.(cx);
    if (this.place.follows) follow(cx, (cx) => this.place.heard?.(cx));
    this.seen = -1;
    this.shown = null;
    this.tick(cx);
    cx.timer.every(TICK_MS, (cx) => this.tick(cx));
  }

  tick(cx) {
    const place = this.place;
    const shown = showing();
    const here = place.always || !this.view || shown === this.name;
    place.tick?.(cx);
    if (here) pull(cx, place.feeds());
    const same = this.seen === state.revision && this.shown === shown;
    if (same && !(this.cutOff && this.tries < TRIES)) return;
    this.tries = same ? this.tries + 1 : 0;
    this.seen = state.revision;
    const moved = this.shown !== shown;
    this.shown = shown;
    if (!here) return;
    // A piece that says what it draws redraws only when that changed (news
    // about one agent redraws that agent's desk, not the Office round it),
    // unless its last drawing was cut off.
    const shape = place.shape?.();
    const unchanged = shape !== undefined && shape === this.shape;
    if (!same && !moved && !this.cutOff && unchanged) return;
    this.shape = shape;
    cx.notify();
  }

  render() {
    // The app stops a drawing that takes too long, as on a busy computer, and
    // keeps the old picture with clicks that do nothing: the next ticks try
    // again, a few times, rather than wait for news from World.
    this.cutOff = true;
    const drawn = this.pieces
      ? div().children(this.pieces.map((piece) => piece.render()))
      : this.place.render();
    this.cutOff = false;
    return drawn;
  }
}
