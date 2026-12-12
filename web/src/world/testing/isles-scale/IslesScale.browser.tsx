/*
 * The World view at scale (world-view design D2): the production stage with
 * the scale fixtures (islesScaleFixture.ts), for the scale lane's counts on
 * software GL (testing/isles-scale/islesScaleCase.ts) and for frame time on a
 * real GPU. `?fixture=town|thirty` picks the fixture. `?probe=hardware`
 * keeps the hardware probe, so on software GL the view shows its fallback.
 * \`?hide=every-third\` hides every third host, to see the filter's causeways.
 * \`?lens=spend|pulls\` draws a lens, Spend from synthetic amounts per room.
 * Counts, never milliseconds, are what the lane checks.
 */
window.__HERDR_WORLD_RENDERER_DEBUG__ = "counters";

import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { readWorldObject } from "../../worldObject";
import {
  createOfficeProjector,
  TOWN_PRESENTATION_BOUNDS,
} from "../../herdrOfficeProjection";
import { createTownBuildings } from "../../spatial/hostGroups";
import {
  islandInputs,
  islandsShown,
  layoutIslands,
} from "../../spatial/islands";
import { IslesStageView } from "../../isles/IslesView";
import { placeFigures } from "../../isles/islesActors";
import { IslesOverlay } from "../../isles/IslesOverlay";
import { islesBeaches } from "../../isles/islesPlaces";
import type { IslesStageHandle } from "../../isles/islesStage";
import type { IslesInPlaceDrawing } from "../../isles/islesInPlaceMeshes";
import { islesTargets } from "../../isles/islesTargets";
import { type IslesLensId, islesLensDrawing } from "../../isles/islesLens";
import type { TownLensMark } from "../../spatial/lens";
import { islesPublishedCounts, islesScene } from "../../isles/islesModel";
import { NO_NEEDS_YOU } from "../../worldNeedsYou";
import { createTownLookResolver } from "../../spatial/look";
import { readPublishedHosts } from "../../spatial/publishedHosts";
import { IslesGate } from "../../isles/IslesGate";
import { islesProbeAllowingSoftwareGl, setIslesProbe } from "../../isles/probe";
import {
  type IslesScaleFixture,
  islesScaleConnections,
  islesScaleGrouping,
  islesScaleHosts,
} from "./islesScaleFixture";
import "../../../styles/tokens.css";
import "../../../styles/base.css";
import "../../world.css";

/** Every WebGL context the page makes, to count the live ones. */
const contexts = new Set<WebGLRenderingContext | WebGL2RenderingContext>();
const getContext = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (
  this: HTMLCanvasElement,
  type: string,
  ...rest: unknown[]
) {
  const context = Reflect.apply(getContext, this, [type, ...rest]);
  if (
    context &&
    (type === "webgl" || type === "webgl2") &&
    "isContextLost" in context
  )
    contexts.add(context as WebGL2RenderingContext);
  return context;
} as typeof getContext;
const liveContexts = () =>
  [...contexts].filter((context) => !context.isContextLost()).length;

const search = new URLSearchParams(location.search);
const fixture: IslesScaleFixture =
  search.get("fixture") === "thirty" ? "thirty" : "town";
const fallback = search.get("probe") === "hardware";
if (!fallback) setIslesProbe(islesProbeAllowingSoftwareGl);

const connections = islesScaleConnections(fixture);
const grouping = islesScaleGrouping(connections);
const world = readWorldObject(connections, connections[0]!.connectionId);
const office = createTownBuildings()(
  createOfficeProjector(TOWN_PRESENTATION_BOUNDS)(world, Date.now(), null),
  grouping,
);
const hosts = readPublishedHosts(islesScaleHosts(connections));
const layout = layoutIslands(islandInputs(office, grouping, hosts));
// \`?hide=every-third\` hides every third host, as the Hosts filter would.
const hidden = search.get("hide") === "every-third";
const visible = islandsShown(
  office,
  new Set(
    connections
      .filter((_, index) => !hidden || index % 3 !== 1)
      .map((connection) => connection.connectionId),
  ),
  hosts,
);
const resolveLook = createTownLookResolver(() => ({}));
const scene = islesScene({
  office,
  layout,
  grouping,
  hosts,
  colors: {},
  asking: new Set(),
  held: new Set(),
  pinnedDesks: new Set(),
  quiet: new Set(),
  look: (agent) => resolveLook(agent, agent.key),
  published: islesPublishedCounts(world.hosts, NO_NEEDS_YOU),
});
// \`?lens=spend|pulls\`: the lens's drawing, Spend from synthetic amounts.
const lensParam = search.get("lens");
const lens: IslesLensId =
  lensParam === "spend" || lensParam === "pulls" ? lensParam : "attention";
const rooms = layout.islands.flatMap((island) =>
  island.plots.filter((plot) => plot.kind !== "civic").map((plot) => plot.key),
);
const amounts = new Map(rooms.map((key, n) => [key, (n * 37) % 100]));
const spendMarks = new Map<string, TownLensMark>(
  rooms.map((key, n) => {
    const share = (amounts.get(key) ?? 0) / 99;
    const swatch =
      n % 9 === 8
        ? ("no-data" as const)
        : share <= 0
          ? 0
          : share < 0.1
            ? 1
            : share < 0.3
              ? 2
              : share < 0.6
                ? 3
                : 4;
    return [key, { swatch, words: String(swatch) }];
  }),
);
const lensDrawing = islesLensDrawing(
  lens,
  layout,
  (island) => visible.has(island),
  spendMarks,
  amounts,
);
const lensColors = {
  swatches: ["#4a505e", "#6a3d8f", "#b8407a", "#ef6f3c", "#ffe14d"],
  noData: "#a9b2a4",
  beacon: "#ffd166",
};
const beaches = islesBeaches(layout, scene.bridges);
const targets = islesTargets({
  layout,
  scene,
  office,
  beaches,
  figures: placeFigures(
    scene.agents.filter((agent) => visible.has(agent.island)),
    new Map(layout.islands.map((island) => [island.key, island])),
    beaches,
    scene.plots,
  ),
  shown: (island) => visible.has(island.key),
});

let toggle: (shown: boolean) => void = () => {};
let shownStage: IslesStageHandle | null = null;

/**
 * Places opened in place on the home island (world-view design D7), as the
 * controller draws them: a building with an inside and a second level, and
 * the harbour's bare one. Synthetic pieces; only the renderer's resources
 * are under test here.
 */
function placeDrawings(): IslesInPlaceDrawing[] {
  const home = layout.islands.find((island) => island.home)!;
  const pieces = (n: number, y: number) =>
    Array.from({ length: n }, (_, i) => ({
      x: (i % 4) * 0.5 - 0.75,
      y,
      z: Math.floor(i / 4) * 0.5 - 0.5,
      w: 0.3,
      h: 0.2,
      d: 0.4,
      color: i % 2 ? 0x8a6a4a : 0x4f7cc9,
    }));
  return ["apartments", "warehouse", "shipyard"].map((key, n) => {
    const plot = home.plots.find((one) => one.key === key);
    return {
      key,
      at: {
        x: home.x + (plot?.x ?? n * 3),
        y: 0.9,
        z: home.z + (plot?.z ?? 0),
      },
      size: { w: 3, h: 2.2, d: 3 },
      bare: key === "shipyard",
      rise: key === "shipyard" ? 1.5 : 2.4,
      walls: 0xe8dcc6,
      facts: key,
      inside: pieces(12, 0.1),
      upper: pieces(8, 0.3),
    };
  });
}

/** The World view, or another view in front of it, as the shell switches. */
function Scene() {
  const [shown, setShown] = useState(true);
  const [stage, setStage] = useState<IslesStageHandle | null>(null);
  useEffect(() => {
    toggle = setShown;
  }, []);
  useEffect(() => stage?.setLens(lensDrawing, lensColors), [stage]);
  useEffect(() => {
    shownStage = stage;
  }, [stage]);
  return shown ? (
    <IslesStageView
      layout={layout}
      visible={visible}
      scene={scene}
      phone={false}
      onLost={() => {}}
      onStage={setStage}
    >
      {/* The view's labels, list tree and controls, as the view has them. */}
      <IslesOverlay
        stage={stage}
        targets={targets}
        focused={null}
        onFocus={() => {}}
        onActivate={() => {}}
        onNext={() => {}}
        status=""
        lens={lens}
        onLens={() => {}}
      />
    </IslesStageView>
  ) : (
    <div className="other-view">Another view</div>
  );
}

const frame = () => new Promise<number>((r) => requestAnimationFrame(r));
const stats = () => window.__HERDR_WORLD_ISLES__;

/**
 * Asks the stage for a frame at rest: it sleeps 30 s after its last change
 * (islesStage.ts AMBIENT_AWAKE_MS), and software GL can take that long to
 * load, so a wait for a frame at rest would wait on nothing. No place is
 * open: the motion of none changes nothing but asks for the frame.
 */
function redraw() {
  shownStage?.movePlace(0, 0);
}

/**
 * Asks for each of `count` frames and waits for it: past its awake window
 * the stage draws one frame a request and no more (islesStage.ts draw), so
 * a wait for a second frame unasked holds only on a fast machine.
 */
async function asked(count: number, ask: () => void) {
  for (let n = 0; n < count; n++) {
    ask();
    await drawn(1);
  }
}

/** Waits for the stage to draw `count` more frames. */
async function drawn(count = 1, limit = 600) {
  const from = stats()?.frames ?? 0;
  for (let n = 0; n < limit; n++) {
    if ((stats()?.frames ?? 0) >= from + count) return;
    await frame();
  }
  throw new Error(`The stage drew no frame in ${limit} animation frames`);
}

const heap = () =>
  (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory
    ?.usedJSHeapSize ?? null;

const counts = () => {
  const s = stats()!;
  return {
    calls: s.calls,
    triangles: s.triangles,
    geometries: s.geometries,
    textures: s.textures,
    programs: s.programs,
    islands: s.islands,
    visibleIslands: s.visibleIslands,
    bridges: s.bridges,
    figures: s.figures,
    // Shown labels only: a hidden one is inert and not drawn.
    labels: document.querySelectorAll(".isles-label:not([hidden])").length,
    contexts: liveContexts(),
    heap: heap(),
  };
};

const scale = {
  fixture,
  ready: (async () => {
    const root = document.getElementById("root")!;
    root.style.cssText = "position:fixed;inset:0";
    createRoot(root).render(
      fallback ? <IslesGate world={world} onGoToTown={() => {}} /> : <Scene />,
    );
    if (fallback) {
      for (let n = 0; n < 600 && !document.querySelector(".isles-gate"); n++)
        await frame();
      return {
        text: document.querySelector(".isles-gate")?.textContent ?? "",
        buttons: [...document.querySelectorAll(".isles-gate button")].map(
          (button) => button.textContent,
        ),
        contexts: liveContexts(),
        stage: !!document.querySelector(".isles-stage"),
      };
    }
    for (let n = 0; n < 1200 && !stats()?.ready; n++) await frame();
    if (!stats()?.ready) throw new Error("The stage never drew");
    return {
      islands: layout.islands.length,
      agents: scene.agents.length,
      roster: office.roster.length,
    };
  })(),
  /** Counts at rest, after a few frames. */
  async rest() {
    await asked(2, redraw);
    return counts();
  },
  /**
   * Frame time on a real GPU (never checked in CI): the camera zooms in and
   * out every frame for `seconds`, and the intervals between frames are
   * summarised. Each zoom asks the stage for a frame straight away.
   */
  async measure(seconds = 5) {
    const canvas = document.querySelector(".isles-canvas")!;
    const intervals: number[] = [];
    let last = await frame();
    const end = last + seconds * 1000;
    for (let n = 0; last < end; n++) {
      canvas.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: n % 2 ? 30 : -30,
          cancelable: true,
          bubbles: true,
        }),
      );
      const now = await frame();
      intervals.push(now - last);
      last = now;
    }
    const sorted = [...intervals].sort((a, b) => a - b);
    const at = (p: number) =>
      sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    return {
      gpu: info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "",
      frames: intervals.length,
      p50: at(0.5),
      p95: at(0.95),
      max: sorted.at(-1)!,
      drawn: stats()!.frames,
    };
  },
  /**
   * Opens each place `times` times on the shown stage and closes it again,
   * returning the counts at rest, with each place open and after each close.
   */
  async places(times: number) {
    const stage = shownStage;
    if (!stage) throw new Error("No stage to open places on");
    const drawings = placeDrawings();
    await asked(1, redraw);
    const rest = counts();
    const open: ReturnType<typeof counts>[] = [];
    const closed: ReturnType<typeof counts>[] = [];
    for (let n = 0; n < times; n++)
      for (const drawing of drawings) {
        stage.setPlace(drawing);
        await asked(2, () => stage.movePlace(1, 1));
        open.push(counts());
        stage.setPlace(null);
        await asked(2, () => stage.movePlace(0, 0));
        closed.push(counts());
      }
    return { rest, open, closed };
  },
  /**
   * Switches to another view and back `times` times, as the shell does,
   * returning the counts after the first switch and after the last.
   */
  async switches(times: number) {
    let first: ReturnType<typeof counts> | null = null;
    for (let n = 0; n < times; n++) {
      toggle(false);
      await frame();
      await frame();
      if (stats()?.attached) throw new Error("The stage stayed attached");
      toggle(true);
      await drawn(1);
      if (n === 0) first = counts();
    }
    await asked(1, redraw);
    return { first: first!, last: counts() };
  },
};

declare global {
  interface Window {
    islesScale: typeof scale;
  }
}
window.islesScale = scale;
