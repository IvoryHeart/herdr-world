// @world-browser-suite
import { shipyardPierCases } from "./testing/shipyardPierCases";

// The harbour opened and a pier walked on a desktop; one file per screen keeps
// each within the browser file budget. The cases and their fixture live in
// testing/shipyardPierCases.ts.
shipyardPierCases("desktop");
