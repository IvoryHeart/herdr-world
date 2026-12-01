import { useEffectCallback } from "./useEffectCallback";
import { useEffect, useRef, useState } from "react";
import {
  pullRequestUnavailable,
  type PullRequestSummary,
} from "../../shared/pullRequest";
import type { ConnectionClient, ConnectionSummary } from "./api";
import { useStoreSelector } from "./store";
import type { WorktreeList } from "./types";
import {
  connectionClientScopeKey,
  useConnectionReady,
} from "./useConnectionClient";

type SummaryTarget = {
  id: string;
  /** Changes whenever a previous summary must not be shown for this target. */
  association: string;
  identity: string;
  branch?: string;
  params: Record<string, unknown>;
};

type SummaryEntry = {
  association: string;
  identity: string;
  branch?: string;
  status: PullRequestSummary;
  lastGood?: PullRequestSummary;
};

/**
 * A catalogued connection's destination: a checkout's last pull request stays
 * shown (stale) across that connection's reconnects; an uncatalogued client's
 * stays with its own runtime only.
 */
function connectionDestination(connection?: ConnectionSummary) {
  if (!connection) return null;
  return JSON.stringify([
    connection.id,
    connection.source,
    connection.type,
    connection.control_socket_path,
    connection.ssh_destination,
    connection.remote_control_socket_path,
    connection.remote_session,
  ]);
}

/**
 * The open worktree dialogs' merge badges: each checkout's pull request, asked
 * while the dialog is open and again on its explicit refresh. Rooms' pull
 * requests are World's (`pull_requests` in `world.snapshot`,
 * `web/src/world/worldPullRequests.ts`); these checkout lookups are the
 * dialogs' own until the worktree list joins World (world-one-object 14.1).
 */
export function useWorktreePullRequests(
  client: ConnectionClient,
  workspaceId: string | null | undefined,
  list: WorktreeList | null,
  refresh: number,
) {
  const destination = useStoreSelector((state) =>
    connectionDestination(
      state.connections.find(
        (connection) => connection.id === client.connectionId,
      ),
    ),
  );
  return usePullRequestSummaries(
    client,
    (workspaceId ? (list?.worktrees ?? []) : []).map((checkout) => {
      const branch = checkout.branch ?? "detached";
      const identity = JSON.stringify([
        destination ?? connectionClientScopeKey(client),
        list?.source.repo_key,
        checkout.path,
        "worktree",
        checkout.is_bare,
        checkout.is_prunable,
      ]);
      return {
        id: checkout.path,
        identity,
        branch,
        association: connectionClientScopeKey(
          client,
          identity,
          workspaceId,
          branch,
          checkout.is_bare,
          checkout.is_prunable,
        ),
        params: {
          workspace_id: workspaceId,
          worktree_path: checkout.path,
          branch: checkout.branch,
        },
      };
    }),
    refresh,
  );
}

// Summaries are stale-while-revalidate per target: a refresh keeps the last
// result visible, and unavailable connections/providers keep the last success
// marked stale. Verified branch/checkout changes never inherit another result.
function usePullRequestSummaries(
  client: ConnectionClient,
  targets: SummaryTarget[],
  refresh: number,
) {
  const ready = useConnectionReady(client);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [entries, setEntries] = useState<Record<string, SummaryEntry>>({});
  const readTargets = useEffectCallback(() => targets);
  const pending = useRef<Promise<unknown>>(Promise.resolve());
  // The association and refresh round each target was last requested for.
  const requested = useRef(
    new Map<string, { association: string; round: number }>(),
  );
  const targetsKey = JSON.stringify(
    targets.map((target) => [target.id, target.association]),
  );
  useEffect(() => {
    let cancelled = false;
    // Targets that left (a closed dialog) or changed association are
    // requested again when they return; their last summary stays visible
    // meanwhile.
    for (const [id, last] of requested.current) {
      if (
        !readTargets().some(
          (target) =>
            target.id === id && target.association === last.association,
        )
      )
        requested.current.delete(id);
    }
    const current = (target: SummaryTarget) =>
      mounted.current &&
      client.isCurrent() &&
      readTargets().some(
        (next) =>
          next.id === target.id && next.association === target.association,
      );
    const run = async () => {
      const due = readTargets().filter((target) => {
        const last = requested.current.get(target.id);
        return (
          last?.association !== target.association || last.round !== refresh
        );
      });
      const queue = due.values();
      const worker = async () => {
        for (const target of queue) {
          if (cancelled || !client.isCurrent()) return;
          if (!current(target)) continue;
          const request = { association: target.association, round: refresh };
          requested.current.set(target.id, request);
          // Badges are background work: the host answers what the user is
          // doing first, and identical lookups in flight are shared.
          const status: PullRequestSummary = await client
            .call(
              "git.pull_request",
              { ...target.params, summary: true },
              65_000,
              { lane: "background" },
            )
            .catch(() => ({
              state: "error",
              message: "PR/MR status request failed. Check the connection.",
              retryable: true,
              refreshedAt: new Date().toISOString(),
            }));
          // A reply stays valid for its association even after this effect
          // re-ran; it must never land on a newer association or connection.
          if (!current(target)) {
            if (requested.current.get(target.id) === request)
              requested.current.delete(target.id);
            continue;
          }
          setEntries((previous) => ({
            ...previous,
            [target.id]: nextEntry(
              lastGoodForTarget(previous[target.id], target),
              target,
              status,
            ),
          }));
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
    };
    // Obsolete replies still occupy host-side CLI slots until they settle.
    pending.current = pending.current.then(run);
    return () => {
      cancelled = true;
    };
  }, [client, ready, targetsKey, refresh]);

  const statuses: Record<string, PullRequestSummary> = {};
  for (const target of targets) {
    const entry = entries[target.id];
    const status =
      entry?.association === target.association ? entry.status : undefined;
    const lastGood = lastGoodForTarget(entry, target);
    if (status && ready) {
      statuses[target.id] = status;
    } else if (lastGood) {
      statuses[target.id] = {
        ...lastGood,
        stale: {
          message: !ready
            ? "Waiting for the connection to recover."
            : "Refreshing PR/MR status.",
        },
      };
    }
  }
  return statuses;
}

function lastGoodForTarget(
  entry: SummaryEntry | undefined,
  target: SummaryTarget,
) {
  return entry?.identity === target.identity &&
    entry.branch === target.branch &&
    (target.branch !== "detached" || entry.association === target.association)
    ? entry.lastGood
    : undefined;
}

function nextEntry(
  previous: PullRequestSummary | undefined,
  target: SummaryTarget,
  status: PullRequestSummary,
): SummaryEntry {
  const lastGood =
    status.state === "ready"
      ? status
      : pullRequestUnavailable(status)
        ? previous
        : undefined;
  return {
    association: target.association,
    identity: target.identity,
    branch: target.branch,
    lastGood,
    status:
      status.state !== "ready" && lastGood
        ? {
            ...lastGood,
            stale: { failedAt: status.refreshedAt, message: status.message },
          }
        : status,
  };
}
