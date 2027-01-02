// Talk and step 2 words of the prototype: ask, result, open and the
// check-only words. Split from handlers.ts to keep files small.
import { ASKS, type Ask } from "./data.ts";
import {
  agentThing,
  CliError,
  type Ctx,
  closest,
  resolve,
  short,
  type Thing,
} from "./names.ts";
import type { Word } from "./verbs.ts";

import {
  agentOf,
  byId,
  hash,
  ls,
  nameOf,
  parse,
  type Reply,
  requireCaller,
  seconds,
  uncertain,
} from "./handlers.ts";

function askThing(typed: string | undefined, ctx: Ctx, verb: string): Ask {
  if (!typed)
    throw new CliError(
      2,
      "usage",
      `${verb} needs the ask: ${verb} ask:q-8e4k.`,
    );
  return resolve(typed, ctx, ["ask"]).record as unknown as Ask;
}

/**
 * The made-up answer. With offered options the answer is exactly one of them:
 * the option the agent's usual reply mentions, else the first option.
 */
function simulatedAnswer(q: { to?: string; options?: string[] }): string {
  const said = q.to ? byId(q.to).answers : undefined;
  if (q.options?.length) {
    const lower = said?.toLowerCase() ?? "";
    return (
      q.options.find((o) => lower.includes(o.toLowerCase())) ??
      (q.options[0] as string)
    );
  }
  return said ?? "Yes.";
}

export function ask(rest: string[], ctx: Ctx): Reply {
  const [sub, ...args] = rest;
  if (sub === "answer") {
    const me = requireCaller(ctx);
    const { pos } = parse("ask answer", args, []);
    const q = askThing(pos[0], ctx, "ask answer");
    if (pos[1] === undefined)
      throw new CliError(
        2,
        "usage",
        'ask answer needs the text: ask answer ask:q-8e4k "staging".',
      );
    if (q.state !== "open")
      throw new CliError(
        3,
        "refused",
        `ask:${q.id} is ${q.state}${q.answeredBy ? ` by ${q.answeredBy}` : ""}; there is nothing to answer.`,
      );
    if (q.from === me.id)
      throw new CliError(
        3,
        "refused",
        `You asked ask:${q.id}; the asker never answers their own question.`,
      );
    if (q.ownerOnly)
      throw new CliError(
        3,
        "refused",
        `ask:${q.id} is --owner-only: only the owner may answer it, in Needs you.`,
      );
    if (q.to && q.to !== me.id)
      throw new CliError(
        3,
        "refused",
        `ask:${q.id} was put to ${nameOf(q.to)}; only that agent or the owner may answer.`,
      );
    if (q.options && !q.options.includes(pos[1]))
      throw new CliError(
        3,
        "refused",
        `ask:${q.id} takes one of: ${q.options.join(", ")}.`,
      );
    return {
      text: `Answered ask:${q.id}: ${pos[1]}. ${nameOf(q.from)} gets it in its terminal. (Prototype: nothing stored.)`,
      result: { ask: `ask:${q.id}`, answer: pos[1] },
    };
  }
  if (sub === "withdraw") {
    const me = requireCaller(ctx);
    const { pos, flags } = parse("ask withdraw", args, ["--key"]);
    const q = flags["--key"]
      ? ASKS.find((x) => x.key === flags["--key"] && x.from === me.id)
      : askThing(pos[0], ctx, "ask withdraw");
    if (!q)
      throw new CliError(
        3,
        "not_found",
        `You have no open ask with --key ${flags["--key"]}.`,
      );
    if (q.from !== me.id)
      throw new CliError(
        3,
        "refused",
        `ask:${q.id} is ${nameOf(q.from)}'s; you can withdraw only your own.`,
      );
    if (q.state !== "open")
      throw new CliError(3, "refused", `ask:${q.id} is already ${q.state}.`);
    return {
      text: `Withdrew ask:${q.id}. It leaves Needs you. (Prototype: nothing stored.)`,
      result: { ask: `ask:${q.id}`, state: "withdrawn" },
    };
  }
  if (sub === "wait") {
    const { pos, flags } = parse("ask wait", args, ["--timeout"]);
    const q = askThing(pos[0], ctx, "ask wait");
    const limit = flags["--timeout"] ? (flags["--timeout"] as string) : "10m";
    seconds(limit);
    if (q.state === "answered")
      return {
        text: `ask:${q.id} answered by ${q.answeredBy}: ${q.answer}`,
        result: { ask: `ask:${q.id}`, answer: q.answer },
      };
    if (q.state === "withdrawn")
      throw new CliError(3, "refused", `ask:${q.id} was withdrawn.`);
    if (!q.to)
      throw new CliError(
        5,
        "timeout",
        `No answer to ask:${q.id} after ${limit} (simulated). Nothing changed; it stays open in Needs you.`,
      );
    return {
      text: `ask:${q.id} answered by ${nameOf(q.to)} (simulated): ${simulatedAnswer(q)}`,
      result: { ask: `ask:${q.id}`, answer: simulatedAnswer(q) },
    };
  }
  const { pos, flags } = parse(
    "ask",
    rest,
    ["--to", "--options", "--key", "--timeout"],
    ["--owner-only", "--wait"],
  );
  const question = pos.join(" ").trim();
  if (!question)
    throw new CliError(
      2,
      "usage",
      'ask needs a question in quotes: ask "Merge PR 12 now?" (help ask).',
    );
  if (flags["--to"] && flags["--owner-only"])
    throw new CliError(
      2,
      "usage",
      "--to and --owner-only don't go together: an --owner-only question goes to the owner. Drop one.",
    );
  const options =
    typeof flags["--options"] === "string"
      ? flags["--options"].split(",")
      : undefined;
  const me = ctx.caller;
  const key = flags["--key"] as string | undefined;
  const repeat = key
    ? ASKS.find((x) => x.key === key && x.state === "open" && x.from === me?.id)
    : undefined;
  const id = repeat?.id ?? `q-${hash(question)}`;
  const wait = flags["--wait"] === true;
  if (!flags["--to"]) {
    const head = repeat
      ? `Updated your open ask:${id} (same --key) instead of adding another.`
      : `Asked the owner as ask:${id}; it shows in Needs you${flags["--owner-only"] ? " (only the owner may answer)" : " (any other verified agent may answer too)"}.`;
    const answer = wait
      ? `\nAnswer from the owner (simulated): ${simulatedAnswer({ ...(options ? { options } : {}) })}`
      : "";
    return {
      text: `${head}${answer}`,
      result: {
        ask: `ask:${id}`,
        recorded: true,
        ...(wait
          ? { answer: simulatedAnswer({ ...(options ? { options } : {}) }) }
          : {}),
      },
    };
  }
  const asker = requireCaller(ctx);
  const target = resolve(flags["--to"] as string, ctx, ["agent"]);
  const a = agentOf(target);
  if (a.id === asker.id)
    throw new CliError(3, "refused", "You can't put a question to yourself.");
  const notDelivered = target.stale
    ? `host ${target.host} is not observed`
    : a.status === "blocked"
      ? `${short(target)} is waiting on ${a.blockedOn}`
      : a.blockedOn
        ? `${short(target)} has ${a.blockedOn}`
        : undefined;
  if (notDelivered)
    throw new CliError(
      6,
      "not_delivered",
      `Recorded as ask:${id}, but not delivered: ${notDelivered}. It stays open in Needs you; World won't retry. The owner can answer it there.`,
      undefined,
      { ask: `ask:${id}`, recorded: true },
    );
  uncertain(
    ctx,
    `delivering ask:${id} to ${short(target)}`,
    `herdr-world show ask:${id}`,
  );
  const lines = [
    `Asked ${short(target)} as ask:${id}. Delivered once; it reads:`,
    `  [World question ask:${id} from ${short(agentThing(asker))}] ${question}${options ? ` (one of: ${options.join(", ")})` : ""}`,
    `  Answer with: herdr-world ask answer ask:${id} "TEXT"`,
  ];
  const answer = wait
    ? simulatedAnswer({ to: a.id, ...(options ? { options } : {}) })
    : undefined;
  if (answer !== undefined)
    lines.push(`Answer from ${short(target)} (simulated): ${answer}`);
  return {
    text: lines.join("\n"),
    result: {
      ask: `ask:${id}`,
      to: short(target),
      recorded: true,
      delivered: true,
      ...(answer !== undefined ? { answer } : {}),
    },
  };
}

export function result(rest: string[], ctx: Ctx): Reply {
  const { pos, flags } = parse("result", rest, ["--task", "--status", "--pr"]);
  if (!pos[0])
    throw new CliError(
      2,
      "usage",
      'result needs a summary: result "Login fix rebased" --task T-31.',
    );
  if (!flags["--task"])
    throw new CliError(
      2,
      "usage",
      "result needs --task ID: the task ID you were handed.",
    );
  const status = (flags["--status"] as string | undefined) ?? "done";
  if (!["done", "blocked", "failed"].includes(status))
    throw new CliError(2, "usage", "--status is done, blocked or failed.");
  const me = requireCaller(ctx);
  const id = `r-${hash(pos.join(" "))}`;
  return {
    text: `Recorded result:${id} for task ${flags["--task"]} (${status}) from ${short(agentThing(me))}. (Prototype: nothing stored.)`,
    result: { result: `result:${id}`, task: flags["--task"], status },
  };
}

export function open(rest: string[], ctx: Ctx): Reply {
  const { pos, flags } = parse(
    "open",
    rest,
    [],
    ["--chat", "--terminal", "--files", "--all", "--print"],
  );
  if (!pos[0])
    throw new CliError(
      2,
      "usage",
      "open needs a thing: open agent:builder@mac.",
    );
  const view = flags["--terminal"]
    ? "terminal"
    : flags["--files"]
      ? "files"
      : "chat";
  let things: Thing[];
  try {
    things = [resolve(pos[0], ctx)];
  } catch (error) {
    if (
      !(error instanceof CliError) ||
      error.code !== "ambiguous" ||
      !flags["--all"]
    )
      throw error;
    things = (error.matches ?? []).map((m) => resolve(m.name, ctx));
  }
  const links = things.map(
    (t) =>
      `https://world.example.test/#/${t.kind}/${encodeURIComponent(t.id)}?view=${view}`,
  );
  return {
    text: flags["--print"]
      ? links.join("\n")
      : things
          .map(
            (t) =>
              `Would open the ${view} of ${short(t)} in your browser (the prototype opens nothing).`,
          )
          .join("\n"),
    result: { links },
  };
}

const FACTS = [
  "name",
  "colour",
  "status",
  "pinned",
  "look",
  "interest",
  "doing",
  "parent",
  "checkout",
  "pr",
];

/** Step 2 words that change things: check names and facts, then say what World would do. */
export function checkOnly(w: Word, rest: string[], ctx: Ctx): Reply {
  const [sub] = rest;
  if (
    w.subs &&
    w.group === "This computer" &&
    (!sub || !w.subs.includes(sub)) &&
    w.word !== "update" &&
    w.word !== "doctor"
  ) {
    const guess = sub ? closest(sub, w.subs) : undefined;
    throw new CliError(
      2,
      "usage",
      `${w.word} takes ${w.subs.join(", ")}.${guess ? ` Did you mean ${w.word} ${guess}?` : ""}`,
    );
  }
  if (w.subs && w.group === "Kinds" && (!sub || !w.subs.includes(sub))) {
    const guess = sub ? closest(sub, w.subs) : undefined;
    throw new CliError(
      2,
      "usage",
      `${w.word} takes ${w.subs.join(", ")}.${guess ? ` Did you mean ${w.word} ${guess}?` : ""}`,
    );
  }
  if (
    sub === "ls" &&
    ["card", "memory", "group", "host", "harness", "runtime"].includes(w.word)
  )
    return ls(
      [
        w.word === "memory"
          ? "memory"
          : `${w.word === "card" ? "card" : w.word}s`,
      ],
      ctx,
    );
  let would: string;
  if (w.word === "set") {
    const { pos } = parse("set", rest, []);
    const [target, ...pairs] = pos;
    if (!target || pairs.length === 0)
      throw new CliError(
        2,
        "usage",
        'set needs a thing and FACT=VALUE: set @me doing="Checking the login fix".',
      );
    const t = resolve(target, ctx);
    for (const pair of pairs) {
      const [fact = "", value] = pair.split(/=(.*)/s);
      if (!FACTS.includes(fact) || value === undefined) {
        const guess = closest(fact, FACTS);
        throw new CliError(
          2,
          "usage",
          `"${pair}" is not FACT=VALUE with a known fact.${guess ? ` Did you mean ${guess}=…?` : ""} Facts: ${FACTS.join(", ")}.`,
        );
      }
      if (fact === "parent") resolve(value, ctx, ["agent"]);
      if (fact === "pr" && value.includes(":")) resolve(value, ctx, ["pr"]);
    }
    uncertain(
      ctx,
      `setting ${pairs.join(" ")} on ${short(t)}`,
      `herdr-world show ${short(t)}`,
    );
    would = `send a world.command setting ${pairs.join(" ")} on ${short(t)}, checked against the value you last saw, to ${t.kind === "agent" || t.kind === "room" || t.kind === "desk" ? "its runtime on its own connection" : "World's store"}`;
  } else if (w.word === "move") {
    const { pos, flags } = parse("move", rest, ["--to", "--onto"], ["--last"]);
    if (!pos[0])
      throw new CliError(
        2,
        "usage",
        "move needs a desk or agent: move desk:test@local --to room:Ops@local.",
      );
    const t = resolve(pos[0], ctx, ["desk", "agent"]);
    const dests = ["--to", "--onto", "--last"].filter((f) => flags[f]);
    if (dests.length !== 1)
      throw new CliError(
        2,
        "usage",
        "Say one of --to ROOM, --onto DESK or --last.",
      );
    const dest = flags["--to"]
      ? short(resolve(flags["--to"] as string, ctx, ["room"]))
      : flags["--onto"]
        ? short(resolve(flags["--onto"] as string, ctx, ["desk"]))
        : "the end of its room";
    would = `move ${short(t)} to ${dest} on its own connection`;
  } else if (w.word === "undo") {
    if (!rest[0])
      throw new CliError(
        2,
        "usage",
        "undo needs a change: undo change:c-91 (ls changes).",
      );
    const t = resolve(rest[0], ctx, ["change"]);
    would = `undo ${short(t)}: ${(t.record as { what: string }).what}`;
  } else {
    for (const arg of rest.slice(1))
      if (/^[a-z-]+:|^@me$/.test(arg) && !arg.includes("://"))
        resolve(arg, ctx);
    would = `${w.word} ${rest.join(" ")}: ${w.does}`.replace(/\s+:/, ":");
  }
  const step = w.lines[0]?.step;
  const when = step
    ? `"${w.word}" is a step ${step} word`
    : `"${w.word}" works today as it is`;
  const where =
    w.group === "This computer"
      ? " It acts on this computer, so the prototype never runs it."
      : " The prototype changed nothing.";
  return {
    text: `Prototype: ${when}. Your names and facts check out. In World this would ${would}.${where}`,
    result: { prototype: "not simulated", step: step ?? null, would },
  };
}
