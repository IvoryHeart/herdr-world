/** Read-only contract shared by the CLI and future Town/Board consumers. */
export const SHIPYARD_LIMITS = {
  /** Open project folders resolved. */
  repositories: 64,
  /**
   * Repository pipelines held, each with at most one read running or
   * waiting: the open projects' plus typed ones. Past it, a repository
   * whose slot no finished read can give up waits and is asked again.
   */
  pipelines: 96,
  /** GitHub repository reads running at once; more wait for a slot. */
  concurrentReads: 4,
  releases: 50,
  tags: 100,
  workflows: 100,
  commits: 200,
  prsPerCommit: 5,
  instances: 64,
  refreshMs: 60_000,
  /** A repository with no published release is read again this seldom. */
  unreleasedRefreshMs: 30 * 60_000,
  /** How often GitHub is asked which open repositories have releases. */
  releasedRefreshMs: 5 * 60_000,
  forcedRefreshMs: 5_000,
  deadlineMs: 60_000,
  requestMs: 10_000,
  outputBytes: 4 * 1024 * 1024,
  waitMs: 2_000,
  instanceLeaseMs: 45_000,
} as const;

export function shipyardRepository(value: unknown): string {
  if (
    typeof value !== "string" ||
    value.length > 200 ||
    !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})\/[a-zA-Z0-9_.-]{1,100}$/u.test(
      value,
    ) ||
    value.endsWith("/.") ||
    value.endsWith("/..")
  )
    throw new Error("Repository must be a github.com owner/repository name");
  return value.toLowerCase();
}

export type ShipyardWindow<T> = {
  items: T[];
  /** False means truncated or unavailable; never infer absence from it. */
  complete: boolean;
  detail: string | null;
};
export type ShipyardRelease = {
  id: number;
  tag: string;
  version: string;
  name: string;
  publishedAt: number;
  channel: "stable" | "prerelease";
  url: string;
};
export type ShipyardTag = { name: string; sha: string; url: string };
export type ShipyardWorkflow = {
  id: number;
  workflowId: number;
  name: string;
  sha: string;
  status: string;
  conclusion: string | null;
  updatedAt: number;
  url: string;
};
export type ShipyardPullRequest = {
  number: number;
  title: string;
  mergedAt: number;
  mergeSha: string;
  url: string;
};
export type ShipyardBaseline = {
  releaseId: number;
  tag: string;
  sha: string;
  channel: ShipyardRelease["channel"];
};
export type ShipyardPipeline = {
  repo: string;
  main: {
    branch: "main";
    sha: string;
    /** Observed latest workflow per workflow ID on this SHA, not a release gate. */
    health: "pass" | "fail" | "pending" | "unknown";
    workflows: ShipyardWindow<ShipyardWorkflow>;
    url: string;
  };
  releases: ShipyardWindow<ShipyardRelease>;
  tags: ShipyardWindow<ShipyardTag>;
  waiting: {
    state: "ready" | "no_baseline" | "limited" | "diverged" | "unavailable";
    baseline: ShipyardBaseline | null;
    mainSha: string;
    aheadBy: number | null;
    commits: string[];
    pullRequests: ShipyardPullRequest[];
    complete: boolean;
    detail: string | null;
    compareUrl: string | null;
    /** Search is a navigation aid; membership above is proved by commit graph. */
    pullRequestsUrl: string;
  };
};
export type ShipyardInstance = {
  id: string;
  generation: string;
  version: string;
  repo: string | null;
  branch: string | null;
  sha: string | null;
  kind: "source" | "installed";
  port: number;
  startedAt: number;
  reportedAt: number;
  expiresAt: number;
  state: "fresh" | "stale";
  /** Fresh loopback listeners only; never embeds a token or remote host. */
  openUrl: string | null;
  /** Exact repository + normalized release tag/version match, not a heuristic. */
  releaseId: number | null;
};
export type ShipyardSnapshot = {
  observedAt: number;
  repo: string;
  source: "github";
  state: "fresh" | "stale" | "unavailable" | "not_connected" | "disabled";
  detail: string;
  checkedAt: number | null;
  lastSuccessAt: number | null;
  refreshing: boolean;
  retryAfterMs: number;
  data: ShipyardPipeline | null;
  instances: ShipyardWindow<ShipyardInstance>;
  limits: typeof SHIPYARD_LIMITS;
};
/**
 * Why an open project has no GitHub repository, in one plain line, with the
 * room it is open in so a view can take the user there.
 */
export type ShipyardProblem = {
  kind:
    | "folder_missing"
    | "not_git"
    | "no_github"
    | "git_missing"
    | "unreadable";
  reason: string;
  /** The first room open on it, as `herdr-world open` targets a room. */
  room: {
    connection_id: string;
    generation: number;
    workspace_id: string;
    /** World's published name for it. */
    name: string;
  } | null;
};
/**
 * A project open in a current runtime: a GitHub repository some room's
 * folder is a checkout of, or holds directly inside it. A folder that
 * resolves to none is a project with `repo` null and its `problem`.
 */
export type ShipyardProject = {
  repo: string | null;
  /** The repository's name, or the folder's name without one. */
  name: string;
  /** Rooms and spaces open on it, or on the folder holding it. */
  rooms: number;
  /** The open folder holding it, or null when a room is open on it. */
  within: string | null;
  problem: ShipyardProblem | null;
};
export type ShipyardCatalog = {
  observedAt: number;
  /** The GitHub repositories of the open projects, one each, sorted. */
  repositories: string[];
  /**
   * Those GitHub lists a release for: only these can have a lane, so clients
   * read only their pipelines (and the one the user chose).
   */
  released: string[];
  /** Whether GitHub is still being asked for `released`; ask again shortly. */
  releasedPending: boolean;
  /**
   * Repositories GitHub has not said this about. When not pending, the check
   * failed: a client finds out by reading their pipelines instead.
   */
  releasedUnknown: string[];
  /** Every open project read; one without a repository says its problem. */
  projects: ShipyardProject[];
  /** Open folders still being read; ask again shortly. */
  pending: number;
  /** Open folders past the `repositories` limit, not read; never silent. */
  omitted: number;
  instances: ShipyardWindow<ShipyardInstance>;
  limits: typeof SHIPYARD_LIMITS;
};
