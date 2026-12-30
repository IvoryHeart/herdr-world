import { LinkClaims } from "./link-claims";
import { bindingPaneTerminals } from "../world/binding-pane-list";
import { isAbsolute } from "node:path";
import type { WorkItem, WorkLink } from "../../../shared/worldSources";
import { sshCommandArgv } from "../terminal/ssh-command";
import { agentCheckoutSessionFingerprint } from "../herdr/agent-checkout";
import {
  agentSessionOf,
  parseAgentCheckoutTokens,
} from "../agent/checkout-context";
import {
  reviewSource,
  REVIEW_TRACKING_FORMAT,
} from "../workspace/pull-request";
import { shQuote } from "../utils/process-utils";
import { record, type RunProcess } from "./github";

/**
 * Links work items to the agent panes working on them. An agent that reported
 * its pull request or GitHub issue (herdr-world agent-checkout --pr URL) is
 * linked to it directly. Otherwise World reads the branch and GitHub remotes
 * of the agent's checkout (its reported path, else its pane or workspace
 * directory) and links the pull request whose head is that branch, any ticket
 * whose key the branch names, and any listed GitHub issue whose number the
 * branch names in a repository that is one of the checkout's GitHub remotes
 * (`fix-123-thing` → #123); a bare number never links outside those remotes.
 * Lookups are bounded, cached and qualified by connection.
 */

export type TopologyConnection = {
  connection_id: string;
  generation: number;
  snapshot_generation?: number | null;
  stale: boolean;
  snapshot: {
    workspaces: Record<string, unknown>[];
    panes: Record<string, unknown>[];
    coverage?: { panes: number };
  } | null;
};

/** How to run git for a connection's checkouts; null when World cannot. */
export type CheckoutHost =
  { kind: "local" } | { kind: "ssh"; destination: string };

export type Checkout = {
  branch: string;
  repos: string[];
  source?: { repo: string; branch: string } | null;
};

const MAX_LOOKUPS = 32;
const CONCURRENCY = 4;
const LOOKUP_TIMEOUT_MS = 6_000;
const CHECKOUT_TTL_MS = 120_000;
const MAX_PATH = 1_024;
const TICKET_KEY = /\b([A-Z][A-Z0-9_]+-\d+)\b/gu;
/** A number standing alone in a branch name: `fix-123-thing`, `issue/45`. */
const ISSUE_NUMBER = /(?<![A-Za-z0-9])(\d{1,7})(?![A-Za-z0-9])/gu;

type Candidate = {
  connectionId: string;
  generation: number;
  paneId: string;
  sessionFingerprint: string | null;
  path: string | null;
  reportedPr: string | null;
  terminalId: string | null;
  sourceRevision?: string | number;
};

export class CheckoutResolver {
  #cache = new Map<string, { at: number; checkout: Checkout | null }>();

  constructor(
    private readonly run: RunProcess,
    private readonly hostOf: (connectionId: string) => CheckoutHost | null,
    private readonly now: () => number = Date.now,
  ) {}

  #key(
    connectionId: string,
    path: string,
    generation: number,
    host: CheckoutHost | null,
  ) {
    return JSON.stringify([connectionId, generation, host, path]);
  }
  #current(key: string) {
    const entry = this.#cache.get(key);
    return entry && this.now() - entry.at < CHECKOUT_TTL_MS ? entry : undefined;
  }
  observation(connectionId: string, path: string, generation = 0) {
    const entry = this.#current(
      this.#key(connectionId, path, generation, this.hostOf(connectionId)),
    );
    return entry ? structuredClone(entry) : undefined;
  }
  cached(
    connectionId: string,
    path: string,
    generation = 0,
  ): Checkout | null | undefined {
    return this.#current(
      this.#key(connectionId, path, generation, this.hostOf(connectionId)),
    )?.checkout;
  }
  async resolve(
    connectionId: string,
    path: string,
    generation = 0,
  ): Promise<Checkout | null> {
    const host = this.hostOf(connectionId);
    const key = this.#key(connectionId, path, generation, host);
    const known = this.#current(key);
    if (known) return known.checkout;
    const checkout = await this.#read(host, path).catch(() => null);
    this.#cache.set(key, { at: this.now(), checkout });
    if (this.#cache.size > MAX_LOOKUPS * 8) {
      const oldest = this.#cache.keys().next().value;
      if (oldest !== undefined) this.#cache.delete(oldest);
    }
    return checkout;
  }
  async #read(
    host: CheckoutHost | null,
    path: string,
  ): Promise<Checkout | null> {
    if (!host) return null;
    const quoted = shQuote(path);
    const git = `GIT_TERMINAL_PROMPT=0 git -C ${quoted}`;
    const command = `branch=$(${git} symbolic-ref --quiet --short HEAD) && printf '%s\\n' "$branch" && ${git} remote -v && ${git} for-each-ref ${shQuote(REVIEW_TRACKING_FORMAT)} "refs/heads/$branch" "refs/remotes/*/$branch"`;
    const argv =
      host.kind === "ssh"
        ? sshCommandArgv(host.destination, command)
        : ["sh", "-c", command];
    const result = await this.run(argv, LOOKUP_TIMEOUT_MS);
    if (result.code !== 0) return null;
    return parseCheckout(result.stdout);
  }
}

/** The branch on the first line, then `git remote -v`; GitHub remotes only. */
export function parseCheckout(output: string): Checkout | null {
  const [first, ...rest] = output.split(/\r?\n/u);
  const branch = first?.trim();
  if (!branch) return null;
  const tracking = rest.filter((line) => line.includes("\0")).join("\n");
  const info = reviewSource(rest.join("\n"), branch, tracking);
  const repos = new Set<string>();
  for (const remote of info.fetches.values())
    if (remote?.host === "github.com") repos.add(remote.repository);
  if (!tracking) return { branch, repos: [...repos] };
  const source =
    info.selected?.host === "github.com"
      ? { repo: info.selected.repository, branch: info.sourceBranch ?? branch }
      : null;
  return { branch, repos: [...repos], source };
}

/** Agent panes and where their checkout is, at most MAX_LOOKUPS distinct paths. */
export function linkCandidates(connections: TopologyConnection[]): Candidate[] {
  const candidates: Candidate[] = [];
  const paths = new Set<string>();
  for (const connection of connections) {
    if (connection.stale || !connection.snapshot) continue;
    const generation = connection.snapshot_generation ?? connection.generation;
    const checkouts = new Map<string, string>();
    for (const workspace of connection.snapshot.workspaces) {
      const id = workspace.workspace_id;
      const path = record(workspace.worktree).checkout_path;
      if (typeof id === "string" && usablePath(path)) checkouts.set(id, path);
    }
    for (const pane of connection.snapshot.panes) {
      const paneId = pane.pane_id;
      if (typeof paneId !== "string" || !paneId) continue;
      if (typeof pane.agent !== "string" || !pane.agent) continue;
      const activeSession = agentSessionOf(pane.agent_session);
      const report = activeSession
        ? parseAgentCheckoutTokens(pane.tokens, activeSession)
        : null;
      const workspacePath =
        typeof pane.workspace_id === "string"
          ? checkouts.get(pane.workspace_id)
          : undefined;
      let path =
        report?.path ??
        (usablePath(pane.cwd) ? pane.cwd : undefined) ??
        workspacePath ??
        null;
      const pathKey = path ? `${connection.connection_id}\0${path}` : null;
      if (pathKey && !paths.has(pathKey)) {
        if (paths.size >= MAX_LOOKUPS) path = null;
        else paths.add(pathKey);
      }
      candidates.push({
        connectionId: connection.connection_id,
        generation,
        paneId,
        sessionFingerprint: activeSession
          ? agentCheckoutSessionFingerprint(activeSession)
          : null,
        path,
        reportedPr: report?.reportedPr ?? null,
        terminalId:
          typeof pane.terminal_id === "string" ? pane.terminal_id : null,
        ...(typeof pane.state_change_seq === "number" ||
        typeof pane.state_change_seq === "string"
          ? { sourceRevision: pane.state_change_seq }
          : {}),
      });
    }
  }
  return candidates;
}

export async function linkWorkItems(
  connections: TopologyConnection[],
  items: readonly WorkItem[],
  resolver: CheckoutResolver,
  evidence?: {
    claims: LinkClaims;
    observedAt: number;
    completeItems: boolean;
    catalogueComplete?: boolean;
  },
): Promise<WorkLink[]> {
  if (evidence && evidence.catalogueComplete !== false)
    evidence.claims.reconcileRuntimes(connections);
  const candidates = linkCandidates(connections);
  const pending = [
    ...new Map(
      candidates
        .filter((candidate) => candidate.path && items.length > 0)
        .map((candidate) => [
          JSON.stringify([
            candidate.connectionId,
            candidate.generation,
            candidate.path,
          ]),
          candidate,
        ]),
    ).values(),
  ];
  // A few lookups at a time, so a slow host cannot hold every other.
  for (let index = 0; index < pending.length; index += CONCURRENCY)
    await Promise.all(
      pending
        .slice(index, index + CONCURRENCY)
        .map(({ connectionId, path, generation }) =>
          resolver.resolve(connectionId, path!, generation),
        ),
    );
  const pullRequests = items.filter((item) => item.kind === "pull_request");
  const issues = items.filter(
    (item) => item.kind === "issue" && item.source === "github",
  );
  const byUrl = new Map(
    [...pullRequests, ...issues].map((item) => [
      normalizedPrUrl(item.url),
      item,
    ]),
  );
  const tickets = new Map(
    items
      .filter((item) => item.kind === "ticket")
      .map((item) => [item.ref, item]),
  );
  const links: WorkLink[] = [];
  const seen = new Set<string>();
  const add = (candidate: Candidate, item: WorkItem, via: WorkLink["via"]) => {
    const key = `${candidate.connectionId}\0${candidate.paneId}\0${item.key}`;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({
      connectionId: candidate.connectionId,
      generation: candidate.generation,
      paneId: candidate.paneId,
      sessionFingerprint: candidate.sessionFingerprint,
      itemKey: item.key,
      via,
    });
  };
  const claimableConnections = new Set<string>();
  if (evidence)
    for (const connection of connections) {
      const snapshot = connection.snapshot;
      if (
        connection.stale ||
        !snapshot ||
        (connection.snapshot_generation ?? connection.generation) !==
          connection.generation ||
        !bindingPaneTerminals(snapshot.panes)
      )
        continue;
      claimableConnections.add(connection.connection_id);
      if (snapshot.coverage?.panes === snapshot.panes.length)
        evidence.claims.completePanes(
          connection.connection_id,
          connection.generation,
          new Set(
            candidates
              .filter(
                (candidate) =>
                  candidate.connectionId === connection.connection_id,
              )
              .map((candidate) => candidate.paneId),
          ),
        );
    }
  for (const candidate of candidates) {
    const claimable =
      evidence &&
      candidate.terminalId &&
      claimableConnections.has(candidate.connectionId);
    const reported = candidate.reportedPr
      ? byUrl.get(normalizedPrUrl(candidate.reportedPr))
      : undefined;
    if (reported) add(candidate, reported, "reported");
    const observation = candidate.path
      ? resolver.observation(
          candidate.connectionId,
          candidate.path,
          candidate.generation,
        )
      : undefined;
    const checkout = observation?.checkout;
    // The claim is about the agent's pull request; a reported issue is not one.
    const reportedClaim =
      candidate.reportedPr && reported?.kind !== "issue"
        ? {
            value: normalizedPrUrl(candidate.reportedPr),
            source: "herdr.metadata",
            ...(candidate.sessionFingerprint
              ? { author: candidate.sessionFingerprint }
              : {}),
            observed_at: evidence?.observedAt ?? 0,
            basis: "reported" as const,
            ...(candidate.sourceRevision !== undefined
              ? { source_revision: candidate.sourceRevision }
              : {}),
          }
        : null;
    const subject = {
      connectionId: candidate.connectionId,
      generation: candidate.generation,
      paneId: candidate.paneId,
      terminalId: candidate.terminalId,
      sessionFingerprint: candidate.sessionFingerprint,
    };
    if (!checkout) {
      if (claimable)
        evidence!.claims.observe(subject, reportedClaim, undefined);
      continue;
    }
    // The branch must live in one of the checkout's remotes: a fork's PR
    // shares its base repository with every upstream checkout, so a PR
    // without a known head repository links only when reported. Open pull
    // requests first, so a reused branch links its live one.
    const matches = pullRequests
      .filter(
        (item) =>
          item.headRepo !== undefined &&
          (checkout.source === undefined
            ? item.branch === checkout.branch &&
              checkout.repos.includes(item.headRepo)
            : item.branch === checkout.source?.branch &&
              item.headRepo === checkout.source?.repo),
      )
      .sort(
        (a, b) =>
          Number(a.lane === "merged") - Number(b.lane === "merged") ||
          b.updatedAt - a.updatedAt,
      );
    if (claimable)
      evidence!.claims.observe(
        subject,
        reportedClaim,
        matches[0]
          ? {
              value: matches[0].url,
              source: "world.checkout",
              observed_at: observation!.at,
              basis: "inferred",
            }
          : evidence!.completeItems
            ? null
            : undefined,
      );
    // A reported pull request replaces the branch's; a reported issue does not.
    if (matches[0] && reported?.kind !== "pull_request")
      add(candidate, matches[0], "branch");
    for (const [, key] of checkout.branch.toUpperCase().matchAll(TICKET_KEY)) {
      const ticket = tickets.get(key!);
      if (ticket) add(candidate, ticket, "branch");
    }
    for (const [, number] of checkout.branch.matchAll(ISSUE_NUMBER))
      for (const issue of issues)
        if (
          issue.number === Number(number) &&
          issue.repo !== undefined &&
          checkout.repos.includes(issue.repo)
        )
          add(candidate, issue, "branch");
  }
  return links;
}

function usablePath(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= MAX_PATH &&
    isAbsolute(value) &&
    !/[\0\r\n]/u.test(value)
  );
}

function normalizedPrUrl(value: string) {
  try {
    const url = new URL(value);
    url.hash = "";
    url.search = "";
    url.pathname = url.pathname.replace(/\/+$/u, "");
    return url.toString();
  } catch {
    return value;
  }
}
