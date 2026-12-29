// What each word does in the prototype. Everything answers from data.ts;
// nothing is sent, started or stored.
import {
  AGENTS,
  ASKS,
  type Agent,
  type Ask,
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
  RESULTS,
  ROOMS,
  RUNTIMES,
  USAGE,
} from "./data.ts";
import {
  agentThing,
  CliError,
  type Ctx,
  closest,
  type Exit,
  resolve,
  short,
  type Thing,
  thingsOf,
} from "./names.ts";

export type Reply = {
  text: string;
  result: unknown;
  exit?: Exit;
  extra?: Record<string, unknown>;
};

export type Parsed = {
  pos: string[];
  flags: Record<string, string | true>;
};

/** Parse flags for one verb; an unknown flag is a usage error naming the closest. */
export function parse(
  verb: string,
  rest: string[],
  valued: string[],
  bools: string[] = [],
): Parsed {
  const out: Parsed = { pos: [], flags: {} };
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i] as string;
    if (!arg.startsWith("--") || arg === "--") {
      out.pos.push(arg);
      continue;
    }
    if (valued.includes(arg)) {
      const value = rest[++i];
      if (value === undefined)
        throw new CliError(
          2,
          "usage",
          `${arg} needs a value (help ${verb} ${arg}).`,
        );
      out.flags[arg] = value;
    } else if (bools.includes(arg)) out.flags[arg] = true;
    else {
      const guess = closest(arg, [...valued, ...bools]);
      throw new CliError(
        2,
        "usage",
        `Unknown option ${arg} for ${verb}.${guess ? ` Did you mean ${guess}?` : ""} See help ${verb}.`,
      );
    }
  }
  return out;
}

export const agentOf = (t: Thing) => t.record as unknown as Agent;
export const byId = (id: string) => AGENTS.find((a) => a.id === id) as Agent;
export const nameOf = (id: string) =>
  id === "owner" ? "the owner" : short(agentThing(byId(id)));
const roomOf = (host: string, name: string) =>
  short(
    thingsOf("room").find((r) => r.host === host && r.name === name) as Thing,
  );
const runtimeOf = (host: string, room: string) => {
  const r = ROOMS.find((x) => x.host === host && x.name === room);
  return RUNTIMES.find((x) => x.host === host && x.name === r?.runtime);
};

export function hash(text: string): string {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ (c.codePointAt(0) ?? 0), 16777619);
  return (h >>> 0).toString(36).slice(-4).padStart(4, "0");
}

export function requireCaller(ctx: Ctx): Agent {
  if (!ctx.caller)
    throw new CliError(
      3,
      "unverified",
      "World could not verify who is calling: no verified agent or desk runs in this terminal. Agent verbs need a verified caller.",
    );
  return ctx.caller;
}

function liveAgent(typed: string, ctx: Ctx): { t: Thing; a: Agent } {
  const t = resolve(typed, ctx, ["agent"]);
  if (t.stale)
    throw new CliError(
      3,
      "stale",
      `Host ${t.host} is not observed; ${short(t)} is a stale cached row and can't be acted on. World never falls back to another connection.`,
    );
  return { t, a: agentOf(t) };
}

export function uncertain(
  ctx: Ctx,
  what: string,
  next: string,
): Reply | undefined {
  if (!ctx.lostReply) return undefined;
  const attempt = `change:c-${hash(what)}`;
  throw new CliError(
    7,
    "uncertain",
    `The reply was lost: ${what} may have happened. World won't repeat it. Read before repeating: ${next} (or show ${attempt}).`,
    undefined,
    { outcome: "uncertain", attempt },
  );
}

function table(rows: string[][]): string {
  const widths: number[] = [];
  for (const row of rows)
    row.forEach((cell, i) => {
      widths[i] = Math.max(widths[i] ?? 0, cell.length);
    });
  return rows
    .map((row) =>
      row
        .map((cell, i) =>
          i === row.length - 1 ? cell : cell.padEnd(widths[i] ?? 0),
        )
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
}

function coverage(ctx: Ctx): string {
  const seen = RUNTIMES.filter((r) => !ctx.offline.has(r.host));
  return ctx.offline.size
    ? `Incomplete: host ${[...ctx.offline].join(", ")} is not observed; its rows are stale and not actionable. ${seen.length} of ${RUNTIMES.length} runtimes observed.`
    : `${RUNTIMES.length} runtimes on ${HOSTS.length} hosts observed; the listing is complete.`;
}

const LS_KINDS = [
  "hosts",
  "runtimes",
  "rooms",
  "desks",
  "agents",
  "cards",
  "card-kinds",
  "asks",
  "results",
  "changes",
  "projects",
  "memory",
  "harnesses",
  "profiles",
  "groups",
];

export function ls(rest: string[], ctx: Ctx): Reply {
  const { pos, flags } = parse("ls", rest, ["--by"]);
  const kind = pos[0];
  if (!kind) {
    const parts = ["hosts", "rooms", "desks", "agents"].map((k) =>
      ls([k], ctx),
    );
    return {
      text: parts
        .map((p, i) => `${["Hosts", "Rooms", "Desks", "Agents"][i]}\n${p.text}`)
        .join("\n\n"),
      result: Object.fromEntries(
        parts.map((p, i) => [
          ["hosts", "rooms", "desks", "agents"][i],
          p.result,
        ]),
      ),
    };
  }
  if (!LS_KINDS.includes(kind)) {
    const guess = closest(kind, LS_KINDS);
    throw new CliError(
      2,
      "usage",
      `Unknown kind "${kind}" for ls.${guess ? ` Did you mean ls ${guess}?` : ""} See help kinds.`,
    );
  }
  if (kind === "agents") requireCaller(ctx);
  const stale = (host?: string) =>
    host && ctx.offline.has(host) ? "stale" : "";
  const rows: Record<string, unknown>[] = [];
  let lines: string[][] = [];
  let foot: string | undefined;
  switch (kind) {
    case "hosts":
      for (const h of HOSTS) {
        const state = ctx.offline.has(h.label) ? "not observed" : "observed";
        rows.push({ name: `host:${h.label}`, locator: h.locator, state });
        lines.push([
          `host:${h.label}`,
          h.note,
          `${RUNTIMES.filter((r) => r.host === h.label).length} runtimes`,
          state,
        ]);
      }
      break;
    case "runtimes":
      requireCaller(ctx);
      for (const t of thingsOf("runtime")) {
        const r = t.record as unknown as (typeof RUNTIMES)[number];
        const state = stale(r.host) || "observed";
        rows.push({
          name: short(t),
          kind: r.kind,
          connection: r.connection,
          generation: r.generation,
          state,
        });
        lines.push([
          short(t),
          r.kind,
          `connection ${r.connection}`,
          `generation ${r.generation}`,
          state,
        ]);
      }
      foot = coverage(ctx);
      break;
    case "rooms":
      for (const t of thingsOf("room")) {
        const r = t.record as unknown as (typeof ROOMS)[number];
        const desks = DESKS.filter(
          (d) => d.host === r.host && d.room === r.name,
        ).length;
        rows.push({
          name: short(t),
          locator: t.locator,
          runtime: r.runtime,
          desks,
        });
        lines.push([
          short(t),
          `runtime:${r.runtime}@${r.host}`,
          `${desks} desks`,
          stale(r.host),
        ]);
      }
      break;
    case "desks":
      for (const t of thingsOf("desk")) {
        const d = t.record as unknown as (typeof DESKS)[number];
        const agent = AGENTS.find(
          (a) => a.host === d.host && a.desk === d.name,
        );
        rows.push({
          name: short(t),
          locator: t.locator,
          room: roomOf(d.host, d.room),
          agent: agent ? short(agentThing(agent)) : null,
          program: d.program,
        });
        lines.push([
          short(t),
          roomOf(d.host, d.room),
          agent ? short(agentThing(agent)) : `(${d.program})`,
          stale(d.host),
        ]);
      }
      break;
    case "agents":
      lines.push(["AGENT", "STATUS", "ROOM", "HARNESS", "DOING"]);
      for (const a of AGENTS) {
        const t = agentThing(a);
        const status = stale(a.host) || a.status;
        rows.push({
          name: short(t),
          uri: agentUri(a.id),
          status,
          room: roomOf(a.host, a.room),
          harness: a.harness,
          doing: a.doing || null,
          ...(a.parent ? { parent: nameOf(a.parent) } : {}),
        });
        lines.push([
          short(t),
          status,
          roomOf(a.host, a.room),
          a.harness,
          a.doing,
        ]);
      }
      foot = coverage(ctx);
      break;
    case "asks":
      for (const q of ASKS) {
        rows.push({
          name: `ask:${q.id}`,
          state: q.state,
          from: nameOf(q.from),
          to: q.to ? nameOf(q.to) : "owner",
          question: q.question,
          ...(q.ownerOnly ? { owner_only: true } : {}),
        });
        lines.push([
          `ask:${q.id}`,
          q.state,
          `${nameOf(q.from)} → ${q.to ? nameOf(q.to) : q.ownerOnly ? "owner only" : "owner"}`,
          q.question,
        ]);
      }
      break;
    case "results":
      for (const r of RESULTS) {
        rows.push({ name: `result:${r.id}`, ...r, from: nameOf(r.from) });
        lines.push([
          `result:${r.id}`,
          r.task,
          r.status,
          nameOf(r.from),
          r.summary,
        ]);
      }
      break;
    case "changes": {
      const by =
        typeof flags["--by"] === "string"
          ? resolve(flags["--by"], ctx, ["agent"]).id
          : undefined;
      for (const c of CHANGES.filter((x) => !by || x.by === by)) {
        rows.push({
          name: `change:${c.id}`,
          by: nameOf(c.by),
          what: c.what,
          outcome: c.outcome,
        });
        lines.push([`change:${c.id}`, nameOf(c.by), c.outcome, c.what]);
      }
      break;
    }
    case "projects":
      for (const p of PROJECTS) {
        rows.push({
          name: `project:${p.name}`,
          locator: p.remote,
          checkouts: Object.keys(p.checkouts).map(
            (h) => `project:${p.name}@${h}`,
          ),
        });
        lines.push([
          `project:${p.name}`,
          `checkouts: ${Object.keys(p.checkouts)
            .map((h) => `@${h}`)
            .join(" ")}`,
        ]);
      }
      break;
    case "memory":
      for (const m of MEMORY) {
        rows.push({
          name: `memory:${m.name}@${m.host}`,
          harness: m.harness,
          locator: m.path,
        });
        lines.push([`memory:${m.name}@${m.host}`, m.harness]);
      }
      break;
    case "harnesses":
      for (const h of HARNESSES) {
        rows.push({ name: `harness:${h.id}`, state: h.state });
        lines.push([`harness:${h.id}`, h.state]);
      }
      break;
    case "profiles":
      for (const p of PROFILES) {
        rows.push({
          name: `profile:${p.id}`,
          harness: p.harness,
          note: p.note,
        });
        lines.push([`profile:${p.id}`, p.harness, p.note]);
      }
      break;
    case "groups":
      for (const g of GROUPS) {
        rows.push({
          name: `group:${g.id}`,
          members: g.members.map((m) => ({
            agent: nameOf(m.agent),
            role: m.role,
          })),
          now: g.now,
        });
        lines.push([
          `group:${g.id}`,
          `${g.members.length} members`,
          g.now[0] ?? "",
        ]);
      }
      break;
    case "cards":
      for (const c of CARDS) {
        rows.push({ name: `card:${c.id}`, ...c });
        lines.push([`card:${c.id}`, c.kind, c.title, c.ref]);
      }
      break;
    case "card-kinds":
      lines = [["doc"], ["link"], ["pr"], ["image"]];
      rows.push(...lines.map(([k]) => ({ kind: k })));
      break;
  }
  return {
    text: `${table(lines) || "(none)"}${foot ? `\n${foot}` : ""}`,
    result:
      kind === "agents" || kind === "runtimes"
        ? { items: rows, complete: ctx.offline.size === 0 }
        : rows,
  };
}

function facts(t: Thing): [string, string][] {
  const r = t.record;
  switch (t.kind) {
    case "agent": {
      const a = r as unknown as Agent;
      const rt = runtimeOf(a.host, a.room);
      return [
        ["uri", agentUri(a.id)],
        ["status", t.stale ? "stale (host not observed)" : a.status],
        ["doing", a.doing || "—"],
        ["harness", a.harness],
        ["room", roomOf(a.host, a.room)],
        [
          "desk",
          short(
            thingsOf("desk").find(
              (d) => d.host === a.host && d.name === a.desk,
            ) as Thing,
          ),
        ],
        [
          "runtime",
          `runtime:${rt?.name}@${a.host} (connection ${rt?.connection}, generation ${rt?.generation})`,
        ],
        ["parent", a.parent ? nameOf(a.parent) : "—"],
      ];
    }
    case "ask": {
      const q = r as unknown as Ask;
      return [
        ["question", q.question],
        ["from", nameOf(q.from)],
        [
          "to",
          q.to
            ? nameOf(q.to)
            : q.ownerOnly
              ? "the owner only"
              : "the owner (or any other verified agent)",
        ],
        ["options", q.options?.join(", ") ?? "—"],
        ["state", q.state],
        ...(q.answer
          ? ([["answer", `${q.answer} (by ${q.answeredBy})`]] as [
              string,
              string,
            ][])
          : []),
      ];
    }
    case "group": {
      const g = r as unknown as (typeof GROUPS)[number];
      return [
        [
          "members",
          g.members.map((m) => `${nameOf(m.agent)} (${m.role})`).join(", "),
        ],
        ["now", g.now.join(" · ")],
      ];
    }
    default:
      return Object.entries(r)
        .filter(([k, v]) => typeof v !== "object" && k !== "id" && k !== "name")
        .map(([k, v]) => [k, String(v)]);
  }
}

export function show(rest: string[], ctx: Ctx): Reply {
  const { pos, flags } = parse("show", rest, ["--by"]);
  const target = pos[0];
  if (!target)
    throw new CliError(
      2,
      "usage",
      "show needs a thing: show @me, show agent:builder@mac, show ask:q-7f3a.",
    );
  if (target === "usage") {
    const by = flags["--by"] ?? "agent";
    return {
      text: `Usage today, by ${by} (made up):\n${table(USAGE.map((u) => [u.by, u.tokens, u.cost]))}`,
      result: { by, rows: USAGE },
    };
  }
  if (target === "weather")
    return {
      text: "Light rain, 14 °C, clearing by evening (made up).",
      result: { weather: "light rain", celsius: 14 },
    };
  if (
    /^change:c-[0-9a-z]{4}$/.test(target) &&
    !CHANGES.some((c) => `change:${c.id}` === target)
  )
    return {
      text: `${target}: an attempt this prototype doesn't store. In World, show tells what World observed after the lost reply, e.g. "delivered at 10:42" or "not delivered: the agent had moved".`,
      result: { name: target, observed: "unknown (prototype)" },
    };
  const t = resolve(target, ctx);
  const rows = facts(t);
  const text = [
    `${short(t)}${t.stale ? "  (stale)" : ""}`,
    ...rows.map(([k, v]) => `  ${k.padEnd(9)} ${v}`),
    `  ${"locator".padEnd(9)} ${t.locator}  (local only, never shared)`,
  ].join("\n");
  return {
    text,
    result: {
      name: short(t),
      kind: t.kind,
      locator: t.locator,
      ...Object.fromEntries(rows),
    },
  };
}

function untilSeconds(a: Agent, until: string, text?: string): number {
  if (until === "output")
    return a.screen.some((l) =>
      l.toLowerCase().includes((text ?? "").toLowerCase()),
    )
      ? Math.ceil(a.busyFor / 2)
      : Number.POSITIVE_INFINITY;
  if (a.status === "blocked")
    return until === "settled" ? 0 : Number.POSITIVE_INFINITY;
  if (a.status === "working") return a.busyFor;
  return 0;
}

export function seconds(value: string): number {
  const m = /^(\d+)(s|m|h)?$/.exec(value);
  if (!m)
    throw new CliError(
      2,
      "usage",
      `--timeout takes seconds or 90s, 10m, 1h; got "${value}".`,
    );
  return (
    Number(m[1]) * ({ s: 1, m: 60, h: 3600 }[m[2] as "s" | "m" | "h"] ?? 1)
  );
}

const span = (s: number) =>
  s >= 60 ? `${Math.floor(s / 60)}m${s % 60 ? `${s % 60}s` : ""}` : `${s}s`;

export function agent(rest: string[], ctx: Ctx): Reply {
  const [sub, ...args] = rest;
  const me = requireCaller(ctx);
  switch (sub) {
    case "ls":
      return ls(["agents", ...args], ctx);
    case "read": {
      const { pos, flags } = parse("agent read", args, ["--lines"]);
      if (!pos[0])
        throw new CliError(
          2,
          "usage",
          "agent read needs an agent: agent read agent:builder@mac.",
        );
      const { t, a } = liveAgent(pos[0], ctx);
      const n = flags["--lines"] ? Number(flags["--lines"]) : a.screen.length;
      const screen = a.screen.slice(-n);
      return {
        text: `── ${short(t)} · ${a.harness} · ${a.status} · visible screen ──\n${screen.join("\n")}`,
        result: {
          agent: short(t),
          uri: t.locator,
          status: a.status,
          lines: screen,
        },
      };
    }
    case "wait": {
      const until: string[] = [];
      const cleaned: string[] = [];
      for (let i = 0; i < args.length; i++) {
        if (args[i] === "--until") {
          until.push(args[++i] ?? "");
          if (until[0] === "output") until.push(args[++i] ?? "");
        } else cleaned.push(args[i] as string);
      }
      const { pos, flags } = parse("agent wait", cleaned, ["--timeout"]);
      if (!pos[0])
        throw new CliError(
          2,
          "usage",
          "agent wait needs an agent: agent wait agent:tester --until done.",
        );
      const what = until[0] || "settled";
      if (!["settled", "ready", "idle", "done", "output"].includes(what))
        throw new CliError(
          2,
          "usage",
          `--until is settled, ready, idle, done or output TEXT; got "${what}".`,
        );
      if (what === "output" && !until[1])
        throw new CliError(
          2,
          "usage",
          "--until output needs the TEXT to wait for.",
        );
      const { t, a } = liveAgent(pos[0], ctx);
      if (a.status === "unknown" && ["ready", "idle", "done"].includes(what))
        throw new CliError(
          3,
          "not_supported",
          `--until ${what} is not supported for ${a.harness}: World can't read its status. Use --until settled or --until output TEXT.`,
        );
      const limit = flags["--timeout"]
        ? seconds(flags["--timeout"] as string)
        : 180;
      const need = untilSeconds(a, what, until[1]);
      const goal = what === "output" ? `printed "${until[1]}"` : what;
      if (need > limit)
        throw new CliError(
          5,
          "timeout",
          `${short(t)} is still ${a.status}${a.blockedOn ? ` (waiting on ${a.blockedOn})` : ""} after ${span(limit)} (simulated). Nothing changed. Wait again, or look: herdr-world agent read ${short(t)}`,
        );
      return {
        text: `${short(t)} ${what === "settled" || what === "output" ? goal : `is ${goal}`} after ${span(need)} (simulated: the prototype doesn't really wait).`,
        result: { agent: short(t), until: what, waited_s: need },
      };
    }
    case "send": {
      const { pos } = parse("agent send", args, []);
      if (!pos[0] || pos[1] === undefined)
        throw new CliError(
          2,
          "usage",
          'agent send needs an agent and the text: agent send agent:builder@mac "Rebase on main".',
        );
      const { t, a } = liveAgent(pos[0], ctx);
      if (a.id === me.id)
        throw new CliError(
          3,
          "refused",
          "That is your own terminal; World never types into it.",
        );
      if (a.status === "blocked")
        throw new CliError(
          3,
          "refused",
          `${short(t)} is waiting on ${a.blockedOn}; a message would land in that prompt. Answer it in Needs you, or wait: herdr-world agent wait ${short(t)} --until ready`,
        );
      if (a.blockedOn)
        throw new CliError(
          3,
          "refused",
          `${short(t)} has ${a.blockedOn}; delivery refuses shells, editors and pagers. Nothing was sent.`,
        );
      uncertain(
        ctx,
        `sending to ${short(t)}`,
        `herdr-world agent read ${short(t)}`,
      );
      const rt = runtimeOf(a.host, a.room);
      const prefix = `[World message from ${short(agentThing(me))} (${agentUri(me.id)})]`;
      const change = `change:c-${hash(`send${pos.join()}`)}`;
      return {
        text: [
          `Sent once to ${short(t)} (${a.harness}, ${a.status}) on runtime:${rt?.name}@${a.host}, connection ${rt?.connection} generation ${rt?.generation}.`,
          `It reads: ${prefix} ${pos[1]}`,
          `Recorded as ${change}. Prototype: nothing was really sent.`,
        ].join("\n"),
        result: {
          agent: short(t),
          uri: t.locator,
          delivered: true,
          attempt: change,
          text: `${prefix} ${pos[1]}`,
        },
      };
    }
    case "start":
      return start(args, ctx, me);
    default: {
      const guess = sub
        ? closest(sub, ["ls", "read", "wait", "send", "start"])
        : undefined;
      throw new CliError(
        2,
        "usage",
        `${sub ? `Unknown: agent ${sub}.` : "agent needs a verb."}${guess ? ` Did you mean agent ${guess}?` : ""} agent ls, read, wait, send or start (help agent).`,
      );
    }
  }
}

const HARNESS_IDS = HARNESSES.map((h) => h.id);

function start(args: string[], ctx: Ctx, me: Agent): Reply {
  const { pos, flags } = parse("agent start", args, [
    "--room",
    "--cwd",
    "--connection",
    "--project",
    "--name",
    "--reason",
    "--profile",
  ]);
  const usage = (m: string) =>
    new CliError(2, "usage", `${m} See help agent start.`);
  if (!!flags["--room"] === !!flags["--connection"])
    throw usage(
      "Say where: --room ROOM, or --connection ID with --project P or --cwd DIR.",
    );
  if (flags["--connection"] && !flags["--project"] && !flags["--cwd"])
    throw usage("With --connection, say --project P or --cwd DIR.");
  const profile = flags["--profile"] as string | undefined;
  const [harness, task] = profile ? [undefined, pos[0]] : [pos[0], pos[1]];
  if (!profile && !harness)
    throw usage("Name a harness (claude, codex, …) or --profile PROFILE.");
  if (harness && !HARNESS_IDS.includes(harness)) {
    const guess = closest(harness, HARNESS_IDS);
    throw usage(
      `Unknown harness "${harness}".${guess ? ` Did you mean ${guess}?` : ""}`,
    );
  }
  if (!task)
    throw usage(
      'Give the task in quotes: agent start --room room:Ops@mac codex "Fix the flaky test".',
    );
  const prof = profile
    ? resolve(profile.includes(":") ? profile : `profile:${profile}`, ctx, [
        "profile",
      ])
    : undefined;
  let host: string;
  let where: string;
  if (flags["--room"]) {
    const room = resolve(flags["--room"] as string, ctx, ["room"]);
    host = room.host as string;
    where = short(room);
  } else {
    const c = flags["--connection"] as string;
    const rt = c.startsWith("runtime:")
      ? resolve(c, ctx, ["runtime"])
      : thingsOf("runtime").find((r) => r.id === c);
    if (!rt)
      throw new CliError(
        3,
        "not_found",
        `No connection ${c}. ls runtimes shows them.`,
      );
    host = rt.host as string;
    where = short(rt);
    if (flags["--project"]) {
      const p = resolve(flags["--project"] as string, ctx, ["project"]);
      const project = PROJECTS.find((x) => x.name === p.name);
      if (!project?.checkouts[host])
        throw new CliError(
          3,
          "refused",
          `${short(p)} has no checkout on ${host}.`,
        );
    }
  }
  if (ctx.offline.has(host))
    throw new CliError(
      3,
      "stale",
      `Host ${host} is not observed; World won't start an agent there now.`,
    );
  const using = harness ?? (prof?.record.harness as string);
  const id = `a-${hash(args.join(" "))}`;
  const name = (flags["--name"] as string | undefined) ?? `${using}-2`;
  const clash = AGENTS.filter((a) => a.name === name);
  uncertain(ctx, `starting ${name}`, "herdr-world ls agents");
  const shortName = clash.length
    ? `agent:${id}`
    : `agent:${name}${AGENTS.some((a) => a.name === name) ? `@${host}` : ""}`;
  return {
    text: [
      `Started ${shortName} with ${using}${prof ? ` (${short(prof)})` : ""} in ${where}.`,
      `  uri     ${agentUri(id)}`,
      `  parent  ${short(agentThing(me))} (you)`,
      `  task    ${task}`,
      ...(clash.length
        ? [
            `  note    agent:${name} now names ${clash.length + 1} agents; use ${shortName} to be sure.`,
          ]
        : []),
      `Not waiting for it to be ready. Next: herdr-world agent wait ${shortName} --until ready`,
      "Prototype: nothing was started, so ls agents won't show it.",
    ].join("\n"),
    result: {
      agent: shortName,
      uri: agentUri(id),
      parent: short(agentThing(me)),
      where,
      harness: using,
    },
  };
}
