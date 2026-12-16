import { useEffect, useState } from "react";
import type { ContainersClient } from "./containersClient";
import { failureText } from "./useSharedContainers";

/** The harnesses a shared container can run, as the service lists them. */
export type RunHarnesses =
  | { state: "loading" }
  | { state: "failed"; why: string }
  | { state: "ready"; supported: string[] };

/**
 * The harnesses World marks supported for a run in a shared container: one
 * list, the service's registry of adapters, never a list of this view's own.
 */
export function useRunHarnesses(client: ContainersClient): RunHarnesses {
  const [found, setFound] = useState<RunHarnesses>({ state: "loading" });
  useEffect(() => {
    let current = true;
    client.list().then(
      (list) =>
        current &&
        setFound({
          state: "ready",
          supported: list.harnesses
            .filter(({ support }) => support.state === "supported")
            .map(({ id }) => id),
        }),
      (cause: unknown) =>
        current &&
        setFound({
          state: "failed",
          why: failureText(cause, "World could not list the agents."),
        }),
    );
    return () => {
      current = false;
    };
  }, [client]);
  return found;
}
