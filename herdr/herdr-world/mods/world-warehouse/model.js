// The Warehouse, from World's Shipyard: `herdr-world shipyard list|show`.
// World reads GitHub and decides what waits for release; nothing here asks
// GitHub or works that out again.

const list = (value) => (Array.isArray(value) ? value : []);

export const catalogReply = (reply) => Array.isArray(reply.repositories);
export const projectReply = (reply) => typeof reply.state === "string";

const HEALTH = {
  pass: ["ready", "main is passing"],
  fail: ["failing", "main is failing"],
  pending: ["waiting", "main is being checked"],
};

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
    lamp,
    health,
    mainUrl: data.main?.url ?? null,
    baseline: waiting.baseline?.tag ?? null,
    crates: list(waiting.pullRequests),
    complete: waiting.complete !== false,
    compareUrl: waiting.compareUrl ?? null,
    note: NOTES[waiting.state] ?? null,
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
    one.state === "open" && !one.crates.length && !one.ships.length;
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
