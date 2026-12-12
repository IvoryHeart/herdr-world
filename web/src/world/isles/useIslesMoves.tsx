import { useMemo, useState } from "react";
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
import type { WorldObject } from "../worldObject";

/**
 * The World view's desk and agent moves (world-view design D13): the same
 * chooser, menus, confirmation and requests as Town's
 * (spatial/move/townMoveActions.tsx), opened from the peek's Move or with M
 * on an agent in the list. The World view draws no desks, so a desk that
 * joins a team has no cell to hold here (`seatJoin` stays a no-op): Town
 * lays it out by tab order when it next draws, not beside its teammate.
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
  const { dialogs } = townMoveActions({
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
  return {
    /** Move an agent's desk to another room (the peek's Move). */
    moveDesk: (deskKey: string) => setMoveFlow({ step: "room", deskKey }),
    /** Move an agent to another desk (M on an agent, as in Town). */
    moveAgent: (agentKey: string) => setMoveFlow({ step: "desk", agentKey }),
    dialogs,
  };
}
