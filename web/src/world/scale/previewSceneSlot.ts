import type {
  worldPreviewAsks,
  worldPreviewBin,
  worldPreviewCatalog,
  worldPreviewColours,
  worldPreviewConnections,
  worldPreviewGrouping,
  worldPreviewHarnesses,
  worldPreviewHostRecords,
  worldPreviewLimits,
  worldPreviewNeedsYou,
  worldPreviewProfiles,
  worldPreviewScreens,
} from "./previewFixture";

/**
 * The World view's preview scene (`?scene=world-preview`, previewFixture.ts)
 * as the scene runtime and usage reads use it. The scene's data is never in
 * Town's startup load: the page loads previewFixture.ts before it renders on a
 * preview page (main.tsx), and the module installs itself here.
 */
export type PreviewScene = {
  worldPreviewAsks: typeof worldPreviewAsks;
  worldPreviewBin: typeof worldPreviewBin;
  worldPreviewCatalog: typeof worldPreviewCatalog;
  worldPreviewColours: typeof worldPreviewColours;
  worldPreviewConnections: typeof worldPreviewConnections;
  worldPreviewGrouping: typeof worldPreviewGrouping;
  worldPreviewHarnesses: typeof worldPreviewHarnesses;
  worldPreviewHostRecords: typeof worldPreviewHostRecords;
  worldPreviewLimits: typeof worldPreviewLimits;
  worldPreviewNeedsYou: typeof worldPreviewNeedsYou;
  worldPreviewProfiles: typeof worldPreviewProfiles;
  worldPreviewScreens: typeof worldPreviewScreens;
};

let installed: PreviewScene | null = null;
const waiting: ((scene: PreviewScene) => void)[] = [];

/** previewFixture.ts, as it loads. @internal */
export function installPreviewScene(scene: PreviewScene) {
  installed = scene;
  for (const take of waiting.splice(0)) take(scene);
}

/** Call `take` with the preview scene: at once if loaded, else when it is. */
export function whenPreviewScene(take: (scene: PreviewScene) => void) {
  if (installed) take(installed);
  else waiting.push(take);
}

/** The loaded preview scene; a preview page loads it before it renders. */
export function previewScene(): PreviewScene {
  if (!installed)
    throw new Error(
      "The World view's preview scene is read before it loaded (scale/previewFixture.ts)",
    );
  return installed;
}

/** Load the preview scene on a preview page; nothing on any other. */
export function loadPreviewScene(scene: string | null): Promise<void> | null {
  if (scene !== "world-preview" || installed) return null;
  return import("./previewFixture").then(() => undefined);
}
