import { useState } from "react";
import type { ContainersClient } from "./containersClient";
import type { SharedContainer } from "./containersReply";
import type {
  UpdateApplied,
  UpdatePreview,
  UpdateRequest,
} from "./updateReply";
import { failureText } from "./useSharedContainers";

/** Where a push or pull is: choosing the item, looking at its preview, or done. */
export type UpdateStage =
  | { step: "edit" }
  | { step: "preview"; preview: UpdatePreview }
  | { step: "applied"; applied: UpdateApplied };

/**
 * One push or pull on one container: preview first, then an apply that
 * carries the preview's own values. The apply is only reachable from a
 * `ready` preview, so nothing is sent that the person has not seen.
 */
export function useUpdateFlow(
  container: SharedContainer,
  client: ContainersClient,
) {
  const [stage, setStage] = useState<UpdateStage>({ step: "edit" });
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const run = async (fallback: string, task: () => Promise<UpdateStage>) => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      setStage(await task());
    } catch (cause) {
      setFailure(failureText(cause, fallback));
    } finally {
      setBusy(false);
    }
  };

  return {
    stage,
    busy,
    failure,
    preview: (request: UpdateRequest) =>
      run("World could not preview the change.", async () => ({
        step: "preview",
        preview: await client.previewUpdate(container, request),
      })),
    apply: (preview: UpdatePreview) => {
      const { expected } = preview;
      if (preview.status !== "ready" || !expected) return Promise.resolve();
      return run("World could not apply the change.", async () => ({
        step: "applied",
        applied: await client.applyUpdate(container, preview.request, expected),
      }));
    },
    backToEdit: () => {
      setFailure(null);
      setStage({ step: "edit" });
    },
  };
}
