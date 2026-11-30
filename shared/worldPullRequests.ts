/**
 * Each room's pull request as World publishes it (openspec world-one-object,
 * task 10.2). The service looks up the open pull or merge request of every
 * published room's branch on that room's own host
 * (server/src/world/pull-request-watch.ts) and publishes the ones it found as
 * `pull_requests` in `world.snapshot`; Spaces' badges and menus read them, and
 * no browser keeps or asks for its own copy.
 */
import {
  pullRequestUnavailable,
  type PullRequest,
  type PullRequestSummary,
  type ReviewProvider,
} from "./pullRequest";

/** One room's pull request on one connection generation. */
export type WorldPullRequest = {
  connection_id: string;
  generation: number;
  workspace_id: string;
  /** The branch it was looked up for; a new branch is looked up afresh. */
  branch: string;
  summary: PullRequestSummary & {
    state: "ready";
    provider: ReviewProvider;
    request: PullRequest;
  };
};

/** At most one per published room (the snapshot's 512-room bound per host). */
const WORLD_PULL_REQUEST_LIMIT = 4_096;
const FIELD_LIMIT = 2_000;

/** Only what badges and links read, from untrusted input. */
function readySummary(value: unknown): WorldPullRequest["summary"] | null {
  if (!value || typeof value !== "object") return null;
  const status = value as PullRequestSummary;
  const request = status.request;
  if (
    status.state !== "ready" ||
    (status.provider !== "github" && status.provider !== "gitlab") ||
    typeof status.refreshedAt !== "string" ||
    !Number.isFinite(Date.parse(status.refreshedAt)) ||
    !request ||
    !Number.isSafeInteger(request.number) ||
    request.number <= 0 ||
    typeof request.draft !== "boolean" ||
    !["open", "opened", "closed", "merged"].includes(request.state) ||
    ![
      request.id,
      request.title,
      request.author,
      request.source,
      request.target,
      request.url,
    ].every((field) => typeof field === "string" && field.length <= FIELD_LIMIT)
  )
    return null;
  try {
    const url = new URL(request.url);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return null;
  } catch {
    return null;
  }
  const stale = status.stale;
  return {
    state: "ready",
    provider: status.provider,
    refreshedAt: status.refreshedAt,
    request: {
      id: request.id,
      number: request.number,
      title: request.title,
      author: request.author,
      source: request.source,
      target: request.target,
      state: request.state,
      draft: request.draft,
      url: request.url,
    },
    ...(stale && typeof stale === "object"
      ? {
          stale: {
            ...(typeof stale.failedAt === "string"
              ? { failedAt: stale.failedAt.slice(0, 64) }
              : {}),
            ...(typeof stale.message === "string"
              ? { message: stale.message.slice(0, FIELD_LIMIT) }
              : {}),
          },
        }
      : {}),
  };
}

/** A room's next published pull request after one lookup, or null for none. */
export function nextPullRequest(
  previous: WorldPullRequest["summary"] | null,
  status: PullRequestSummary,
): WorldPullRequest["summary"] | null {
  const ready = readySummary(status);
  if (ready) return ready;
  // A provider or transport failure cannot disprove the last one found: it
  // stays, marked stale. A definite answer (no match, another branch) clears it.
  if (!pullRequestUnavailable(status) || !previous) return null;
  return {
    ...previous,
    stale: {
      failedAt: status.refreshedAt,
      ...(status.message ? { message: status.message } : {}),
    },
  };
}

export function parseWorldPullRequests(
  value: unknown,
): WorldPullRequest[] | null {
  if (!Array.isArray(value)) return null;
  const entries: WorldPullRequest[] = [];
  for (const item of value.slice(0, WORLD_PULL_REQUEST_LIMIT)) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Record<string, unknown>;
    const summary = readySummary(entry.summary);
    if (
      !summary ||
      typeof entry.connection_id !== "string" ||
      typeof entry.workspace_id !== "string" ||
      typeof entry.branch !== "string" ||
      !Number.isSafeInteger(entry.generation)
    )
      continue;
    entries.push({
      connection_id: entry.connection_id,
      generation: entry.generation as number,
      workspace_id: entry.workspace_id,
      branch: entry.branch,
      summary,
    });
  }
  return entries;
}

/** One connection generation's pull requests by room, as Spaces reads them. */
export function pullRequestsByRoom(
  entries: readonly WorldPullRequest[] | undefined,
  connectionId: string,
  generation: number,
): Record<string, PullRequestSummary> {
  const rooms: Record<string, PullRequestSummary> = {};
  for (const entry of entries ?? [])
    if (entry.connection_id === connectionId && entry.generation === generation)
      rooms[entry.workspace_id] = entry.summary;
  return rooms;
}
