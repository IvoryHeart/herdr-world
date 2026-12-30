import type { IslesCameraPose } from "./islesCamera";
import type { IslesStage } from "./islesStage";

/** What the World view's DOM drives on the stage. */
export type IslesStageHandle = Pick<
  IslesStage,
  | "project"
  | "size"
  | "distance"
  | "view"
  | "flying"
  | "fly"
  | "focus"
  | "focusHouse"
  | "level"
  | "back"
  | "frameIsland"
  | "frameAll"
  | "setFrameBand"
  | "shiftView"
  | "frame"
  | "zoomStep"
  | "turnStep"
  | "onView"
  | "onTap"
  | "onHover"
  | "onHands"
  | "takePointer"
  | "setSelecting"
  | "cancelHands"
  | "setSigns"
  | "rayAt"
  | "open"
  | "setGhosts"
  | "setHoverMark"
  | "setSelectMark"
  | "setLens"
  | "setDelivery"
  | "truckAt"
  | "setBus"
  | "setPlace"
  | "movePlace"
  | "settlePlace"
  | "setCampuses"
  | "makeRoom"
  | "settleGround"
  | "seeOnGround"
>;

/** A camera level to go back to: its pose and its roofs' lift. */
export type IslesCameraLevel = { pose: IslesCameraPose; lift: number };
