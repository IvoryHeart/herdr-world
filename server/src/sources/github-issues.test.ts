import { describe, expect, test } from "bun:test";
import { issueCoverageDetail } from "../../../shared/worldSources";
import {
  githubQuery,
  ISSUE_LIMIT,
  issuePageQuery,
  issueSearches,
  MAX_WATCHED_REPOS,
  normalizeWatchedRepos,
  refreshGitHub,
  type RunProcess,
} from "./github";

const issue = (repo: string, number: number) => ({
  number,
  title: `Synthetic issue ${number}`,
  url: `https://github.com/${repo}/issues/${number}`,
  state: "OPEN",
  updatedAt: "2026-03-01T00:00:00Z",
  createdAt: "2026-02-01T00:00:00Z",
  repository: { nameWithOwner: repo },
});

type Search = { nodes: ReturnType<typeof issue>[]; failPage?: number };

/**
 * gh answering with no pull requests, the given assigned issues and the
 * open issues of the listed repositories, fifty per page.
 */
function gitHub(assigned: Search, watched: Search = { nodes: [] }) {
  const queries: string[] = [];
  const page = (alias: string, search: Search, index: number) => ({
    [alias]: {
      issueCount: search.nodes.length,
      pageInfo: {
        hasNextPage: (index + 1) * 50 < search.nodes.length,
        endCursor: `${alias}-${index + 1}`,
      },
      nodes: search.nodes.slice(index * 50, index * 50 + 50),
    },
  });
  const run: RunProcess = async (argv) => {
    if (argv[1] === "auth") return { code: 0, stdout: "", stderr: "" };
    const query = argv.at(-1)!;
    queries.push(query);
    const empty = { nodes: [], pageInfo: { hasNextPage: false } };
    let data: Record<string, unknown>;
    if (query.includes("merged: search("))
      data = { merged: { issueCount: 0, ...empty } };
    else if (query.includes("followed: repository"))
      data = { followed: { isArchived: false, pullRequests: empty } };
    else if (/^\s*(issues|watched): search/mu.test(query.split("\n")[1]!)) {
      const alias = query.includes("watched: search") ? "watched" : "issues";
      // GitHub leaves your assigned issues out of `-assignee:@me`.
      const mine = new Set(assigned.nodes.map((node) => node.url));
      const search =
        alias === "watched"
          ? {
              ...watched,
              nodes: query.includes("-assignee:@me")
                ? watched.nodes.filter((node) => !mine.has(node.url))
                : watched.nodes,
            }
          : assigned;
      const index = Number(
        new RegExp(`after: "${alias}-(\\d+)"`, "u").exec(query)?.[1] ?? 0,
      );
      if (index === search.failPage)
        return { code: 1, stdout: "", stderr: "synthetic failure" };
      data = page(alias, search, index);
    } else {
      const alias = /(authored|reviewing|assigned): search/u.exec(query)![1]!;
      data = {
        [alias]: empty,
        ...(alias === "assigned"
          ? assigned.failPage === 0
            ? {}
            : page("issues", assigned, 0)
          : {}),
      };
    }
    return { code: 0, stdout: JSON.stringify({ data }), stderr: "" };
  };
  return { run, queries };
}

const NOW = Date.parse("2026-03-10T12:00:00Z");
const repoIssues = (repo: string, count: number, from = 1) =>
  Array.from({ length: count }, (_, index) => issue(repo, from + index));

describe("GitHub issues from listed repositories", () => {
  test("repository names: owner/name, at most twenty, no repeats, in order", () => {
    expect(
      normalizeWatchedRepos([" example-org/web-app ", "example-org/api.v2"]),
    ).toEqual(["example-org/web-app", "example-org/api.v2"]);
    for (const bad of [
      "web-app",
      "example-org/web-app/extra",
      "-org/web-app",
      "example-org/..",
      "example org/web-app",
      "",
      7,
    ])
      expect(() => normalizeWatchedRepos([bad])).toThrow(
        /write it as owner\/name/u,
      );
    expect(() =>
      normalizeWatchedRepos(["example-org/web-app", "Example-Org/Web-App"]),
    ).toThrow("Example-Org/Web-App is listed twice");
    const twenty = Array.from(
      { length: MAX_WATCHED_REPOS },
      (_, index) => `example-org/repo-${index}`,
    );
    expect(normalizeWatchedRepos(twenty)).toEqual(twenty);
    expect(() =>
      normalizeWatchedRepos([...twenty, "example-org/one-more"]),
    ).toThrow("List at most 20 repositories");
    expect(() => normalizeWatchedRepos("example-org/web-app")).toThrow();
  });

  test("one search names every listed repository; pages carry the cursor and count", () => {
    expect(issueSearches([])).toEqual({
      issues: "is:issue is:open assignee:@me archived:false",
    });
    const searches = issueSearches(["example-org/web-app", "example-org/api"]);
    expect(searches.watched).toBe(
      "is:issue is:open archived:false -assignee:@me repo:example-org/web-app repo:example-org/api",
    );
    expect(githubQuery("assigned")).toContain(
      'issues: search(type: ISSUE, first: 50, query: "is:issue is:open assignee:@me archived:false") { issueCount pageInfo',
    );
    expect(issuePageQuery("watched", searches.watched!, "c-1")).toMatch(
      /watched: search\(type: ISSUE, after: "c-1", first: 50, query: .*\) \{ issueCount pageInfo \{ hasNextPage endCursor \}/u,
    );
  });

  test("two listed repositories appear beside your assigned issues, once each", async () => {
    const shared = issue("example-org/web-app", 3);
    const { run, queries } = gitHub(
      { nodes: [shared, issue("example-org/other", 9)] },
      {
        nodes: [
          ...repoIssues("example-org/web-app", 3),
          ...repoIssues("example-org/api", 2),
        ],
      },
    );
    const result = await refreshGitHub(run, NOW, 7, () => NOW, new Map(), [
      "example-org/web-app",
      "example-org/api",
    ]);
    if (!result.ok) throw new Error(result.detail);
    const issues = result.items.filter((item) => item.kind === "issue");
    expect(issues.map((item) => item.key).sort()).toEqual([
      "github:issue:example-org/api#1",
      "github:issue:example-org/api#2",
      "github:issue:example-org/other#9",
      "github:issue:example-org/web-app#1",
      "github:issue:example-org/web-app#2",
      "github:issue:example-org/web-app#3",
    ]);
    expect(
      issues.find((item) => item.key === "github:issue:example-org/web-app#3"),
    ).toMatchObject({
      roles: ["assignee", "watcher"],
      repo: "example-org/web-app",
      number: 3,
      url: "https://github.com/example-org/web-app/issues/3",
      lane: "todo",
      createdAt: Date.parse("2026-02-01T00:00:00Z"),
    });
    expect(result.issueCoverage).toBeUndefined();
    // Listed repositories bring only issues: they are not followed for PRs.
    const followed = queries.filter((query) => query.includes("followed:"));
    expect(followed).toHaveLength(2);
    expect(followed.some((query) => query.includes('"example-org/api"'))).toBe(
      false,
    );
    // One search for the listed repositories, after the merged history.
    const watched = queries.filter((query) =>
      query.includes("watched: search"),
    );
    expect(watched).toHaveLength(1);
    expect(queries.indexOf(watched[0]!)).toBeGreaterThan(
      queries.findIndex((query) => query.includes("merged: search(")),
    );
  });

  test("260 open issues in a listed repository read 200 and say 200 of 260", async () => {
    const { run, queries } = gitHub(
      { nodes: [] },
      { nodes: repoIssues("example-org/web-app", 260) },
    );
    const result = await refreshGitHub(run, NOW, 7, () => NOW, new Map(), [
      "example-org/web-app",
    ]);
    if (!result.ok) throw new Error(result.detail);
    expect(result.items.filter((item) => item.kind === "issue")).toHaveLength(
      ISSUE_LIMIT,
    );
    expect(result.issueCoverage).toEqual({ shown: 200, total: 260 });
    expect(issueCoverageDetail(200, 260)).toBe(
      "Showing 200 of 260 GitHub issues.",
    );
    expect(
      queries.filter((query) => query.includes("watched: search")),
    ).toHaveLength(4);
  });

  test("issues both searches match count once in the total", async () => {
    // A listed repository holds #1–#260; #201–#260 are assigned to you.
    const all = repoIssues("example-org/web-app", 260);
    const { run } = gitHub({ nodes: all.slice(200) }, { nodes: all });
    const result = await refreshGitHub(run, NOW, 7, () => NOW, new Map(), [
      "example-org/web-app",
    ]);
    if (!result.ok) throw new Error(result.detail);
    const issues = result.items.filter((item) => item.kind === "issue");
    expect(issues).toHaveLength(260);
    expect(result.issueCoverage).toBeUndefined();
    expect(
      issues.find((item) => item.key === "github:issue:example-org/web-app#230")
        ?.roles,
    ).toEqual(["assignee", "watcher"]);

    // With 300 issues, 60 of them yours, 40 are left unread: 260 of 300.
    const more = repoIssues("example-org/web-app", 300);
    const capped = gitHub({ nodes: more.slice(240) }, { nodes: more });
    const shortened = await refreshGitHub(
      capped.run,
      NOW,
      7,
      () => NOW,
      new Map(),
      ["example-org/web-app"],
    );
    if (!shortened.ok) throw new Error(shortened.detail);
    expect(shortened.issueCoverage).toEqual({ shown: 260, total: 300 });
  });

  test("more than fifty assigned issues continue past the page that travels with the PRs", async () => {
    const { run, queries } = gitHub({
      nodes: repoIssues("example-org/web-app", 120),
    });
    const result = await refreshGitHub(run, NOW, 7, () => NOW);
    if (!result.ok) throw new Error(result.detail);
    expect(result.items.filter((item) => item.kind === "issue")).toHaveLength(
      120,
    );
    expect(result.issueCoverage).toBeUndefined();
    expect(
      queries.filter((query) =>
        /^\s*issues: search/mu.test(query.split("\n")[1]!),
      ),
    ).toEqual([
      expect.stringContaining('after: "issues-1"'),
      expect.stringContaining('after: "issues-2"'),
    ]);
  });

  test("a failed page keeps what was read and never passes for the whole list", async () => {
    const { run } = gitHub(
      { nodes: repoIssues("example-org/other", 10) },
      { nodes: repoIssues("example-org/web-app", 120), failPage: 1 },
    );
    const result = await refreshGitHub(run, NOW, 7, () => NOW, new Map(), [
      "example-org/web-app",
    ]);
    if (!result.ok) throw new Error(result.detail);
    expect(result.items.filter((item) => item.kind === "issue")).toHaveLength(
      60,
    );
    // GitHub counted 120 on the first page; 70 were never read.
    expect(result.issueCoverage).toEqual({ shown: 60, total: 130 });
  });

  test("a failed first page has no count, and says so", async () => {
    const { run } = gitHub(
      { nodes: repoIssues("example-org/other", 4) },
      { nodes: repoIssues("example-org/web-app", 10), failPage: 0 },
    );
    const result = await refreshGitHub(run, NOW, 7, () => NOW, new Map(), [
      "example-org/web-app",
    ]);
    if (!result.ok) throw new Error(result.detail);
    expect(result.issueCoverage).toEqual({ shown: 4, total: null });
    expect(issueCoverageDetail(4, null)).toBe(
      "Showing 4 GitHub issues; GitHub did not answer for the rest.",
    );
  });

  test("a repository removed from the list leaves with the next refresh", async () => {
    const watched = {
      nodes: [
        ...repoIssues("example-org/web-app", 2),
        ...repoIssues("example-org/api", 2),
      ],
    };
    const { run, queries } = gitHub({ nodes: [] }, watched);
    await refreshGitHub(run, NOW, 7, () => NOW, new Map(), [
      "example-org/web-app",
      "example-org/api",
    ]);
    // GitHub answers the narrower search with the remaining repository only.
    watched.nodes = repoIssues("example-org/web-app", 2);
    const result = await refreshGitHub(run, NOW, 7, () => NOW, new Map(), [
      "example-org/web-app",
    ]);
    if (!result.ok) throw new Error(result.detail);
    expect(
      result.items
        .filter((item) => item.kind === "issue")
        .map((item) => item.repo),
    ).toEqual(["example-org/web-app", "example-org/web-app"]);
    expect(
      queries.filter((query) => query.includes("watched: search")).at(-1),
    ).not.toContain("example-org/api");
  });

  test("an issue closed since the search is not to do", async () => {
    const { run } = gitHub({
      nodes: [{ ...issue("example-org/web-app", 1), state: "CLOSED" }],
    });
    const result = await refreshGitHub(run, NOW, 7, () => NOW);
    expect(result.ok && result.items).toEqual([]);
  });
});
