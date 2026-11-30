import { presentWorldRooms } from "./worldPresentation";
import { useSyncExternalStore } from "react";
import { terminalKey } from "../../../shared/relations";
import type { WorldAppearance } from "../../../shared/worldAppearance";
import { worldRuntimeStore } from "./runtimeStore";
import type { WorldObject, WorldSpaceObject } from "./worldObject";

/** Every agent's published colour, look, status and avatar, by terminal. */
type PublishedTerminals = WorldAppearance["terminals"];

/**
 * The status and avatar World publishes for every agent
 * (shared/worldAppearance.ts); the object changes only when one does.
 */
export function usePublishedTerminals(): PublishedTerminals | null {
  const read = () => worldRuntimeStore.get().appearance?.terminals ?? null;
  return useSyncExternalStore(worldRuntimeStore.subscribe, read, read);
}

/** One agent's published status and avatar, or undefined without either. */
export function terminalAppearance(
  terminals: PublishedTerminals | null,
  connectionId: string,
  terminalId: string,
) {
  const shown =
    terminals?.[
      terminalKey({ connection_id: connectionId, terminal_id: terminalId })
    ];
  return shown?.status_text || shown?.avatar
    ? {
        status: shown.status_text ?? undefined,
        avatar: shown.avatar ?? undefined,
      }
    : undefined;
}
const appearanceRooms = new WeakMap<
  WorldSpaceObject,
  { key: string; room: WorldSpaceObject }
>();
/**
 * World with each leaf's published status and avatar (`leaf.appearance`).
 * Rooms whose values are unchanged keep their objects.
 */
export function worldWithAppearance(
  world: WorldObject,
  terminals: PublishedTerminals | null,
): WorldObject {
  if (!terminals || !Object.keys(terminals).length) return world;
  return presentWorldRooms(world, (space) => {
    const appearances = space.children.map((leaf) =>
      leaf.stale || !leaf.actionable
        ? undefined
        : terminalAppearance(terminals, leaf.connectionId, leaf.terminalId),
    );
    if (
      appearances.every(
        (appearance, i) =>
          JSON.stringify(appearance) ===
          JSON.stringify(space.children[i]!.appearance),
      )
    )
      return space;
    const key = JSON.stringify(appearances),
      prior = appearanceRooms.get(space);
    if (prior?.key === key) return prior.room;
    const room = {
      ...space,
      children: space.children.map((leaf, i) => {
        const appearance = appearances[i];
        return JSON.stringify(appearance) === JSON.stringify(leaf.appearance)
          ? leaf
          : { ...leaf, appearance };
      }),
    };
    appearanceRooms.set(space, { key, room });
    return room;
  });
}
