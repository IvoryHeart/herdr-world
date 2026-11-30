import { useMemo, useSyncExternalStore } from "react";
import type { PullRequestSummary } from "../../../shared/pullRequest";
import {
  pullRequestsByRoom,
  type WorldPullRequest,
} from "../../../shared/worldPullRequests";
import { worldRuntimeStore } from "./runtimeStore";

const NONE: WorldPullRequest[] = [];
const published = () => worldRuntimeStore.get().pullRequests ?? NONE;

/**
 * Every room's pull request as World published it (world-one-object 10.2);
 * the browser never looks one up or keeps its own.
 */
export function useWorldPullRequests(): readonly WorldPullRequest[] {
  return useSyncExternalStore(
    worldRuntimeStore.subscribe,
    published,
    published,
  );
}

/** One connection generation's pull requests by room. */
export function useWorldRoomPullRequests(
  connectionId: string,
  generation: number | null,
): Record<string, PullRequestSummary> {
  const entries = useWorldPullRequests();
  return useMemo(
    () =>
      generation === null
        ? {}
        : pullRequestsByRoom(entries, connectionId, generation),
    [entries, connectionId, generation],
  );
}
