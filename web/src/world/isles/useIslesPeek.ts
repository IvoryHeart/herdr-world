/**
 * The World view's agent peek, as Town's (owner try 5, item 9): on a
 * desktop, hovering an agent (its figure, or a desk it sits at) shows its
 * card after a moment and leaving closes it (spatial/peek/usePeekHover.ts),
 * and a press opens the agent as every view opens it
 * (spatial/agentOpens.ts: its chat by default). A phone has no hover: a
 * press shows the card, its Open chat first.
 */

import { useEffect, useLayoutEffect, useRef } from "react";
import { worldLocalStorage } from "../../browserStorage";
import type {
  HerdrOfficeProjection,
  OfficeAgent,
} from "../herdrOfficeProjection";
import { readOfficePreferences } from "../officePreferences";
import { usePeekHover } from "../spatial/peek/usePeekHover";
import { townAgentOpens } from "../spatial/agentOpens";
import {
  openPeekTerminal,
  openTownDeskMate,
  townDeskPress,
} from "../spatial/press";
import type { WorldObject } from "../worldObject";
import type { IslesAnchor } from "./IslesOverlay";
import { islesTargetReach, type IslesTarget } from "./islesTargets";
import type { IslesStageHandle } from "./islesStageHandle";
import type { PeekBounds } from "../spatial/peek/usePeekPlacement";

type Peek = { key: string; anchor: IslesAnchor };

export function useIslesPeek({
  world,
  office,
  agentByKey,
  peek,
  setPeek,
  mobile,
  hovered,
  targets,
  held,
  stage,
  openChat,
  onOpenTerminal,
  reviewed,
}: {
  world: WorldObject;
  office: HerdrOfficeProjection;
  agentByKey: ReadonlyMap<string, OfficeAgent>;
  peek: Peek | null;
  setPeek(next: Peek | null): void;
  mobile: boolean;
  /** The target the pointer is on, if any. */
  hovered: IslesTarget | undefined;
  targets: ReadonlyMap<string, IslesTarget>;
  /**
   * A plate pressed or carried: no card shows on hover and an open one
   * closes, so none stands between the pointer and the drop (owner try 6,
   * item 4).
   */
  held: boolean;
  stage: Pick<IslesStageHandle, "project" | "onView"> | null;
  openChat(key: string): void;
  onOpenTerminal?: (nodeId: string) => unknown;
  /** A finished agent's work opened from its card: marked reviewed. */
  reviewed(agent: OfficeAgent): void;
}) {
  const hover = usePeekHover<Peek>(peek !== null, setPeek);
  const currentTargets = useRef(targets);
  currentTargets.current = targets;
  const refreshPlacement = useRef<(() => void) | null>(null);
  useLayoutEffect(() => refreshPlacement.current?.(), [targets]);
  const sourceLabel = useRef<{
    key: string;
    element: HTMLElement | undefined;
  } | null>(null);
  /** The figure's hit box, pick radius and visible nameplate in client pixels. */
  const sourceBounds = (key: string): PeekBounds | null => {
    const target = currentTargets.current.get(key);
    const overlay = document.querySelector(".isles-overlay");
    if (!stage || !target || !overlay) return null;
    const box = overlay.getBoundingClientRect();
    const spot = stage.project(target.x, target.y, target.z);
    if (!spot.front) return null;
    const reach = islesTargetReach(target.kind);
    const points = [
      { x: box.left + spot.x - reach, y: box.top + spot.y - reach },
      { x: box.left + spot.x + reach, y: box.top + spot.y + reach },
    ];
    const shape = target.shape;
    if (shape)
      for (const x of [shape.x0, shape.x1])
        for (const y of [shape.y0, shape.y1])
          for (const z of [shape.z0, shape.z1]) {
            const corner = stage.project(x, y, z);
            if (corner.front)
              points.push({ x: box.left + corner.x, y: box.top + corner.y });
          }
    if (
      sourceLabel.current?.key !== key ||
      !sourceLabel.current.element?.isConnected
    )
      sourceLabel.current = {
        key,
        element: Array.from(
          overlay.querySelectorAll<HTMLElement>(".isles-label[data-label]"),
        ).find((label) => label.dataset.label === key),
      };
    const label = sourceLabel.current.element;
    if (label && !label.hidden) {
      const rect = label.getBoundingClientRect();
      if (rect.width && rect.height)
        points.push(
          { x: rect.left, y: rect.top },
          { x: rect.right, y: rect.bottom },
        );
    }
    return {
      left: Math.min(...points.map((point) => point.x)),
      right: Math.max(...points.map((point) => point.x)),
      top: Math.min(...points.map((point) => point.y)),
      bottom: Math.max(...points.map((point) => point.y)),
    };
  };
  /** Keep a hover card beside the thing being pointed at, including its label. */
  const anchorOf = (target: IslesTarget): IslesAnchor | null => {
    const box = document
      .querySelector(".isles-overlay")
      ?.getBoundingClientRect();
    const spot = stage?.project(target.x, target.y, target.z);
    const initial = sourceBounds(target.key);
    return box && spot && stage && initial
      ? {
          x: box.left + spot.x,
          y: box.top + spot.y,
          avoid: {
            bounds: () => {
              const live = sourceBounds(target.key);
              // Motion during the hover delay must not put a control under
              // the original pointer, even if the agent has moved away.
              return live
                ? {
                    left: Math.min(initial.left, live.left),
                    right: Math.max(initial.right, live.right),
                    top: Math.min(initial.top, live.top),
                    bottom: Math.max(initial.bottom, live.bottom),
                  }
                : null;
            },
            subscribe: (update) => {
              refreshPlacement.current = update;
              const off = stage.onView(update);
              return () => {
                off();
                if (refreshPlacement.current === update)
                  refreshPlacement.current = null;
              };
            },
          },
        }
      : null;
  };
  /** Its terminal (Town's rule: a stale agent never opens). */
  const terminal = (agent: OfficeAgent, mark = true) => {
    hover.close();
    if (onOpenTerminal)
      void openPeekTerminal(
        office,
        agent,
        onOpenTerminal,
        mark ? reviewed : undefined,
      ).catch(() => undefined);
  };
  /** The agent a target stands for: its figure's, or the one at its desk. */
  const agentOf = (target: IslesTarget | undefined) => {
    if (target?.kind === "agent" && target.agent) return target.agent;
    if (target?.kind !== "desk" || !target.item) return null;
    const press = townDeskPress(office, target.item);
    return press.kind === "open" && agentByKey.has(press.key)
      ? press.key
      : null;
  };
  const hoveredKey = mobile || held ? null : agentOf(hovered);
  useEffect(() => {
    if (held) hover.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held]);
  // On what is hovered only.
  useEffect(() => {
    const anchor = hoveredKey && hovered ? anchorOf(hovered) : null;
    hover.hover(hoveredKey && anchor ? { key: hoveredKey, anchor } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hoveredKey, hovered?.key]);
  return {
    hover,
    agentOf,
    /** An agent pressed: opened as Town opens it, or its card on a phone. */
    press(key: string, anchor: IslesAnchor) {
      const agent = agentByKey.get(key);
      if (!agent) return;
      const opens = mobile
        ? "peek"
        : townAgentOpens(
            world,
            agent,
            readOfficePreferences(worldLocalStorage).townOpens,
          );
      if (opens === "peek") return hover.show({ key, anchor });
      hover.close();
      if (opens === "chat") return openChat(key);
      // Opened as Town opens it: nothing is reviewed.
      terminal(agent, false);
    },
    /** The card's Open terminal. */
    terminal: (agent: OfficeAgent) => terminal(agent),
    /** A desk mate's terminal from the card. */
    mateTerminal(key: string) {
      hover.close();
      if (onOpenTerminal)
        void openTownDeskMate(office, key, onOpenTerminal, reviewed).catch(
          () => undefined,
        );
    },
  };
}
