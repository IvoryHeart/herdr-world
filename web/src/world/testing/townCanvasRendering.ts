/**
 * These journeys assert real World actions, scene geometry, camera/actor
 * progress and DOM controls. They need no Pixi textures or pixels. Everything
 * unclassified retains WebGL, including capture, topology and slow-flight proofs.
 */
export function townCanvasRendererMode(
  scale: string,
  flightFrameDelay: number,
): "light" | "webgl" {
  return flightFrameDelay === 0 &&
    [
      "fold",
      "fold-protected",
      "core",
      "places",
      "reception",
      "navigation",
    ].includes(scale)
    ? "light"
    : "webgl";
}
