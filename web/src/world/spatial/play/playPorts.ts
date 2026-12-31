/**
 * What a spatial view gives the shared card, keys and finders
 * (SpatialPlay.tsx): where things are on its screen, how its camera moves,
 * and what it opens. Everything else, what can be done and why not, is
 * shared and read from World.
 */

import type { ShortcutId } from "../../../shortcutBindings";
import type { BinView } from "../../../../../shared/bin";
import type { HerdrOfficeProjection } from "../../herdrOfficeProjection";
import type { WorldObject } from "../../worldObject";
import type { SpatialRef } from "./selection";

/** One thing in view now, in client pixels. */
export type PlaySpot = {
  ref: SpatialRef;
  /** Its accessible name, for F's letters. */
  label: string;
  x: number;
  y: number;
};

export type PlayPorts = {
  view: BinView;
  /** The view's own root element, whose focus is the map's. */
  map: string;
  /** World as presented: the Hosts filter's hidden hosts are left out. */
  world: WorldObject;
  office: HerdrOfficeProjection;
  /** How many of World's windows are open: on a phone they cover the map. */
  windowsOpen: number;
  /** The Move or Team up window is up, over the map. */
  choosing: boolean;
  /** The building whose press opened and selected it, while it stands open. */
  inside?: Pick<SpatialRef, "kind" | "key"> | null;
  /** What is in view, read when a key asks. */
  spots(): readonly PlaySpot[];
  /**
   * Calls `moved` once the camera shows another view than now, however it
   * moves: what stands over the map at `spots` is no longer there.
   */
  onCamera(moved: () => void): () => void;
  /** Brings the camera to a thing; it leaves an open building first. */
  goTo(ref: SpatialRef): void;
  /** The islands' names by place, for the Go to menu. */
  islands(): readonly string[];
  /** Flies to the island of that place; false when there is none. */
  goIsland(index: number): boolean;
  /** Opens a place of the Go to menu; null when it went, else why not. */
  goPlace(id: ShortcutId): string | null;
  /** The camera's and the lens's keys; null when it ran, else why not. */
  stage(id: ShortcutId): string | null;
  openChat(agentKey: string): void;
  openTerminal(nodeId: string): unknown;
  openRoom(roomKey: string): void;
  openPlace(key: string): void;
  placeName(key: string): string;
  move(agentKey: string): void;
  team(deskKey: string): void;
  details(agentKey: string): void;
  /** Opens the launcher in a room, or for the town when null. */
  newAgent(roomKey: string | null): void;
  /** Why no agent can start in the room; null when one can. */
  newAgentWhy(roomKey: string): string | null;
  toast(kind: "ok" | "error", text: string): void;
};
