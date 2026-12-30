import { useEffect, useMemo } from "react";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type { ArchipelagoLayout } from "../spatial/islands";
import type { IslesScene } from "./islesModel";
import { islesRoofSigns, islesRoomLights } from "./islesRoofSigns";
import type { IslesStageHandle } from "./islesStage";
import type { IslesTarget } from "./islesTargets";

/**
 * Gives the stage what it says of the rooms (islesStageSigns.ts): their
 * names on the roofs, a light over each that needs you, and a ring under
 * every selected agent. Returns the lights, whose questions stand beside
 * them (IslesRoomQuestions.tsx); none while a building is open.
 */
export function useIslesSigns({
  stage,
  layout,
  office,
  scene,
  visible,
  byKey,
  selected,
  placeOpen,
}: {
  stage: IslesStageHandle | null;
  layout: ArchipelagoLayout;
  office: HerdrOfficeProjection;
  scene: IslesScene;
  visible: ReadonlySet<string>;
  byKey: ReadonlyMap<string, IslesTarget>;
  selected: readonly string[];
  placeOpen: boolean;
}) {
  const names = useMemo(() => {
    const labels = new Map(
      office.rooms.map((room) => [room.key, room.displayLabel]),
    );
    return islesRoofSigns({
      layout,
      scene,
      label: (key) => labels.get(key) ?? "",
      shown: (island) => visible.has(island.key),
    });
  }, [layout, office, scene, visible]);
  const lights = useMemo(
    () =>
      placeOpen
        ? []
        : islesRoomLights({
            layout,
            scene,
            shown: (island) => visible.has(island.key),
          }),
    [layout, scene, visible, placeOpen],
  );
  const shapes = useMemo(
    () => selected.flatMap((key) => byKey.get(`agent:${key}`)?.shape ?? []),
    [selected, byKey],
  );
  useEffect(() => stage?.setSigns({ names }), [stage, names]);
  useEffect(() => stage?.setSigns({ lights }), [stage, lights]);
  useEffect(() => stage?.setSigns({ selected: shapes }), [stage, shapes]);
  return lights;
}
