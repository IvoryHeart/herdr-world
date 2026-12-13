/**
 * The World view's agent peek, as Town's (owner try 5, item 9): on a
 * desktop, hovering an agent (its figure, or a desk it sits at) shows its
 * card after a moment and leaving closes it (spatial/peek/usePeekHover.ts),
 * and a press opens the agent as every view opens it
 * (spatial/agentOpens.ts: its chat by default). A phone has no hover: a
 * press shows the card, its Open chat first.
 */

import { useEffect } from "react";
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
import type { IslesTarget } from "./islesTargets";

type Peek = { key: string; anchor: IslesAnchor };

export function useIslesPeek({
  world,
  office,
  agentByKey,
  peek,
  setPeek,
  mobile,
  hovered,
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
  /**
   * A plate pressed or carried: no card shows on hover and an open one
   * closes, so none stands between the pointer and the drop (owner try 6,
   * item 4).
   */
  held: boolean;
  stage: { project(x: number, y: number, z: number): IslesAnchor } | null;
  openChat(key: string): void;
  onOpenTerminal?: (nodeId: string) => unknown;
  /** A finished agent's work opened from its card: marked reviewed. */
  reviewed(agent: OfficeAgent): void;
}) {
  const hover = usePeekHover<Peek>(peek !== null, setPeek);
  /** A target's client point, for its card. */
  const anchorOf = (target: IslesTarget) => {
    const box = document
      .querySelector(".isles-overlay")
      ?.getBoundingClientRect();
    const spot = stage?.project(target.x, target.y, target.z);
    return box && spot ? { x: box.left + spot.x, y: box.top + spot.y } : null;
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
  }, [hoveredKey]);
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
