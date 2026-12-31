/**
 * What the renderer is handed: the town now, and what changed since the
 * renderer last applied it. The scene computes the dirty sets; the renderer
 * applies them (townRenderer.ts `apply`), baking only dirty buildings and
 * reconciling only dirty hosts' agents.
 */

import type { TownLayout } from "../townLayout";
import type { TownModel } from "../townModel";
import type { TownSearchLight } from "../townSearch";
import {
  townActorDirty,
  townActorKeys,
  type TownActorKeys,
} from "./townSceneActors";
import {
  townBakeDirty,
  townBakeKeys,
  type TownBakeDirty,
  type TownBakeKeys,
} from "./townSceneBake";

/** The user's marks the renderer draws: selection, hover, seen, summoned, asking. */
export type TownSceneState = {
  selectedKey: string | null;
  hoverKey: string | null;
  completionSeenKeys: ReadonlySet<string>;
  /** Agents the user opened, who walk back to their desks. */
  summonedKeys: ReadonlySet<string>;
  askingKeys?: ReadonlySet<string>;
  /**
   * Node IDs of World's open terminal and agent windows: a seated agent you
   * have open lights its desk and room at night (townLighting.ts).
   */
  openKeys?: ReadonlySet<string>;
  /**
   * Working agents whose sessions have not moved (spatial/quietWork.ts): still
   * seated, typing stilled, an hourglass over their heads.
   */
  quietKeys?: ReadonlySet<string>;
  /** Agents in the bin, who leave by the front door (townBus.ts). */
  awayKeys?: ReadonlySet<string>;
  /**
   * Agents whose mark their reception does not take, who stay at their desks
   * (spatial/receptionFilter.ts).
   */
  heldKeys?: ReadonlySet<string>;
  /**
   * New agents on their way in from the town center or a bus stop, who wait
   * outside their front door until they reach it (townArrivals.ts).
   */
  arrivingKeys?: ReadonlySet<string>;
  /** Whether an agent shows a step bubble (TownStepBubble): no typing dots. */
  stepGlyph?: (agentKey: string) => boolean;
  /** Building currently held open (for example while moving a desk). */
  openHostKey: string | null;
  calm: boolean;
  /** A search's matches, lit on a slightly dimmed town (townSearch.ts). */
  search?: TownSearchLight | null;
};

export type TownSceneDirty = {
  /** A renderer's first frame: everything is placed at once. */
  first: boolean;
  /** The model or layout changed: drawn-each-frame state needs a state frame. */
  scene: boolean;
  bake: TownBakeDirty;
  /** The hosts whose agents to reconcile. */
  actors: ReadonlySet<string>;
};

export type TownSceneFrame = {
  model: TownModel;
  layout: TownLayout;
  state: TownSceneState;
  dirty: TownSceneDirty;
  /** What each building is baked from now. */
  bakeKeys: TownBakeKeys;
};

const NONE: ReadonlySet<string> = new Set();
const CLEAN: TownBakeDirty = { scene: false, buildings: NONE, removed: NONE };

/** Tracks what one renderer has applied, and what it must apply next. */
export class TownSceneDiff {
  private model: TownModel | null = null;
  private layout: TownLayout | null = null;
  private state: TownSceneState | null = null;
  private bakeKeys: TownBakeKeys | null = null;
  private actorKeys: TownActorKeys | null = null;

  /** A new renderer has applied nothing yet. */
  reset() {
    this.model = this.layout = this.state = null;
    this.bakeKeys = this.actorKeys = null;
  }

  next(
    model: TownModel,
    layout: TownLayout,
    state: TownSceneState,
  ): TownSceneFrame {
    const was = this.model;
    const first = was === null;
    const scene = first || model !== was || layout !== this.layout;
    // Tables, carpets and roofs are baked with their colours, pins and host
    // state (townSceneBake.ts).
    let bake = CLEAN;
    if (
      first ||
      layout !== this.layout ||
      model.deskColors !== was.deskColors ||
      model.placeColors !== was.placeColors ||
      model.deskPins !== was.deskPins ||
      model.hosts !== was.hosts
    ) {
      const keys = townBakeKeys(model, layout);
      bake = townBakeDirty(this.bakeKeys, keys);
      this.bakeKeys = keys;
    }
    // Agents follow the model, the layout and the summoned, asking, away,
    // held and arriving marks.
    let actors = NONE;
    const asking = state.askingKeys ?? NONE;
    const away = state.awayKeys ?? NONE;
    const held = state.heldKeys ?? NONE;
    const arriving = state.arrivingKeys ?? NONE;
    if (
      scene ||
      state.summonedKeys !== this.state?.summonedKeys ||
      asking !== (this.state?.askingKeys ?? NONE) ||
      away !== (this.state?.awayKeys ?? NONE) ||
      held !== (this.state?.heldKeys ?? NONE) ||
      arriving !== (this.state?.arrivingKeys ?? NONE)
    ) {
      const keys = townActorKeys(
        model,
        layout,
        state.summonedKeys,
        asking,
        away,
        held,
        arriving,
      );
      actors =
        this.actorKeys === null
          ? new Set(keys.keys())
          : townActorDirty(this.actorKeys, keys);
      this.actorKeys = keys;
    }
    this.model = model;
    this.layout = layout;
    this.state = state;
    return {
      model,
      layout,
      state,
      dirty: { first, scene, bake, actors },
      bakeKeys: this.bakeKeys!,
    };
  }
}
