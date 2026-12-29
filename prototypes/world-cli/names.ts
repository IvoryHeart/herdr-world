// Names for the CLI prototype: `kind:name[@host]`, `@me`, ID forms, full
// locators, and the old address forms with their phase-out.
import {
  AGENTS,
  ASKS,
  type Agent,
  agentUri,
  CARDS,
  CHANGES,
  DESKS,
  GROUPS,
  HARNESSES,
  HOSTS,
  MEMORY,
  PROFILES,
  PROJECTS,
  PRS,
  RENAMES,
  RESULTS,
  ROOMS,
  RUNTIMES,
  WORLD_ID,
} from "./data.ts";

export const KINDS = [
  "agent",
  "desk",
  "room",
  "host",
  "runtime",
  "project",
  "group",
  "ask",
  "result",
  "change",
  "card",
  "memory",
  "harness",
  "profile",
  "pr",
  "release",
  "issue",
  "file",
];
/** Kinds whose things live on one computer, so `@host` may pick one. */
const ON_A_HOST = new Set([
  "agent",
  "desk",
  "room",
  "runtime",
  "project",
  "memory",
  "file",
]);

export type Exit = 0 | 1 | 2 | 3 | 5 | 6 | 7;

export class CliError extends Error {
  constructor(
    readonly exit: Exit,
    readonly code: string,
    message: string,
    readonly matches?: { name: string; locator: string }[],
    readonly extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export type Ctx = {
  caller: Agent | null;
  offline: Set<string>;
  lostReply: boolean;
  release: "R" | "R+1" | "R+2";
  notices: string[];
};

export type Thing = {
  kind: string;
  id: string;
  name: string;
  host?: string;
  locator: string;
  stale?: boolean;
  record: Record<string, unknown>;
};

const quote = (name: string) => (/[\s"']/.test(name) ? `"${name}"` : name);

function all(kind: string): Thing[] {
  const t = (
    id: string,
    name: string,
    locator: string,
    record: object,
    host?: string,
  ): Thing => ({
    kind,
    id,
    name,
    locator,
    record: record as Record<string, unknown>,
    ...(host ? { host } : {}),
  });
  switch (kind) {
    case "agent":
      return AGENTS.map((a) => t(a.id, a.name, agentUri(a.id), a, a.host));
    case "desk":
      return DESKS.map((d) => t(d.id, d.name, d.id, d, d.host));
    case "room":
      return ROOMS.map((r) => t(r.id, r.name, r.id, r, r.host));
    case "runtime":
      return RUNTIMES.map((r) =>
        t(`${r.connection}`, r.name, `connection ${r.connection}`, r, r.host),
      );
    case "host":
      return HOSTS.map((h) => t(h.label, h.label, h.locator, h));
    case "project":
      return PROJECTS.flatMap((p) => [
        t(p.name, p.name, p.remote, p),
        ...Object.entries(p.checkouts).map(([host, path]) =>
          t(`${p.name}@${host}`, p.name, `${p.remote} at ${path}`, p, host),
        ),
      ]);
    case "group":
      return GROUPS.map((g) => t(g.id, g.id, `world group ${g.id}`, g));
    case "ask":
      return ASKS.map((a) => t(a.id, a.id, `world ask ${a.id}`, a));
    case "result":
      return RESULTS.map((r) => t(r.id, r.id, `world result ${r.id}`, r));
    case "change":
      return CHANGES.map((c) => t(c.id, c.id, `world change ${c.id}`, c));
    case "card":
      return CARDS.map((c) => t(c.id, c.id, `board card ${c.id}`, c));
    case "memory":
      return MEMORY.map((m) => t(m.name, m.name, m.path, m, m.host));
    case "harness":
      return HARNESSES.map((h) => t(h.id, h.id, `harness ${h.id}`, h));
    case "profile":
      return PROFILES.map((p) => t(p.id, p.id, `settings profile ${p.id}`, p));
    case "pr":
      return PRS.map((p) => t(p.name, p.name, p.url, p));
    default:
      return [];
  }
}

/** The shortest form that names exactly this thing (canonical → short). */
export function short(thing: Thing): string {
  const base = `${thing.kind}:${quote(thing.name)}`;
  if (!ON_A_HOST.has(thing.kind) || !thing.host) return base;
  const same = all(thing.kind).filter((o) => o.name === thing.name);
  if (thing.kind === "project") return `${base}@${thing.host}`;
  if (same.length === 1) return base;
  if (same.filter((o) => o.host === thing.host).length === 1)
    return `${base}@${thing.host}`;
  return `${thing.kind}:${thing.id}`;
}

export const agentThing = (agent: Agent) =>
  all("agent").find((t) => t.id === agent.id) as Thing;
export const thingsOf = (kind: string) => all(kind);

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j] ?? 0;
      row[j] = Math.min(
        (row[j] ?? 0) + 1,
        (row[j - 1] ?? 0) + 1,
        prev + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      prev = keep;
    }
  }
  return row[b.length] ?? 0;
}

export function closest(word: string, words: string[]): string | undefined {
  let best: string | undefined;
  let score = Number.POSITIVE_INFINITY;
  for (const w of words) {
    const d = distance(word.toLowerCase(), w.toLowerCase());
    if (d < score) [best, score] = [w, d];
  }
  return score <= Math.max(2, Math.floor(word.length / 3)) ? best : undefined;
}

const ID_PREFIX: Record<string, string> = {
  a: "agent",
  q: "ask",
  r: "result",
  c: "change",
  k: "card",
};

/** Old address forms act in R with a notice, refuse in R+1, are gone in R+2. */
function oldForm(ctx: Ctx, typed: string, now: string, nowArg: string) {
  if (ctx.release === "R+2")
    throw new CliError(
      2,
      "usage",
      `"${typed}" is not a name. Names are kind:name[@host] or @me; see help names.`,
    );
  if (ctx.release === "R+1")
    throw new CliError(
      2,
      "usage",
      `"${typed}" no longer works; use ${now} instead.`,
      undefined,
      { use: now },
    );
  ctx.notices.push(
    `herdr-world: "${typed}" is now "${now}"; the old form stops working in the next release (R+1).`,
  );
  return nowArg;
}

/** Rewrite old address forms to the new form (or refuse, by release). */
function modernise(input: string, ctx: Ctx, fallbackKind: string): string {
  if (input === "me") return oldForm(ctx, "me", "@me", "@me");
  const deskByLegacy = DESKS.find((d) => d.legacy.includes(input));
  if (
    /^(pane|tab|workspace|terminal):/.test(input) ||
    /^c-[0-9a-z]+\/.+/.test(input)
  ) {
    if (!deskByLegacy)
      throw new CliError(
        3,
        "not_found",
        `No desk has the old address ${input}.`,
      );
    const agent = AGENTS.find(
      (a) => a.host === deskByLegacy.host && a.desk === deskByLegacy.name,
    );
    const now =
      fallbackKind === "agent" && agent
        ? short(agentThing(agent))
        : short(all("desk").find((t) => t.id === deskByLegacy.id) as Thing);
    return oldForm(ctx, input, now, now);
  }
  if (input.startsWith("@") || input.includes(":") || input.startsWith("/"))
    return input;
  const idKind = /^([aqrck])-[0-9a-z]{2,}$/.exec(input)?.[1];
  const now = `${idKind ? ID_PREFIX[idKind] : fallbackKind}:${input}`;
  return oldForm(ctx, input, now, now);
}

function byLocator(value: string): Thing | undefined {
  const kinds = ["agent", "pr", "project", "memory"];
  for (const kind of kinds) {
    const hit = all(kind).find(
      (t) =>
        t.locator === value ||
        (kind === "project" && t.locator.endsWith(` at ${value}`)),
    );
    if (hit) return hit;
  }
  return undefined;
}

function valueThing(kind: string, name: string, host?: string): Thing {
  const locator =
    kind === "issue"
      ? `https://jira.example.test/browse/${name}`
      : kind === "release"
        ? `https://forge.example.com/demo/${name.replace("#", "/releases/tag/")}`
        : `${host ?? "local"}:${name}`;
  return {
    kind,
    id: name,
    name,
    locator,
    record: {},
    ...(host ? { host } : {}),
  };
}

/**
 * Resolve what the caller typed to exactly one thing, or refuse: ambiguous
 * names list every match, an unobserved host makes a listing incomplete, and
 * a name that matches nothing says what it is called now if it was renamed.
 */
export function resolve(
  typed: string,
  ctx: Ctx,
  expect: string[] = KINDS,
): Thing {
  const input = modernise(typed, ctx, expect[0] ?? "agent");
  if (input === "@me") {
    if (!ctx.caller)
      throw new CliError(
        3,
        "unverified",
        "World could not verify who is calling: no verified agent or desk runs in this terminal. @me needs a verified caller.",
      );
    return agentThing(ctx.caller);
  }
  if (/^(agent|https?):\/\//.test(input) || input.startsWith("/")) {
    if (input.startsWith("agent://") && !input.includes(`//${WORLD_ID}.`))
      throw new CliError(
        3,
        "refused",
        `${input} belongs to another World. Reaching agents in a World this one is not connected to comes later, with World sync.`,
      );
    const hit = byLocator(input);
    if (!hit)
      throw new CliError(3, "not_found", `World doesn't know ${input}.`);
    if (!expect.includes(hit.kind))
      throw new CliError(
        2,
        "usage",
        `${input} is a ${hit.kind}; this needs ${expect.map((k) => `${k}:`).join(" or ")}.`,
      );
    return withStale(hit, ctx);
  }
  const colon = input.indexOf(":");
  const kind = input.slice(0, colon);
  let rest = input.slice(colon + 1);
  if (!KINDS.includes(kind)) {
    const guess = closest(kind, KINDS);
    throw new CliError(
      2,
      "usage",
      `Unknown kind "${kind}".${guess ? ` Did you mean ${guess}:${rest}?` : " See help kinds."}`,
    );
  }
  if (!expect.includes(kind))
    throw new CliError(
      2,
      "usage",
      `${input} is a ${kind}; this needs ${expect.map((k) => `${k}:NAME`).join(" or ")}.`,
    );
  let host: string | undefined;
  const at = rest.lastIndexOf("@");
  if (at > 0) {
    host = rest.slice(at + 1);
    rest = rest.slice(0, at);
  }
  const name = rest.replace(/^"(.*)"$/, "$1");
  if (host !== undefined) {
    if (!ON_A_HOST.has(kind))
      throw new CliError(
        2,
        "usage",
        `${kind}s are World-wide, not on one computer; drop "@${host}".`,
      );
    if (!HOSTS.some((h) => h.label === host))
      throw new CliError(
        3,
        "not_found",
        `No host is labelled "${host}". Labels are World's names for its connections (ls hosts), never hostnames: ${HOSTS.map((h) => h.label).join(", ")}.`,
      );
  }
  if (["file", "issue", "release"].includes(kind))
    return valueThing(kind, name, host);

  const everything = all(kind);
  const byId = everything.find((t) => t.id === name);
  if (byId && kind !== "project") return withStale(byId, ctx);
  const named = everything.filter(
    (t) =>
      t.name === name &&
      (host ? t.host === host : kind !== "project" || !t.host),
  );
  if (ON_A_HOST.has(kind) && kind !== "project") {
    const unseen = [...ctx.offline].filter((h) => !host || h === host);
    if (!host && unseen.length > 0)
      throw new CliError(
        3,
        "incomplete",
        `Can't tell which ${kind} "${name}" means: host ${unseen.join(", ")} is not observed, so the listing is incomplete and can't prove a name is unique. Name the host (${kind}:${quote(name)}@local) or use its ID.`,
      );
  }
  if (named.length === 1) return withStale(named[0] as Thing, ctx);
  if (named.length > 1)
    throw new CliError(
      3,
      "ambiguous",
      `${kind}:${quote(name)}${host ? `@${host}` : ""} matches ${named.length} ${kind}s; World won't guess. Use one of:`,
      named.map((t) => ({ name: short(t), locator: t.locator })),
    );
  const renamed = RENAMES.find(
    (r) => r.kind === kind && r.old === name && (!host || r.host === host),
  );
  if (renamed) {
    const now = everything.find((t) => t.id === renamed.id) as Thing;
    throw new CliError(
      3,
      "renamed",
      `No ${kind} is called "${name}" now. ${short(now)} (${now.locator}) was called "${name}" until ${renamed.when}. World did not act; use the new name if you meant it.`,
    );
  }
  const near = closest(
    name,
    everything.filter((t) => !host || t.host === host).map((t) => t.name),
  );
  const hint = near
    ? ` Did you mean ${kind}:${near}${host ? `@${host}` : ""}?`
    : "";
  throw new CliError(
    3,
    "not_found",
    `No ${kind} is called "${name}"${host ? ` on ${host}` : ""}.${hint} ls ${kind === "memory" ? kind : `${kind}s`} lists them.`,
  );
}

function withStale(thing: Thing, ctx: Ctx): Thing {
  return thing.host && ctx.offline.has(thing.host)
    ? { ...thing, stale: true }
    : thing;
}
