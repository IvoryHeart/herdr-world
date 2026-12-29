import type {
  ShipyardCatalog,
  ShipyardProblem,
  ShipyardInstance,
  ShipyardPipeline,
  ShipyardPullRequest,
  ShipyardRelease,
  ShipyardWorkflow,
} from "../../../../shared/shipyard";
import type { ShipyardState } from "./shipyardStore";

/**
 * What Town's harbour and the Work lens's Releases tab show (#1028): one
 * read model of the Shipyard API's snapshot (docs/shipyard-api.md), so both
 * views say the same thing. It keeps the API's honesty rules:
 *
 * - Stale data is labelled old, and old health is never "passing".
 * - A waiting list that is shortened, diverged or unprovable never reads as
 *   "nothing waiting"; its count says so ("200+", "unknown").
 * - Running Worlds show whatever GitHub's state; only fresh ones open. A
 *   report past its lease, or any report kept from before a failed read,
 *   is not fresh: it shows as stopped reporting and loses its Open link.
 * - A failed read of World's own service makes everything shown old, even
 *   when the last snapshot said it was fresh.
 * - Waiting changes are the pull requests the commit graph proves; the API
 *   does not prove how other commits reached main, so none are called
 *   "direct".
 *
 * Pure: the views, the harbour art and the tests read it.
 */

/** Main's beacon: the latest checks on its head, or unknown when old. */
export type ShipyardBeacon = "pass" | "fail" | "pending" | "unknown";

export type ShipyardShip = {
  release: ShipyardRelease;
  /** The baseline: the release waiting changes are counted from. */
  baseline: boolean;
  /** Running Worlds whose version matches this release exactly. */
  running: ShipyardInstance[];
};

export type ShipyardCargo = {
  /** The changes in words: "4 waiting", "200+ waiting", "unknown". */
  count: string;
  /** Proven waiting pull requests, newest merge first. */
  pullRequests: ShipyardPullRequest[];
  /** Commits on main since the baseline, when the comparison is complete. */
  commits: number | null;
  /** What limits the list, in words; null when complete. */
  note: string | null;
  /** "since v1.4.0", or null without a baseline. */
  since: string | null;
  pullRequestsUrl: string;
  compareUrl: string | null;
};

export type ShipyardView =
  /** The service has not answered yet. */
  | { status: "loading" }
  /** The service could not be reached; running Worlds unknown too. */
  | { status: "unreachable"; detail: string }
  | {
      /** No repository chosen or suggested. */
      status: "no_repo";
      running: ShipyardInstance[];
      runningNote: string | null;
    }
  | {
      /** GitHub off, signed out or never read: how to connect. */
      status: "off" | "closed" | "reading";
      repo: string;
      detail: string;
      running: ShipyardInstance[];
      runningNote: string | null;
    }
  | {
      status: "open";
      repo: string;
      /** The last refresh failed: everything GitHub said is old. */
      stale: boolean;
      /** The read's age in words, from its last success. */
      detail: string;
      lastSuccessAt: number | null;
      refreshing: boolean;
      main: {
        beacon: ShipyardBeacon;
        words: string;
        sha: string;
        url: string;
        workflows: ShipyardWorkflow[];
        note: string | null;
      };
      cargo: ShipyardCargo;
      /** Releases, newest first. */
      ships: ShipyardShip[];
      shipsNote: string | null;
      running: ShipyardInstance[];
      runningNote: string | null;
    };

const BEACON_WORDS: Record<ShipyardBeacon, string> = {
  pass: "main passing",
  fail: "main failing",
  pending: "main checks running",
  unknown: "main checks unknown",
};

export const shipyardBeaconWords = (beacon: ShipyardBeacon) =>
  BEACON_WORDS[beacon];

/**
 * The Shipyard as the store last read it, at `now`. A store error means the
 * last read failed: whatever an earlier read said is kept but shown old.
 */
export function shipyardView(
  state: ShipyardState,
  now: number = Date.now(),
): ShipyardView {
  const { catalog, snapshot } = state;
  if (!catalog && !snapshot)
    return state.error
      ? { status: "unreachable", detail: state.error }
      : { status: "loading" };
  const failed = state.error !== null;
  const window = snapshot?.instances ?? catalog!.instances;
  const running = window.items.map((instance) =>
    instanceAt(instance, now, failed),
  );
  running.sort(
    (a, b) =>
      Number(b.state === "fresh") - Number(a.state === "fresh") ||
      b.reportedAt - a.reportedAt ||
      a.port - b.port,
  );
  const runningNote = failed
    ? "World did not answer; running Worlds are as last seen."
    : window.complete
      ? null
      : (window.detail ?? "Some running Worlds could not be read.");
  if (!state.repo) return { status: "no_repo", running, runningNote };
  if (!snapshot || snapshot.repo !== state.repo)
    return {
      status: "reading",
      repo: state.repo,
      detail: "Reading GitHub…",
      running,
      runningNote,
    };
  if (!snapshot.data)
    return {
      status: snapshot.state === "disabled" ? "off" : "closed",
      repo: snapshot.repo,
      detail: snapshot.refreshing ? "Reading GitHub…" : snapshot.detail,
      running,
      runningNote,
    };
  const stale = failed || snapshot.state === "stale";
  const data = snapshot.data;
  return {
    status: "open",
    repo: snapshot.repo,
    stale,
    detail: failed
      ? `World did not answer (${state.error}); showing the last read.`
      : snapshot.detail,
    lastSuccessAt: snapshot.lastSuccessAt,
    refreshing: !failed && snapshot.refreshing,
    main: mainOf(data, stale),
    cargo: cargoOf(data),
    ships: shipsOf(data, running),
    shipsNote: data.releases.complete
      ? null
      : (data.releases.detail ?? "Older releases are not shown."),
    running,
    runningNote,
  };
}

/**
 * A running World as it stands at `now`: past its lease, or kept from before
 * a failed read, it is no longer known to run, so it cannot be opened.
 */
function instanceAt(
  instance: ShipyardInstance,
  now: number,
  failed: boolean,
): ShipyardInstance {
  if (instance.state === "fresh" && !failed && instance.expiresAt > now)
    return instance;
  if (instance.state === "stale" && instance.openUrl === null) return instance;
  return { ...instance, state: "stale", openUrl: null };
}

function mainOf(data: ShipyardPipeline, stale: boolean) {
  const beacon: ShipyardBeacon = stale ? "unknown" : data.main.health;
  return {
    beacon,
    words: stale ? "main: last seen checks are old" : BEACON_WORDS[beacon],
    sha: data.main.sha,
    url: data.main.url,
    workflows: data.main.workflows.items,
    note: data.main.workflows.complete
      ? null
      : (data.main.workflows.detail ?? "Not every workflow was read."),
  };
}

function cargoOf(data: ShipyardPipeline): ShipyardCargo {
  const waiting = data.waiting;
  const prs = [...waiting.pullRequests].sort((a, b) => b.mergedAt - a.mergedAt);
  const since = waiting.baseline ? `since ${waiting.baseline.tag}` : null;
  const base = {
    pullRequests: prs,
    since,
    pullRequestsUrl: waiting.pullRequestsUrl,
    compareUrl: waiting.compareUrl,
  };
  switch (waiting.state) {
    case "ready": {
      const complete = waiting.complete;
      return {
        ...base,
        count: `${prs.length}${complete ? "" : "+"} waiting`,
        commits: complete ? waiting.commits.length : null,
        note: complete
          ? null
          : (waiting.detail ?? "The list may be missing some changes."),
      };
    }
    case "limited":
      return {
        ...base,
        count: `${prs.length}+ waiting`,
        commits: null,
        note:
          waiting.detail ??
          `Main is ${waiting.aheadBy ?? "many"} commits ahead; only part was read.`,
      };
    case "no_baseline":
      return {
        ...base,
        count: "no release yet",
        commits: null,
        note:
          waiting.detail ??
          "No published release to count from, so nothing is counted as waiting.",
      };
    case "diverged":
      return {
        ...base,
        count: "unknown",
        commits: null,
        note:
          waiting.detail ??
          "Main and the last release have diverged; waiting changes are unknown.",
      };
    case "unavailable":
      return {
        ...base,
        count: "unknown",
        commits: null,
        note:
          waiting.detail ?? "GitHub could not compare main with the release.",
      };
  }
}

function shipsOf(
  data: ShipyardPipeline,
  running: ShipyardInstance[],
): ShipyardShip[] {
  const baseline = data.waiting.baseline?.releaseId ?? null;
  return [...data.releases.items]
    .sort((a, b) => b.publishedAt - a.publishedAt || b.id - a.id)
    .map((release) => ({
      release,
      baseline: release.id === baseline,
      running: running.filter(
        (instance) =>
          instance.releaseId === release.id && instance.repo === data.repo,
      ),
    }));
}

/** "v1.4.0 · 4 waiting · main passing": the harbour sign, in one line. */
export function shipyardSignText(view: ShipyardView): string {
  switch (view.status) {
    case "loading":
      return "Opening…";
    case "unreachable":
      return "Closed · World did not answer";
    case "no_repo":
      return view.running.length
        ? `${runningCount(view.running)} · no open project on GitHub`
        : "No open project on GitHub";
    case "reading":
      return "Reading GitHub…";
    case "off":
      return "Closed · GitHub source is off";
    case "closed":
      return "Closed · connect GitHub in Integrations";
    case "open": {
      const latest = view.ships[0]?.release;
      const parts = [
        latest ? latest.tag : "no releases",
        view.cargo.count,
        view.main.words,
      ];
      return view.stale
        ? `Out of date · ${parts.join(" · ")}`
        : parts.join(" · ");
    }
  }
}

/** "2 running", "1 running, 1 stopped reporting". */
export function runningCount(running: readonly ShipyardInstance[]) {
  const fresh = running.filter((entry) => entry.state === "fresh").length;
  const stale = running.length - fresh;
  return stale
    ? `${fresh} running, ${stale} stopped reporting`
    : `${fresh} running`;
}

/** "Checks passed" etc., for one workflow run. */
export function workflowWords(run: ShipyardWorkflow): {
  tone: ShipyardBeacon;
  words: string;
} {
  if (run.status !== "completed") return { tone: "pending", words: "running" };
  switch (run.conclusion) {
    case "success":
      return { tone: "pass", words: "passed" };
    case "failure":
    case "timed_out":
    case "startup_failure":
      return { tone: "fail", words: "failed" };
    case "cancelled":
      return { tone: "unknown", words: "cancelled" };
    case "skipped":
    case "neutral":
      return { tone: "unknown", words: run.conclusion };
    default:
      return { tone: "unknown", words: run.conclusion ?? "unknown" };
  }
}

/** A running World in words: where it runs and what it is. */
export function instanceWords(instance: ShipyardInstance) {
  const what =
    instance.kind === "installed"
      ? "installed"
      : instance.branch
        ? `branch ${instance.branch}`
        : "source checkout";
  return {
    name: `v${instance.version.replace(/^v/u, "")} on port ${instance.port}`,
    what,
    state: instance.state === "fresh" ? "running" : "stopped reporting",
  };
}

const SHORT = 7;
export const shortSha = (sha: string) => sha.slice(0, SHORT);

/** "today", "yesterday", "6 days ago", "3 Jan": a release's date. */
export function shipyardDate(at: number, now: number) {
  const day = 86_400_000;
  const days = Math.floor((now - at) / day);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  return new Date(at).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year:
      new Date(at).getFullYear() === new Date(now).getFullYear()
        ? undefined
        : "numeric",
  });
}

/** "just now", "4 min ago", "2 h ago": how old a read is. @internal */
export function shipyardAge(at: number | null, now: number) {
  if (at === null) return "never";
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

/**
 * Fixed words both views show (#1594): the Releases tab and Town's pier say
 * them the same way, so they come from here and are never retyped.
 */
export const SHIPYARD_WORDS = {
  noRuns: "No workflow runs on this commit.",
  workflowRuns: "Workflow runs",
  mergedPullRequests: "Merged pull requests",
  compare: "Compare",
  releaseNotes: "Release notes",
  readAgain: "Read GitHub again",
  reading: "Reading GitHub…",
  anotherRepository: "Another repository…",
  repositoryField: "GitHub repository",
  repositoryHint: "owner/repository",
  repositoryInvalid: "Use owner/repository, as on github.com.",
  show: "Show",
  noReleases: "No published releases yet.",
  noWorlds: "Worlds on this computer show here while they run.",
  openWorks: "Open works on the computer running World.",
  unresolved: "Projects without a GitHub repository",
  retry: "Retry",
  openRoom: "Open room",
  walkThePier: "Walk the pier",
  harbourMaster: "Harbour master",
  inTheWarehouse: "in the Warehouse",
  openWarehouse: "Open the Warehouse",
  mainChecks: "Main's checks",
  lighthouse: "Lighthouse",
  signalMast: "Signal mast",
  waitingToShip: "Waiting to ship",
  release: "Release",
  runningWorlds: "Running Worlds",
  harbourIntro:
    "Each pier shows its releases, what waits since the last release, main's checks and running Worlds.",
} as const;

/** What the user can do here about an unresolved project, if anything. */
export function shipyardProblemAction({
  kind,
  room,
}: ShipyardProblem): "retry" | "room" | null {
  if (kind === "unreadable" || kind === "git_missing") return "retry";
  return room ? "room" : null;
}

/** "3 projects without a GitHub repository"; null when every one has one. */
export function shipyardUnresolvedWords(
  catalog: Pick<ShipyardCatalog, "projects"> | null,
) {
  const count =
    catalog?.projects.filter((project) => project.problem).length ?? 0;
  return count
    ? `${count} project${count === 1 ? "" : "s"} without a GitHub repository`
    : null;
}

/** "Read 4 min ago", "Out of date · last read 2 h ago", "Reading GitHub…". */
export function shipyardReadWords(view: ShipyardView, now: number) {
  if (view.status === "loading") return "Opening…";
  if (view.status !== "open") return "";
  if (view.refreshing) return SHIPYARD_WORDS.reading;
  return view.stale
    ? `Out of date · last read ${shipyardAge(view.lastSuccessAt, now)}`
    : `Read ${shipyardAge(view.lastSuccessAt, now)}`;
}

/** "23 commits on main": the comparison's commit count. */
export const shipyardCommitsWords = (commits: number) =>
  `${commits} commit${commits === 1 ? "" : "s"} on main`;

type ShipyardOpen = Extract<ShipyardView, { status: "open" }>;

/**
 * The lighthouse's label: `main passing · head 3f9c2ab · 3 workflow runs`;
 * old checks say so first.
 */
export function shipyardMainLabel(view: ShipyardOpen) {
  const { main } = view;
  const runs = main.workflows.length;
  return [
    main.words,
    `head ${shortSha(main.sha)}`,
    runs ? `${runs} workflow run${runs === 1 ? "" : "s"}` : "no workflow runs",
  ].join(" · ");
}

/** The signal mast in words: each run on main's head and its state. */
export function shipyardMastWords(view: ShipyardOpen) {
  const runs = view.main.workflows;
  if (!runs.length) return SHIPYARD_WORDS.noRuns;
  const words = runs
    .map((run) => `${run.name} ${workflowWords(run).words}`)
    .join(", ");
  return view.stale ? `last seen: ${words}` : words;
}

const CHECK_ORDER: Record<ShipyardBeacon, number> = {
  fail: 0,
  pending: 1,
  unknown: 2,
  pass: 3,
};

/**
 * Main's runs as a checks board shows them: failing first, then running,
 * then the rest, each with its state in words (`failed`, `running`,
 * `passed`); old checks keep that order, all `unknown` in tone.
 */
export function shipyardChecks(view: ShipyardOpen) {
  return view.main.workflows
    .map((run) => ({ run, ...workflowWords(run) }))
    .sort((a, b) => CHECK_ORDER[a.tone] - CHECK_ORDER[b.tone])
    .map(({ run, tone, words }) => ({
      run,
      tone: view.stale ? ("unknown" as const) : tone,
      words,
    }));
}

/**
 * The slipway's label: `4 waiting since v0.3.7 · 23 commits on main` when
 * the evidence is complete; otherwise the model's count (`200+ waiting`,
 * `no release yet`, `unknown`) and, as `note`, why it is not complete.
 */
export function shipyardWaitingLabel(view: ShipyardOpen) {
  const { cargo } = view;
  const waiting = /waiting$/u.test(cargo.count);
  const line = [
    waiting && cargo.since ? `${cargo.count} ${cargo.since}` : cargo.count,
    ...(cargo.commits ? [shipyardCommitsWords(cargo.commits)] : []),
  ].join(" · ");
  return { line, note: cargo.note };
}

/** "v0.3.7 · latest", "v0.3.6-rc.1 · pre": a ship's tag on the pier. */
export function shipyardShipTag(ship: ShipyardShip) {
  const parts: string[] = [ship.release.tag];
  if (ship.baseline) parts.push("latest");
  if (ship.release.channel !== "stable") parts.push("pre");
  return parts.join(" · ");
}

/** A ship in words, for its button: tag, channel, date, latest, ports. */
export function shipyardShipWords(ship: ShipyardShip, now: number) {
  const { release } = ship;
  const parts = [
    release.tag,
    release.channel === "stable" ? "stable" : "prerelease",
    shipyardDate(release.publishedAt, now),
  ];
  if (ship.baseline) parts.push("latest");
  if (ship.running.length)
    parts.push(
      `running on port${ship.running.length === 1 ? "" : "s"} ${ship.running
        .map((instance) => instance.port)
        .join(", ")}`,
    );
  return parts.join(", ");
}

/**
 * The Worlds board: the count (`2 running`, `none reported`) and each
 * World's port.
 */
export function shipyardWorldsLabel(running: readonly ShipyardInstance[]) {
  return {
    line: running.length ? runningCount(running) : "none reported",
    ports: running.map((instance) => `port ${instance.port}`).join(" · "),
  };
}

/** "3 open pull requests": the Warehouse's parcels for one repository. */
export const shipyardCratesWords = (count: number) =>
  `${count || "no"} open pull request${count === 1 ? "" : "s"}`;

/**
 * The signal mast's label: its runs by state (`2 failed · 1 passed`), and
 * `+N` for runs past the `lamps` it holds; old checks say so first.
 */
function shipyardMastLabel(view: ShipyardOpen, lamps: number) {
  const runs = view.main.workflows;
  if (!runs.length) return "no workflow runs";
  const counts = new Map<string, number>();
  for (const run of runs) {
    const { words } = workflowWords(run);
    counts.set(words, (counts.get(words) ?? 0) + 1);
  }
  const parts = [...counts].map(([words, n]) => `${n} ${words}`);
  if (runs.length > lamps) parts.push(`+${runs.length - lamps}`);
  return (view.stale ? ["last seen", ...parts] : parts).join(" · ");
}

/** "+3 more": what a list on the pier leaves to its card. */
export const shipyardMoreWords = (count: number) => `+${count} more`;

/**
 * Main's checks board's line under its heading: the head and its runs by
 * state, `head 3f9c2ab · 1 failed · 2 passed`; old checks say so first.
 */
export function shipyardChecksLine(view: ShipyardOpen) {
  const runs = view.main.workflows.length;
  const counts = shipyardMastLabel({ ...view, stale: false }, runs);
  const line = `head ${shortSha(view.main.sha)} · ${counts}`;
  return view.stale ? `last seen · ${line}` : line;
}
