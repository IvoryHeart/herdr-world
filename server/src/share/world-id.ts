/**
 * Which World a person uses in a share (openspec share-world, D6 and D15):
 * one random id in this World's `settings.json`. The other person's World,
 * the tasks and the drivers all name this World by it, so it is written down
 * before the first thing that uses it, and never changes after. A World whose
 * person never shares stores none: the id it holds meanwhile is in memory
 * only, and names nothing anywhere.
 */
import type { GuiSettingsStore } from "../config/gui-settings";
import { randomName } from "./random-name";

const ID_LENGTH = 26;

const NOT_SAVED =
  "World couldn't save its identity for shares, so it did nothing. Check that World can write its settings.json.";
const LOST =
  "World's identity for shares is missing from its settings.json, so the people you share with wouldn't know this World. Restore that file, or end your shares and make new ones.";

export type ShareWorldId = {
  /** The id, the same for as long as this World runs. */
  readonly world: string;
  /** Resolves once the id is stored; throws, in plain words, when it can't be. */
  keep(): Promise<void>;
};

/**
 * This World's id, read from its settings or made now. `used` says whether
 * a share still rests on an id, in which case a lost one is never replaced.
 */
export async function openShareWorldId(
  settings: Pick<GuiSettingsStore, "read" | "update">,
  used: () => boolean,
): Promise<ShareWorldId> {
  const stored = (await settings.read()).share_world_id;
  const world = stored ?? randomName(ID_LENGTH);
  let kept: Promise<void> | null = stored ? Promise.resolve() : null;

  async function save(): Promise<void> {
    if (used()) throw new Error(LOST);
    let saved: string | undefined;
    try {
      const next = await settings.update((current) => ({
        ...current,
        share_world_id: current.share_world_id ?? world,
      }));
      saved = next.share_world_id;
    } catch (cause) {
      throw new Error(NOT_SAVED, { cause });
    }
    if (saved !== world) throw new Error(NOT_SAVED);
  }

  return {
    world,
    keep() {
      // Two callers at once wait for one write; one that failed is tried again.
      kept ??= save().catch((error) => {
        kept = null;
        throw error;
      });
      return kept;
    },
  };
}
