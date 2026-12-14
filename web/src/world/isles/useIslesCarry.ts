import type { TownLook } from "../spatial/look";
import { islesBeanAvatar } from "./islesBeanAvatar";
import { useEffect, useRef } from "react";
import { clock } from "../../clock";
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
import type { WorldLeafObject } from "../worldObject";

/** A carry's label says `text`, beside its bean. */
const say = (ghost: HTMLElement, text: string) => {
  ghost.lastElementChild!.textContent = text;
};

/** How far a press moves before it is a drag, in CSS pixels. */
const DRAG_FROM = 8;

/** What a plate carries: a desk or agent to move (Town's rules), and an agent the bin can take. */
type IslesCarrySource = {
  drag: TownDrag | null;
  leaf: WorldLeafObject | null;
  /** The carried agent's look: its bean beside the carry's label. */
  look?: TownLook | null;
};

export type IslesCarryPorts = {
  /** What a plate (`data-label`) picks up; null for one that carries nothing. */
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
  /** A plate pressed ("held"), carried, or let go (null). */
  onCarry(state: IslesCarryState): void;
};

/** A plate pressed but not yet moved, carried, or neither. */
export type IslesCarryState = "held" | "carried" | null;

/**
 * Carrying a plate in the World view (owner try 5, item 8), as Town carries
 * a desk or agent: an agent's plate onto another desk moves it there; a
 * desk's plate onto a desk or house moves or reorders it, or, rested on a
 * desk, groups it, by Town's own rules, labels and commands
 * (spatial/move/townDropRules.ts, townMoveActions.tsx, with its
 * confirmations). An agent's plate onto a bin bus stop's label or the bin
 * chip (`data-bin-drop`, binDrop.ts), rested there until it is armed,
 * puts it in the bin, as Town's carry does. The press that ends a drag opens nothing.
 */
export function useIslesCarry(
  host: HTMLElement | null,
  ports: IslesCarryPorts,
) {
  const latest = useRef(ports);
  latest.current = ports;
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
      bin: boolean;
    } | null = null;
    let swallow = false;
    const end = () => {
      if (carry?.timer != null) clock.clearTimeout(carry.timer);
      carry?.ghost?.remove();
      if (carry) port().onCarry(null);
      carry = null;
      aimAtBinTarget(null);
    };
    /** Where the carry would land at its pointer; the ghost says so. */
    const aim = () => {
      if (!carry?.ghost) return;
      const { source, at, ghost } = carry;
      // Rested on a stop or the bin until it is armed, a drop bins it.
      carry.bin = source.leaf ? aimAtBinTarget(at, aim) !== null : false;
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
        return;
      }
      const hit = port().hitAt(at);
      const model = port().model();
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
    const down = (event: PointerEvent) => {
      swallow = false;
      if (event.button !== 0) return;
      const label = (event.target as Element | null)?.closest("[data-label]");
      const source = label && port().pick(label.getAttribute("data-label")!);
      if (!source || (!source.drag && !source.leaf)) return;
      const at = { x: event.clientX, y: event.clientY };
      carry = {
        source,
        from: at,
        at,
        ghost: null,
        rest: { key: null, on: false },
        timer: null,
        bin: false,
      };
      // Held: no hover card stands between the pointer and where it goes
      // (owner try 6, item 4).
      port().onCarry("held");
    };
    const move = (event: PointerEvent) => {
      if (!carry) return;
      carry.at = { x: event.clientX, y: event.clientY };
      if (
        !carry.ghost &&
        Math.hypot(carry.at.x - carry.from.x, carry.at.y - carry.from.y) <
          DRAG_FROM
      )
        return;
      if (!carry.ghost) {
        const ghost = document.createElement("div");
        ghost.className = "isles-bin-carry";
        if (carry.source.look) ghost.append(islesBeanAvatar(carry.source.look));
        ghost.append(document.createElement("span"));
        document.body.append(ghost);
        carry.ghost = ghost;
        port().onCarry("carried");
      }
      aim();
    };
    const up = (event: PointerEvent) => {
      if (!carry) return;
      const dragged = carry.ghost !== null;
      if (dragged) {
        carry.at = { x: event.clientX, y: event.clientY };
        aim();
      }
      const { source, bin } = carry;
      const ready = bin && binDropArmed();
      end();
      if (!dragged) return;
      swallow = true;
      // Let go on a stop or the bin before it armed: nothing happens.
      if (bin) {
        if (ready && source.leaf) void putInBin(source.leaf, "world");
        return;
      }
      const drag = source.drag;
      const key = drag?.target?.key;
      if (drag && key) port().drop(townCarryCommand(drag, key));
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
    window.addEventListener("pointercancel", end);
    host.addEventListener("click", click, true);
    return () => {
      end();
      host.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", end);
      host.removeEventListener("click", click, true);
    };
  }, [host]);
}
