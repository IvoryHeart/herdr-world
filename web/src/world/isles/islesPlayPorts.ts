/**
 * What the World view gives the shared card and keys
 * (spatial/play/playPorts.ts): where its targets are on screen, how its
 * camera flies, and what its own presses already open.
 */

import type { ShortcutId } from "../../shortcutBindings";
import { requestAgentLaunch } from "../agentProfiles";
import type { HerdrOfficeProjection } from "../herdrOfficeProjection";
import type { PlayPorts, PlaySpot } from "../spatial/play/playPorts";
import { type SpatialRef, spatialRef } from "../spatial/play/selection";
import type { RoomSeats } from "../spatial/roomSeats";
import type { WorldObject } from "../worldObject";
import { type IslesLensId, islesLensStep } from "./islesLens";
import { islesPlanView } from "./islesPlanView";
import type { IslesStageHandle } from "./islesStage";
import type { IslesTarget } from "./islesTargets";
import { islesFlyTo } from "./useIslesFollow";

const PLACES: Partial<Record<ShortcutId, string>> = {
  "go.apartments": "place:apartments",
  "go.library": "place:library",
  "go.postOffice": "place:post-office",
  "go.observatory": "place:observatory",
  "go.warehouse": "place:warehouse",
  "go.university": "place:university",
  "go.shipyard": "place:shipyard",
};
const CENTRE = "place:town-centre";
const NOT_DRAWN = "The World view is still being drawn";
const PLACE_OPEN = "Leave the open building first";

/** A target as the views' shared selection holds it, when it can be. */
export function islesRefOf(
  office: HerdrOfficeProjection,
  { kind, agent, plot }: Pick<IslesTarget, "kind" | "agent" | "plot">,
): SpatialRef | null {
  if (kind === "agent" && agent) return spatialRef(office, "agent", agent);
  if (kind === "house" && plot) return spatialRef(office, "room", plot);
  return kind === "place" && plot ? { kind: "place", key: plot } : null;
}

/** The target a selected thing is drawn as. */
export const islesTargetKey = ({
  kind,
  key,
}: Pick<SpatialRef, "kind" | "key">) =>
  `${kind === "room" ? "house" : kind}:${key}`;

type Ports = {
  world: WorldObject;
  office: HerdrOfficeProjection;
  stage: IslesStageHandle | null;
  targets: readonly IslesTarget[];
  byKey: ReadonlyMap<string, IslesTarget>;
  /** Out of sight behind the building opened close up (useIslesAim.ts). */
  hides(target: IslesTarget): boolean;
  /** The camera goes in one level, to a target (useIslesLevels.tsx). */
  enter(key?: string): void;
  setFocused(key: string | null): void;
  /**
   * Whether an open room shows a target: an agent at its desk opens its
   * room. Whatever else is open closes.
   */
  shows(target: IslesTarget): boolean;
  /** A building other than a room stands open. */
  placeOpen: boolean;
  leavePlace(): void;
  /** Opens a place as a press on it does. */
  openPlace(target: IslesTarget): void;
  lens: IslesLensId;
  onLens(lens: IslesLensId): void;
  rooms?: RoomSeats & { onNewAgent(roomKey: string): void };
  openTerminal?: (nodeId: string) => unknown;
  /** The agent's full card, held open at a client point. */
  openCard(agentKey: string, at: { x: number; y: number }): void;
} & Pick<
  PlayPorts,
  "windowsOpen" | "choosing" | "inside" | "openChat" | "move" | "team" | "toast"
>;

/** Points of the sea that tell one view of the camera from another. */
const CAMERA_MARKS = [
  [0, 0],
  [20, 0],
  [0, 20],
] as const;

export function islesPlayPorts(ports: Ports): PlayPorts {
  const { world, office, stage, targets, byKey, rooms, toast } = ports;
  const islands = targets.filter(({ kind }) => kind === "island");
  const bounds = () =>
    document.querySelector(".isles-overlay")?.getBoundingClientRect();
  const spots = (): PlaySpot[] => {
    const box = bounds();
    if (!stage || !box) return [];
    const { width, height } = stage.size;
    return targets.flatMap((target) => {
      const ref = islesRefOf(office, target);
      if (!ref || ports.hides(target)) return [];
      const { x, y, front } = stage.project(target.x, target.y, target.z);
      if (!front || x < 0 || y < 0 || x > width || y > height) return [];
      return [{ ref, label: target.name, x: box.left + x, y: box.top + y }];
    });
  };
  /** Brings a target into view: in its open room, else by a flight. */
  const fly = (target: IslesTarget | undefined) => {
    if (!stage || !target) return false;
    ports.setFocused(target.key);
    if (ports.shows(target)) return true;
    ports.enter(target.key);
    islesFlyTo(stage, target);
    return true;
  };
  const goTo: PlayPorts["goTo"] = (ref) =>
    void fly(byKey.get(islesTargetKey(ref)));
  const placeName = (key: string) =>
    byKey.get(`place:${key}`)?.name.split(":")[0] ?? key;
  return {
    view: "world",
    map: ".isles-overlay",
    world,
    office,
    windowsOpen: ports.windowsOpen,
    choosing: ports.choosing,
    inside: ports.inside,
    spots,
    onCamera(moved) {
      if (!stage) return () => {};
      // A view is told of its next frame too, though nothing moved.
      const view = () =>
        CAMERA_MARKS.map(([x, z]) => {
          const at = stage.project(x, 0, z);
          return `${Math.round(at.x)},${Math.round(at.y)}`;
        }).join(" ");
      let was = view();
      return stage.onView(() => {
        const now = view();
        if (now === was) return;
        was = now;
        moved();
      });
    },
    goTo,
    islands: () => islands.map(({ text }) => text),
    goIsland: (index) => fly(islands[index]),
    goPlace(id) {
      if (!stage) return NOT_DRAWN;
      if (id === "go.center")
        return fly(byKey.get(CENTRE)) ? null : "There is no town centre here";
      const target = byKey.get(PLACES[id] ?? "");
      if (!target) return "That building isn't on the map";
      if (ports.placeOpen) ports.leavePlace();
      ports.openPlace(target);
      return null;
    },
    stage(id) {
      if (!stage) return NOT_DRAWN;
      if (id === "stage.turnLeft") stage.turnStep(-1);
      else if (id === "stage.turnRight") stage.turnStep(1);
      else if (id === "stage.zoomIn") stage.zoomStep(1);
      else if (id === "stage.zoomOut") stage.zoomStep(-1);
      else if (id === "stage.all") {
        if (ports.placeOpen) ports.leavePlace();
        stage.frameAll(true);
      } else if (id === "stage.roofs") islesPlanView.toggleRoofs();
      else if (id === "stage.down") islesPlanView.toggleDown();
      else if (ports.placeOpen) return PLACE_OPEN;
      else if (id === "stage.lens") ports.onLens(islesLensStep(ports.lens, 1));
      else if (id === "stage.lensPrevious")
        ports.onLens(islesLensStep(ports.lens, -1));
      return null;
    },
    openChat: ports.openChat,
    openTerminal: (nodeId) => ports.openTerminal?.(nodeId),
    openRoom(key) {
      const target = byKey.get(`house:${key}`);
      if (target) ports.openPlace(target);
    },
    openPlace(key) {
      const target = byKey.get(`place:${key}`);
      if (target) ports.openPlace(target);
    },
    placeName,
    move: ports.move,
    team: ports.team,
    details(agentKey) {
      const box = bounds();
      const at = spots().find(({ ref }) => ref.key === agentKey);
      ports.openCard(
        agentKey,
        at ?? {
          x: (box?.left ?? 0) + (box?.width ?? 0) / 2,
          y: (box?.top ?? 0) + (box?.height ?? 0) / 2,
        },
      );
    },
    newAgent(roomKey) {
      if (roomKey && rooms?.canCreateSeat(roomKey)) rooms.onNewAgent(roomKey);
      else requestAgentLaunch({}, "center");
    },
    newAgentWhy: (roomKey) =>
      rooms?.canCreateSeat(roomKey)
        ? null
        : (rooms?.createSeatReason(roomKey) ?? "No agent can start here"),
    toast,
  };
}
