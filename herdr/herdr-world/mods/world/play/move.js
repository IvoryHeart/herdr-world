// Moving a desk to another room, as World's page does it: through World's own
// move command (`herdr-world agent move`), never around it. `M` and the card's
// Move to… open a list of the rooms the desk can go to; a desk dragged onto a
// room goes there. Where a desk is and whether a move would close a room are
// World's to say: World refuses to move a room's last desk, this window asks,
// and only a yes sends the move again with `--allow-close-room`. Town, Board
// and Desk all show the move from World's next answer.
//
// A move is pinned when it starts: the desk's connection, generation and pane,
// the room it stood in and the room it goes to, as World showed them then. The
// list, the drag and the question all send exactly those addresses, and once
// World shows the desk or the room anywhere else (moved, reconnected, gone)
// the move is stale and nothing is sent: a refused move never turns into one
// for another room, another connection or a replacement desk.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { notify } from "herdr";
import { C, shade } from "../colours.js";
import { LS, town } from "../facts.js";
import { got, pull, state } from "../feeds.js";
import { button, site, world } from "../world.js";
import { find } from "./act.js";
import { memory, told } from "./memory.js";

/** The first contract of World's command line with the move command. */
const MOVES_FROM = 1;
/** A press becomes a drag once the pointer went this far. */
const LIFT = 6;

/** Whether the World this window reads has the move command. */
export const movable = () =>
  (got(LS).reply?.result?.contract_version ?? 0) >= MOVES_FROM;

/** Why a desk does not move here, for a World without the move command. */
export function noMove() {
  const has = site.found?.version;
  return `Moving a desk needs a newer World, with its move command. Run herdr-world update in a terminal on the computer World is on.${has ? ` It has ${has} now.` : ""}`;
}
export const EXAMPLE_MOVE = "The example moves nothing. Your own World does.";

/**
 * A desk as World shows it when a move starts: its immutable address and the
 * room it stands in. Null when World shows it in no room.
 */
function pinDesk(agent) {
  const from = find("room", agent.roomKey)?.room;
  if (!from) return null;
  return {
    key: agent.key,
    name: agent.name,
    connection: agent.connection,
    generation: agent.generation,
    pane: agent.pane,
    roomKey: from.key,
    roomId: from.id,
    roomName: from.name,
  };
}

/** A room as World shows it when it is picked or a desk is held over it. */
const pinRoom = (room) => ({
  key: room.key,
  name: room.name,
  connection: room.connection,
  generation: room.generation,
  id: room.id,
  current: room.current,
});

/**
 * Whether World shows the pinned desk anywhere else now: moved, on another
 * generation of its connection, or gone. A stale move sends nothing.
 */
function deskStale(desk) {
  const now = find("agent", desk.key)?.agent;
  return (
    !now ||
    now.connection !== desk.connection ||
    now.generation !== desk.generation ||
    now.pane !== desk.pane ||
    now.roomKey !== desk.roomKey ||
    find("room", now.roomKey)?.room?.id !== desk.roomId
  );
}

/** Whether World shows the pinned room otherwise now, or no longer lists it. */
function roomStale(to) {
  const now = find("room", to.key)?.room;
  return (
    !now ||
    !now.current ||
    now.connection !== to.connection ||
    now.generation !== to.generation ||
    now.id !== to.id
  );
}

/**
 * Whether World could take the desk to this room: another room of the same
 * runtime on the same connection, as World last told it. World checks again.
 */
const canGo = (desk, room) =>
  room.connection === desk.connection &&
  room.generation === desk.generation &&
  room.key !== desk.roomKey &&
  room.current;

/** The rooms a desk can go to, in World's order, with their buildings. */
export function roomsFor(desk, view = town()) {
  return (view?.hosts ?? []).flatMap((host) =>
    host.rooms
      .filter((room) => canGo(desk, room))
      .map((room) => ({ room, host })),
  );
}

const STALE =
  "World shows that desk or room differently now. Nothing was moved; look where it is and move it again.";

/** `M` and Move to…: the list of rooms, over the Town. */
export function pickRoom(agent) {
  const desk = pinDesk(agent);
  memory.asking = null;
  if (!desk) {
    memory.picking = null;
    notify({ title: "Not moved", body: STALE, level: "warning" });
  } else memory.picking = desk;
  told();
}

/** Closes the list, the question and a drag; whether one was open. */
export function stopMoving() {
  const open = Boolean(memory.picking || memory.asking || memory.drag);
  memory.picking = null;
  memory.asking = null;
  memory.drag = null;
  if (open) told();
  return open;
}

/**
 * Sends World's move command for one pinned desk to one pinned room, with the
 * addresses and source room pinned when the move started. Without `allow` a
 * room's last desk is refused by World, and this window asks before sending
 * the same move again.
 */
export function moveDesk(desk, to, cx, allow = false) {
  memory.picking = null;
  memory.asking = null;
  told();
  if (state.example) {
    notify({ title: "Not here", body: EXAMPLE_MOVE, level: "info" });
    return;
  }
  if (deskStale(desk) || roomStale(to)) {
    notify({ title: "Not moved", body: STALE, level: "warning" });
    return;
  }
  const args = [
    "agent",
    "move",
    `${desk.connection}#${desk.generation}/pane:${desk.pane}`,
    `${to.connection}#${to.generation}/room:${to.id}`,
    "--expected-room",
    desk.roomId,
    ...(allow ? ["--allow-close-room"] : []),
    "--json",
  ];
  cx.spawn(async (cx) => {
    const { reply, problem } = await world(
      args,
      (one) => typeof one.result?.status === "string",
    );
    // Whatever World answered, its next `ls` shows where the desk is.
    got(LS).nextAt = 0;
    pull(cx, [LS], true);
    if (problem) {
      if (
        !allow &&
        problem.kind === "refused" &&
        problem.detail.includes("--allow-close-room")
      ) {
        memory.asking = { desk, to };
        told();
      } else
        notify({
          title: `${desk.name} was not moved`,
          body:
            problem.detail ||
            (problem.kind === "outdated"
              ? noMove()
              : "World did not answer. Nothing was moved."),
          level: "warning",
        });
    } else if (reply.result.status === "moved")
      notify({
        title: "Moved",
        body: `${desk.name} is in ${to.name} now.`,
        level: "success",
      });
    else
      notify({
        title: "World could not confirm the move",
        body:
          reply.result.message ||
          "Look where the desk is in a moment before moving it again.",
        level: "warning",
      });
    cx.notify();
  });
}

// ── Dragging ─────────────────────────────────────────────────────────

/** A press on a desk: it becomes a drag once the pointer moves far enough. */
export function lift(agent, event) {
  const desk = pinDesk(agent);
  if (!desk) return;
  memory.drag = {
    desk,
    from: event.position,
    on: false,
    over: null,
  };
}

/**
 * Every pointer move in the window, from each view that draws desks: the
 * first to see the press go far enough lifts the desk, the rest see it lifted.
 */
export function dragMove(event) {
  const drag = memory.drag;
  if (!drag) return;
  if (event.pressed_button !== "left") {
    stopMoving();
    return;
  }
  if (drag.on) return;
  const far = Math.hypot(
    event.position.x - drag.from.x,
    event.position.y - drag.from.y,
  );
  if (far < LIFT) return;
  if (state.example || !movable()) {
    memory.drag = null;
    notify({
      title: "Not here",
      body: state.example ? EXAMPLE_MOVE : noMove(),
      level: "info",
    });
    return;
  }
  drag.on = true;
  told();
}

/** The pointer came onto a room, or left it, while a desk is lifted. */
export function hoverRoom(room, hovered) {
  const drag = memory.drag;
  if (!drag?.on) return;
  const over = hovered
    ? pinRoom(room)
    : drag.over?.key === room.key
      ? null
      : drag.over;
  if (over?.key === drag.over?.key) return;
  drag.over = over;
  told();
}

/** The button came up: a lifted desk over a room it can go to moves there. */
export function drop(_event, cx) {
  const drag = memory.drag;
  if (!drag) return;
  memory.drag = null;
  // A press that never went far is a click, and selects as before.
  if (!drag.on) return;
  told();
  if (drag.over && canGo(drag.desk, drag.over))
    moveDesk(drag.desk, drag.over, cx);
}

/** A view that draws desks follows a drag across the whole window. */
export const dragging = (el) =>
  el
    .on_window_mouse_move((event) => dragMove(event))
    .on_window_mouse_up("left", (event, cx) => drop(event, cx));

/** Whether the lifted desk is this one. */
export const lifted = (agent) =>
  Boolean(memory.drag?.on && memory.drag.desk.key === agent.key);

/** While a desk is lifted: "over" the room under it, "can" each other it can go to. */
export function dropState(room) {
  const drag = memory.drag;
  if (!drag?.on) return null;
  if (!canGo(drag.desk, room)) return null;
  return drag.over?.key === room.key ? "over" : "can";
}

// ── What stands over the view ────────────────────────────────────────

const panel = (id) =>
  v_flex()
    .id(id)
    .w(380)
    .max_w_full()
    .p(14)
    .gap(8)
    .rounded(8)
    .bg("#211a15f8")
    .border(2)
    .border_color(C.outline)
    .shadow_lg()
    // A click inside stays inside: the view behind would clear the selection.
    .on_click((_event, cx) => cx.stop_propagation());

const title = (text) =>
  div().text_size(14).font_semibold().text_color(C.cream).child(text);
const small = (text) => div().text_size(12).text_color(C.dim).child(text);

const quietButton = (id, label, click) =>
  h_flex()
    .id(id)
    .flex_none()
    .h(28)
    .px(12)
    .items_center()
    .rounded(4)
    .cursor_pointer()
    .border(1)
    .border_color("#ffffff33")
    .text_size(12)
    .text_color(C.cream)
    .hover((s) => s.bg("#ffffff18"))
    .on_click((_event, cx) => click(cx))
    .child(label);

/** A move World no longer shows as it was: it is dropped, and says so. */
const stale = (id) =>
  panel(id)
    .child(title("Not moved"))
    .child(div().text_size(12).text_color(C.text).child(STALE))
    .child(
      h_flex()
        .justify_end()
        .child(quietButton("move-stale", "Close", () => stopMoving())),
    );

function picker() {
  const desk = memory.picking;
  if (deskStale(desk)) return stale("move-picker");
  const rooms = roomsFor(desk);
  const buildings = new Set(rooms.map(({ host }) => host.key)).size;
  let last = null;
  const rows = [];
  for (const { room, host } of rooms) {
    if (buildings > 1 && host.key !== last) rows.push(small(host.name).pt(4));
    last = host.key;
    rows.push(
      h_flex()
        .id(`move-to-${room.key}`)
        .flex_none()
        .h(32)
        .px(10)
        .gap(8)
        .items_center()
        .rounded(4)
        .cursor_pointer()
        .bg(C.wood)
        .hover((s) => s.bg(C.woodLight))
        .on_click((_event, cx) => moveDesk(desk, pinRoom(room), cx))
        .child(
          div()
            .flex_none()
            .size(12)
            .rounded(2)
            .bg(room.carpet ?? shade(room.colour, -0.2)),
        )
        .child(
          div()
            .flex_1()
            .min_w(0)
            .truncate()
            .text_size(13)
            .text_color(C.cream)
            .child(room.name),
        ),
    );
  }
  return panel("move-picker")
    .child(title(`Move ${desk.name} to…`))
    .child(
      rooms.length
        ? v_flex()
            .id("move-rooms")
            .max_h(320)
            .gap(4)
            .overflow_y_scrollbar()
            .children(rows)
        : small("World lists no other room on this desk's runtime."),
    )
    .child(
      h_flex()
        .gap(8)
        .items_center()
        .child(small("Esc closes").flex_1())
        .child(quietButton("move-cancel", "Cancel", () => stopMoving())),
    );
}

function question() {
  const { desk, to } = memory.asking;
  if (deskStale(desk) || roomStale(to)) return stale("move-ask");
  return panel("move-ask")
    .child(title(`Close ${desk.roomName}?`))
    .child(
      div()
        .text_size(12)
        .text_color(C.text)
        .child(
          `${desk.name} is the last desk in ${desk.roomName}. Moving it to ${to.name} closes ${desk.roomName}.`,
        ),
    )
    .child(
      h_flex()
        .gap(8)
        .justify_end()
        .child(quietButton("move-keep", "Keep it", () => stopMoving()))
        .child(
          button("move-close", "Move and close the room", (cx) =>
            moveDesk(desk, to, cx, true),
          ),
        ),
    );
}

function hint() {
  return h_flex()
    .absolute()
    .top(12)
    .left(0)
    .right(0)
    .justify_center()
    .child(
      div()
        .px(12)
        .py(5)
        .rounded(4)
        .bg("#211a15f0")
        .border(1)
        .border_color(C.gold)
        .text_size(12)
        .text_color(C.cream)
        .child(`Drop on a room to move ${memory.drag.desk.name} · Esc cancels`),
    );
}

/**
 * What stands over a view while a desk moves: the list of rooms, the question
 * before a room closes, or a line while a desk is lifted. Null otherwise.
 */
export function mover() {
  const box = memory.asking ? question() : memory.picking ? picker() : null;
  if (box)
    return (
      v_flex()
        .id("mover")
        .absolute()
        .left(0)
        .right(0)
        .top(0)
        .bottom(0)
        .items_center()
        .justify_center()
        .bg("#00000066")
        // A click beside it closes it.
        .on_click((_event, cx) => {
          cx.stop_propagation();
          stopMoving();
        })
        .child(box)
    );
  // The line has no handlers, so the rooms under it still feel the pointer.
  return memory.drag?.on ? hint() : null;
}
