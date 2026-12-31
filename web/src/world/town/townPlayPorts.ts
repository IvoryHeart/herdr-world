/**
 * What Town gives the shared card and keys (spatial/play/playPorts.ts): its
 * drawn scene (townPlayStage.ts) and what its own menus already open.
 */

import type { ShortcutId } from "../../shortcutBindings";
import { requestAgentLaunch } from "../agentProfiles";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import { ISLES_CIVIC_LABELS } from "../spatial/civicPlaces";
import type { PlayPorts } from "../spatial/play/playPorts";
import { type SpatialRef, spatialRef } from "../spatial/play/selection";
import type { WorldObject } from "../worldObject";
import type { TownRoomActions } from "./TownCanvas";
import { townPlayStage } from "./townPlayStage";
import type { TownPlaceKey } from "./townPlaces";

const PLACES: Partial<Record<ShortcutId, TownPlaceKey>> = {
  "go.apartments": "apartments",
  "go.library": "library",
  "go.postOffice": "post",
  "go.observatory": "observatory",
  "go.warehouse": "warehouse",
  "go.university": "university",
  "go.shipyard": "shipyard",
};
const NAMES: Record<TownPlaceKey, string> = {
  apartments: ISLES_CIVIC_LABELS.apartments,
  library: ISLES_CIVIC_LABELS.library,
  post: ISLES_CIVIC_LABELS["post-office"],
  observatory: ISLES_CIVIC_LABELS.observatory,
  warehouse: ISLES_CIVIC_LABELS.warehouse,
  university: "University",
  shipyard: "Shipyard",
};
/**
 * Both views select a place by the World view's key, so a number given in
 * one goes there in the other; only the post office's differs.
 */
const townKeyOf = (key: string) =>
  (key === "post-office" ? "post" : key) as TownPlaceKey;
const sharedKeyOf = (key: string) => (key === "post" ? "post-office" : key);
const nameOf = (key: string) => NAMES[townKeyOf(key)] ?? key;
const NOT_DRAWN = "Town is still being drawn";

export function townPlayPorts({
  world,
  office,
  windowsOpen,
  choosing,
  rooms,
  openChat,
  openTerminal,
  openCard,
  move,
  team,
  toast,
}: {
  world: WorldObject;
  office: HerdrOfficeProjection;
  windowsOpen: number;
  choosing: boolean;
  rooms: Pick<
    TownRoomActions,
    "canCreateSeat" | "createSeatReason" | "onNewAgent"
  >;
  openChat(agentKey: string): void;
  openTerminal(nodeId: string): unknown;
  /** The agent's full card, held open at a point. */
  openCard(agentKey: string, at: { x: number; y: number }): void;
  move(deskKey: string): void;
  team(deskKey: string): void;
  toast: PlayPorts["toast"];
}): PlayPorts {
  const spots: PlayPorts["spots"] = () =>
    (townPlayStage.get()?.spots() ?? []).flatMap((spot) => {
      const ref: SpatialRef | null =
        spot.kind === "place"
          ? { kind: "place", key: sharedKeyOf(spot.key) }
          : spatialRef(office, spot.kind, spot.key);
      return ref
        ? [
            {
              ref,
              label: spot.kind === "place" ? nameOf(spot.key) : spot.label,
              x: spot.x,
              y: spot.y,
            },
          ]
        : [];
    });
  const openPlace = (key: TownPlaceKey) =>
    townPlayStage.get()?.openPlace(key)
      ? null
      : `The ${nameOf(key)} can't be opened now`;
  return {
    view: "town",
    map: ".town-view-shell",
    world,
    office,
    windowsOpen,
    choosing,
    spots,
    onCamera: (moved) => townPlayStage.get()?.onCamera(moved) ?? (() => {}),
    goTo: (ref) =>
      townPlayStage
        .get()
        ?.goTo(
          ref.kind === "place" ? { ...ref, key: townKeyOf(ref.key) } : ref,
        ),
    islands: () => townPlayStage.get()?.islands() ?? [],
    goIsland: (index) => townPlayStage.get()?.goIsland(index) ?? false,
    goPlace(id) {
      const place = PLACES[id];
      if (place) return openPlace(place);
      const stage = townPlayStage.get();
      if (!stage) return NOT_DRAWN;
      stage.center();
      return null;
    },
    stage(id) {
      const stage = townPlayStage.get();
      if (!stage) return NOT_DRAWN;
      if (id === "stage.all") stage.all();
      else if (id === "stage.zoomIn") stage.zoom(1);
      else if (id === "stage.zoomOut") stage.zoom(-1);
      else return "Only in the World view";
      return null;
    },
    openChat,
    openTerminal,
    openRoom: (key) => townPlayStage.get()?.goTo({ kind: "room", key }),
    openPlace(key) {
      const why = openPlace(townKeyOf(key));
      if (why) toast("error", why);
    },
    placeName: nameOf,
    move(agentKey) {
      const desk = deskOf(office, agentKey);
      if (desk) move(desk);
    },
    team,
    details(agentKey) {
      const spot = spots().find(({ ref }) => ref.key === agentKey);
      openCard(agentKey, spot ?? { x: innerWidth / 2, y: innerHeight / 2 });
    },
    newAgent(roomKey) {
      if (roomKey && rooms.canCreateSeat(roomKey)) rooms.onNewAgent(roomKey);
      else requestAgentLaunch({}, "center");
    },
    newAgentWhy: (roomKey) =>
      rooms.canCreateSeat(roomKey)
        ? null
        : (rooms.createSeatReason(roomKey) ?? "No agent can start here"),
    toast,
  };
}

const deskOf = (office: HerdrOfficeProjection, agentKey: string) =>
  office.roster.find(({ agent }) => agent.key === agentKey)?.agent.deskKey;
