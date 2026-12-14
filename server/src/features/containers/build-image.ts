/**
 * `world.containers.build_image` and `build_cancel` (openspec share-world,
 * D11): a person presses Build image where no engine has the shared
 * container's image yet. World never builds by itself. How each build ended
 * is one `share.image_build` change in World's history (`ledger_changes`).
 */
import {
  CONTAINER_ENGINE_LABELS,
  type ContainerEngineId,
} from "../../../../shared/containerEngine";
import type {
  ImageBuild,
  ImageBuildResult,
} from "../../containers/image-build";
import {
  type ContainerPlacement,
  PlacementError,
} from "../../containers/placement";
import type { LedgerStore } from "../../world/world-ledger";
import { recordLedgerChange } from "./copy-in";

/** Where the end of a build is recorded. */
export type ImageBuildHistory = { record(summary: string): Promise<void> };

/** World's history in `ledger_changes`, one change per build. */
export function ledgerImageBuildHistory(
  ledger: () => LedgerStore,
  now: () => number,
): ImageBuildHistory {
  return {
    record: (summary) =>
      recordLedgerChange(ledger(), now(), "share.image_build", summary),
  };
}

const ENDED: Record<ImageBuildResult["status"], string> = {
  built: "Built",
  failed: "Failed to build",
  cancelled: "Cancelled building",
};

/** Builds the image on one engine and answers once it has ended. */
export async function handleBuildImage(deps: {
  engine: ContainerEngineId;
  placement: ContainerPlacement;
  build: ImageBuild;
  history?: ImageBuildHistory;
  /** Called once the build is running, so its state can be published. */
  started?: () => void;
}) {
  const { engine, build } = deps;
  const ready = await deps.placement.available();
  if (!ready.ok) throw new PlacementError(ready.reason);
  const running = build.start(engine);
  if (!running)
    throw new PlacementError(
      "World is already building the shared container image.",
    );
  deps.started?.();
  const result = await running;
  // The build ended whether or not history takes it.
  const recorded = await (
    deps.history?.record(
      `${ENDED[result.status]} the shared container image with ${CONTAINER_ENGINE_LABELS[engine]}`,
    ) ?? Promise.resolve()
  ).then(
    () => true,
    () => false,
  );
  return { engine, ...result, history_recorded: recorded };
}
