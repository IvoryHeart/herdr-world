// The Warehouse, from World's own reads: `herdr-world pulls` for the open pull
// requests and their bays, `herdr-world shipyard list|show` for what waits for
// a release. Nothing here asks GitHub or works any of it out again.
import { list, plural } from "./colours.js";

export const pullsReply = (reply) => Array.isArray(reply.result?.projects);

export const catalogReply = (reply) => Array.isArray(reply.repositories);
export const projectReply = (reply) => typeof reply.state === "string";

/**
 * Whether the catalog says which repositories have releases. With GitHub off
 * World lists none at all, as it does when none has one: that says nothing.
 * An older World never says it.
 */
export const answered = (catalog) =>
  !catalog?.releasedPending &&
  list(catalog?.released).length + list(catalog?.releasedUnknown).length > 0;

/**
 * The repositories whose pipeline is worth reading, in World's order: those
 * GitHub lists a release for and, once it was asked, those it could not say it
 * about. An older World names none: all.
 */
export function pipelines(catalog) {
  const all = list(catalog?.repositories);
  if (!Array.isArray(catalog?.released)) return all;
  const unknown = catalog.releasedPending ? [] : list(catalog.releasedUnknown);
  return all.filter(
    (repo) => catalog.released.includes(repo) || unknown.includes(repo),
  );
}
/** What World has not read of the open folders, in a line, or null. */
export function unread(catalog) {
  const { pending, omitted } = catalog;
  if (pending) return `World is still reading ${plural(pending, "folder")}…`;
  return omitted
    ? `World reads only so many open folders: it left out ${omitted}.`
    : null;
}
/** The repositories GitHub says have no release. */
export function unreleased(catalog) {
  if (!answered(catalog)) return [];
  const read = pipelines(catalog);
  return list(catalog.repositories).filter((repo) => !read.includes(repo));
}

const hasShips = (reply) => list(reply?.data?.releases?.items).length > 0;
/** The catalog names a release for it that this read does not hold. */
export const misses = (repo, reply, catalog) =>
  Boolean(reply?.data) &&
  list(catalog?.released).includes(repo) &&
  !hasShips(reply);

/**
 * Whether a read without a release proves nothing: the catalog names one, or
 * the read is an old one World kept, holds only part of GitHub's list, or is
 * being made again to find out.
 */
const doubtful = (repo, reply, catalog) =>
  misses(repo, reply, catalog) ||
  (Boolean(reply?.data) &&
    !hasShips(reply) &&
    (reply.state === "stale" ||
      reply.data.releases?.complete === false ||
      (reply.refreshing && list(catalog?.releasedUnknown).includes(repo))));

/** A repository from its Shipyard read, given the catalog's own record. */
export function lane(
  repo,
  { reply, problem, readAt },
  { reply: catalog, ...at },
) {
  if (doubtful(repo, reply, catalog))
    return storey({
      repo,
      refreshing:
        reply.refreshing ||
        (misses(repo, reply, catalog) && readAt < at.readAt),
      detail: "World could not read its releases.",
    });
  return storey(
    reply ?? {
      repo,
      refreshing: !problem || problem.kind === "loading",
      detail: problem?.detail,
    },
  );
}

/** How many repositories have a release, in words; no number made up. */
export function sailing(catalog, lanes) {
  const has = (one) =>
    one.ships.length > 0 || list(catalog?.released).includes(one.repo);
  const found = lanes.filter(has).length;
  const told = Array.isArray(catalog?.released) ? answered(catalog) : catalog;
  const all = lanes.every((one) => has(one) || one.state === "open");
  if (told && all && !unread(catalog)) return plural(found, "project");
  return found ? `${found}+ projects` : "releases";
}

const NAMED = 6;
/** Repositories in one line: a folder may hold dozens. */
export const named = (repos) =>
  repos.length > NAMED + 1
    ? `${repos.slice(0, NAMED).join(", ")} and ${repos.length - NAMED} more`
    : repos.join(", ");

const HEALTH = {
  pass: ["ready", "main is passing"],
  fail: ["failing", "main is failing"],
  pending: ["waiting", "main is being checked"],
};

/**
 * Every repository World knows, the ones with open pull requests first in
 * World's order. `lanes` are those with a pipeline to show.
 */
export function storeys(pulls, catalog, lanes) {
  // The Shipyard writes names in small letters, GitHub as their owners do.
  const key = (repo) => repo.toLowerCase();
  const shown = new Map(lanes.map((one) => [key(one.repo), one]));
  for (const repo of unreleased(catalog))
    shown.set(
      key(repo),
      storey({ repo, data: { waiting: { state: "no_baseline" } } }),
    );
  const open = list(pulls.projects).map((project) => ({
    ...(shown.get(key(project.repo)) ?? storey({ data: {} })),
    repo: project.repo,
    bays: list(pulls.bays)
      .map((bay) => ({
        ...bay,
        pulls: project.pulls.filter((pull) => pull.bay === bay.id),
      }))
      .filter((bay) => bay.pulls.length),
  }));
  const first = new Set(open.map((one) => key(one.repo)));
  return [
    ...open,
    ...[...shown.values()].filter((one) => !first.has(key(one.repo))),
  ];
}

/** One repository's storey: its crates, its ships and its lamp. */
export function storey(reply) {
  const repo = reply.repo;
  const data = reply.data;
  if (!data)
    return {
      repo,
      state: reply.refreshing ? "reading" : "closed",
      note: reply.refreshing
        ? "World is reading this repository…"
        : reply.detail || "World has nothing for this repository.",
      bays: [],
      crates: [],
      ships: [],
      lamp: null,
    };
  const waiting = data.waiting ?? {};
  const ships = list(data.releases?.items);
  const crates = list(waiting.pullRequests);
  const old = reply.state === "stale";
  const [lamp, health] = (!old && HEALTH[data.main?.health]) || [
    "unknown",
    "main's checks are not known now",
  ];
  const none = waiting.state === "no_baseline" && !ships.length;
  return {
    repo,
    state: "open",
    old,
    lamp: data.main ? lamp : null,
    health,
    mainUrl: data.main?.url ?? null,
    baseline: waiting.baseline?.tag ?? null,
    bays: [],
    crates,
    complete: waiting.complete !== false,
    // Nothing waits for a release, and World is sure of it.
    idle: none || (waiting.state === "ready" && !crates.length && !old),
    compareUrl: waiting.compareUrl ?? null,
    note: none
      ? "No release yet, so nothing is waiting for one."
      : waiting.state === "ready"
        ? null
        : waiting.detail || (NOTES[waiting.state] ?? NOTES.unavailable),
    ships,
  };
}

const NOTES = {
  no_baseline: "World found no release that main can be compared with.",
  limited: "GitHub gave only part of what is waiting.",
  diverged: "main no longer follows the last release.",
  unavailable: "World could not read what is waiting.",
};

/** Storeys with something on them first; the bare ones share one line. */
export function floors(storeys) {
  const bare = (one) => one.state === "open" && one.idle && !one.bays.length;
  return {
    stocked: storeys.filter((one) => !bare(one)),
    bare: storeys.filter(bare),
  };
}

/** World instances running on this computer. */
export const instances = (reply) =>
  list(reply.instances?.items)
    .map((one) => ({
      id: one.id,
      version: one.version,
      port: one.port,
      source: one.kind === "source" || one.version === "dev",
      fresh: one.state === "fresh",
      url: one.openUrl ?? null,
      startedAt: one.startedAt,
    }))
    .sort((a, b) => Number(b.fresh) - Number(a.fresh) || a.port - b.port);
