import type { TownCamera, TownLevel, TownViewport } from "./townCamera";
import type { TownMoveResult } from "../spatial/move/townMoves";
import type { TownRoomPlacement } from "./townRoomPlace";
import type { TownSceneFrame } from "./scene/townSceneDiff";

export type TownRendererHandle = {
  camera: TownCamera;
  readonly level: TownLevel;
  /**
   * Whether DOM-drawn agents (riders, arrivals) at Town point x, y wear
   * close-ups: the agents indoors do, and the point is within `reach` Town
   * pixels of the screen (townRendererCloseup.ts).
   */
  closeupAt(x: number, y: number, reach: number): boolean;
  /** The town now and what changed since the last frame applied (scene/townSceneDiff.ts). */
  apply(frame: TownSceneFrame): void;
  setViewport(viewport: TownViewport): void;
  /** Ask for a redraw after camera input; the reason is traced. */
  invalidate(reason?: string): void;
  actorPosition(key: string): { x: number; y: number; seated: boolean } | null;
  /** The bus stops where agents wait: their signs show a red flag. */
  setWaitingStops(keys: ReadonlySet<string>): void;
  roofAlpha(hostKey: string): number;
  /**
   * A building gliding or fading in after a topology change: its drawn
   * offset (world pixels) and opacity, for the DOM drawn over it.
   */
  buildingMotion(
    hostKey: string,
  ): { x: number; y: number; alpha: number } | null;
  /** Lift a desk, agent or room under the pointer for a drag. */
  beginDrag(
    kind: "desk" | "agent" | "room",
    key: string,
    x: number,
    y: number,
  ): void;
  /** Follow the pointer (world point) and show where it would land. */
  /** `snap`: the target is a desk the carried desk groups with. */
  moveDrag(
    x: number,
    y: number,
    targetKey: string | null,
    snap?: boolean,
    /** A carried room: where every room would stand if it landed here. */
    room?: TownRoomPlacement | null,
  ): void;
  /** Spring back to its spot, or wait at the target while Herdr moves it. */
  endDrag(mode: "cancel" | "park"): void;
  /** Land on the target with a puff, spring home, or fade when uncertain. */
  finishMove(result: TownMoveResult): void;
  /** Tidy rooms: glide a building's rooms once the town shows them moved. */
  beginGlide(hostKey: string): void;
  finishGlide(result: TownMoveResult): void;
  destroy(): void;
};
