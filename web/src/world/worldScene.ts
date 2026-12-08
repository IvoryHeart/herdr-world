import type { HostGrouping } from "../../../shared/hostGrouping";
import type { WorldHostHarnesses } from "../../../shared/hostHarnesses";
import type { WorldAppearance } from "../../../shared/worldAppearance";
import type { WorldProfiles } from "../../../shared/worldProfiles";
import type { WorldRuntimeState } from "./runtimeStore";
import type { WorldFinished } from "./worldFinished";
import type { WorldNeedsYou } from "./worldNeedsYou";

/**
 * What a synthetic scene publishes in World's place (scale/sceneRuntime.ts):
 * its machines, groups, colours, profiles and who needs you, as the service publishes
 * World's. The scene's topology is its connections' snapshots
 * (scale/scaleScene.ts `publishSceneSnapshot`).
 */
export type WorldScenePublication = {
  /** Its machines; a scene with none (Town's scale scene) keeps World's. */
  hosts?: Record<string, unknown>[];
  hostGrouping?: HostGrouping;
  /** Each host's harnesses (the University's colleges); none keeps World's. */
  harnesses?: WorldHostHarnesses[];
  colours: WorldAppearance["colours"];
  needsYou?: WorldNeedsYou;
  /** Its finished, unreviewed agents; a scene with none keeps World's. */
  finished?: WorldFinished;
  /** Its Town master and launch profiles; a scene with none keeps World's. */
  profiles?: WorldProfiles;
};

/** A synthetic scene on this page: what it publishes, and when that changes. */
export type WorldSceneSource = {
  publication(): WorldScenePublication;
  subscribe(listener: () => void): () => void;
};

type Colours = WorldAppearance["colours"];
const NO_TERMINALS: WorldAppearance["terminals"] = Object.freeze({});

/**
 * World's publication as a page with a synthetic scene shows it
 * (`?scene=`): the scene's machines, groups, colours and Needs you stand in
 * for World's, so every view reads them from the one replica
 * (runtimeStore.ts `get`). The same object while neither changes.
 */
export class WorldScenePresentation {
  /** The page's synthetic scene, or null: looked up when first read. */
  private source: () => WorldSceneSource | null = () => null;
  private shown: {
    base: WorldRuntimeState;
    scene: WorldScenePublication;
    value: WorldRuntimeState;
  } | null = null;
  private colours: {
    base: Colours | undefined;
    scene: Colours;
    value: Colours;
  } | null = null;

  /** Let `source` (the page's scene, or null) publish in World's place. */
  from(source: () => WorldSceneSource | null) {
    this.source = source;
    this.shown = null;
  }

  /** `base`, World's publication, as this page shows it. */
  present(base: WorldRuntimeState): WorldRuntimeState {
    const scene = this.source()?.publication();
    if (!scene) return base;
    const shown = this.shown;
    if (shown && shown.base === base && shown.scene === scene)
      return shown.value;
    const value: WorldRuntimeState = {
      ...base,
      hosts: scene.hosts ?? base.hosts,
      hostGrouping: scene.hostGrouping ?? base.hostGrouping,
      harnesses: scene.harnesses ?? base.harnesses,
      needsYou: scene.needsYou ?? base.needsYou,
      ...(scene.finished ? { finished: scene.finished } : {}),
      profiles: scene.profiles ?? base.profiles,
      appearance: {
        terminals: base.appearance?.terminals ?? NO_TERMINALS,
        colours: this.coloursOf(base.appearance?.colours, scene.colours),
      },
    };
    this.shown = { base, scene, value };
    return value;
  }

  /** The scene's changes, for the replica's readers. */
  subscribe(listener: () => void) {
    return this.source()?.subscribe(listener);
  }

  /**
   * A store's `subscribe`: `listener` among the store's own `listeners`,
   * and told of the scene's changes too.
   */
  watch(listeners: Set<() => void>, listener: () => void) {
    listeners.add(listener);
    const stopScene = this.subscribe(listener);
    return (): void => void (listeners.delete(listener), stopScene?.());
  }

  /** World's colours over the scene's rooms' own; kept while neither changes. */
  private coloursOf(base: Colours | undefined, scene: Colours) {
    const kept = this.colours;
    if (kept && kept.base === base && kept.scene === scene) return kept.value;
    const value = { ...scene, ...base };
    this.colours = { base, scene, value };
    return value;
  }
}
