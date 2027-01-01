import type { PlacedWorldDocument } from "../worldOpen";

/**
 * `herdr-world open doc` (#1975): the page's request to show a document,
 * already checked against World (worldOpen.ts); DocumentWindow hears it.
 */
export const WORLD_DOCUMENT_OPEN_EVENT = "herdr-world:document-open";

export function requestWorldDocument(target: PlacedWorldDocument) {
  window.dispatchEvent(
    new CustomEvent(WORLD_DOCUMENT_OPEN_EVENT, { detail: target }),
  );
}
