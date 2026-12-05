/**
 * Town's facts for Board while Board is shown (board/boardTownFacts.ts). Board
 * passes no selection, pins or expanded rooms: those change which desks Town
 * draws, not what it counts. Board keeps Town's room preparation running
 * while it is shown, so its dense-World work includes Town's.
 */

import { useEffect, useMemo } from "react";
import {
  createOfficeProjector,
  TOWN_PRESENTATION_BOUNDS,
} from "../herdrOfficeProjection";
import { useTownWaiting } from "../town/townWaiting";
import { worldRuntimeStore } from "../runtimeStore";
import { useWorldNeedsYou } from "../useWorldNeedsYou";
import { useWorldAsks } from "../worldAsks";
import type { WorldObject } from "../worldObject";
import { boardFacts, type BoardFacts } from "./boardTownFacts";

/** Town's facts over `world`, as Town shows them, while Board is shown. */
export function useBoardFacts(world: WorldObject): BoardFacts {
  // The runtime prepares Town's rooms in slices for every update, as it does
  // for Town, so the projection below reuses them instead of building them.
  useEffect(() => worldRuntimeStore.retainView("town"), []);
  const project = useMemo(
    () => createOfficeProjector(TOWN_PRESENTATION_BOUNDS),
    [],
  );
  const office = useMemo(
    () => project(world, Date.now(), null),
    [project, world],
  );
  const waiting = useTownWaiting(world);
  const asks = useWorldAsks();
  const needsYou = useWorldNeedsYou();
  return useMemo(
    () => boardFacts(office, waiting, world, asks, needsYou),
    [office, waiting, world, asks, needsYou],
  );
}
