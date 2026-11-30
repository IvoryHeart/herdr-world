import type { AssistantSource } from "../../shared/assistant";
import type { WorkspaceSurfaceSelection } from "./App";
import type { SourceFileLink } from "./sourceFileLinks";
import { store } from "./store";

/** Follow the observed reply source through shared Inspector admission. */
export async function openRangerSource(
  source: AssistantSource,
  file: SourceFileLink | undefined,
  options: {
    select?: (selection: WorkspaceSurfaceSelection) => void | Promise<unknown>;
    preferInspector: boolean;
    onOpened(): void;
  },
) {
  const isCurrent = () =>
    store
      .get()
      .connections.some(
        (connection) =>
          connection.id === source.connection_id &&
          connection.generation === source.runtime_generation &&
          connection.state === "ready",
      );
  try {
    if (!isCurrent())
      throw new Error(
        "This source connection is no longer available. Ask Ranger to read it again.",
      );
    if (file && !options.select)
      throw new Error("File preview is unavailable for this source.");
    const opened =
      (file || options.preferInspector) && options.select
        ? await Promise.resolve(
            options.select({
              connectionId: source.connection_id,
              runtimeGeneration: source.runtime_generation,
              workspaceId: source.workspace_id,
              paneId: source.pane_id,
              ...(file ? { file, view: "files" as const } : {}),
            }),
          ).then((accepted) => accepted !== false && isCurrent())
        : await store.focusWorkspaceSource({
            connectionId: source.connection_id,
            runtimeGeneration: source.runtime_generation,
            workspaceId: source.workspace_id,
            paneId: source.pane_id,
          });
    if (!opened || !isCurrent())
      throw new Error("This source connection changed while opening it.");
    options.onOpened();
  } catch (error) {
    store.notify({
      kind: "error",
      message: "Could not open Ranger source",
      detail: (error as Error).message,
    });
  }
}
