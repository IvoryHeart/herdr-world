import {
  normalizeWeatherSettings,
  type WeatherSettings,
} from "../../../shared/weather";
import { WeatherService } from "../weather/service";
import { openMeteoProvider } from "../weather/provider";
import { LinkClaims } from "./link-claims";
import type { PullRequestAction } from "../../../shared/pullRequests";
import {
  freshPullRequestDetail,
  PR_DETAILS_UNAVAILABLE,
  qualifyPullRequestDetail,
} from "../../../shared/pullRequestFreshness";
import {
  issueCoverageDetail,
  openPullRequestsByRepo,
  pullRequestBaysChangeAt,
  withPullRequestBays,
  type IssueCoverage,
  type WorkItem,
  type WorkLink,
  type WorldSourceId,
  type WorldSourceState,
  type WorldSourceStatus,
  type WorldSourcesSnapshot,
} from "../../../shared/worldSources";
import {
  DEFAULT_MERGED_DAYS,
  normalizeMergedDays,
  normalizeWatchedRepos,
  refreshGitHub,
  type RunProcess,
  type SourceRefresh,
} from "./github";
import {
  DEFAULT_JIRA_JQL,
  normalizeJiraEmail,
  normalizeJiraJql,
  normalizeJiraSite,
  normalizeJiraToken,
  refreshJira,
  type JiraConfig,
} from "./jira";
import {
  CheckoutResolver,
  linkWorkItems,
  type TopologyConnection,
} from "./links";
import type { SourceSecrets } from "./secrets";
import { runPullRequestVerb, type PullRequestVerbRequest } from "./actions";
import type { CachedDetail } from "./pullRequestDetail";
import type { Scheduler } from "../service/ports";
import { authenticationRetryDelay } from "../utils/auth-retry";

/**
 * World's work sources. GitHub/Jira are on by default and can be switched off;
 * one without its prerequisites reports `not_connected` with what to do.
 * Refreshes run only while a browser asks, at most once per interval, one at
 * a time per source; a failed refresh keeps the last items. A request waits
 * briefly for a refresh, then answers with what World has and `refreshing`,
 * so a slow `gh`, Jira or SSH host never holds a request open.
 */

/** Saved values were validated on the way in; drop any that no longer are. */
function safe<T>(read: () => T, fallback: T) {
  try {
    return read();
  } catch {
    return fallback;
  }
}

type WorkSourceId = Exclude<WorldSourceId, "weather">;

export type StoredSourceSettings = {
  weather?: WeatherSettings;
  github?: { enabled?: boolean; mergedDays?: number; repos?: string[] };
  jira?: {
    enabled?: boolean;
    site?: string | null;
    email?: string | null;
    jql?: string | null;
  };
};

type SourceRuntime = {
  id: WorldSourceId;
  label: string;
  items: WorkItem[];
  pullRequestsComplete: boolean;
  /** The last successful read's issues fell short of what GitHub matched. */
  issueCoverage: IssueCoverage | null;
  state: WorldSourceState;
  detail: string;
  checkedAt: number;
  lastSuccessAt: number | null;
  generation: number;
  refreshing: Promise<void> | null;
};

type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export type SourcesServiceOptions = {
  settings: StoredSourceSettings;
  persistSettings(settings: StoredSourceSettings): Promise<void>;
  secrets: { read(): SourceSecrets; write(secrets: SourceSecrets): void };
  run: RunProcess;
  fetchImpl?: FetchLike;
  topology(): Promise<TopologyConnection[]>;
  /** Current managed runtime owners, independent of topology/lookup health. */
  runtimeOwners?(): Pick<TopologyConnection, "connection_id" | "generation">[];
  resolver: CheckoutResolver;
  now?: () => number;
  random?: () => number;
  refreshMs?: number;
  linkMs?: number;
  /** How long a request waits for a refresh before answering. */
  waitMs?: number;
  /**
   * The service's scheduler and its notice that a published fact changed by
   * time alone: when a fresh detail read expires, World recomputes its bay
   * and says so, so no view keeps it in Ready.
   */
  scheduler?: Scheduler;
  changed?(): void;
};

/** Settings the user can correct; the message names the field. */
export class SourceSettingsError extends Error {}

/** A pull request verb World won't start; the message says why. */
export class PullRequestVerbError extends Error {
  constructor(
    message: string,
    readonly status: 404 | 409,
  ) {
    super(message);
  }
}

/** Verbs kept for "since you were away"; the oldest go first. */
const MAX_ACTIONS = 50;

const DEFAULT_REFRESH_MS = 60_000;
const DEFAULT_LINK_MS = 15_000;
/** Even a forced refresh waits this long after the last one. */
const MIN_FORCED_MS = 5_000;
const DEFAULT_WAIT_MS = 2_000;

export type JiraSettingsPatch = {
  enabled?: boolean;
  site?: string | null;
  email?: string | null;
  jql?: string | null;
  /** A new token; null removes it; absent keeps the saved one. */
  token?: string | null;
};

export class SourcesService {
  #settings: StoredSourceSettings;
  #options: SourcesServiceOptions;
  #now: () => number;
  #refreshMs: number;
  #linkMs: number;
  #waitMs: number;
  #sources: Record<WorkSourceId, SourceRuntime>;
  readonly weather: WeatherService;
  #saving: Promise<void> = Promise.resolve();
  #links: WorkLink[] = [];
  #linkClaims = new LinkClaims();
  #linkedAt = 0;
  /** Bumped by a settings change; older refresh cycles then write nothing. */
  #epoch = 0;
  #cycling: Promise<void> | null = null;
  #details = new Map<string, CachedDetail>();
  #actions: PullRequestAction[] = [];
  /** Pull requests with a verb running. */
  #acting = new Set<string>();
  /** The next bay change by time alone, armed on the service scheduler. */
  #expiry: { at: number; cancel(): void } | null = null;
  #closed = false;
  #githubAuthAttempts = 0;
  #githubRetryAt = 0;

  constructor(options: SourcesServiceOptions) {
    this.#options = options;
    this.#settings = options.settings;
    this.weather = new WeatherService({
      settings: options.settings.weather,
      now: options.now,
      provider: openMeteoProvider(options.fetchImpl),
    });
    this.#now = options.now ?? Date.now;
    this.#refreshMs = options.refreshMs ?? DEFAULT_REFRESH_MS;
    this.#linkMs = options.linkMs ?? DEFAULT_LINK_MS;
    this.#waitMs = options.waitMs ?? DEFAULT_WAIT_MS;
    const runtime = (id: WorldSourceId, label: string): SourceRuntime => ({
      id,
      label,
      items: [],
      pullRequestsComplete: false,
      issueCoverage: null,
      state: "not_connected",
      detail: "Checking…",
      checkedAt: 0,
      lastSuccessAt: null,
      generation: 0,
      refreshing: null,
    });
    this.#sources = {
      github: runtime("github", "GitHub"),
      jira: runtime("jira", "Jira"),
    };
  }

  enabled(id: WorldSourceId) {
    return id === "weather"
      ? this.weather.settings().enabled
      : this.#settings[id]?.enabled !== false;
  }

  /** Shipyard shares the same GitHub switch and settings-generation fence. */
  shipyardSource() {
    return {
      enabled: this.enabled("github"),
      generation: this.#sources.github.generation,
    };
  }

  /** Days of merged pull requests to show. */
  mergedDays() {
    return safe(
      () => normalizeMergedDays(this.#settings.github?.mergedDays),
      DEFAULT_MERGED_DAYS,
    );
  }

  /** Repositories whose open issues are listed, in the order given. */
  watchedRepos() {
    return safe(
      () => normalizeWatchedRepos(this.#settings.github?.repos ?? []),
      [],
    );
  }

  jiraConfig(): JiraConfig {
    const jira = this.#settings.jira ?? {};
    return {
      site: safe(() => normalizeJiraSite(jira.site), null),
      email: safe(() => normalizeJiraEmail(jira.email), null),
      jql: safe(() => normalizeJiraJql(jira.jql), DEFAULT_JIRA_JQL),
    };
  }

  statuses(): WorldSourceStatus[] {
    return (["github", "jira"] as const)
      .map((id): WorldSourceStatus => {
        const source = this.#sources[id];
        const enabled = this.enabled(id);
        const jira = this.jiraConfig();
        return {
          id,
          label: source.label,
          enabled,
          state: enabled ? source.state : "disabled",
          detail: enabled ? source.detail : `${source.label} is switched off.`,
          checkedAt: source.checkedAt,
          lastSuccessAt: source.lastSuccessAt,
          itemCount: enabled ? source.items.length : 0,
          ...(enabled && source.issueCoverage
            ? { issueCoverage: { ...source.issueCoverage } }
            : {}),
          config:
            id === "github"
              ? {
                  kind: "github",
                  mergedDays: this.mergedDays(),
                  repos: this.watchedRepos(),
                }
              : {
                  kind: "jira",
                  site: jira.site,
                  email: jira.email,
                  jql: jira.jql,
                  tokenSet: Boolean(this.#jiraToken()),
                },
        };
      })
      .concat(this.weather.status());
  }

  async snapshot(force = false): Promise<WorldSourcesSnapshot> {
    this.weather.refresh();
    const cycle = this.#cycle(force);
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      cycle,
      new Promise((resolve) => {
        timer = setTimeout(resolve, this.#waitMs);
      }),
    ]);
    clearTimeout(timer);
    return this.current();
  }

  /** What World has now, without refreshing. */
  current(): WorldSourcesSnapshot {
    const owners = this.#options.runtimeOwners?.();
    if (owners) this.#linkClaims.reconcileRuntimes(owners);
    const now = this.#now();
    const items = this.#items(now);
    const keys = new Set(items.map((item) => item.key));
    return {
      weather: this.weather.current(),
      observedAt: now,
      refreshing: this.#cycling !== null || this.weather.refreshing(),
      sources: this.statuses(),
      items,
      links: this.#links.filter((link) => keys.has(link.itemKey)),
      linkClaims: this.#linkClaims.values(),
      actions: [...this.#actions],
      baysChangeAt: this.#armExpiry(pullRequestBaysChangeAt(items, now)),
      pullRequestProjects: openPullRequestsByRepo(items),
    };
  }

  /** Stops the expiry timer and weather; the service is shutting down. */
  close() {
    this.#closed = true;
    this.weather.close();
    this.#expiry?.cancel();
    this.#expiry = null;
  }

  /**
   * Arms the scheduler for `at`, the next time a published bay changes by
   * time alone. On waking (capped at a minute, re-armed until the service
   * clock reaches `at`) World recomputes the bays at its own clock, arms the
   * next expiry and says the sources changed, so every view reads again.
   */
  #armExpiry(at: number | null): number | null {
    const { scheduler, changed } = this.#options;
    if (!scheduler || !changed || this.#expiry?.at === at) return at;
    // An overdue wake still owes every view its change notice: a read or a
    // refresh between the expiry and the wake keeps it, and the wake re-arms.
    if (this.#expiry && this.#expiry.at <= this.#now()) return at;
    this.#expiry?.cancel();
    this.#expiry = null;
    if (at === null || this.#closed) return at;
    let timer: ReturnType<Scheduler["schedule"]>;
    const arm = () => {
      timer = scheduler.schedule(
        wake,
        Math.min(60_000, Math.max(0, at - this.#now())),
      );
      timer.unref?.();
    };
    const wake = () => {
      if (this.#expiry?.at !== at) return;
      const now = this.#now();
      if (now < at) return arm();
      this.#expiry = null;
      this.#armExpiry(pullRequestBaysChangeAt(this.#items(now), now));
      changed();
    };
    arm();
    this.#expiry = { at, cancel: () => timer.cancel() };
    return at;
  }

  /**
   * Run a verb the viewer confirmed on one of their open pull requests, then
   * refresh so the card shows what GitHub now says. Each run is recorded
   * with who asked: the viewer, as their browser session reported it.
   */
  async pullRequestVerb(key: string, request: PullRequestVerbRequest) {
    const generation = this.#sources.github.generation;
    const item = this.enabled("github")
      ? this.#sources.github.items.find((entry) => entry.key === key)
      : undefined;
    if (!item || item.kind !== "pull_request")
      throw new PullRequestVerbError(
        "World doesn't know that pull request",
        404,
      );
    if (this.#acting.has(key))
      throw new PullRequestVerbError(
        `An action on #${item.number} is still running`,
        409,
      );
    this.#acting.add(key);
    let outcome;
    try {
      outcome = await runPullRequestVerb(
        this.#options.run,
        item,
        request,
        () => {
          const source = this.#sources.github;
          if (
            !this.enabled("github") ||
            source.generation !== generation ||
            source.state !== "connected"
          )
            return "GitHub source changed or is unavailable. Refresh Sources and try again.";
          const current = source.items.find((entry) => entry.key === key);
          if (!current || current.headSha !== item.headSha)
            return "Head changed: review again.";
          return request.verb === "merge" &&
            !freshPullRequestDetail(current, this.#now())
            ? PR_DETAILS_UNAVAILABLE
            : null;
        },
      );
    } finally {
      this.#acting.delete(key);
    }
    const action: PullRequestAction = {
      verb: request.verb,
      itemKey: key,
      ref: item.ref,
      at: this.#now(),
      outcome: outcome.ok ? "done" : "failed",
      ...(outcome.ok ? {} : { detail: outcome.detail }),
      sender: { basis: "reported", via: "browser" },
    };
    this.#actions = [action, ...this.#actions].slice(0, MAX_ACTIONS);
    if (outcome.ok && this.#sources.github.generation === generation) {
      this.#details.delete(key);
      this.#sources.github.checkedAt = 0;
    }
    return { action, snapshot: await this.snapshot(true) };
  }

  /**
   * The items as World publishes them at `now` (the service clock): detail
   * health requalified and each open pull request's bay computed afresh, so
   * a bay never outlives the detail read it rests on. The service's scheduler
   * wakes at the next expiry (baysChangeAt) and says the sources changed.
   */
  #items(now = this.#now()) {
    return (["github", "jira"] as const).flatMap((id) => {
      if (!this.enabled(id)) return [];
      const source = this.#sources[id];
      const connected = source.state === "connected";
      const items = source.items.map((item) =>
        qualifyPullRequestDetail(item, now, connected),
      );
      return id === "github"
        ? withPullRequestBays(items, now, source.state === "error")
        : items;
    });
  }

  /** One refresh cycle at a time: the sources, then their links. */
  #cycle(force: boolean): Promise<void> {
    if (this.#cycling) return this.#cycling;
    const epoch = this.#epoch;
    const task = (async () => {
      await Promise.all([
        this.#refresh("github", force),
        this.#refresh("jira", force),
      ]);
      await this.#link(epoch, force);
    })()
      .catch(() => {
        // Each source records its own failure; links keep their last value.
      })
      .then(() => {
        // New detail reads expire at new times.
        const now = this.#now();
        this.#armExpiry(pullRequestBaysChangeAt(this.#items(now), now));
      });
    this.#cycling = task;
    void task.finally(() => {
      if (this.#cycling === task) this.#cycling = null;
    });
    return task;
  }

  async configureGitHub(patch: {
    enabled?: boolean;
    mergedDays?: number;
    repos?: string[];
  }) {
    try {
      if (patch.mergedDays !== undefined) normalizeMergedDays(patch.mergedDays);
      if (patch.repos !== undefined)
        patch = { ...patch, repos: normalizeWatchedRepos(patch.repos) };
    } catch (cause) {
      throw new SourceSettingsError((cause as Error).message);
    }
    const wasEnabled = this.enabled("github");
    await this.#save((current) => ({
      ...current,
      github: { ...current.github, ...patch },
    }));
    // While it stays on, a new merged window or repository list is the same
    // account: keep the current items until the new read completes, and keep
    // them if it fails. A removed repository's issues go with that read.
    this.#reset("github", wasEnabled && this.enabled("github"));
    return this.snapshot(true);
  }

  async configureJira(patch: JiraSettingsPatch) {
    const next = { ...this.#settings.jira };
    let token: string | null | undefined;
    // Validate everything before saving anything.
    try {
      if (patch.enabled !== undefined) next.enabled = patch.enabled;
      if (patch.site !== undefined) next.site = normalizeJiraSite(patch.site);
      if (patch.email !== undefined)
        next.email = normalizeJiraEmail(patch.email);
      if (patch.jql !== undefined)
        next.jql =
          patch.jql === null || !patch.jql.trim()
            ? null
            : normalizeJiraJql(patch.jql);
      if (patch.token !== undefined) token = normalizeJiraToken(patch.token);
    } catch (cause) {
      throw new SourceSettingsError(
        cause instanceof Error ? cause.message : "Invalid Jira settings",
      );
    }
    // The saved token belongs to its site and account: a new site or email
    // must bring a new token, so the token can never be sent elsewhere.
    const current = this.jiraConfig();
    if (
      token === undefined &&
      ((next.site ?? null) !== current.site ||
        (next.email ?? null) !== current.email) &&
      this.#jiraToken()
    )
      token = null;
    if (token !== undefined) {
      const secrets = this.#options.secrets.read();
      this.#options.secrets.write({
        ...secrets,
        jiraToken: token ?? undefined,
      });
    }
    await this.#save((current) => ({ ...current, jira: next }));
    this.#reset("jira");
    return this.snapshot(true);
  }

  async configureWeather(patch: unknown) {
    await this.#save((current) => {
      let weather: WeatherSettings;
      try {
        weather = normalizeWeatherSettings({
          ...(current.weather ?? this.weather.settings()),
          ...Object(patch),
        });
      } catch (cause) {
        throw new SourceSettingsError((cause as Error).message);
      }
      return { ...current, weather };
    });
    this.weather.configure(this.#settings.weather!);
    this.weather.refresh();
    return this.current();
  }

  async #save(update: (current: StoredSourceSettings) => StoredSourceSettings) {
    const save = this.#saving.then(async () => {
      const settings = update(this.#settings);
      await this.#options.persistSettings(settings);
      this.#settings = settings;
    });
    this.#saving = save.catch(() => {});
    await save;
  }

  /** Invalidate in-flight reads; unless `keepItems`, forget what was read. */
  #reset(id: WorkSourceId, keepItems = false) {
    this.#epoch += 1;
    this.#cycling = null;
    const source = this.#sources[id];
    source.generation += 1;
    source.refreshing = null;
    source.pullRequestsComplete = false;
    source.checkedAt = 0;
    this.#linkedAt = 0;
    // A retired fetch keeps only its retired map, including on window changes.
    if (id === "github") {
      this.#githubAuthAttempts = 0;
      this.#githubRetryAt = 0;
      this.#details = keepItems ? new Map(this.#details) : new Map();
    }
    if (keepItems) return;
    source.items = [];
    source.issueCoverage = null;
    source.state = "not_connected";
    source.detail = "Checking…";
    source.lastSuccessAt = null;
  }

  async #refresh(id: WorkSourceId, force: boolean) {
    if (!this.enabled(id)) return;
    const source = this.#sources[id];
    if (source.refreshing) return source.refreshing;
    const now = this.#now();
    const authRetry = id === "github" && this.#githubRetryAt > 0;
    if (authRetry && !force && now < this.#githubRetryAt) return;
    if (authRetry && force) this.#githubAuthAttempts = 0;
    if (
      !authRetry &&
      source.checkedAt &&
      now - source.checkedAt < (force ? MIN_FORCED_MS : this.#refreshMs)
    )
      return;
    const generation = source.generation;
    const task = this.#fetch(id, now).then((result) => {
      if (generation !== source.generation) return;
      if (id === "github") {
        if (!result.ok && result.authFailure) {
          this.#githubRetryAt =
            this.#now() +
            authenticationRetryDelay(
              this.#githubAuthAttempts++,
              60_000,
              this.#options.random ?? Math.random,
            );
        } else {
          this.#githubAuthAttempts = 0;
          this.#githubRetryAt = 0;
        }
      }
      source.checkedAt = now;
      if (result.ok) {
        source.items = result.items;
        source.pullRequestsComplete = result.pullRequestsComplete === true;
        source.issueCoverage = result.issueCoverage
          ? {
              ...result.issueCoverage,
              detail: issueCoverageDetail(
                result.issueCoverage.shown,
                result.issueCoverage.total,
              ),
            }
          : null;
        source.state = "connected";
        source.detail = connectedDetail(source.label, result.items.length);
        source.lastSuccessAt = now;
      } else {
        source.pullRequestsComplete = false;
        // A missing prerequisite clears what it showed; a failed request
        // keeps the last items until the next refresh.
        if (result.state === "not_connected") {
          source.items = [];
          source.issueCoverage = null;
        }
        source.state = result.state;
        source.detail = result.detail;
      }
      this.#linkedAt = 0;
    });
    source.refreshing = task;
    void task.finally(() => {
      if (source.refreshing === task) source.refreshing = null;
    });
    return task;
  }

  #fetch(id: WorkSourceId, now: number): Promise<SourceRefresh> {
    if (id === "github")
      return refreshGitHub(
        this.#options.run,
        now,
        this.mergedDays(),
        Date.now,
        this.#details,
        this.watchedRepos(),
      );
    return refreshJira(
      this.jiraConfig(),
      this.#jiraToken(),
      this.#options.fetchImpl,
    );
  }

  #jiraToken() {
    try {
      return this.#options.secrets.read().jiraToken ?? null;
    } catch {
      return null;
    }
  }

  async #link(epoch: number, force: boolean) {
    if (epoch !== this.#epoch) return;
    if (!force && this.#linkedAt && this.#now() - this.#linkedAt < this.#linkMs)
      return;
    const items = this.#items();
    let catalogueComplete = true;
    const topology = await this.#options.topology().catch(() => {
      catalogueComplete = false;
      return [];
    });
    const nextClaims = this.#linkClaims.fork();
    const links = await linkWorkItems(topology, items, this.#options.resolver, {
      claims: nextClaims,
      observedAt: this.#now(),
      completeItems:
        this.#sources.github.state === "connected" &&
        this.#sources.github.pullRequestsComplete,
      catalogueComplete,
    });
    if (epoch !== this.#epoch) return;
    const owners = this.#options.runtimeOwners?.();
    if (owners) nextClaims.reconcileRuntimes(owners);
    this.#links = links;
    this.#linkClaims = nextClaims;
    this.#linkedAt = this.#now();
  }
}

function connectedDetail(label: string, count: number) {
  return `${label} is connected: ${count} item${count === 1 ? "" : "s"}.`;
}
