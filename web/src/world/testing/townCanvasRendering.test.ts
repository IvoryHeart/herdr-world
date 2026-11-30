import { expect, test } from "bun:test";
import { townCanvasRendererMode } from "./townCanvasRendering";

test("Town behaviour cases use the handle without constructing WebGL", () => {
  for (const scale of [
    "fold",
    "fold-protected",
    "core",
    "places",
    "reception",
    "navigation",
  ])
    expect(townCanvasRendererMode(scale, 0)).toBe("light");
});

test("Town visual, topology, capture and delayed-frame evidence retains WebGL", () => {
  for (const scale of [
    "plates",
    "typical",
    "bus",
    "max",
    "protected",
    "incremental",
    "recovery",
    "extended-controls",
    "extended-moves",
    "extended-reflow",
    "new-unclassified-case",
  ])
    expect(townCanvasRendererMode(scale, 0)).toBe("webgl");
  expect(townCanvasRendererMode("fold", 300)).toBe("webgl");
});
