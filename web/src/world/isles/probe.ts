/**
 * The hardware WebGL2 probe (world-view design D13, D15): a WebGL2 context
 * the browser would not have to fall back to a software rasterizer for
 * (`failIfMajorPerformanceCaveat`), drawn by a renderer that is not a
 * software rasterizer by name. Chrome passes the caveat check whenever ANGLE
 * itself runs on SwiftShader (headless Chrome, CI), so the name is checked
 * too: SwiftShader, llvmpipe, softpipe, Mesa's software paths and Windows'
 * Basic Render Driver fail. It never imports three.js, runs once per
 * page load, and can be retried. Without hardware acceleration (no WebGL2,
 * a blocklisted GPU, or software GL as on CI) the World view explains why
 * and offers Town. Tests inject a probe; a test that renders the scene on
 * software GL injects `islesProbeAllowingSoftwareGl`.
 */

type Probe = () => boolean;

/** Renderer names of software rasterizers. */
const SOFTWARE_RENDERER =
  /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render driver/i;

/** @internal Whether a renderer name is a software rasterizer's. */
export function islesSoftwareRenderer(name: string) {
  return SOFTWARE_RENDERER.test(name);
}

function webgl2(allowSoftware: boolean) {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", {
      failIfMajorPerformanceCaveat: !allowSoftware,
    });
    if (!gl) return false;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = String(
      gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "",
    );
    // Release it now: the probe must not count as a live context.
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return allowSoftware || !islesSoftwareRenderer(renderer);
  } catch {
    return false;
  }
}

const hardware: Probe = () => webgl2(false);

let probe: Probe = hardware;
let passed: boolean | null = null;

/** Whether this browser has hardware WebGL2; decided once per page load. */
export function islesHardwareGl() {
  passed ??= probe();
  return passed;
}

/** Probe again (the fallback's Retry, or after a lost context). */
export function retryIslesHardwareGl() {
  passed = null;
  return islesHardwareGl();
}

/** @internal Tests: replace the probe; `null` restores the hardware probe. */
export function setIslesProbe(next: Probe | null) {
  probe = next ?? hardware;
  passed = null;
}

/** @internal Tests on software GL (SwiftShader): any WebGL2 context passes. */
export const islesProbeAllowingSoftwareGl: Probe = () => webgl2(true);
