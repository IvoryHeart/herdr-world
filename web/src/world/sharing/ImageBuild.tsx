import { useState } from "react";
import {
  CONTAINER_ENGINE_LABELS,
  type ContainerEngineId,
} from "../../../../shared/containerEngine";
import type { ContainersClient } from "./containersClient";
import type { ImageBuildOutcome, ImageState } from "./imageBuildReply";
import { failureText } from "./useSharedContainers";

/**
 * Build image: shown while the chosen engine lacks the shared container's
 * image, or one is being built. World never builds by itself; a person reads
 * what is downloaded and presses it, and can cancel.
 */
export function ImageBuild({
  engine,
  image,
  client,
  onChanged,
}: {
  engine: ContainerEngineId | null;
  image: ImageState;
  client: ContainersClient;
  /** The image's state may have changed; read the list again. */
  onChanged: () => void;
}) {
  // Only whether this window is waiting for its own Build answer: what is
  // being built is World's published state, the same in every window (R2-D9).
  const [asking, setAsking] = useState(false);
  const [outcome, setOutcome] = useState<ImageBuildOutcome | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const building = image.building;
  const missing = image.engines.some(
    (each) => each.engine === engine && each.built === false,
  );
  if (!building && !missing && !outcome && !failure) return null;

  const build = async () => {
    if (!engine || asking) return;
    setAsking(true);
    setOutcome(null);
    setFailure(null);
    try {
      setOutcome(await client.buildImage(engine));
    } catch (cause) {
      setFailure(failureText(cause, "World could not build the image."));
    } finally {
      setAsking(false);
      onChanged();
    }
  };
  const cancel = async () => {
    try {
      await client.cancelBuild();
    } catch (cause) {
      setFailure(failureText(cause, "World could not cancel the build."));
    } finally {
      onChanged();
    }
  };

  return (
    <section className="integrations-help" aria-label="Shared container image">
      {building ? (
        <p role="status">
          Building the shared container image with{" "}
          {CONTAINER_ENGINE_LABELS[building]}…{" "}
          <button type="button" className="ghost" onClick={() => void cancel()}>
            Cancel build
          </button>
        </p>
      ) : missing && engine ? (
        <p>
          {CONTAINER_ENGINE_LABELS[engine]} doesn't have the shared container
          image yet. {image.note}{" "}
          <button
            type="button"
            className="ghost"
            disabled={asking}
            onClick={() => void build()}
          >
            Build image
          </button>
        </p>
      ) : null}
      {outcome?.status === "built" ? (
        <p role="status">The shared container image is built.</p>
      ) : null}
      {outcome?.status === "cancelled" ? (
        <p role="status">The build was cancelled.</p>
      ) : null}
      {outcome?.status === "failed" ? (
        <div role="alert">
          <p className="modal-error">{outcome.reason ?? "The build failed."}</p>
          {outcome.output.length ? (
            <pre className="update-lines" aria-label="Last lines of the build">
              {outcome.output.join("\n")}
            </pre>
          ) : null}
        </div>
      ) : null}
      {outcome && !outcome.historyRecorded ? (
        <p role="status">World could not record this in its history.</p>
      ) : null}
      {failure ? (
        <p className="modal-error" role="alert">
          {failure}
        </p>
      ) : null}
    </section>
  );
}
