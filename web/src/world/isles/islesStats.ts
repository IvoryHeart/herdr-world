/** The World view's renderer counters (`window.__HERDR_WORLD_ISLES__`, tests and the performance lane). */
export type IslesStats = {
  ready: boolean;
  frames: number;
  /** Draw calls in the last frame, every pass included. */
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  /** Live WebGL contexts the stage holds: 0 or 1. */
  contexts: number;
  islands: number;
  visibleIslands: number;
  bridges: number;
  figures: number;
  closeups: number;
  /** New agents on their walk from the University. */
  walkers: number;
  trucks: number;
  riders: number;
  quality: "high" | "low";
  attached: boolean;
  lost: boolean;
};

declare global {
  interface Window {
    __HERDR_WORLD_ISLES__?: IslesStats;
  }
}

/** The counters before the first frame. */
export function islesStatsAtStart(): IslesStats {
  return {
    ready: false,
    frames: 0,
    calls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    programs: 0,
    contexts: 1,
    islands: 0,
    visibleIslands: 0,
    bridges: 0,
    figures: 0,
    closeups: 0,
    walkers: 0,
    trucks: 0,
    riders: 0,
    quality: "high",
    attached: false,
    lost: false,
  };
}

/** A frame drawn: the renderer's counts from it. */
export function countIslesFrame(
  stats: IslesStats,
  info: {
    render: { calls: number; triangles: number };
    memory: { geometries: number; textures: number };
    programs: readonly unknown[] | null;
  },
) {
  stats.frames++;
  stats.calls = info.render.calls;
  stats.triangles = info.render.triangles;
  stats.geometries = info.memory.geometries;
  stats.textures = info.memory.textures;
  stats.programs = info.programs?.length ?? 0;
  stats.ready = true;
}
