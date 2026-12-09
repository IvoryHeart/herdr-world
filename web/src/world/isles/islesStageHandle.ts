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
  | "rayAt"
  | "open"
  | "setGhosts"
  | "setLens"
  | "setDelivery"
  | "truckAt"
  | "setBus"
  | "setPlace"
  | "movePlace"
  | "settlePlace"
>;
