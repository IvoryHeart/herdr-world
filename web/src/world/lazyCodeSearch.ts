import type { CodeSearch } from "../components/commandCodeSearch";
import type { worldCodeSearch } from "./worldCodeSearch";

/** Not kept here: a load that failed (World away) is tried again. */
const load = () => import("./worldCodeSearch");

/**
 * World's file search (worldCodeSearch.ts), loaded when the command box opens
 * instead of with the page: nothing needs it before, and startup JS is
 * bounded (scripts/web-asset-budget.json). A search asked sooner waits for
 * it; one that can't load says files could not be searched.
 */
export function lazyCodeSearch(
  ...view: Parameters<typeof worldCodeSearch>
): CodeSearch {
  const search: CodeSearch = async (query) =>
    (await load()).worldCodeSearch(...view)(query);
  // The search itself says when it can't load.
  search.prepare = () => void load().catch(() => {});
  return search;
}
