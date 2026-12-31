/** Town renderer counters for development tools and browser tests (townRenderer.ts). */
import { DEVTOOLS, type ViewTrace } from "../devtools/flag";
import { worldRendererCountersEnabled } from "../devtools/renderer";
import type { TownLevel } from "./townCamera";
import type { TownPlaceKey } from "./townPlaces";

/** Record startup failure in development traces and browser diagnostics. */
export function townRendererFailed(error: unknown, trace: ViewTrace) {
  if (DEVTOOLS)
    trace.record("error", { where: "renderer", message: String(error) });
  if (window.__HERDR_TOWN_RENDERER__)
    window.__HERDR_TOWN_RENDERER__.lastError =
      error instanceof Error ? error.message.slice(0, 160) : "renderer failed";
}

/** Why Town drew a frame and what it asked for next (development trace). */
export type TownFrameTrace = {
  reasons: string[];
  next: "state" | "motion" | null;
  /** What keeps a state frame coming: the camera, actors, a drag… */
  causes: string[];
};

export type TownRendererDiagnostics = {
  /** Town's event trace, so a fixture can read gestures without its overlay. */
  trace?: ViewTrace;
  mounts: number;
  destroys: number;
  activeApplications: number;
  activeTickers: number;
  /** GPU contexts lost, and renderers replaced after one never came back. */
  contextLosses: number;
  contextReplacements: number;
  frames: number;
  /**
   * Of those, frames woken only to move drifting atmosphere (clouds,
   * fireflies; townAtmosphere.ts), at most TOWN_ATMOSPHERE_MAX_RATE a second.
   */
  atmosphereFrames: number;
  sceneRenders: number;
  /** Single buildings baked again after their colours, pins or desks changed. */
  buildingBakes: number;
  /** Ground chunks painted (the town and the generated land around it). */
  groundPainted: number;
  /** Painted ground chunks kept through a layout change: their plan was unchanged. */
  groundReused: number;
  /** Buildings that glided, faded in or faded out after a topology change. */
  transitions: number;
  /** Arriving hosts' buildings that rose out of their lots (townHostPlan). */
  hostArrivals: number;
  /** Leaving hosts' buildings that sank into their lots. */
  hostDepartures: number;
  /**
   * Buildings baked again over their old drawing, whose interior and desks
   * crossfade in (an added or closed desk fades rather than pops).
   */
  crossfades: number;
  /**
   * Frames drawn after a topology change with part of the scene in view
   * missing (ground, a building or a desk); always 0 (townTransition.ts).
   */
  topologyGaps: number;
  /** What the last such frame was missing. */
  lastTopologyGap: string | null;
  /** Navigation grids built (unchanged buildings keep theirs). */
  navigationsBuilt: number;
  /** Agents reconciled by actor syncs (unchanged hosts are skipped). */
  actorsReconciled: number;
  /** Actor syncs per host: how often each host's agents were reconciled. */
  hostSyncs: Record<string, number>;
  ready: boolean;
  reducedMotion: boolean;
  interactionPaused: boolean;
  lastError: string | null;
  level: TownLevel | null;
  zoom: number;
  /**
   * The drawn camera centre and the bounds it is clamped to, in world pixels;
   * the scale report's pan reverses before an edge (townScale).
   */
  camera: { x: number; y: number; width: number; height: number };
  /** True until the current camera flight reaches its target. */
  flying: boolean;
  /**
   * True while buildings glide or fade after a topology change, or the
   * camera glides with them (townTransition.ts).
   */
  transitioning: boolean;
  /** Building views drawn now; a slow device draws them over several frames. */
  buildingsDrawn: number;
  actors: number;
  walking: number;
  /** Whether agents are drawn as close-ups (townRendererCloseup.ts). */
  closeup: boolean;
  /** Close-up frames held: only those of agents recently on screen. */
  closeupFrames: number;
  /** Agents opened by the user whose goal is their own desk. */
  summoned: string[];
  /**
   * Agents the reception filter keeps at their desks, seated there
   * (spatial/receptionFilter.ts).
   */
  held: string[];
  /** Agents seated at their own desks, by agent key (townPresence). */
  seated: string[];
  /** Each lit room's light as drawn (0 by day), by room key (townLighting). */
  roomLights: Record<string, number>;
  desks: number;
  /** Animated node counts, kept compatible with existing browser evidence. */
  animation: {
    characters: number;
    monitors: number;
    statuses: number;
  };
  layout: null | {
    width: number;
    height: number;
    buildings: number;
    rooms: number;
    /** The container shape: stacked buildings, room and desk columns. */
    formFactor: string;
    roomColumns: number;
    deskColumns: number;
    /** Room and building placement (townGeometryKey), to see reflows. */
    geometry: string;
    /** Each place's building in world pixels (townPlaces.ts), to press it. */
    places: Partial<
      Record<TownPlaceKey, { x0: number; y0: number; x1: number; y1: number }>
    >;
  };
  /** Drag outcomes as drawn: lifts, landings (each with its dust), returns. */
  drags: { lifts: number; landings: number; returns: number; dust: number };
};

declare global {
  interface Window {
    __HERDR_WORLD_FORCE_RENDERER_FAILURE__?: boolean;
    __HERDR_TOWN_RENDERER__?: TownRendererDiagnostics;
  }
}

/** The renderer's counters, shared on `window` when counters are enabled. */
export function diagnostics(): TownRendererDiagnostics {
  const enabled = worldRendererCountersEnabled();
  if (enabled && window.__HERDR_TOWN_RENDERER__)
    return window.__HERDR_TOWN_RENDERER__;
  const value: TownRendererDiagnostics = {
    mounts: 0,
    destroys: 0,
    activeApplications: 0,
    activeTickers: 0,
    contextLosses: 0,
    contextReplacements: 0,
    frames: 0,
    atmosphereFrames: 0,
    sceneRenders: 0,
    buildingBakes: 0,
    groundPainted: 0,
    groundReused: 0,
    transitions: 0,
    hostArrivals: 0,
    hostDepartures: 0,
    crossfades: 0,
    topologyGaps: 0,
    lastTopologyGap: null,
    navigationsBuilt: 0,
    actorsReconciled: 0,
    hostSyncs: {},
    ready: false,
    reducedMotion: false,
    interactionPaused: false,
    lastError: null,
    level: null,
    zoom: 1,
    camera: { x: 0, y: 0, width: 1, height: 1 },
    flying: false,
    transitioning: false,
    buildingsDrawn: 0,
    actors: 0,
    walking: 0,
    closeup: false,
    closeupFrames: 0,
    summoned: [],
    held: [],
    seated: [],
    roomLights: {},
    desks: 0,
    animation: { characters: 0, monitors: 0, statuses: 0 },
    layout: null,
    drags: { lifts: 0, landings: 0, returns: 0, dust: 0 },
  };
  if (enabled) window.__HERDR_TOWN_RENDERER__ = value;
  return value;
}
