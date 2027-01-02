#!/usr/bin/env bun
// PROTOTYPE of World's unified CLI (design: PR #1891). Made-up data only:
// it never talks to World, Herdr, the network or any file. Throwaway code,
// not product code; do not import it anywhere.
import { AGENTS, ME } from "./data.ts";
import { agent, ls, type Reply, show } from "./handlers.ts";
import { ask, checkOnly, open, result } from "./talk.ts";
import { helpTop, helpTopic, helpWord } from "./help.ts";
import {
  agentThing,
  CliError,
  type Ctx,
  closest,
  type Exit,
  KINDS,
  resolve,
  short,
  thingsOf,
} from "./names.ts";
import { OLD, WORDS, word } from "./verbs.ts";

function context(): Ctx {
  const scenario = new Set(
    (process.env.HWP_SCENARIO ?? "").split(",").map((s) => s.trim()),
  );
  const release = process.env.HWP_RELEASE;
  const ctx: Ctx = {
    caller: AGENTS.find((a) => a.id === ME) ?? null,
    offline: new Set(scenario.has("mac-offline") ? ["mac"] : []),
    lostReply: scenario.has("lost-reply"),
    release: release === "R+1" || release === "R+2" ? release : "R",
    notices: [],
  };
  if (scenario.has("unverified")) ctx.caller = null;
  else if (process.env.HWP_AS) {
    const t = resolve(process.env.HWP_AS, { ...ctx, offline: new Set() }, [
      "agent",
    ]);
    ctx.caller = AGENTS.find((a) => a.id === t.id) ?? null;
  }
  return ctx;
}

const TOPICS = ["names", "replies", "kinds", "tree", "prototype"];
const wordNames = () => WORDS.map((w) => w.word);

function help(args: string[]): string {
  const [first, second, third] = args;
  if (!first) return helpTop();
  const topic = helpTopic(first);
  if (topic) return topic;
  const w = word(first);
  if (!w) {
    const guess = closest(first, [...wordNames(), ...TOPICS]);
    throw new CliError(
      2,
      "usage",
      `No verb or topic "${first}".${guess ? ` Did you mean help ${guess}?` : ""} help lists them.`,
    );
  }
  if (second?.startsWith("--")) return helpWord(w, undefined, second);
  if (second && third?.startsWith("--")) return helpWord(w, undefined, third);
  return helpWord(w, second);
}

/** Old names: act with a notice in R, refuse in R+1, unknown in R+2. */
function oldName(argv: string[], ctx: Ctx): string[] {
  const words = argv.filter((a) => !a.startsWith("--"));
  const match = OLD.filter((o) => o.old.every((w, i) => words[i] === w)).sort(
    (a, b) => b.old.length - a.old.length,
  )[0];
  if (!match || ctx.release === "R+2") return argv;
  let skipped = 0;
  const rest = argv.filter((a) => {
    if (skipped < match.old.length && a === match.old[skipped]) {
      skipped++;
      return false;
    }
    return true;
  });
  const typed = match.old.join(" ");
  if (ctx.release === "R+1")
    throw new CliError(
      2,
      "usage",
      `"${typed}" no longer works; use "${match.now}" instead.`,
      undefined,
      { use: match.now },
    );
  ctx.notices.push(
    `herdr-world: "${typed}" is now "${match.now}"; the old name stops working in the next release (R+1).`,
  );
  return match.to(rest);
}

function run(argv: string[], ctx: Ctx): Reply {
  const [verb, ...rest] = argv;
  if (!verb)
    return {
      text: `Bare herdr-world runs the server (serve); the prototype shows help instead.\n\n${helpTop()}`,
      result: null,
    };
  switch (verb) {
    case "ls":
      return ls(rest, ctx);
    case "show":
      return show(rest, ctx);
    case "agent":
      return agent(rest, ctx);
    case "ask":
      return ask(rest, ctx);
    case "result":
      return result(rest, ctx);
    case "open":
      return open(rest, ctx);
    case "runtime":
      if (rest[0] === "ls") return ls(["runtimes"], ctx);
      break;
    case "host":
      if (rest[0] === "ls") return ls(["hosts"], ctx);
      break;
    case "harness":
      if (rest[0] === "ls") return ls(["harnesses"], ctx);
      break;
  }
  const w = word(verb);
  if (!w) {
    const guess = closest(verb, wordNames());
    throw new CliError(
      2,
      "usage",
      `Unknown command "${verb}".${guess ? ` Did you mean ${guess}?` : ""} help lists every verb.`,
    );
  }
  return checkOnly(w, rest, ctx);
}

// ---------- shell completion (reads the verb list and the made-up names) ----

function candidates(line: string): string[] {
  const words = line.split(/\s+/).slice(1);
  const prefix = words.pop() ?? "";
  const [first, second] = words;
  const flagsOf = (name: string) =>
    (word(name)?.args ?? [])
      .map((a) => a.name.split(" ")[0] ?? "")
      .filter((n) => n.startsWith("--"));
  if (words.length === 0) return [...wordNames(), "--json", "--help"];
  if (first === "help")
    return words.length === 1
      ? [...wordNames(), ...TOPICS]
      : (word(second ?? "")?.subs ?? []);
  if (first === "ls" && words.length === 1)
    return [
      "hosts",
      "runtimes",
      "rooms",
      "desks",
      "agents",
      "cards",
      "asks",
      "results",
      "changes",
      "projects",
      "memory",
      "harnesses",
      "profiles",
      "groups",
    ];
  const w = word(first ?? "");
  if (w?.subs && words.length === 1 && !prefix.startsWith("--")) return w.subs;
  if (prefix.startsWith("--"))
    return [...flagsOf(first ?? ""), "--json", "--help"];
  const last = words[words.length - 1];
  if (
    first === "agent" &&
    second === "start" &&
    !last?.startsWith("--") &&
    words.length > 2
  )
    return [
      "claude",
      "codex",
      "kimi",
      "grok",
      "pi",
      "omp",
      "muse",
      "antigravity",
    ];
  if (last === "--until") return ["settled", "ready", "idle", "done", "output"];
  const kind =
    last === "--room" || (last === "--to" && first === "move")
      ? "room"
      : last === "--onto"
        ? "desk"
        : last === "--to" || first === "agent"
          ? "agent"
          : first === "ask" &&
              second !== undefined &&
              ["answer", "withdraw", "wait"].includes(second)
            ? "ask"
            : first === "undo"
              ? "change"
              : undefined;
  const colon = prefix.indexOf(":");
  if (colon > 0) {
    const k = prefix.slice(0, colon);
    return thingsOf(k)
      .map((t) => short(t))
      .filter((n, i, a) => a.indexOf(n) === i);
  }
  if (kind) {
    const names = thingsOf(kind).map((t) => short(t));
    return [...new Set([...(kind === "agent" ? ["@me"] : []), ...names])];
  }
  return ["@me", ...KINDS.map((k) => `${k}:`)];
}

function completion(shell: string | undefined, name: string): string {
  if (shell === "bash")
    return `# ${name} completion (prototype). Load with: source <(${name} completion bash)
_${name.replace(/\W/g, "_")}() {
  local line="\${COMP_LINE:0:\${COMP_POINT}}"
  local cur="\${line##* }"
  local IFS=$'\\n'
  COMPREPLY=( $(compgen -W "$(${name} __complete "$line")" -- "$cur") )
  if [[ "$cur" == *:* ]]; then
    local p="\${cur%"\${cur##*:}"}" i
    for i in "\${!COMPREPLY[@]}"; do COMPREPLY[$i]="\${COMPREPLY[$i]#"$p"}"; done
  fi
  if [[ \${#COMPREPLY[@]} -eq 1 && "\${COMPREPLY[0]}" == *: ]]; then compopt -o nospace; fi
}
complete -F _${name.replace(/\W/g, "_")} ${name}
`;
  if (shell === "zsh")
    return `# ${name} completion (prototype). Load with: source <(${name} completion zsh)
_${name.replace(/\W/g, "_")}() {
  local -a c
  c=("\${(@f)$(${name} __complete "\${(j: :)words[1,CURRENT-1]} \${PREFIX}")}")
  compadd -Q -S ' ' -- "\${c[@]}"
}
compdef _${name.replace(/\W/g, "_")} ${name}
`;
  throw new CliError(
    2,
    "usage",
    shell === "fish"
      ? "fish completion is in the design but not in this prototype; bash and zsh work."
      : "completion takes bash, zsh or fish.",
  );
}

// ---------- reply shape ----------

function main(raw: string[]): Exit {
  const asJson = raw.includes("--json") || !process.stdout.isTTY;
  let argv = raw.filter((a) => a !== "--json");
  const ctx = context();
  const name = process.env.HWP_NAME ?? "hwp";
  try {
    if (argv[0] === "__complete") {
      process.stdout.write(`${candidates(argv[1] ?? "").join("\n")}\n`);
      return 0;
    }
    if (argv[0] === "completion") {
      process.stdout.write(completion(argv[1], name));
      return 0;
    }
    const wantsHelp = argv.includes("--help") || argv.includes("-h");
    if (argv[0] === "help" || wantsHelp) {
      const args =
        argv[0] === "help"
          ? argv.slice(1)
          : argv.filter((a) => a !== "--help" && a !== "-h");
      process.stdout.write(`${help(args)}\n`);
      return 0;
    }
    argv = oldName(argv, ctx);
    const reply = run(argv, ctx);
    for (const n of ctx.notices) process.stderr.write(`${n}\n`);
    const actor = ctx.caller
      ? { label: short(agentThing(ctx.caller)), verified: true }
      : { label: "unverified caller", verified: false };
    if (asJson)
      process.stdout.write(
        `${JSON.stringify({ ok: true, actor, result: reply.result, ...reply.extra, prototype: true }, null, 2)}\n`,
      );
    else process.stdout.write(`${reply.text}\n`);
    return reply.exit ?? 0;
  } catch (error) {
    if (!(error instanceof CliError)) throw error;
    for (const n of ctx.notices) process.stderr.write(`${n}\n`);
    if (asJson) {
      const actor = ctx.caller
        ? { label: short(agentThing(ctx.caller)), verified: true }
        : { label: "unverified caller", verified: false };
      process.stdout.write(
        `${JSON.stringify({ ok: error.exit === 6, code: error.code, error: error.message, actor, ...(error.matches ? { matches: error.matches } : {}), ...error.extra, prototype: true }, null, 2)}\n`,
      );
    } else {
      const label =
        {
          1: "unavailable",
          2: "usage",
          3: "refused",
          5: "timed out",
          6: "not delivered",
          7: "uncertain",
        }[error.exit as 1 | 2 | 3 | 5 | 6 | 7] ?? "error";
      const out = error.exit === 6 ? process.stdout : process.stderr;
      out.write(`${label}: ${error.message}\n`);
      for (const m of error.matches ?? [])
        out.write(`  ${m.name.padEnd(22)} ${m.locator}\n`);
    }
    return error.exit;
  }
}

process.exitCode = main(process.argv.slice(2));
