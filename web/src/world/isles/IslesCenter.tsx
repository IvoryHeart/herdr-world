import { MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFocusClock } from "../FocusControls";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import { useWorldProfiles } from "../useWorldProfiles";
import type { WorldObject } from "../worldObject";
import {
  focusAction,
  launchAction,
  needsYouAction,
  profilesAction,
  resolveTownMaster,
  townMasterAction,
} from "../spatial/center/centerActions";
import { withBuildingsAction } from "../spatial/center/centerBuildings";
import {
  placeTownCenterMenu,
  TownCenterMenu,
  type TownCenterAction,
  type TownCenterStep,
} from "../spatial/center/CenterRing";
import { type ArchipelagoLayout, ISLES_TOWN_HALL } from "../spatial/islands";
import type { IslesStageHandle } from "./islesStage";

/** A place the Buildings ring offers, by Town's key (townPlaces.ts). */
type CenterPlace =
  | "apartments"
  | "library"
  | "post"
  | "observatory"
  | "warehouse";

/** Town's place keys as the World view's plots. */
const PLOTS: Record<CenterPlace, string> = {
  apartments: "apartments",
  library: "library",
  post: "post-office",
  observatory: "observatory",
  warehouse: "warehouse",
};

/**
 * The ring's middle: the Town hall's steps on the plaza, in world metres,
 * where the prototype's open Town hall stands its Town Master.
 */
function centreDoors(layout: ArchipelagoLayout) {
  const home = layout.islands.find((island) => island.home);
  if (!home?.plots.some((one) => one.key === "town-centre")) return null;
  return {
    x: home.x + ISLES_TOWN_HALL.x,
    y: 1.2,
    z: home.z + ISLES_TOWN_HALL.z + ISLES_TOWN_HALL.d / 2 + 0.6,
  };
}

/**
 * The town center's actions as the World view offers them, as Board's hub
 * does (board/BoardHub.tsx): New agent (the launcher asks where), the Town
 * master, Needs you, Focus, Profiles, and **Buildings** with the places
 * that open now. Town's New room and Summary stay Town's.
 * @internal Exported for tests.
 */
export function islesCenterActions({
  world,
  office,
  holder,
  focusing,
  places,
  openChat,
  goToMaster,
  toast,
}: {
  world: Pick<WorldObject, "leaves">;
  office: Pick<HerdrOfficeProjection, "roster">;
  holder: { connection_id: string; terminal_id: string } | null;
  focusing: boolean;
  places: { opens(plot: string): boolean; open(plot: string): boolean };
  openChat(agentKey: string): void;
  /** Takes the camera to the Town master at its desk: a choice, never on its own. */
  goToMaster?: () => void;
  toast(kind: "ok" | "error", text: string): void;
}): TownCenterAction[] {
  const actions = [
    launchAction(null),
    townMasterAction({
      world,
      roster: office.roster,
      holder,
      openChat,
      toast,
    }),
    // The hall points to the Town master's desk, where it sits (the port-54
    // ruling): chosen here, the camera goes there.
    ...(holder && goToMaster
      ? [
          {
            id: "master-desk",
            label: "Town master's desk",
            icon: MapPin,
            run: goToMaster,
          },
        ]
      : []),
    needsYouAction(),
    focusAction(focusing ? "On" : null),
    profilesAction(),
  ];
  return withBuildingsAction(actions, {
    opens: (key) => key in PLOTS && places.opens(PLOTS[key as CenterPlace]),
    open: (key) => places.open(PLOTS[key as CenterPlace]),
  });
}

/**
 * The World view's town centre (world-view D7): pressing it opens the
 * center ring, the same ring as Town's (spatial/center/CenterRing.tsx),
 * centred on its doors and following them as the camera moves.
 */
export function useIslesCenter({
  stage,
  layout,
  world,
  office,
  places,
  openChat,
  openPeek,
  toast,
}: {
  stage: IslesStageHandle | null;
  layout: ArchipelagoLayout;
  world: WorldObject;
  office: HerdrOfficeProjection;
  places: { opens(plot: string): boolean; open(plot: string): boolean };
  openChat(agentKey: string): void;
  /** Opens an agent's peek beside where the camera lands. */
  openPeek(agentKey: string): void;
  toast(kind: "ok" | "error", text: string): void;
}) {
  const [open, setOpen] = useState(false);
  const holder = useWorldProfiles().town_master;
  const focus = useFocusClock();
  const menu = useRef<HTMLElement | null>(null);
  const steps = useRef<readonly TownCenterStep[]>([]);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const place = (
    element: HTMLElement | null = menu.current,
    along: readonly TownCenterStep[] = steps.current,
  ) => {
    const doors = centreDoors(layoutRef.current);
    if (!element || !stage || !doors) return;
    menu.current = element;
    steps.current = along;
    const { width, height } = stage.size;
    placeTownCenterMenu(
      element,
      stage.project(doors.x, doors.y, doors.z),
      width,
      height,
      along,
    );
  };
  const placeRef = useRef(place);
  placeRef.current = place;
  useEffect(() => {
    if (!stage || !open) return;
    return stage.onView(() => placeRef.current());
  }, [stage, open]);
  const close = () => {
    menu.current = null;
    steps.current = [];
    setOpen(false);
  };
  const ring = open ? (
    <div className="town-view-shell isles-peek-layer isles-center-layer">
      <TownCenterMenu
        actions={islesCenterActions({
          world,
          office,
          holder,
          focusing: !!focus.left,
          places,
          openChat,
          goToMaster: () => {
            close();
            void resolveTownMaster(world, office.roster, holder!)
              .catch(() => undefined)
              .then((master) => {
                if (master) openPeek(master.key);
                else toast("error", "The Town master isn't in Town now");
              });
          },
          toast,
        })}
        viewportWidth={stage?.size.width ?? 0}
        place={(element, along) => placeRef.current(element, along)}
        onClose={close}
      />
    </div>
  ) : null;
  // As the prototype's open Town hall: the camera flies down to the hall's
  // steps, square on to its front, and the ring opens there. The Town
  // master sits at its desk (port-54's ruling); the ring's Town master
  // talks to it and its desk row takes the camera there, only when chosen.
  const openAtHall = () => {
    const doors = centreDoors(layoutRef.current);
    if (stage && doors) stage.focus(doors.x, doors.z - 1.2, 4.6, 0);
    setOpen(true);
  };
  return { open: openAtHall, ring };
}
