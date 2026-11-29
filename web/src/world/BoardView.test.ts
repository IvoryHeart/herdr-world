// @world-browser-suite
import { registerCaptureReadinessTests } from "./testing/captureReadinessBrowser";
import { registerBoardJourney } from "./testing/BoardView";

registerCaptureReadinessTests("assets");
registerBoardJourney("layout");
