// The Warehouse, from World's own reads: `herdr-world pulls` for the open pull
// requests and their bays, `herdr-world shipyard list|show` for what waits for
// a release. Nothing here asks GitHub or works any of it out again.
import { list } from "./colours.js";

export const pullsReply = (reply) => Array.isArray(reply.result?.projects);

export const catalogReply = (reply) => Array.isArray(reply.repositories);
export const projectReply = (reply) => typeof reply.state === "string";

/** Whether World is still asking GitHub which repositories have releases. */
const asking = (catalog) => catalog?.releasedPending === true;
/**
 * The repositories whose pipeline is worth reading, in World's order: those
 * GitHub lists a release for, and those it could not say it about. With none,
 * the first, which tells how GitHub is. An older World names none: all.
 */
export function pipelines(catalog) {
  const all = list(catalog?.repositories);
  if (!Array.isArray(catalog?.released)) return all;
  const unknown = asking(catalog) ? [] : list(catalog.releasedUnknown);
  const found = all.filter(
    (repo) => catalog.released.includes(repo) || unknown.includes(repo),
  );
  return found.length || asking(catalog) ? found : all.slice(0, 1);
}
/**
 * The other repositories: they have no release. None while that is not known,
 * which is also so when GitHub answered for none of those `read`.
 */
export function unreleased(catalog, read) {
  if (asking(catalog) || !read.some((one) => one.state === "open")) return [];
  const asked = pipelines(catalog);
  return list(catalog.repositories).filter((repo) => !asked.includes(repo));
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
 * World's order. `read` pairs a repository with what its Shipyard read holds.
 */
export function storeys(pulls, catalog, read) {
  const shown = new Map(
    read.map(([repo, { reply, problem }]) => [
      repo,
      storey(
        reply ?? {
          repo,
          refreshing: !problem || problem.kind === "loading",
          detail: problem?.detail,
        },
      ),
    ]),
  );
  for (const repo of unreleased(catalog, [...shown.values()]))
    shown.set(
      repo,
      storey({ repo, data: { waiting: { state: "no_baseline" } } }),
    );
  const open = list(pulls.projects).map((project) => ({
    ...(shown.get(project.repo) ?? storey({ repo: project.repo, data: {} })),
    bays: list(pulls.bays)
      .map((bay) => ({
        ...bay,
        pulls: project.pulls.filter((pull) => pull.bay === bay.id),
      }))
      .filter((bay) => bay.pulls.length),
  }));
  const first = new Set(open.map((one) => one.repo));
  return [
    ...open,
    ...[...shown.values()].filter((one) => !first.has(one.repo)),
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
  const [lamp, health] = HEALTH[data.main?.health] ?? [
    "unknown",
    "main's checks are not known",
  ];
  return {
    repo,
    state: "open",
    old: reply.state === "stale",
    lamp: data.main ? lamp : null,
    health,
    mainUrl: data.main?.url ?? null,
    baseline: waiting.baseline?.tag ?? null,
    bays: [],
    crates: list(waiting.pullRequests),
    complete: waiting.complete !== false,
    compareUrl: waiting.compareUrl ?? null,
    note: data.waiting
      ? (NOTES[waiting.state] ?? null)
      : "World has not read what is waiting.",
    ships: list(data.releases?.items),
  };
}

const NOTES = {
  no_baseline: "No release yet, so nothing is waiting for one.",
  limited: "GitHub gave only part of what is waiting.",
  diverged: "main no longer follows the last release.",
  unavailable: "World could not read what is waiting.",
};

/** Storeys with something on them first; the bare ones share one line. */
export function floors(storeys) {
  const bare = (one) =>
    one.state === "open" && !one.bays.length && !one.crates.length;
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
