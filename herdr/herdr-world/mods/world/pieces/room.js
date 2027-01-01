// One room, its desks and its terminals, as a piece standing alone in a block,
// tab or window: `{mod: "world", props: {piece: "room", room: "<World's key>"}}`.
// It is drawn as the Office draws it, and each desk on show is an agent piece
// of its own.
import { v_flex } from "gpui-base";
import { LS, town } from "../facts.js";
import { frameOf, framed, quiet } from "../kit.js";
import { Office, seated, withMover } from "../office.js";
import { dragging } from "../play/move.js";

export class RoomPiece extends Office {
  constructor({ room } = {}) {
    super({});
    this.roomKey = room ?? null;
  }

  /** The room, its building, and the desks of it on show. */
  found() {
    for (const host of town()?.hosts ?? []) {
      const room = host.rooms.find((one) => one.key === this.roomKey);
      if (room) return { host, seat: seated([room])[0] };
    }
    return null;
  }

  tick(cx) {
    const found = this.found();
    this.seats.keep(cx, found ? found.seat.shown.map((one) => one.key) : []);
  }

  shape() {
    const found = this.found();
    const ownDesk = (agent) =>
      this.seats.entity(agent.key) ? agent.key : agent;
    return JSON.stringify([
      frameOf([LS]),
      found && [
        found.host.live,
        { ...found.seat.room, agents: found.seat.room.agents.map(ownDesk) },
      ],
    ]);
  }

  render() {
    this.looking();
    const page = dragging(v_flex().size_full().bg("#4a7d3b"));
    return withMover(
      framed(page, { needs: [LS], feeds: [LS] }, () => {
        const found = this.found();
        return v_flex()
          .id(`room-piece-${this.roomKey}`)
          .size_full()
          .overflow_y_scrollbar()
          .p(14)
          .child(
            found
              ? this.room(found.seat, found.host.live)
              : quiet("World has no such room now."),
          );
      }),
    );
  }
}
