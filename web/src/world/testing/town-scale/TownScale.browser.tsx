/*
 * The Town scale scene in the production TownCanvas, for the legibility
 * report's captures and pan frame-time measurement (scripts/town-scale.ts).
 * Real time, real motion: this page measures, it does not compare pixels.
 * `?townInPlaceFixture` adds the synthetic test place (TownInPlaceFixture.tsx);
 * `?usageFixture=many` fills the observatory's usage read (usage/usageFixture.ts).
 */
window.__HERDR_WORLD_RENDERER_DEBUG__ = "counters";

import { createRoot } from "react-dom/client";
import { WebGLRenderer } from "pixi.js";
import { TownCanvas, type TownRoomActions } from "../../town/TownCanvas";
import { readWorldObject } from "../../worldObject";
import {
  projectWorldOffice,
  TOWN_PRESENTATION_BOUNDS,
} from "../../herdrOfficeProjection";
import { EMPTY_OFFICE_OBSERVABILITY } from "../../officeObservability";
import { townScaleConnections } from "../../town/townScaleScene";
import { useState } from "react";
import { TownStepStore } from "../../town/townStepStore";
import { useTownStepReads } from "../../town/useTownStepReads";
import type { WorldLeafObject } from "../../worldObject";
import "../../../styles/tokens.css";
import "../../../styles/base.css";
import "../../world.css";

// Only the composer work-count case drives logical time. Native pan/zoom
// performance and screenshot consumers keep their real clock and renderer.
import {
  installTestClock,
  withTestClock,
  presentTestFrame,
} from "../testClock";
import { injectTownRenderSurface } from "../../town/townRenderSurface";
import { frameRenderSurface } from "../townRenderSurface";
const fixtureClock =
  new URLSearchParams(location.search).get("clock") === "manual"
    ? installTestClock()
    : undefined;
if (fixtureClock)
  injectTownRenderSurface(() =>
    frameRenderSurface(
      (run) => fixtureClock.real.requestAnimationFrame!(run),
      (id) => fixtureClock.real.cancelAnimationFrame!(id),
    ),
  );

const noAction = () => {};
const unavailable = async () => "returned" as const;
const roomActions: TownRoomActions = {
  showCreateSeat: () => true,
  canCreateSeat: () => true,
  createSeatReason: () => null,
  onNewAgent: noAction,
  canCreateRoom: () => true,
  createRoomReason: () => null,
  onCreateRoom: noAction,
  addRoomState: () => ({ visible: true, enabled: true, reason: null }),
  onAddRoom: noAction,
  canRenameRoom: () => true,
  onRenameRoom: noAction,
  canCloseRoom: () => true,
  onCloseRoom: noAction,
  onChoosePanes: noAction,
  onMoveDesk: noAction,
  onMoveAgent: noAction,
  placeColor: () => null,
  onDropDesk: unavailable,
  onReorderDesk: unavailable,
  onDropAgent: unavailable,
  onGroupDesk: unavailable,
  onUngroupDesk: unavailable,
};

// GPU submission cost per Pixi render call, in milliseconds.
const renderCost: number[] = [];
const paint = WebGLRenderer.prototype.render;
WebGLRenderer.prototype.render = function (...args: unknown[]) {
  const began = performance.now();
  Reflect.apply(paint, this, args);
  renderCost.push(performance.now() - began);
};

const frame = () => new Promise<number>((r) => requestAnimationFrame(r));
const stats = () => window.__HERDR_TOWN_RENDERER__!;

/** Waits until the camera and actors stop moving, or `limit` ms pass. */
async function waitForSceneIdle(limit = 6000) {
  const began = performance.now();
  let calm = 0;
  while (performance.now() - began < limit) {
    await frame();
    const s = stats();
    calm = s.flying || s.transitioning || s.walking ? 0 : calm + 1;
    if (calm >= 30) break;
  }
  return {
    level: stats().level,
    zoom: stats().zoom,
    bubbles: document.querySelectorAll(".town-step").length,
  };
}

function click(label: string) {
  const button = document.querySelector<HTMLButtonElement>(
    `.town-zoom button[aria-label="${label}"]`,
  );
  if (!button) throw new Error(`No ${label} button`);
  button.click();
}

/** Percentile of a sorted copy. */
function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return (
    sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0
  );
}

/** `?steps=off` measures the town without thought bubbles. */
const withSteps = new URLSearchParams(location.search).get("steps") !== "off";

/** The scene's working agents show synthetic steps, as on `?scene=town-scale`. */
function SceneSteps({
  leaves,
  children,
}: {
  leaves: readonly WorldLeafObject[];
  children: (steps: TownStepStore | undefined) => React.ReactNode;
}) {
  const [store] = useState(() => new TownStepStore());
  useTownStepReads(store, withSteps ? leaves : [], true);
  return children(withSteps ? store : undefined);
}

const scale = {
  ready: (async () => {
    const world = readWorldObject(townScaleConnections(), "scene-atlas");
    const projection = projectWorldOffice(
      world,
      Date.now(),
      null,
      TOWN_PRESENTATION_BOUNDS,
    );
    createRoot(document.getElementById("root")!).render(
      <div className="town-stage" style={{ position: "fixed", inset: 0 }}>
        <SceneSteps leaves={world.leaves}>
          {(steps) => (
            <TownCanvas
              projection={projection}
              steps={steps}
              selectedKey={null}
              completionSeenKeys={new Set()}
              conversationTargets={[]}
              onSelect={noAction}
              onActivateAgent={noAction}
              onActivateRoom={noAction}
              roomActions={roomActions}
              selectedRoomKey={null}
              observability={EMPTY_OFFICE_OBSERVABILITY}
            />
          )}
        </SceneSteps>
      </div>,
    );
    while (!window.__HERDR_TOWN_RENDERER__?.ready) await frame();
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    return {
      gpu: info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "",
      desks: stats().desks,
      actors: stats().actors,
      ...(await waitForSceneIdle(10_000)),
    };
  })(),
  /** Whole town (ALL), then each Zoom in step: building, room, desk. */
  async zoom(step: "all" | "in") {
    click(step === "all" ? "Show the whole town" : "Zoom in");
    return waitForSceneIdle();
  },
  /**
   * Starts recording frame intervals, Pixi render cost and camera motion:
   * `moved` counts frames whose drawn camera differs from the previous frame.
   */
  record() {
    renderCost.length = 0;
    const intervals: number[] = [];
    let last = performance.now();
    let pose = stats().camera.x;
    let moved = 0;
    let running = true;
    const tick = (now: number) => {
      intervals.push(now - last);
      last = now;
      if (stats().camera.x !== pose) moved++;
      pose = stats().camera.x;
      if (running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return {
      stop() {
        running = false;
        const costs = [...renderCost];
        return {
          frames: intervals.length,
          moved,
          intervalP50: percentile(intervals, 0.5),
          intervalP95: percentile(intervals, 0.95),
          intervalMax: Math.max(0, ...intervals),
          over33: intervals.filter((ms) => ms > 33.4).length,
          renderP50: percentile(costs, 0.5),
          renderP95: percentile(costs, 0.95),
          renders: costs.length,
        };
      },
    };
  },
};

/** World pixels one arrow press pans (townSceneCamera's 60 screen pixels). */
const keyStep = () => 60 / stats().zoom;

/**
 * Pans with the arrow keys, one press per frame, back and forth between the
 * camera's horizontal bounds: it reverses before a press would reach an edge,
 * so every press moves the camera a full step. Returns the frame timing.
 */
async function pan(frames: number) {
  const host = document.querySelector<HTMLElement>(
    '[aria-label^="Office town."]',
  );
  if (!host) throw new Error("No town host");
  const { x: start, width } = stats().camera;
  const step = keyStep();
  if (width < 2 * step)
    throw new Error(`Town is ${width}px wide; one key step is ${step}px`);
  let x = start;
  let direction = 1;
  const recording = scale.record();
  for (let i = 0; i < frames; i++) {
    if (x + direction * step > width || x + direction * step < 0)
      direction = -direction;
    x += direction * step;
    const key = direction > 0 ? "ArrowRight" : "ArrowLeft";
    host.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    await frame();
  }
  return recording.stop();
}

/**
 * Presses + or - on Town (a keyboard zoom by 1.3) and waits until the zoom
 * rests, after any settle on a crisp zoom. Returns where it rested and how
 * Town draws its agents there.
 */
async function zoomKey(key: "+" | "-", limit = 10_000) {
  const host = document.querySelector<HTMLElement>(
    '[aria-label^="Office town."]',
  );
  if (!host) throw new Error("No town host");
  host.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  const began = performance.now();
  let zoom = stats().zoom;
  let calm = 0;
  while (performance.now() - began < limit) {
    await frame();
    const s = stats();
    calm = s.flying || s.transitioning || s.zoom !== zoom ? 0 : calm + 1;
    zoom = s.zoom;
    if (calm >= 30) break;
  }
  const s = stats();
  return {
    level: s.level,
    zoom: s.zoom,
    closeup: s.closeup,
    closeupFrames: s.closeupFrames,
  };
}

/**
 * Clicks `target` and waits until the camera and the open place rest.
 * Returns the open level, how often each inside layer has painted and how
 * many dim rectangles there are.
 */
async function openInPlace(
  target: HTMLElement,
  layers: readonly string[],
  limit: number,
) {
  target.click();
  const stage = () => document.querySelector<HTMLElement>(".town-in-place");
  const pose = () =>
    `${stats().zoom}:${stage()?.style.getPropertyValue("--open")}:${stage()?.style.getPropertyValue("--rise")}`;
  const began = performance.now();
  let last = pose();
  let calm = 0;
  while (performance.now() - began < limit) {
    await frame();
    calm = stats().flying || pose() !== last ? 0 : calm + 1;
    last = pose();
    if (calm >= 30) break;
  }
  const paints = (layer: string) =>
    Number(
      document.querySelector<HTMLElement>(`[data-layer="${layer}"]`)?.dataset
        .paints ?? 0,
    );
  return {
    level: Number(stage()?.dataset.level ?? 0),
    zoom: stats().zoom,
    paints: Object.fromEntries(layers.map((layer) => [layer, paints(layer)])),
    dims: document.querySelectorAll(".town-in-place-dim > div").length,
  };
}

/**
 * With `?townInPlaceFixture`: opens the synthetic test place from its sign
 * ("open") or goes up to its second level ("up") over the dimmed scale town,
 * and waits until the camera and the place rest.
 */
async function inPlace(action: "open" | "up", limit = 10_000) {
  const target = document.querySelector<HTMLElement>(
    action === "open"
      ? ".town-in-place-fixture-sign"
      : '.town-in-place-control[data-control="up"]',
  );
  if (!target) throw new Error(`Nothing to ${action} the test place with`);
  return openInPlace(target, ["hall", "floors"], limit);
}

/**
 * With `?usageFixture=many`: opens the observatory itself (#1652) from its
 * sign onto Limits ("limits"), or goes up from its This week plaque to
 * This week ("week"), over the dimmed scale town, and waits until the
 * camera and the place rest. Opening waits until the usage read has filled
 * the sign, so the observatory opens on the fixture's boards.
 */
async function observatory(level: "limits" | "week", limit = 10_000) {
  if (level === "limits") {
    const began = performance.now();
    while (
      !document.querySelector(".town-observatory-sign .town-observatory-dials")
    ) {
      if (performance.now() - began > limit)
        throw new Error("The observatory's sign never filled in");
      await frame();
    }
  }
  const target = document.querySelector<HTMLElement>(
    level === "limits"
      ? ".town-observatory-sign"
      : '.town-in-place-control[data-control="week"]',
  );
  if (!target) throw new Error(`Nothing opens the observatory's ${level}`);
  const open = await openInPlace(target, ["hall", "agents"], limit);
  const count = (selector: string) =>
    document.querySelectorAll(`.town-in-place ${selector}`).length;
  return {
    ...open,
    // What it opened on: a board per harness with limits and the Other
    // harnesses board's rows, and This week's rows.
    limitBoards: count('.town-limit-body:not([data-other=""])'),
    otherHarnesses: count(".town-other-row"),
    weekRows: count(".town-week-rows > li"),
  };
}

/** Records `frames` frames of the scene with no input. */
async function idle(frames: number) {
  const recording = scale.record();
  for (let i = 0; i < frames; i++) await frame();
  return recording.stop();
}
Object.assign(window, {
  townScale: {
    ...scale,
    renders: () => renderCost.length,
    pan,
    idle,
    zoomKey,
    inPlace,
    observatory,
    ready: fixtureClock
      ? withTestClock(fixtureClock, scale.ready)
      : scale.ready,
    zoom: (step: "all" | "in") =>
      fixtureClock
        ? withTestClock(fixtureClock, scale.zoom(step))
        : scale.zoom(step),
    async advance(ms: number) {
      if (!fixtureClock) throw new Error("Manual scene clock required");
      await presentTestFrame(fixtureClock, ms);
    },
    async untilDraws(after: number, count: number) {
      if (!fixtureClock) throw new Error("Manual scene clock required");
      await fixtureClock.until(
        () => renderCost.length - after > count,
        "Town did not resume after input",
      );
      return renderCost.length;
    },
  },
});
