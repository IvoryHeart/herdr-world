import { expect, test } from "bun:test";
import { PULL_REQUEST_DETAIL_MAX_AGE_MS } from "./pullRequestFreshness";
import {
  openPullRequestsByRepo,
  pullRequestBay,
  pullRequestBaysChangeAt,
  withPullRequestBays,
  type WorkItem,
} from "./worldSources";

const HEAD = "d".repeat(40);
const NOW = 1_800_000_000_000;

/** A synthetic pull request every merge rule passes on fresh detail. */
const item = (fields: Partial<WorkItem> = {}): WorkItem => ({
  key: "github:pr:example-org/widgets#7",
  source: "github",
  kind: "pull_request",
  ref: "example-org/widgets#7",
  title: "Synthetic change",
  url: "https://github.com/example-org/widgets/pull/7",
  lane: "ready",
  status: "open",
  roles: ["author"],
  author: "synthetic-you",
  updatedAt: 1,
  number: 7,
  repo: "example-org/widgets",
  headSha: HEAD,
  draft: false,
  checks: "pass",
  review: "approved",
  mergeable: "mergeable",
  pr: {
    baseRef: "main",
    behindBy: 0,
    checks: [{ name: "Unit tests", state: "pass", required: true }],
    checksTruncated: false,
    reviewers: [
      {
        reviewer: "rev2",
        url: "https://github.com/example-org/widgets/pull/7#issuecomment-1",
        at: 1,
        outcome: "confirmed",
        line: "2/2 resolved, 0 new.",
        commit: HEAD,
        commitsSince: 0,
      },
    ],
    uiChange: false,
    images: 0,
  },
  prObservation: {
    source: "github",
    state: "fresh",
    headSha: HEAD,
    readAt: NOW - 60_000,
    expiresAt: NOW - 60_000 + PULL_REQUEST_DETAIL_MAX_AGE_MS,
  },
  ...fields,
});

test("World sorts each open pull request into one bay, the first that matches", () => {
  const bay = (fields: Partial<WorkItem>) => pullRequestBay(item(fields), NOW);
  expect(bay({})).toEqual({
    name: "ready",
    why: "ready to merge",
    unknown: false,
  });
  expect(bay({ draft: true }).name).toBe("draft");
  expect(bay({ roles: ["reviewer"], checks: "fail" })).toEqual({
    name: "your_review",
    why: "your review requested",
    unknown: false,
  });
  // Ready is for your own pull requests only.
  expect(bay({ roles: ["reviewer"] }).name).toBe("your_review");
  expect(bay({ checks: "fail" })).toEqual({
    name: "failing",
    why: "CI failing on its head",
    unknown: false,
  });
  expect(bay({ review: "changes_requested" }).name).toBe("changes");
  expect(bay({ mergeable: "conflicting" })).toEqual({
    name: "changes",
    why: "conflicts with its base",
    unknown: false,
  });
  expect(bay({ roles: ["assignee"], checks: "pending" }).why).toBe(
    "assigned to you",
  );
  expect(bay({ checks: "pending" })).toEqual({
    name: "waiting",
    why: "waiting for CI",
    unknown: false,
  });
  // Someone else's in a repository World follows: GitHub's list decides,
  // never Ready, no unknown mark (no detail is read for it).
  const others = (fields: Partial<WorkItem>) => bay({ roles: [], ...fields });
  expect(others({ lane: "ready" })).toEqual({
    name: "waiting",
    why: "ready, for its author to merge",
    unknown: false,
  });
  expect(others({ lane: "green", review: "review_required" })).toEqual({
    name: "waiting",
    why: "waiting for review",
    unknown: false,
  });
  expect(others({ checks: "pending" }).why).toBe("waiting for CI");
  expect(others({ checks: "fail" }).name).toBe("failing");
  expect(others({ review: "changes_requested" }).name).toBe("changes");
  expect(others({ draft: true }).name).toBe("draft");
  const open = item();
  open.pr!.reviewers[0]!.outcome = "open";
  expect(pullRequestBay(open, NOW)).toEqual({
    name: "waiting",
    why: "review findings open",
    unknown: false,
  });
});

test("Ready lasts only while its detail is fresh; then it waits, unknown", () => {
  const ready = item();
  const expires = ready.prObservation!.expiresAt!;
  expect(pullRequestBay(ready, expires - 1).name).toBe("ready");
  expect(pullRequestBay(ready, expires)).toEqual({
    name: "waiting",
    why: "details out of date",
    unknown: true,
  });
  // The service reads again when the first fresh detail expires.
  const published = withPullRequestBays(
    [
      ready,
      item({ key: "b", checks: "pending" }),
      item({ key: "m", lane: "merged" }),
    ],
    NOW,
    false,
  );
  expect(published.map((entry) => entry.bay?.name)).toEqual([
    "ready",
    "waiting",
    undefined,
  ]);
  expect(pullRequestBaysChangeAt(published, NOW)).toBe(expires);
  expect(pullRequestBaysChangeAt(published, expires)).toBeNull();
});

test("after a failed refresh every pull request waits, GitHub out of date", () => {
  const [bayed] = withPullRequestBays([item()], NOW, true);
  expect(bayed!.bay).toEqual({
    name: "waiting",
    why: "GitHub out of date",
    unknown: true,
  });
});

test("open pull requests per repository come from the published bays", () => {
  const published = withPullRequestBays(
    [
      item({ key: "a" }),
      item({ key: "b", repo: "example-org/docs" }),
      item({ key: "c", checks: "fail" }),
      item({ key: "d", lane: "merged" }),
      item({ key: "e", kind: "issue" }),
    ],
    NOW,
    false,
  );
  // Equally recent: by name.
  expect(openPullRequestsByRepo(published)).toEqual([
    { repo: "example-org/docs", open: 1 },
    { repo: "example-org/widgets", open: 2 },
  ]);
});

test("projects with open pull requests come newest first, never one without", () => {
  const published = withPullRequestBays(
    [
      item({ key: "a", updatedAt: 5 }),
      item({ key: "b", repo: "example-org/docs", updatedAt: 9 }),
      item({ key: "c", updatedAt: 3 }),
      item({ key: "d", repo: "example-org/api", updatedAt: 7 }),
      // A newer merged pull request and issue give a project no place.
      item({
        key: "e",
        repo: "example-org/old",
        lane: "merged",
        updatedAt: 20,
      }),
      item({ key: "f", repo: "example-org/old", kind: "issue", updatedAt: 20 }),
    ],
    NOW,
    false,
  );
  expect(openPullRequestsByRepo(published)).toEqual([
    { repo: "example-org/docs", open: 1 },
    { repo: "example-org/api", open: 1 },
    { repo: "example-org/widgets", open: 2 },
  ]);
});
