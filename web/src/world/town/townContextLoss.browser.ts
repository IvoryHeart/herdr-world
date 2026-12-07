import { WebGLRenderer } from "pixi.js";
import type { TestClock } from "../testing/testClock";
import { TOWN_CONTEXT_RECOVERY_MS } from "./townContextRecovery";

type Check = (condition: boolean, message: string) => void;

/** What Town's last raster of the screen put in its canvas. */
type Raster = { canvas: HTMLCanvasElement; opaque: number; samples: number };

/**
 * Counts drawn pixels in each production raster of Town to its canvas, read
 * back in the same task: Town clears to transparent, so an undrawn ground
 * (a lost context, or textures lost with it) reads as transparent here.
 */
function watchRasters() {
  const original = WebGLRenderer.prototype.render;
  let last: Raster | null = null;
  WebGLRenderer.prototype.render = function (
    this: WebGLRenderer,
    ...args: unknown[]
  ) {
    const result = Reflect.apply(original, this, args);
    const [options] = args;
    // The lightmap renders to a texture; only the screen counts.
    if (options && typeof options === "object" && "target" in options)
      return result;
    const gl = this.gl;
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const pixel = new Uint8Array(4);
    let opaque = 0;
    let samples = 0;
    for (let row = 1; row <= 5; row++)
      for (let column = 1; column <= 5; column++) {
        samples += 1;
        gl.readPixels(
          Math.floor((width * column) / 6),
          Math.floor((height * row) / 6),
          1,
          1,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixel,
        );
        if (pixel[3]! > 0) opaque += 1;
      }
    last = { canvas: this.canvas as HTMLCanvasElement, opaque, samples };
    return result;
  } as WebGLRenderer["render"];
  return {
    last: () => last,
    forget: () => {
      last = null;
    },
    restore: () => {
      WebGLRenderer.prototype.render = original;
    },
  };
}

/**
 * Town's GPU context lost (#1815): restored, never restored, and lost while
 * the tab is hidden. Each must draw Town again with no reload; Town never
 * shows a white page meanwhile.
 */
export async function checkTownContextLoss(
  host: HTMLElement,
  clock: TestClock,
  check: Check,
) {
  const rasters = watchRasters();
  const town = () => window.__HERDR_TOWN_RENDERER__!;
  const canvas = () =>
    host.querySelector<HTMLCanvasElement>("canvas[data-office-canvas]");
  /** A raster of the whole ground into the canvas now shown. */
  const drawnInto = (shown: HTMLCanvasElement | null) => {
    const raster = rasters.last();
    return (
      shown !== null &&
      raster?.canvas === shown &&
      raster.opaque === raster.samples
    );
  };
  const drawn = (message: string) =>
    clock.until(() => drawnInto(canvas()), message, 10_000);
  const lose = async (target: HTMLCanvasElement) => {
    const gl = target.getContext("webgl2") ?? target.getContext("webgl");
    const extension = gl?.getExtension("WEBGL_lose_context");
    if (!gl || !extension) throw new Error("Context loss needs a WebGL canvas");
    const lost = new Promise<void>((resolve) =>
      target.addEventListener("webglcontextlost", () => resolve(), {
        once: true,
      }),
    );
    extension.loseContext();
    await lost;
    rasters.forget();
    return extension;
  };
  /** The colour behind the canvas: Town's ground, never a white page. */
  const background = () => {
    for (
      let node: HTMLElement | null = canvas()?.parentElement ?? host;
      node;
      node = node.parentElement
    ) {
      const color = getComputedStyle(node).backgroundColor;
      if (color !== "rgba(0, 0, 0, 0)" && color !== "transparent") return color;
    }
    return "rgb(255, 255, 255)";
  };
  const groundBehind = (label: string) => {
    const color = background();
    const [r = 255, g = 255, b = 255] = color.match(/\d+/g)!.map(Number);
    check(
      g > r && g > b && r + g + b < 3 * 160,
      `${label}: Town showed ${color} behind its lost drawing, not its ground`,
    );
  };

  try {
    await clock.until(
      () => !!window.__HERDR_TOWN_RENDERER__?.ready && town().frames > 0,
      "Town never drew a frame",
    );
    await drawn("Town never rastered its ground");

    // 1. Lost, then restored: the same canvas draws Town again.
    const first = canvas()!;
    const extension = await lose(first);
    groundBehind("Lost context");
    await clock.advance(100);
    check(!drawnInto(canvas()), "A lost context reported a drawn ground");
    const restored = new Promise<void>((resolve) =>
      first.addEventListener("webglcontextrestored", () => resolve(), {
        once: true,
      }),
    );
    extension.restoreContext();
    await restored;
    await drawn("A restored context never drew Town again");
    check(canvas() === first, "A restored context replaced Town's canvas");

    // 2. Lost and never restored (an evicted context): Town draws again on
    // a new canvas once the browser has not given it back in time.
    const evicted = canvas()!;
    const pose = JSON.stringify(town().camera);
    await lose(evicted);
    await clock.advance(TOWN_CONTEXT_RECOVERY_MS / 2);
    check(canvas() === evicted, "Town replaced its canvas before waiting");
    groundBehind("Evicted context");
    await drawn("A context never restored left Town undrawn");
    check(!evicted.isConnected, "The lost canvas stayed in Town");
    check(
      JSON.stringify(town().camera) === pose,
      `A replaced renderer moved the camera: ${pose} to ${JSON.stringify(town().camera)}`,
    );
    check(
      town().activeApplications === 1,
      `Recovery left ${town().activeApplications} renderers`,
    );

    // 3. Lost while hidden: nothing is rebuilt for a hidden tab, and Town
    // draws again as soon as it is visible.
    const descriptor = Object.getOwnPropertyDescriptor(document, "hidden");
    const setHidden = (hidden: boolean) => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value: hidden,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    try {
      setHidden(true);
      const hidden = canvas()!;
      await lose(hidden);
      await clock.advance(TOWN_CONTEXT_RECOVERY_MS * 3);
      check(canvas() === hidden, "A hidden Town rebuilt its renderer");
      setHidden(false);
      await drawn("A visible Town never drew its lost context again");
      check(!hidden.isConnected, "The hidden lost canvas stayed in Town");
    } finally {
      if (descriptor) Object.defineProperty(document, "hidden", descriptor);
      else Reflect.deleteProperty(document, "hidden");
      document.dispatchEvent(new Event("visibilitychange"));
    }
    check(
      town().activeApplications === 1,
      `Hidden recovery left ${town().activeApplications} renderers`,
    );

    // 4. Evicted by the browser itself: as with many World tabs open, more
    // WebGL contexts than Chrome keeps make it take the oldest, Town's.
    const crowded = canvas()!;
    const evictedByBrowser = new Promise<void>((resolve) =>
      crowded.addEventListener("webglcontextlost", () => resolve(), {
        once: true,
      }),
    );
    const others: WebGLRenderingContext[] = [];
    let browserEvicted = false;
    void evictedByBrowser.then(() => (browserEvicted = true));
    try {
      for (let count = 0; count < 32 && !browserEvicted; count++) {
        const other = document
          .createElement("canvas")
          .getContext("webgl", { preserveDrawingBuffer: false });
        if (other) others.push(other);
        await Promise.resolve();
      }
      await evictedByBrowser;
      rasters.forget();
      await drawn("Town never drew again after the browser evicted it");
      check(!crowded.isConnected, "The evicted canvas stayed in Town");
    } finally {
      for (const other of others)
        other.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } finally {
    rasters.restore();
  }
}
