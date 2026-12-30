import type { TownLook } from "../spatial/look";
import { islesBeanAvatar } from "./islesBeanAvatar";
import { useEffect, useRef, useState } from "react";
import { clock } from "../../clock";
import { useLayer } from "../../layerStack";
import { aimAtBinTarget, binDropArmed } from "../bin/binDrop";
import { putInBin } from "../bin/putInBin";
import {
  TOWN_MAGNET_MS,
  type TownCarryCommand,
  townCarryCommand,
  type TownDrag,
  type TownDropHit,
  type TownDropModel,
  townDropTarget,
  townMagnetDesk,
} from "../spatial/move/townDropRules";
import { carryRooms, groupDropTarget } from "../spatial/move/carryRooms";
import type { WorldLeafObject } from "../worldObject";

/** A carry's label says `text`, beside its bean. */
const say = (ghost: HTMLElement, text: string) => {
  ghost.lastElementChild!.textContent = text;
};

/** How far a press moves before it is a drag, in CSS pixels. */
const DRAG_FROM = 8;

/**
 * How long a carry rests over a closed building before it opens, so what is
 * carried can be let go on a desk inside.
 * @internal exported for its test
 */
export const ISLES_DWELL_MS = 700;

/** What a plate or figure carries: a desk or agent to move (Town's rules), and an agent the bin can take. */
export type IslesCarrySource = {
  drag: TownDrag | null;
  leaf: WorldLeafObject | null;
  /** The selected agents that come along, itself among them; absent alone. */
  group?: readonly string[];
  /** The carried agent's look: its bean beside the carry's label. */
  look?: TownLook | null;
};

export type IslesCarryPorts = {
  /** What a plate (`data-label`), or the figure or desk of that target, picks up; null for one that carries nothing. */
  pick(label: string): IslesCarrySource | null;
  /** What the pointer is over (client pixels): the plate under it, else the stage's pick. */
  hitAt(point: { x: number; y: number }): TownDropHit | null;
  /** The office and teams as the drop rules read them, now. */
  model(): TownDropModel;
  teams(): {
    deskTeams: ReadonlyMap<string, string>;
    groupedDesks: ReadonlySet<string>;
  };
  /** Runs a drop as Town's does (townMoveActions.tsx `runCarry`). */
  drop(command: TownCarryCommand): void;
  /** Several agents let go on a room: who would move, then one by one. */
  dropGroup(keys: readonly string[], roomKey: string): void;
  /** Each room, null when it takes the carry, else why not; null as it ends. */
  onRooms(rooms: ReadonlyMap<string, string | null> | null): void;
  /** Whether a room's building stands closed, and opening it. */
  closed(roomKey: string): boolean;
  open(roomKey: string): void;
  /** A plate pressed ("held"), carried, or let go (null). */
  onCarry(state: IslesCarryState): void;
};

/** The carry as the stage's gestures drive it (islesGesture.ts), in client pixels. */
export type IslesCarryHands = {
  /** Lifts a figure or desk, by its target; false when it can't be carried. */
  lift(target: string, at: { x: number; y: number }): boolean;
  move(at: { x: number; y: number }): void;
  drop(at: { x: number; y: number }): void;
  cancel(): void;
  /** The view moved under a still pointer: aim again. */
  refresh(): void;
};

/** A plate pressed but not yet moved, carried, or neither. */
export type IslesCarryState = "held" | "carried" | null;

const NO_HANDS: IslesCarryHands = {
  lift: () => false,
  move: () => undefined,
  drop: () => undefined,
  cancel: () => undefined,
  refresh: () => undefined,
};

/**
 * Carrying a plate in the World view (owner try 5, item 8), as Town carries
 * a desk or agent: an agent's plate onto another desk moves it there; a
 * desk's plate onto a desk or house moves or reorders it, or, rested on a
 * desk, groups it, by Town's own rules, labels and commands
 * (spatial/move/townDropRules.ts, townMoveActions.tsx, with its
 * confirmations). An agent's plate onto a bin bus stop's label or the bin
 * chip (`data-bin-drop`, binDrop.ts), rested there until it is armed,
 * puts it in the bin, as Town's carry does. The press that ends a drag opens nothing.
 *
 * An agent's figure is carried the same way, by the stage's gestures (the
 * hands returned), alone or with the rest of the selection. While something
 * is carried each room says whether it can take it (`onRooms`), a closed
 * building rested on opens, and Escape puts everything back and does no more.
 */
export function useIslesCarry(
  host: HTMLElement | null,
  ports: IslesCarryPorts,
): IslesCarryHands {
  const latest = useRef(ports);
  latest.current = ports;
  const hands = useRef<IslesCarryHands>(NO_HANDS);
  // The drag is the top layer while it lasts: Escape and Back end it alone.
  // A building that opens under it joins the layers above: the drag's is then
  // made anew, over it.
  const [carried, setCarried] = useState(false);
  const [opened, setOpened] = useState(0);
  const cancel = () => hands.current.cancel();
  const drag = { element: () => null, stays: true };
  useLayer(carried && opened % 2 === 0, cancel, drag);
  useLayer(carried && opened % 2 === 1, cancel, drag);
  useEffect(() => {
    if (!host) return;
    const port = () => latest.current;
    let carry: {
      source: IslesCarrySource;
      from: { x: number; y: number };
      at: { x: number; y: number };
      ghost: HTMLElement | null;
      /** The desk a carried desk rests on, since when, and whether it snapped. */
      rest: { key: string | null; on: boolean };
      timer: ReturnType<typeof clock.setTimeout> | null;
      /** The closed building it rests on, until it opens. */
      dwell: {
        key: string | null;
        timer: ReturnType<typeof clock.setTimeout> | null;
      };
      bin: boolean;
    } | null = null;
    let swallow = false;
    // The carry under way is a plate's, by its own pointer events; a figure's
    // comes from the stage's gestures.
    let plated = false;
    // It left the ground, though Escape may have put it back since.
    let raised = false;
    const end = () => {
      if (!carry) return;
      const { ghost, timer, dwell } = carry;
      carry = null;
      if (timer != null) clock.clearTimeout(timer);
      if (dwell.timer != null) clock.clearTimeout(dwell.timer);
      if (ghost) {
        ghost.remove();
        port().onRooms(null);
        setCarried(false);
        aimAtBinTarget(null);
      }
      port().onCarry(null);
    };
    /** Rests over room `key`'s closed building, or over none. */
    const dwell = (key: string | null) => {
      if (!carry) return;
      const closed = key !== null && port().closed(key) ? key : null;
      if (carry.dwell.key === closed) return;
      if (carry.dwell.timer != null) clock.clearTimeout(carry.dwell.timer);
      carry.dwell = {
        key: closed,
        timer:
          closed === null
            ? null
            : clock.setTimeout(() => {
                if (carry?.dwell.key !== closed) return;
                carry.dwell.timer = null;
                port().open(closed);
                setOpened((count) => count + 1);
              }, ISLES_DWELL_MS),
      };
    };
    /** Where the carry would land at its pointer; the ghost says so. */
    const aim = () => {
      if (!carry?.ghost) return;
      const { source, at, ghost } = carry;
      const group = source.group ?? [];
      // Rested on a stop or the bin until it is armed, a drop bins it: one
      // agent at a time.
      carry.bin =
        source.leaf && group.length < 2
          ? aimAtBinTarget(at, aim) !== null
          : false;
      const ready = carry.bin && binDropArmed();
      ghost.style.left = `${at.x}px`;
      ghost.style.top = `${at.y}px`;
      ghost.toggleAttribute("data-over", ready);
      const drag = source.drag;
      if (carry.bin || !drag) {
        say(
          ghost,
          carry.bin
            ? ready
              ? "Put in the bin"
              : "Hold to put in the bin"
            : (source.leaf?.label ?? drag?.label ?? ""),
        );
        if (drag) drag.target = undefined;
        ghost.toggleAttribute("data-valid", ready);
        dwell(null);
        return;
      }
      const hit = port().hitAt(at);
      const model = port().model();
      dwell(hit?.kind === "room" ? hit.key : null);
      if (group.length > 1) {
        drag.target = groupDropTarget(group, hit, model);
        say(ghost, drag.target.label);
        ghost.toggleAttribute("data-valid", drag.target.key !== null);
        return;
      }
      // Rested on a desk long enough, it snaps to it (Town's magnet).
      const mate = townMagnetDesk(drag, hit, model);
      if (mate !== carry.rest.key) {
        if (carry.timer != null) clock.clearTimeout(carry.timer);
        carry.rest = { key: mate, on: false };
        carry.timer = mate
          ? clock.setTimeout(() => {
              if (!carry || carry.rest.key !== mate) return;
              carry.rest.on = true;
              carry.timer = null;
              aim();
            }, TOWN_MAGNET_MS)
          : null;
      }
      const { deskTeams, groupedDesks } = port().teams();
      const target = townDropTarget(
        drag,
        hit,
        model,
        deskTeams,
        carry.rest.on ? carry.rest.key : null,
        groupedDesks,
      );
      drag.target = target;
      say(ghost, target.label);
      ghost.toggleAttribute("data-valid", target.key !== null);
    };
    const begin = (source: IslesCarrySource, at: { x: number; y: number }) => {
      end();
      raised = false;
      carry = {
        source,
        from: at,
        at,
        ghost: null,
        rest: { key: null, on: false },
        timer: null,
        dwell: { key: null, timer: null },
        bin: false,
      };
      // Held: no hover card stands between the pointer and where it goes
      // (owner try 6, item 4).
      port().onCarry("held");
    };
    /** Off the ground: its label by the pointer, and every room's answer. */
    const raise = () => {
      if (!carry || carry.ghost) return;
      raised = true;
      const { source } = carry;
      const ghost = document.createElement("div");
      ghost.className = "isles-bin-carry";
      if (source.look) ghost.append(islesBeanAvatar(source.look));
      ghost.append(document.createElement("span"));
      document.body.append(ghost);
      carry.ghost = ghost;
      setCarried(true);
      port().onCarry("carried");
      port().onRooms(
        carryRooms(source.drag, source.group ?? [], port().model()),
      );
    };
    const drop = (at: { x: number; y: number }) => {
      if (!carry?.ghost) return end();
      carry.at = at;
      aim();
      const { source, bin } = carry;
      const ready = bin && binDropArmed();
      end();
      // Let go on a stop or the bin before it armed: nothing happens.
      if (bin) {
        if (ready && source.leaf) void putInBin(source.leaf, "world");
        return;
      }
      const drag = source.drag;
      const key = drag?.target?.key;
      if (!drag || !key) return;
      if (source.group && source.group.length > 1)
        port().dropGroup(source.group, key);
      else port().drop(townCarryCommand(drag, key));
    };
    hands.current = {
      lift: (target, at) => {
        const source = port().pick(target);
        if (!source || (!source.drag && !source.leaf)) return false;
        begin(source, at);
        raise();
        aim();
        return true;
      },
      move: (at) => {
        if (!carry?.ghost) return;
        carry.at = at;
        aim();
      },
      drop,
      cancel: end,
      refresh: aim,
    };
    const down = (event: PointerEvent) => {
      swallow = false;
      // With Shift, Ctrl or Cmd it selects instead (islesPointing.ts).
      if (event.button !== 0) return;
      if (event.shiftKey || event.ctrlKey || event.metaKey) return;
      const label = (event.target as Element | null)?.closest("[data-label]");
      const source = label && port().pick(label.getAttribute("data-label")!);
      if (!source || (!source.drag && !source.leaf)) return;
      begin(source, { x: event.clientX, y: event.clientY });
      plated = true;
    };
    const move = (event: PointerEvent) => {
      if (!carry || !plated) return;
      carry.at = { x: event.clientX, y: event.clientY };
      if (
        !carry.ghost &&
        Math.hypot(carry.at.x - carry.from.x, carry.at.y - carry.from.y) <
          DRAG_FROM
      )
        return;
      raise();
      aim();
    };
    const up = (event: PointerEvent) => {
      if (!plated) return;
      plated = false;
      swallow = raised;
      drop({ x: event.clientX, y: event.clientY });
    };
    const lost = () => {
      if (!plated) return;
      plated = false;
      end();
    };
    // The click that ends a drag is the drag's, not the plate's.
    const click = (event: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      event.stopPropagation();
      event.preventDefault();
    };
    host.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", lost);
    host.addEventListener("click", click, true);
    return () => {
      end();
      hands.current = NO_HANDS;
      host.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", lost);
      host.removeEventListener("click", click, true);
    };
  }, [host]);
  // The same object for the view's life; each call reaches the carry of now.
  const [stable] = useState<IslesCarryHands>(() => ({
    lift: (key, at) => hands.current.lift(key, at),
    move: (at) => hands.current.move(at),
    drop: (at) => hands.current.drop(at),
    cancel: () => hands.current.cancel(),
    refresh: () => hands.current.refresh(),
  }));
  return stable;
}
