import { freshPullRequestDetail } from "./pullRequestFreshness";
import {
  actionablePullRequest,
  pullRequestReadiness,
  readyToMerge,
  type PullRequestAction,
  type PullRequestDetail,
  type ReadinessRuleId,
} from "./pullRequests";

/**
 * Built-in sources: systems of record that World reads alongside Herdr, such
 * as GitHub pull requests and Jira tickets. The service owns each source's
 * credentials and requests; the browser sees only these display-safe records.
 */

export const WORLD_SOURCE_IDS = ["github", "jira", "weather"] as const;
export type WorldSourceId = (typeof WORLD_SOURCE_IDS)[number];

/**
 * - `connected`: the last refresh succeeded.
 * - `not_connected`: a prerequisite is missing; `detail` says what to do.
 * - `error`: it is set up, but the last refresh failed.
 * - `disabled`: switched off in settings.
 */
export type WorldSourceState =
  | "connected"
  | "not_connected"
  | "error"
  | "disabled";

export type WorldSourceStatus = {
  id: WorldSourceId;
  label: string;
  enabled: boolean;
  state: WorldSourceState;
  /** Plain guidance for the current state; never a raw CLI or HTTP error. */
  detail: string;
  checkedAt: number;
  lastSuccessAt: number | null;
  itemCount: number;
  /** Display-safe settings. Secrets are reported only as set or not set. */
  config: WorldSourcePublicConfig;
  /**
   * GitHub only, and only when the issues World read fall short of what
   * GitHub matched: every view that lists issues shows `detail` as it is.
   */
  issueCoverage?: IssueCoverage;
};

/**
 * Issues read against issues matched. `total` is GitHub's count (plus the
 * issues read from the other search), null when a search failed before
 * GitHub counted it.
 */
export type IssueCoverage = {
  shown: number;
  total: number | null;
  /** "Showing 200 of 260 GitHub issues." */
  detail: string;
};

/** The words for incomplete issue coverage; the service publishes them. */
export function issueCoverageDetail(shown: number, total: number | null) {
  return total === null
    ? `Showing ${shown} GitHub issue${shown === 1 ? "" : "s"}; GitHub did not answer for the rest.`
    : `Showing ${shown} of ${total} GitHub issues.`;
}

export type WorldSourcePublicConfig =
  | ({ kind: "weather" } & import("./weather").WeatherSettings)
  | {
      kind: "github";
      mergedDays: number;
      /** Repositories whose open issues are listed, `owner/name`, in order. */
      repos: string[];
    }
  | {
      kind: "jira";
      site: string | null;
      email: string | null;
      jql: string;
      tokenSet: boolean;
    };

/** Pull request lanes, in Board order. */
export const PULL_REQUEST_LANES = [
  "review",
  "fixing",
  "green",
  "ready",
  "merged",
] as const;
export type PullRequestLane = (typeof PULL_REQUEST_LANES)[number];

/** Ticket and issue lanes, by Jira status category, in Board order. */
export const TICKET_LANES = ["todo", "doing", "done"] as const;
export type TicketLane = (typeof TICKET_LANES)[number];

export const WORK_LANE_LABELS: Record<PullRequestLane | TicketLane, string> = {
  review: "In review",
  fixing: "Fixing",
  green: "Green",
  ready: "Ready to merge",
  merged: "Merged",
  todo: "To do",
  doing: "In progress",
  done: "Done",
};

export type WorkChecks = "pass" | "fail" | "pending" | "none";
export type WorkReview =
  | "approved"
  | "changes_requested"
  | "review_required"
  | "none";
export type WorkRole = "author" | "reviewer" | "assignee" | "watcher";

/** Detail health is independent of a successful GitHub list refresh. */
export type PullRequestDetailObservation = {
  source: "github";
  state: "fresh" | "stale" | "unavailable";
  headSha: string;
  readAt: number | null;
  expiresAt: number | null;
};

export type WorkItem = {
  /** Stable across refreshes: `github:pr:owner/repo#12`, `jira:ABC-1`. */
  key: string;
  source: Exclude<WorldSourceId, "weather">;
  kind: "pull_request" | "issue" | "ticket";
  /** Short reference shown on cards: `owner/repo#12` or `ABC-1`. */
  ref: string;
  title: string;
  url: string;
  lane: PullRequestLane | TicketLane;
  /** The source's own status name, such as a Jira workflow status. */
  status: string;
  roles: WorkRole[];
  updatedAt: number;
  /** Source creation timestamp, absent from older cached observations. */
  createdAt?: number;
  /** When it finished: a pull request merged, a Done ticket resolved. */
  finishedAt?: number;
  /** Pull requests and GitHub issues. */
  number?: number;
  repo?: string;
  branch?: string;
  /** The repository the branch lives in (a fork's, for a fork's PR); absent when GitHub no longer knows it. */
  headRepo?: string;
  draft?: boolean;
  checks?: WorkChecks;
  review?: WorkReview;
  mergeable?: "mergeable" | "conflicting" | "unknown";
  /** The branch it merges into (open pull requests). */
  base?: string;
  /** The head commit GitHub reported (open pull requests). */
  headSha?: string;
  /** Your open pull requests: checks, reviewer results and files, read in detail. */
  pr?: PullRequestDetail;
  prObservation?: PullRequestDetailObservation;
  /** The pull request's author's GitHub login; absent reads as unknown. */
  author?: string;
  /** Open pull requests: World's bay for it (pullRequestBay). */
  bay?: PullRequestBayFact;
};

/** A work item linked to the agent pane whose checkout or report names it. */
export type WorkLink = {
  connectionId: string;
  /** The runtime generation the pane was observed in. */
  generation: number;
  paneId: string;
  /** The pane's agent session when linked; null for none. */
  sessionFingerprint: string | null;
  itemKey: string;
  /** `branch`: the pane's checkout branch; `reported`: the agent reported it. */
  via: "branch" | "reported";
};

export type WorldSourcesSnapshot = {
  /** Present on weather-capable services; old services decode as unavailable. */
  weather?: import("./weather").WeatherSnapshot;
  observedAt: number;
  /** A refresh is still running; ask again shortly for its result. */
  refreshing: boolean;
  sources: WorldSourceStatus[];
  items: WorkItem[];
  links: WorkLink[];
  /** Backend provenance projection; existing links retain their display behavior. */
  linkClaims?: import("./fieldClaims").LinkClaimProjection[];
  /** Pull request verbs run from World since the service started, newest first. */
  actions: PullRequestAction[];
  /**
   * When a published bay next changes by time alone (a detail read expires);
   * null or absent when none will. Views ask World again then.
   */
  baysChangeAt?: number | null;
  /**
   * The projects with open pull requests, in World's one order for listing
   * pull requests by project (openPullRequestsByRepo): the newest first.
   * Views list projects in this order and never sort them themselves; an old
   * service without it decodes as empty.
   */
  pullRequestProjects?: PullRequestProject[];
};

/** A project with open pull requests: its repository and how many are open. */
export type PullRequestProject = { repo: string; open: number };

const CHECK_GLYPH: Record<WorkChecks, string> = {
  pass: "✓",
  fail: "✗",
  pending: "●",
  none: "",
};

/** A compact badge: `#123 ✓` for a pull request, the key for a ticket. */
export function workBadgeText(item: WorkItem): string {
  if (item.kind === "pull_request") {
    const glyph =
      item.lane === "merged" ? "◆" : CHECK_GLYPH[item.checks ?? "none"];
    return `#${item.number ?? "?"}${glyph ? ` ${glyph}` : ""}`;
  }
  return item.kind === "issue" ? `#${item.number ?? "?"}` : item.ref;
}

/**
 * Where a pull request stands, worst first: anything that needs the author
 * is fixing; drafts and pending checks are still in review. Approved is
 * ready, and so is a passing PR in a repository that requires no review
 * (GitHub reports no decision there). Passing but awaiting a required
 * review is green.
 */
export function pullRequestLane(pr: {
  merged: boolean;
  draft: boolean;
  checks: WorkChecks;
  review: WorkReview;
  mergeable: "mergeable" | "conflicting" | "unknown";
}): PullRequestLane {
  if (pr.merged) return "merged";
  if (
    pr.review === "changes_requested" ||
    pr.checks === "fail" ||
    pr.mergeable === "conflicting"
  )
    return "fixing";
  if (pr.draft || pr.checks === "pending") return "review";
  if (pr.review === "approved") return "ready";
  if (pr.review === "none" && pr.checks === "pass") return "ready";
  return pr.checks === "pass" ? "green" : "review";
}

/**
 * Pull request bays (town-warehouse-inside D2): what to do with each open
 * pull request in the repositories World follows, in the warehouse floor's order. World computes the
 * bay, its reason and the unknown mark beside the lane and publishes them on
 * the work item, so the warehouse's yard, sign and floor and every other
 * view read one answer.
 */
export const PULL_REQUEST_BAYS = [
  "ready",
  "your_review",
  "failing",
  "waiting",
  "changes",
  "draft",
] as const;
export type PullRequestBay = (typeof PULL_REQUEST_BAYS)[number];

export const PULL_REQUEST_BAY_LABELS: Record<PullRequestBay, string> = {
  ready: "Ready",
  your_review: "Your review",
  failing: "Failing",
  waiting: "Waiting",
  changes: "Changes",
  draft: "Draft",
};

export type PullRequestBayFact = {
  name: PullRequestBay;
  /** The bay's reason in words: "ready to merge", "waiting for CI". */
  why: string;
  /** The bay rests on stale, partial or unread detail, or a failed refresh. */
  unknown: boolean;
};

/** A rule that keeps a fresh, authored pull request from ready, in words. */
const RULE_FAILS: Record<ReadinessRuleId, string> = {
  draft: "draft",
  findings: "review findings open",
  checks: "CI failing on its head",
  mergeable: "conflicts with its base",
  screenshots: "UI change without screenshots",
};

const bay = (
  name: PullRequestBay,
  why: string,
  unknown = false,
): PullRequestBayFact => ({ name, why, unknown });

/**
 * An open pull request's bay at `now`, the first that matches: Draft, Ready
 * (every merge rule the card applies holds on fresh detail), Your review,
 * Failing, Changes, then Waiting. Ready depends on time: once the detail
 * read expires it is never Ready. After a failed refresh every pull request
 * waits, "GitHub out of date", with the unknown mark.
 *
 * @internal Views read the published bay (withPullRequestBays); tests check
 * the rule itself.
 */
export function pullRequestBay(
  item: WorkItem,
  now: number,
  refreshFailed = false,
): PullRequestBayFact {
  if (refreshFailed) return bay("waiting", "GitHub out of date", true);
  if (item.draft) return bay("draft", "draft");
  // Ready: your own, every merge rule the card applies holding (changes
  // requested on GitHub keep its merge closed).
  if (
    item.roles.includes("author") &&
    item.review !== "changes_requested" &&
    readyToMerge(item, now)
  )
    return bay("ready", "ready to merge");
  if (item.roles.includes("reviewer"))
    return bay("your_review", "your review requested");
  // What GitHub's list says holds whatever the detail's age.
  if (item.checks === "fail") return bay("failing", "CI failing on its head");
  if (item.review === "changes_requested")
    return bay("changes", "changes requested");
  if (item.mergeable === "conflicting")
    return bay("changes", "conflicts with its base");
  if (item.roles.includes("assignee") && !item.roles.includes("author"))
    return bay("waiting", "assigned to you");
  // Someone else's, in a repository World follows: GitHub's list decides.
  if (!item.roles.includes("author"))
    return item.checks === "pending"
      ? bay("waiting", "waiting for CI")
      : item.lane === "ready"
        ? bay("waiting", "ready, for its author to merge")
        : bay("waiting", "waiting for review");
  if (item.checks === "pending") return bay("waiting", "waiting for CI");
  if (!actionablePullRequest(item) || !freshPullRequestDetail(item, now))
    return bay("waiting", "details out of date", true);
  const rules = pullRequestReadiness(item, now);
  const failed = rules.find((rule) => rule.state === "fail");
  if (failed) return bay("waiting", RULE_FAILS[failed.id]);
  const open = rules.find((rule) => rule.state === "unknown");
  if (open?.id === "findings") return bay("waiting", "waiting for review");
  if (open?.id === "checks") return bay("waiting", "waiting for CI");
  if (open?.id === "mergeable")
    return bay("waiting", "GitHub still checking for conflicts");
  return bay("waiting", "changed files not read", true);
}

/** An open pull request from World's GitHub source: one that has a bay. */
const bayed = (item: WorkItem) =>
  item.source === "github" &&
  item.kind === "pull_request" &&
  item.lane !== "merged";

/**
 * The items as World publishes them at `now`: each open pull request with
 * its bay. `refreshFailed`: GitHub's last refresh failed after a success.
 */
export function withPullRequestBays(
  items: readonly WorkItem[],
  now: number,
  refreshFailed: boolean,
): WorkItem[] {
  return items.map((item) =>
    bayed(item)
      ? { ...item, bay: pullRequestBay(item, now, refreshFailed) }
      : item,
  );
}

/**
 * When a bay published at `now` next changes by time alone: the first fresh
 * detail read to expire, or null.
 */
export function pullRequestBaysChangeAt(
  items: readonly WorkItem[],
  now: number,
): number | null {
  let next: number | null = null;
  for (const item of items) {
    const expires = item.prObservation?.expiresAt;
    if (
      item.bay &&
      item.prObservation?.state === "fresh" &&
      typeof expires === "number" &&
      expires > now
    )
      next = next === null ? expires : Math.min(next, expires);
  }
  return next;
}

/**
 * Open pull requests per repository, from the published work items. The
 * service derives this once and publishes it as `pullRequestProjects`; the
 * warehouse's storeys read the published list, never a rule of their own.
 * Its order is World's one order for listing pull requests by project: the
 * repository whose latest open pull request was updated most recently first,
 * newest first, ties by name (#1803). Only repositories with an open pull
 * request are in it, so no view lists an empty project ahead of one with
 * pull requests.
 */
export function openPullRequestsByRepo(
  items: readonly WorkItem[],
): PullRequestProject[] {
  const repos = new Map<string, { open: number; latest: number }>();
  for (const item of items)
    if (item.bay) {
      const repo = item.repo ?? item.ref;
      const known = repos.get(repo);
      repos.set(repo, {
        open: (known?.open ?? 0) + 1,
        latest: Math.max(known?.latest ?? -Infinity, item.updatedAt),
      });
    }
  return [...repos]
    .sort(
      ([a, x], [b, y]) => y.latest - x.latest || (a < b ? -1 : a > b ? 1 : 0),
    )
    .map(([repo, { open }]) => ({ repo, open }));
}
