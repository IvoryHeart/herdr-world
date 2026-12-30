import { useMemo, useState } from "react";
import {
  chatPrefillTarget,
  prefillChat,
} from "../../components/chat/chatPrefill";
import { useSystemBack } from "../../systemBack";
import { NO_TRACE } from "../devtools/flag";
import type { DeskPins } from "../deskPins";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import { useRelations } from "../relations";
import {
  townMoveActions,
  type TownMoveConfirm,
} from "../spatial/move/townMoveActions";
import type { TownMoveFlow } from "../spatial/move/townMoveMenu";
import type { TownToast } from "../spatial/move/TownToasts";
import type { TerminalColors } from "../terminalColor";
import type { WorldObject, WorldObjectNode } from "../worldObject";
import { townDeskTeams } from "../spatial/move/deskTeams";
import { townCarryFor, type TownDropHit } from "../spatial/move/townDropRules";
import { type Order, orderFor, type OrderTarget } from "../spatial/move/orders";
import { useGroupMove } from "../spatial/move/useGroupMove";
import { officeIndex } from "../spatial/officeIndex";
import { townDeskPins } from "../spatial/pinOrder";
import { binnableAgent, putInBin } from "../bin/putInBin";
import type { IslesAgent } from "./islesModel";
import type { IslesTarget } from "./islesTargets";
import type { IslesCarryPorts, IslesCarrySource } from "./useIslesCarry";

/**
 * The World view's desk and agent moves (world-view design D13): the same
 * chooser, menus, confirmation and requests as Town's
 * (spatial/move/townMoveActions.tsx), opened from the peek's Move or with M
 * on an agent in the list, or by carrying a plate (`carry`, owner try 5,
 * item 8) or an agent's figure, alone or with the selection, through Town's
 * drop rules, or by a right-click's order (spatial/move/orders.ts). Several
 * agents go one by one (spatial/move/useGroupMove.tsx). A desk that joins a team has no cell
 * to hold here (`seatJoin` stays a no-op): Town lays it out by tab order
 * when it next draws, not beside its teammate.
 */
export function useIslesMoves({
  world,
  office,
  deskPins,
  colors,
  toast,
}: {
  world: WorldObject;
  office: HerdrOfficeProjection;
  deskPins: DeskPins;
  colors: TerminalColors;
  toast: TownToast;
}) {
  const [moveFlow, setMoveFlow] = useState<TownMoveFlow | null>(null);
  const [movingKey, setMovingKey] = useState<string | null>(null);
  const [moveConfirm, setMoveConfirm] = useState<TownMoveConfirm | null>(null);
  const relations = useRelations(world);
  const agentByKey = useMemo(
    () => new Map(office.roster.map((entry) => [entry.agent.key, entry])),
    [office.roster],
  );
  useSystemBack(moveFlow !== null, () => setMoveFlow(null), "popup");
  const { dialogs, runCarry, sendGroupStep } = townMoveActions({
    moveFlow,
    setMoveFlow,
    movingKey,
    setMovingKey,
    moveConfirm,
    setMoveConfirm,
    world,
    office,
    deskPins,
    relations: relations.relations,
    terminalColors: colors,
    agentByKey,
    roomForKey: (key) =>
      key ? (office.rooms.find((room) => room.key === key) ?? null) : null,
    toast,
    trace: NO_TRACE,
  });
  // The office and teams as Town's drop rules read them (townDropRules.ts).
  const model = useMemo(
    () => ({
      ...officeIndex(office),
      deskPins: townDeskPins(office, deskPins),
    }),
    [office, deskPins],
  );
  const group = useGroupMove({
    model,
    busy: movingKey !== null,
    send: sendGroupStep,
    setMovingKey,
    refuse: (reason) => toast("error", reason),
  });
  const teams = useMemo(
    () =>
      townDeskTeams(
        model.desks.values(),
        relations.relations,
        relations.places,
        relations.teams,
      ),
    [model, relations],
  );
  /** What a target is, as a drop reads it: an agent (away from its desk: standing), a desk, or a house's room. */
  const hitOf = (
    target: IslesTarget | null | undefined,
    standing: (agentKey: string) => boolean,
  ): TownDropHit | null => {
    if (target?.kind === "agent" && target.agent)
      return standing(target.agent)
        ? { kind: "agent", key: target.agent, standing: true }
        : { kind: "agent", key: target.agent };
    if (target?.kind === "desk" && target.item)
      return { kind: "desk", key: target.item };
    if ((target?.kind === "house" || target?.kind === "seat") && target.plot)
      return { kind: "room", key: target.plot };
    return null;
  };
  return {
    /** Its Move or Team up window, or what that asks, is up. */
    choosing:
      moveFlow !== null || moveConfirm !== null || group.dialog !== null,
    /**
     * A plate's carry (useIslesCarry.ts) through Town's rules and moves:
     * `targets` by key, `pickAt` the stage's pick (overlay pixels), World's
     * nodes (an agent's, if the bin can take it) and the scene's agents
     * (one away from its desk stands).
     */
    carry: (ports: {
      targets: ReadonlyMap<string, IslesTarget>;
      pickAt(x: number, y: number): IslesTarget | null;
      nodeById: ReadonlyMap<string, WorldObjectNode>;
      agents: readonly IslesAgent[];
      onCarry: IslesCarryPorts["onCarry"];
      /** The agents selected: one of them carried brings the rest. */
      selected: ReadonlySet<string>;
      onRooms: IslesCarryPorts["onRooms"];
      closed: IslesCarryPorts["closed"];
      open: IslesCarryPorts["open"];
    }): IslesCarryPorts => {
      const standing = (key: string) =>
        ports.agents.find((agent) => agent.key === key)?.place.kind !== "desk";
      const { selected } = ports;
      const leafOf = (key: string) => {
        const agent = agentByKey.get(key)?.agent;
        const node = agent && ports.nodeById.get(agent.nodeId);
        return binnableAgent(node) ? node : null;
      };
      const figure = (key: string): IslesCarrySource => ({
        drag: townCarryFor({ kind: "agent", key }, model),
        leaf: leafOf(key),
        look: ports.agents.find((agent) => agent.key === key)?.look ?? null,
        ...(selected.size > 1 && selected.has(key)
          ? { group: [...selected] }
          : {}),
      });
      return {
        pick: (label) => {
          const target = ports.targets.get(label);
          if (target?.kind === "agent" && target.agent)
            return figure(target.agent);
          const hit = hitOf(target, standing);
          return {
            drag: hit?.kind === "room" ? null : townCarryFor(hit, model),
            leaf: null,
          };
        },
        hitAt: (point) => {
          const plate = document
            .elementsFromPoint(point.x, point.y)
            .map((element) => element.closest("[data-label]"))
            .find(Boolean);
          if (plate)
            return hitOf(
              ports.targets.get(plate.getAttribute("data-label")!),
              standing,
            );
          const box = document
            .querySelector(".isles-overlay")
            ?.getBoundingClientRect();
          const x = point.x - (box?.left ?? 0);
          const y = point.y - (box?.top ?? 0);
          return hitOf(ports.pickAt(x, y), standing);
        },
        model: () => model,
        teams: () => teams,
        drop: (command) => void runCarry(command),
        dropGroup: (keys, roomKey) => void group.ask(keys, roomKey),
        onRooms: ports.onRooms,
        closed: ports.closed,
        open: ports.open,
        onCarry: ports.onCarry,
      };
    },
    /** What a right-click on `target` orders the agents `keys` to do. */
    order: (keys: readonly string[], target: OrderTarget | null) =>
      orderFor(keys, target, model),
    /**
     * Runs an order: a move at once, with its own confirmation; several
     * agents' shown first; a message into its agent's chat, opened and never
     * sent; the bin with today's confirmation.
     */
    runOrder: (
      order: Order,
      ports: {
        nodeById: ReadonlyMap<string, WorldObjectNode>;
        openChat(agentKey: string): void;
      },
    ) => {
      if (order.kind === "move") void runCarry(order.command);
      else if (order.kind === "group") group.ask(order.keys, order.roomKey);
      else if (order.kind === "message") {
        const at = agentByKey.get(order.agentKey)?.agent.currentTerminalRef;
        if (!at) return;
        prefillChat(
          chatPrefillTarget({
            connectionId: at.connectionId,
            generation: at.generation,
            terminalId: at.nativeId,
          }),
          order.text,
        );
        ports.openChat(order.agentKey);
      } else if (order.kind === "bin") {
        const agent = agentByKey.get(order.agentKey)?.agent;
        const node = agent && ports.nodeById.get(agent.nodeId);
        if (binnableAgent(node)) void putInBin(node, "world");
        else toast("error", "That agent can't go in the bin now");
      } else if (order.reason) toast("error", order.reason);
    },
    /** Move an agent's desk to another room (the peek's Move). */
    moveDesk: (deskKey: string) => setMoveFlow({ step: "room", deskKey }),
    /** Team a desk up with another (the card's Team up, as Town's). */
    teamDesk: (deskKey: string) => setMoveFlow({ step: "group", deskKey }),
    /** Move an agent to another desk (M on an agent, as in Town). */
    moveAgent: (agentKey: string) => setMoveFlow({ step: "desk", agentKey }),
    dialogs: (
      <>
        {dialogs}
        {group.dialog}
      </>
    ),
  };
}
