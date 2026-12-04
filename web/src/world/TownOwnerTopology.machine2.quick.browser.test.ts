// @world-browser-suite
import { townOwnerTopologyCases } from "./testing/townOwnerTopologyCases";

// Town on its owner's topology in the machine layout, rooms 2/2; one file per
// layout and room half keeps each within the browser file budget. The cases and
// their fixture live in testing/townOwnerTopologyCases.ts.
townOwnerTopologyCases("machine", 2);
