/**
 * This World's person in a share (openspec share-world, D6; task 2.6): the
 * World is its random id for shares (`world-id.ts`), and the name is the title
 * suffix the person gave this World in Settings, or "World <id>" when it has
 * none. Nothing about the computer, account or folder is published or written
 * into the container.
 */

import {
  type Person,
  parsePerson,
  SHARE_TASK_LIMITS,
} from "../../../shared/shareTasks";

/** This World's person from its id and its title suffix (may be empty). */
export function sharePerson(worldId: string, titleSuffix: string): Person {
  const name = titleSuffix.trim().slice(0, SHARE_TASK_LIMITS.name);
  const person = parsePerson({
    world: worldId,
    name: name || `World ${worldId.slice(0, 6)}`,
  });
  if (!person) throw new Error("World has no valid identity for a share.");
  return person;
}

/** How history names a person: their name and the World they used. */
export const personLabel = (person: Person) =>
  `${person.name} (World ${person.world.slice(0, 6)})`;
