import { forgeEnvironment, forgeGuard } from "./forge-environment";
import type {
  PullRequest,
  PullRequestStatus,
  ReviewProvider,
  ReviewRemote,
} from "../../../shared/pullRequest";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { sshCommandArgv } from "../terminal/ssh-command";
import { crewMark } from "../sources/github";
import type { GitActionContext } from "./git-actions";

// Remote URLs and CLI diagnostics can contain credentials. Only project identity
// and explicitly selected provider fields may cross the browser boundary.
export function parseReviewRemote(
  name: string,
  value: string,
): ReviewRemote | null {
  try {
    const scp = value.match(/^(?:[^/@:]+@)?([^/:]+):(.+)$/);
    const url = new URL(
      value.includes("://") ? value : scp ? `ssh://${scp[1]}/${scp[2]}` : "",
    );
    if (!["https:", "http:", "ssh:", "git:"].includes(url.protocol))
      return null;
    const host = url.protocol === "ssh:" ? url.hostname : url.host;
    const repository = url.pathname
      .replace(/^\/+|\/+$/g, "")
      .replace(/\.git$/, "");
    if (
      !/^[a-z0-9][a-z0-9.-]*(?::\d+)?$/i.test(host) ||
      !/^[\w.-]+(?:\/[\w.-]+)+$/.test(repository) ||
      repository.split("/").some((part) => part === "." || part === "..")
    )
      return null;
    return { name, host: host.toLowerCase(), repository };
  } catch {
    return null;
  }
}

export const REVIEW_TRACKING_FORMAT =
  "--format=%(refname)%00%(upstream:remotename)%00%(upstream:remoteref)%00%(push:remotename)%00%(push:remoteref)";
export function reviewSource(
  output: string,
  branch: string,
  tracking: string,
  override?: unknown,
) {
  const branchRef = `refs/heads/${branch}`;
  const remotes: ReviewRemote[] = [];
  const pushes = new Map<string, ReviewRemote | null>();
  const fetches = new Map<string, ReviewRemote | null>();
  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^(\S+)\s+(.+)\s+\((fetch|push)\)$/);
    if (!match) continue;
    const name = match[1]!;
    const entries = match[3] === "push" ? pushes : fetches;
    entries.set(
      name,
      entries.has(name) ? null : parseReviewRemote(name, match[2]!),
    );
  }
  for (const name of new Set([...fetches.keys(), ...pushes.keys()])) {
    const remote = pushes.has(name) ? pushes.get(name) : fetches.get(name);
    if (remote) remotes.push(remote);
  }
  const upstream = tracking
    .split(/\r?\n/)
    .map((line) => line.split("\0"))
    .find(([ref]) => ref === branchRef);
  // Git resolves branch.pushRemote and remote.pushDefault, including
  // triangular branches which track the parent but push to a fork.
  const named = (name: unknown) =>
    remotes.find((remote) => remote.name === name);
  const refs = new Set(
    tracking.split(/\r?\n/).map((line) => line.split("\0")[0]),
  );
  const published = remotes.filter((remote) =>
    refs.has(`refs/remotes/${remote.name}/${branch}`),
  );
  const pushed = named(upstream?.[3]);
  const tracked = named(upstream?.[1]);
  const selected =
    typeof override === "string"
      ? named(override)
      : upstream?.[3]
        ? pushed
        : published.length === 1
          ? published[0]
          : (tracked ??
            named("origin") ??
            (remotes.length === 1 ? remotes[0] : undefined));
  if (!selected) return { remotes, fetches, selected: null };

  const target = fetches.get(upstream?.[1] ?? "");
  const sameProject =
    target?.repository === selected.repository &&
    target?.host === selected.host;
  const ref =
    pushed === selected && upstream?.[4]
      ? upstream[4]
      : sameProject && tracked === selected && !published.includes(selected)
        ? upstream?.[2]
        : undefined;
  const sourceBranch = ref?.startsWith("refs/heads/")
    ? ref.slice("refs/heads/".length)
    : branch;
  return { remotes, fetches, selected, sourceBranch, sameProject, target };
}

function object(value: unknown): Record<string, any> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Invalid provider response");
  return value as Record<string, any>;
}
function text(value: unknown, fallback = "Unknown"): string {
  return typeof value === "string" && value ? value.slice(0, 2000) : fallback;
}
function number(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) <= 0)
    throw new Error("Invalid provider identifier");
  return value as number;
}
function list(value: unknown): any[] {
  if (!Array.isArray(value)) throw new Error("Invalid provider list");
  // Never silently choose from a truncated result set.
  if (value.length >= 100) throw new Error("Too many matches");
  return value;
}
function webUrl(host: string, value: unknown): string {
  const url = new URL(String(value));
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.host.toLowerCase() !== host ||
    url.username ||
    url.password
  )
    throw new Error("Invalid provider URL");
  return url.href;
}

export function githubChecks(value: unknown): string {
  if (!Array.isArray(value)) return "Unavailable";
  if (!value.length) return "No checks reported";
  const counts = new Map<string, number>();
  for (const item of value) {
    const check = object(item);
    // The crew watcher's marks report on the checks; they aren't one.
    if (crewMark(check)) continue;
    const state =
      check.__typename === "CheckRun"
        ? check.status === "COMPLETED"
          ? text(check.conclusion)
          : text(check.status)
        : check.__typename === "StatusContext"
          ? text(check.state)
          : "Unknown";
    counts.set(state, (counts.get(state) ?? 0) + 1);
  }
  if (!counts.size) return "No checks reported";
  return [...counts].map(([state, count]) => `${count} ${state}`).join(", ");
}

export function gitlabApprovals(value: unknown): string {
  const data = object(value);
  // approved_by alone does not establish that approval rules are satisfied.
  if (typeof data.approved !== "boolean") {
    return Number.isSafeInteger(data.approvals_left) && data.approvals_left >= 0
      ? `${data.approvals_left} approvals remaining (provider-reported)`
      : "Unavailable";
  }
  const count = Array.isArray(data.approved_by)
    ? data.approved_by.length
    : null;
  return `${data.approved ? "Approved" : "Not approved"} (provider-reported)${count === null ? "" : `; ${count} approver(s)`}`;
}

export async function readPullRequestStatus(
  context: GitActionContext,
  params: Record<string, unknown>,
): Promise<PullRequestStatus> {
  const result: PullRequestStatus = {
    state: "error",
    root: context.root,
    branch: "",
    remotes: [],
    refreshedAt: new Date().toISOString(),
  };
  const deadline = Date.now() + 55_000;
  async function run(argv: string[]) {
    const index = argv.indexOf("--hostname");
    const host = index < 0 ? undefined : argv[index + 1];
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("Request timed out");
    const timeout = Math.min(15_000, remaining);
    if (context.host) {
      const command = `${forgeGuard(host, context.shQuote)} cd ${context.shQuote(context.root)} && GH_PROMPT_DISABLED=1 GIT_TERMINAL_PROMPT=0 NO_COLOR=1 ${argv.map(context.shQuote).join(" ")}`;
      return context.runProcessWithCodeTimeout(
        sshCommandArgv(context.host, command),
        timeout,
      );
    }
    try {
      return await context.runProcessWithCodeTimeout(argv, timeout, {
        cwd: context.root,
        env: {
          ...forgeEnvironment(host),
          GH_PROMPT_DISABLED: "1",
          GIT_TERMINAL_PROMPT: "0",
          NO_COLOR: "1",
        },
      });
    } catch (error) {
      // Native spawning reports a missing executable by throwing, unlike SSH's shell.
      if ((error as NodeJS.ErrnoException).code === "ENOENT")
        return { code: 127, stdout: "", stderr: "" };
      throw error;
    }
  }
  async function json(argv: string[]) {
    const output = await run(argv);
    if (output.code !== 0) throw new Error("Provider request failed");
    return JSON.parse(output.stdout);
  }
  function finish(state: PullRequestStatus["state"], message?: string) {
    return { ...result, state, message, refreshedAt: new Date().toISOString() };
  }
  // Rebases stop on a detached HEAD, but Git records the branch being rebased.
  // That ref is trusted only while the rebase itself last moved HEAD; other
  // detached checkouts stay unresolved instead of guessing from commits.
  async function readBranch(): Promise<{
    name: string;
    rebasing: boolean;
  } | null> {
    const branch = await run([
      "git",
      "symbolic-ref",
      "--quiet",
      "--short",
      "HEAD",
    ]);
    if (branch.code === 0)
      return { name: branch.stdout.trim(), rebasing: false };
    if (branch.code !== 1) throw new Error("Cannot read branch");
    // --git-path resolves linked worktrees' private rebase state.
    const paths = await run([
      "git",
      "rev-parse",
      "--git-path",
      "rebase-merge/head-name",
      "--git-path",
      "rebase-apply/head-name",
    ]);
    if (paths.code !== 0) throw new Error("Cannot read rebase state");
    for (const path of paths.stdout.split(/\r?\n/).filter(Boolean)) {
      const ref = (await readGitFile(path))?.trim();
      if (!ref) continue;
      if (!ref.startsWith("refs/heads/") || ref === "refs/heads/") return null;
      const exists = await run([
        "git",
        "rev-parse",
        "--verify",
        "--quiet",
        ref,
      ]);
      if (exists.code !== 0) return null;
      // A manual checkout or reset mid-rebase (even to the rebase's own base)
      // must not inherit the rebased branch's request. Commits and amends
      // made at a rebase stop keep HEAD on the rebase.
      const reflog = await run([
        "git",
        "log",
        "--walk-reflogs",
        "--format=%gs",
        "-n",
        "50",
        "HEAD",
      ]);
      if (reflog.code !== 0) return null;
      const moved = reflog.stdout
        .split(/\r?\n/)
        .find((entry) => entry && !/^commit(?: \([a-z]+\))?: /.test(entry));
      // `pull --rebase` logs its whole command line before each step; a merge
      // pull logs no step and never leaves rebase metadata behind.
      if (
        !moved ||
        !/^(?:rebase(?: \([a-z-]+\))?|pull\b.* \([a-z-]+\)): /.test(moved)
      )
        return null;
      return { name: ref.slice("refs/heads/".length), rebasing: true };
    }
    return null;
  }
  async function readGitFile(path: string): Promise<string | null> {
    if (context.host) {
      const output = await run(["cat", "--", path]);
      return output.code === 0 ? output.stdout : null;
    }
    try {
      return await readFile(resolve(context.root, path), "utf8");
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR") return null;
      throw error;
    }
  }
  try {
    const branch = await readBranch();
    if (!branch)
      return finish("detached", "Detached HEAD has no branch to resolve.");
    result.branch = branch.name;
    if (branch.rebasing) result.rebasing = true;
    // Workspace status reports any detached HEAD as the "detached" sentinel.
    if (
      params.branch &&
      params.branch !== result.branch &&
      !(branch.rebasing && params.branch === "detached")
    )
      return finish(
        "error",
        "The branch changed. Refresh workspace status and try again.",
      );
    const remotes = await run(["git", "remote", "-v"]);
    if (remotes.code !== 0) throw new Error("Cannot read remotes");
    const branchRef = `refs/heads/${result.branch}`;
    const tracking = await run([
      "git",
      "for-each-ref",
      REVIEW_TRACKING_FORMAT,
      branchRef,
      `refs/remotes/*/${result.branch}`,
    ]);
    if (tracking.code !== 0) throw new Error("Cannot read upstream branch");
    const source = reviewSource(
      remotes.stdout,
      result.branch,
      tracking.stdout,
      params.remote,
    );
    result.remotes = source.remotes;
    if (!result.remotes.length)
      return finish("unsupported", "No supported network remote found.");
    const { selected, sourceBranch, target, sameProject } = source;
    if (!selected)
      return finish(
        "select_remote",
        "Select the source repository remote to resolve this branch.",
      );
    result.remote = selected.name;
    let provider: ReviewProvider | undefined =
      selected.host === "github.com"
        ? "github"
        : selected.host === "gitlab.com"
          ? "gitlab"
          : undefined;
    if (!provider) {
      // Ask CLIs only about their configured hosts; never probe an arbitrary
      // remote with a token intended for another host.
      const [gh, glab] = await Promise.allSettled([
        run([
          "gh",
          "auth",
          "status",
          "--json",
          "hosts",
          "--jq",
          ".hosts | keys[]",
        ]),
        run(["glab", "auth", "status", "--all"]),
      ]);
      const github =
        gh.status === "fulfilled" &&
        gh.value.stdout.split(/\r?\n/).includes(selected.host);
      const gitlab =
        glab.status === "fulfilled" &&
        `${glab.value.stdout}\n${glab.value.stderr}`
          .split(/\r?\n/)
          .some((line) => line.trim() === selected.host);
      if (github && gitlab)
        return finish(
          "unsupported",
          "This host is configured in both gh and glab; provider is ambiguous.",
        );
      provider = github ? "github" : gitlab ? "gitlab" : undefined;
      if (!provider && (gh.status === "rejected" || glab.status === "rejected"))
        throw new Error("Host discovery failed");
      if (!provider)
        return {
          ...finish(
            "unsupported",
            "Unsupported or unconfigured host. Configure this instance in gh or glab on the checkout host.",
          ),
          retryable: true,
        };
    }
    result.provider = provider;
    const cli = provider === "github" ? "gh" : "glab";
    const version = await run([cli, "--version"]);
    if (version.code === 127)
      return finish("missing_cli", `Install ${cli} on the checkout host.`);
    if (version.code !== 0) throw new Error("Cannot run CLI");
    let auth = await run([
      cli,
      "auth",
      "status",
      "--hostname",
      selected.host,
      ...(provider === "github" ? ["--active"] : []),
    ]);
    if (
      provider === "github" &&
      auth.code !== 0 &&
      /unknown flag: --active(?:\s|$)/.test(auth.stderr)
    ) {
      // Older gh can report an expired inactive account as an auth failure.
      // Check the credential selected for this host with an authenticated API.
      auth = await run([
        cli,
        "api",
        "--hostname",
        selected.host,
        "--method",
        "GET",
        "user",
      ]);
    }
    if (auth.code !== 0)
      return finish(
        "unauthenticated",
        `${cli} authentication is unavailable or could not be verified for ${selected.host}. Check it on the checkout host.`,
      );
    const api = (path: string) =>
      json([cli, "api", "--hostname", selected.host, "--method", "GET", path]);
    const matches: PullRequest[] = [];
    const createdAt = new Map<string, number>();
    if (provider === "github") {
      const repo = object(await api(`repos/${selected.repository}`));
      // GitHub redirects renamed/transferred repositories; compare canonical
      // identity rather than the old name still present in the Git remote.
      const sourceRepository = text(repo.full_name, selected.repository);
      const repositories = [sourceRepository];
      if (repo.fork && repo.parent?.full_name)
        repositories.push(text(repo.parent.full_name));
      if (target?.host === selected.host && !sameProject)
        repositories.push(target.repository);
      for (const repository of new Set(repositories)) {
        const query = new URLSearchParams({
          state: "all",
          head: `${sourceRepository.split("/")[0]}:${sourceBranch}`,
          per_page: "100",
        });
        const pulls = list(await api(`repos/${repository}/pulls?${query}`));
        for (const raw of pulls) {
          const pr = object(raw);
          if (
            pr.head?.ref !== sourceBranch ||
            pr.head?.repo?.full_name?.toLowerCase() !==
              sourceRepository.toLowerCase()
          )
            continue;
          const id = number(pr.number);
          createdAt.set(
            `${repository}#${id}`,
            Date.parse(text(pr.created_at, "")),
          );
          matches.push({
            id: `${repository}#${id}`,
            number: id,
            title: text(pr.title),
            author: text(pr.user?.login),
            source: text(pr.head?.label),
            target: text(pr.base?.label),
            state: pr.merged_at ? "merged" : text(pr.state),
            draft: pr.draft === true,
            url: webUrl(selected.host, pr.html_url),
          });
        }
      }
    } else {
      const repo = object(
        await api(`projects/${encodeURIComponent(selected.repository)}`),
      );
      const sourceId = number(repo.id);
      const projects: (string | number)[] = [sourceId];
      if (repo.forked_from_project?.id)
        projects.push(number(repo.forked_from_project.id));
      if (
        target?.host === selected.host &&
        !sameProject &&
        !repo.forked_from_project?.id
      )
        projects.push(encodeURIComponent(target.repository));
      for (const project of new Set(projects)) {
        const query = new URLSearchParams({
          scope: "all",
          state: "all",
          source_branch: sourceBranch,
          per_page: "100",
        });
        for (const raw of list(
          await api(`projects/${project}/merge_requests?${query}`),
        )) {
          const mr = object(raw);
          if (
            mr.source_project_id !== sourceId ||
            mr.source_branch !== sourceBranch
          )
            continue;
          const id = number(mr.iid);
          createdAt.set(
            `${number(mr.target_project_id)}#${id}`,
            Date.parse(text(mr.created_at, "")),
          );
          matches.push({
            id: `${number(mr.target_project_id)}#${id}`,
            number: id,
            title: text(mr.title),
            author: text(mr.author?.username),
            source: text(mr.source_branch),
            target: text(mr.target_branch),
            state: text(mr.state),
            draft: mr.draft === true || mr.work_in_progress === true,
            url: webUrl(selected.host, mr.web_url),
          });
        }
      }
    }
    const uniqueMatches = [
      ...new Map(matches.map((match) => [match.id, match])).values(),
    ];
    result.matches = uniqueMatches;
    if (!uniqueMatches.length)
      return finish(
        "no_match",
        "No pull or merge request found for this source repository and branch.",
      );
    const latest = params.summary === true && params.latest === true;
    if (latest && uniqueMatches.length > 1) {
      if (
        uniqueMatches.some((match) => !Number.isFinite(createdAt.get(match.id)))
      )
        throw new Error("Invalid provider creation time");
      uniqueMatches.sort(
        (a, b) =>
          createdAt.get(b.id)! - createdAt.get(a.id)! ||
          b.number - a.number ||
          a.id.localeCompare(b.id),
      );
    }
    const request =
      typeof params.match === "string"
        ? uniqueMatches.find((m) => m.id === params.match)
        : uniqueMatches.length === 1 || latest
          ? uniqueMatches[0]
          : undefined;
    if (!request)
      return finish(
        "select_match",
        "Multiple requests match this branch. Select one explicitly.",
      );
    result.request = request;
    const [repository, id] = request.id.split("#");
    if (params.summary !== true && provider === "github") {
      const readField = (field: string) =>
        json([
          "gh",
          "pr",
          "view",
          id,
          "--repo",
          `${selected.host}/${repository}`,
          "--json",
          field,
        ]);
      const [ci, review] = await Promise.allSettled([
        readField("statusCheckRollup").then((data) =>
          githubChecks(object(data).statusCheckRollup),
        ),
        readField("reviewDecision").then((data) =>
          text(object(data).reviewDecision, "No review decision reported"),
        ),
      ]);
      result.ci =
        ci.status === "fulfilled"
          ? ci.value
          : "Unavailable (checks request failed)";
      result.review =
        review.status === "fulfilled"
          ? review.value
          : "Unavailable (review request failed)";
    } else if (params.summary !== true) {
      const path = `projects/${repository}/merge_requests/${id}`;
      const [ci, review] = await Promise.allSettled([
        api(path).then((data) => {
          const pipeline = object(data).head_pipeline;
          return pipeline === null
            ? "No pipeline reported"
            : text(pipeline?.status, "Unavailable");
        }),
        api(`${path}/approvals`).then(gitlabApprovals),
      ]);
      result.ci =
        ci.status === "fulfilled"
          ? ci.value
          : "Unavailable (pipeline request failed)";
      result.review =
        review.status === "fulfilled"
          ? review.value
          : "Unavailable (approvals request failed)";
    }
    const currentBranch = await readBranch();
    if (currentBranch?.name !== result.branch) {
      delete result.request;
      delete result.matches;
      return finish(
        "error",
        "The branch changed during refresh. Refresh again.",
      );
    }
    return finish("ready");
  } catch {
    delete result.request;
    // Branch-change guards above are authoritative; only this catch-all
    // failure may be retried while the browser keeps its last-known status.
    return {
      ...finish(
        "error",
        "Could not read PR/MR status. Check repository access, CLI version and network connectivity on the checkout host, then refresh.",
      ),
      retryable: true,
    };
  }
}
