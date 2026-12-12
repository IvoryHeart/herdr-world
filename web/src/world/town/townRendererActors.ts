/**
 * The Town renderer's standing and walking agents and their status bubbles:
 * each agent away from its seat as a retained sprite and shadow in its
 * building, and each bubble on the screen layer over its head. Agents in the
 * reception overflow crowd grumble (an arm-waving, stamping loop, still under
 * calm motion) and later nap lying on the lobby floor. The renderer steps
 * these each frame through `update` and `updateBubbles`.
 */

import { Graphics, Sprite, Texture, type Container } from "pixi.js";
import type { TownActors, TownCrowdMood } from "./townActors";
import type { TownAmbient } from "./townAmbient";
import {
  TOWN_GRUMBLE_TURN,
  townCalmBubbles,
  type TownBubbleCandidate,
} from "./townBubbleCalm";
import { townAgentChatting, townBubbleKind } from "./townBubbleKind";
import type { TownCamera, TownLevel } from "./townCamera";
import { TOWN_AGENT_SCALE } from "./townSprites";
import type { TownCell } from "./townLayout";
import type { TownModel } from "./townModel";
import type { TownSceneState } from "./townRenderer";
import {
  townBubbleScreenScale,
  townSeatBubble,
  townSideBubbleScale,
} from "./townSeatBubble";
import { textureOf, type BuildingView } from "./townRendererScene";
import type { TownCloseups } from "./townRendererCloseup";
import { townActorViewsToDrop } from "./scene/townSceneBake";
import { townCharacter, type TownStaticSprites } from "./townSprites";
import { townHash, type TownLook } from "../spatial/look";

type ActorView = { sprite: Sprite; shadow: Graphics; look: TownLook };

/** Grumbling frames a second. */
const GRUMBLE_RATE = 2.5;
/** Which way a napping agent's head points along the floor. */
const napSide = (key: string) => (townHash(key) % 2 ? 1 : -1);

/** What the agents' sprites read from the renderer that owns them. */
export type TownActorViewsContext = {
  camera: TownCamera;
  actors: TownActors;
  sprites: TownStaticSprites;
  screenLayer: Container;
  model(): TownModel | null;
  level(): TownLevel;
  /** The renderer's animation clock, in seconds. */
  clock(): number;
  state(): TownSceneState;
  /** This frame's record of when visible animation next changes. */
  ambient(): TownAmbient;
  layoutCells(): ReadonlyMap<string, TownCell>;
  buildingOf(hostKey: string): BuildingView | undefined;
  lookOf(key: string): TownLook;
  /** Agents seen up close (townRendererCloseup.ts). */
  closeups: TownCloseups;
  blink(key: string, onScreen: boolean): boolean;
  visible(sprite: Sprite | Graphics): boolean;
};

/**
 * Whether a seated agent types: it is working and not quiet. A quiet working
 * agent (spatial/quietWork.ts) sits with its hands still.
 */
export const townTypes = (
  agent: { key: string; semanticStatus: string },
  quietKeys: ReadonlySet<string> | undefined,
) => agent.semanticStatus === "working" && !quietKeys?.has(agent.key);

export function createTownActorViews(ctx: TownActorViewsContext) {
  const { camera, actors, sprites, screenLayer, lookOf } = ctx;
  const actorViews = new Map<string, ActorView>();
  const bubbles = new Map<string, Sprite>();
  /** All of them, or those of one building baked again (townActorViewsToDrop). */
  const drop = (hostKey?: string) => {
    const keys =
      hostKey === undefined
        ? [...actorViews.keys()]
        : townActorViewsToDrop(
            actorViews.keys(),
            (key) => actors.actors.get(key)?.hostKey,
            hostKey,
          );
    for (const key of keys) {
      const view = actorViews.get(key)!;
      view.sprite.destroy();
      view.shadow.destroy();
      actorViews.delete(key);
    }
  };

  const updateActors = (standingAlpha: number) => {
    const live = new Set<string>();
    for (const actor of actors.actors.values()) {
      if (actor.mode === "seat" || actor.mode === "out") continue;
      const building = ctx.buildingOf(actor.hostKey);
      if (!building || !building.container.visible) continue;
      live.add(actor.key);
      let view = actorViews.get(actor.key);
      if (!view) {
        const sprite = new Sprite(
          textureOf(
            townCharacter(lookOf(actor.key), actor.dir, 0, "stand", false),
          ),
        );
        const shadow = new Graphics()
          .rect(-5, -1, 10, 3)
          .fill({ color: 0x000000, alpha: 0.22 });
        sprite.anchor.set(0.5, 1);
        sprite.scale.set(TOWN_AGENT_SCALE);
        shadow.scale.set(TOWN_AGENT_SCALE, 1);
        building.dynamic.addChild(shadow, sprite);
        view = { sprite, shadow, look: lookOf(actor.key) };
        actorViews.set(actor.key, view);
      }
      const moving = actor.mode === "walk";
      const mood = actors.mood(actor);
      const animate = !ctx.state().calm && !camera.reducedMotion;
      // Grumblers alternate a raised fist with a stamp, each on its own beat;
      // a still grumbler keeps the fist up.
      const phase = (townHash(actor.key) % 8) / 8;
      const grumble =
        mood === "grumble" && animate
          ? Math.floor(ctx.clock() * GRUMBLE_RATE + phase) % 2
          : 0;
      const frame = moving
        ? Math.floor(actor.walked / 6) % 4
        : mood === "grumble"
          ? grumble
          : 0;
      const bob = (moving && frame % 2) || grumble ? -1 : 0;
      view.look = lookOf(actor.key);
      // A napping agent lies along the floor, head to the left or the right;
      // `rest` turns it down and back up rather than snapping.
      const lying = actor.rest * napSide(actor.key);
      view.sprite.rotation = (lying * Math.PI) / 2;
      view.sprite.position.set(
        Math.round(actor.x - lying * 10 * TOWN_AGENT_SCALE),
        Math.round(actor.y + 1 + bob - actor.rest * 6),
      );
      view.sprite.zIndex = actor.y;
      view.shadow.scale.x = TOWN_AGENT_SCALE * (1 + 1.4 * actor.rest);
      view.shadow.position.set(Math.round(actor.x), Math.round(actor.y));
      view.shadow.zIndex = actor.y - 0.5;
      view.sprite.alpha = view.shadow.alpha = standingAlpha;
      view.sprite.visible = view.shadow.visible = standingAlpha > 0.02;
      const shown = ctx.visible(view.sprite);
      ctx.closeups.dress(
        view.sprite,
        view.look,
        actor.rest > 0 ? "down" : actor.dir,
        frame,
        mood === "grumble" && frame === 0 ? "carry" : "stand",
        actor.rest > 0.5
          ? true
          : ctx.blink(actor.key, actor.dir !== "up" && shown),
        shown,
      );
      if (mood === "grumble") {
        const onScreen = view.sprite.visible && ctx.visible(view.sprite);
        if (animate && onScreen) ctx.ambient().every(GRUMBLE_RATE, phase);
        // Draw the nap when it starts, under calm motion too.
        ctx.ambient().changeAt(ctx.clock() + actors.dozeIn(actor));
      }
    }
    for (const [key, view] of actorViews)
      if (!live.has(key)) {
        view.sprite.destroy();
        view.shadow.destroy();
        actorViews.delete(key);
      }
  };

  const updateBubbles = () => {
    const model = ctx.model();
    const level = ctx.level();
    const clock = ctx.clock();
    const state = ctx.state();
    const ambient = ctx.ambient();
    const layoutCells = ctx.layoutCells();
    const scale = townBubbleScreenScale(camera.z);
    const wanted = new Set<string>();
    const candidates: (TownBubbleCandidate & {
      mood: TownCrowdMood | null;
      /** Beside the head rather than over it (townSeatBubble.ts). */
      side: boolean;
    })[] = [];
    if (model && level !== "town")
      for (const actor of actors.actors.values()) {
        const agent = model.agents.get(actor.key);
        if (!agent || actor.mode === "out") continue;
        const status = agent.semanticStatus;
        const near = level === "room" || level === "desk";
        const quiet = state.quietKeys?.has(agent.key) ?? false;
        // A working agent's step bubble (TownStepBubble) replaces its
        // typing dots.
        const chatting =
          !state.stepGlyph?.(agent.key) &&
          townAgentChatting(
            agent.key,
            clock,
            level,
            status,
            actor.mode,
            !state.calm && !camera.reducedMotion,
          );
        const mood = actors.mood(actor);
        const kind = townBubbleKind(
          status,
          state.askingKeys?.has(agent.key) ?? false,
          state.completionSeenKeys.has(agent.key),
          level,
          actor.mode,
          chatting,
          Math.floor(clock * 3),
          mood,
          Boolean(agent.usageStop),
          quiet,
        );
        let headX = actor.x;
        let headY = actor.y - 20 * TOWN_AGENT_SCALE;
        let side = false;
        if (actor.rest > 0) {
          headX += napSide(actor.key) * 8 * TOWN_AGENT_SCALE * actor.rest;
          headY += (actor.y - 12 - headY) * actor.rest;
        }
        if (actor.mode === "seat") {
          const seat = model.agentSeats.get(actor.key);
          const cell = seat && layoutCells.get(seat.deskKey);
          if (cell && seat) {
            const anchor = townSeatBubble(cell, seat.seat, level === "desk");
            headX = anchor.x;
            headY = anchor.y;
            side = anchor.side;
          }
        }
        const point = camera.toScreen(headX, headY);
        if (
          point.x < -40 ||
          point.y < -40 ||
          point.x > camera.viewport.width + 40 ||
          point.y > camera.viewport.height + 40
        )
          continue;
        if (
          near &&
          status === "working" &&
          !quiet &&
          actor.mode === "seat" &&
          !state.askingKeys?.has(agent.key) &&
          !state.stepGlyph?.(agent.key)
        ) {
          const phase = clock * 0.35 + (townHash(agent.key) % 97) / 97;
          const fraction = phase - Math.floor(phase);
          ambient.at(clock + ((chatting ? 0.33 : 1) - fraction) / 0.35);
          if (chatting) ambient.every(3);
        }
        if (!kind) continue;
        candidates.push({
          key: actor.key,
          kind,
          hostKey: actor.hostKey,
          x: point.x,
          y: point.y,
          mood,
          side,
        });
      }
    // Calm at scale (#903): grumblers take turns and far bubbles thin out.
    const animate = !state.calm && !camera.reducedMotion;
    if (animate && candidates.some((bubble) => bubble.kind === "curse"))
      ambient.every(1 / TOWN_GRUMBLE_TURN);
    const shown = townCalmBubbles(
      candidates,
      level === "room" || level === "desk",
      animate ? Math.floor(clock / TOWN_GRUMBLE_TURN) : 0,
    );
    for (const { key, kind, mood, side, x, y } of candidates) {
      if (!shown.has(key)) continue;
      const near = level === "room" || level === "desk";
      wanted.add(key);
      let bubble = bubbles.get(key);
      if (!bubble) {
        bubble = new Sprite(Texture.EMPTY);
        screenLayer.addChild(bubble);
        bubbles.set(key, bubble);
      }
      const art = (side ? sprites.bubbleSide : sprites.bubble)[kind];
      bubble.texture = textureOf(art);
      // Over the head the tail's tip is the bubble's bottom centre; beside
      // it, the top right corner stands just off the head.
      bubble.anchor.set(side ? 1 : 0.5, side ? 0 : 1);
      const bubbleScale =
        (kind === "blocked" ||
          kind === "ask" ||
          kind === "done" ||
          kind === "fuel" ||
          mood !== null) &&
        !near
          ? 2
          : scale;
      bubble.scale.set(
        side
          ? townSideBubbleScale(bubbleScale, camera.z, art.width)
          : bubbleScale,
      );
      const bounce =
        (kind === "blocked" || kind === "curse") && animate
          ? Math.abs(Math.sin(clock * 4 + (townHash(key) % 7))) * 3
          : 0;
      // A side bubble bounces down, clear of the tags above and of the
      // neighbouring head.
      bubble.position.set(
        Math.round(side ? x - 1 : x),
        Math.round(side ? y + bounce : y - 2 - bounce),
      );
      if ((kind === "blocked" || kind === "curse") && ctx.visible(bubble))
        ambient.continuous();
    }
    for (const [key, bubble] of bubbles)
      if (!wanted.has(key)) {
        bubble.destroy();
        bubbles.delete(key);
      }
  };

  return {
    /** Place the standing agents; `standingAlpha` fades them with zoom. */
    update: updateActors,
    updateBubbles,
    drop,
    bubbleCount: () => bubbles.size,
    /** Bubbles live on the screen layer, outside every building. */
    dispose() {
      for (const bubble of bubbles.values()) bubble.destroy();
      bubbles.clear();
    },
  };
}
