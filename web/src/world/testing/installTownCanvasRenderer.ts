import { clock } from "./installTestClock";
import { injectTownRenderer } from "../town/townRendererPort";
import { createTownRenderer } from "../town/townRenderer";
import { createLightTownRenderer } from "./lightTownRenderer";
import { townCanvasRendererMode } from "./townCanvasRendering";

const params = new URLSearchParams(location.search);
export const townCanvasRenderer =
  params.get("mode") === "test" &&
  townCanvasRendererMode(
    params.get("scale") ?? "typical",
    Number(params.get("flightFrameDelay") ?? 0),
  ) === "light"
    ? createLightTownRenderer
    : createTownRenderer;
injectTownRenderer(townCanvasRenderer);
export { clock };
