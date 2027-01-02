// Help for the CLI prototype, generated only from the verb list (verbs.ts).
import { KINDS } from "./names.ts";
import { GROUPS, type Line, REPLY_TEXT, type Word, WORDS } from "./verbs.ts";

const WIDTH = 78;

function wrap(text: string, indent: number, first = indent): string[] {
  const out: string[] = [];
  let line = " ".repeat(first);
  let fresh = true;
  for (const piece of text.split(" ")) {
    if (!fresh && line.length + 1 + piece.length > WIDTH) {
      out.push(line);
      line = " ".repeat(indent);
      fresh = true;
    }
    line += (fresh ? "" : " ") + piece;
    fresh = false;
  }
  out.push(line);
  return out;
}

function argRows(args: Word["args"]): string[] {
  const out: string[] = [];
  for (const arg of args) {
    const head = `  ${arg.name}`;
    if (head.length < 17) {
      const [first, ...rest] = wrap(arg.does, 18);
      out.push(`${head.padEnd(18)}${(first ?? "").trimStart()}`, ...rest);
    } else {
      out.push(head, ...wrap(arg.does, 18));
    }
  }
  return out;
}

function replies(word: Word): string {
  return `Replies: ${Object.entries(word.replies)
    .map(([code, text]) => `${code} ${text}`)
    .join(" · ")}.`;
}

export function helpTop(): string {
  const out = [
    "herdr-world: World's command line. PROTOTYPE with made-up data (help prototype).",
    "You type a verb, then the thing it acts on, then any facts:",
    "  herdr-world VERB THING [FACT=VALUE | --flag value ...]",
  ];
  for (const group of GROUPS) {
    out.push("", group);
    for (const w of WORDS.filter((x) => x.group === group))
      out.push(
        ...wrap(w.does, 14).map((l, i) =>
          i === 0 ? `  ${w.word.padEnd(11)} ${l.trimStart()}` : l,
        ),
      );
  }
  out.push(
    "",
    "One verb: help VERB or VERB --help (help agent send, help ask --owner-only).",
    "Words: help names · help replies · help kinds. Prototype: help tree · help prototype.",
  );
  return out.join("\n");
}

const firstToken = (name: string) => name.split(" ")[0] ?? name;

/** `help WORD [SUB] [--flag]`: one verb, one screen. */
export function helpWord(w: Word, sub?: string, flagName?: string): string {
  if (flagName) {
    const arg = w.args.find((a) => firstToken(a.name) === flagName);
    if (!arg)
      return `${w.word} has no ${flagName}. Its options: ${w.args
        .map((a) => firstToken(a.name))
        .filter((n) => n.startsWith("--"))
        .join(", ")}.`;
    const out = [`${w.word} ${arg.name}`, ...wrap(arg.does, 2)];
    if (w.who) out.push("", ...wrap(w.who, 0));
    return out.join("\n");
  }
  const line: Line | undefined = sub
    ? w.lines.find((l) => l.synopsis.startsWith(`${w.word} ${sub}`))
    : undefined;
  const title = line
    ? `${w.word} ${sub}: ${line.does ?? w.does}`
    : `${w.word}: ${w.does}`;
  const out = [...wrap(title, 0), ...wrap(w.when, 0)];
  if (w.whenNot) out.push(...wrap(w.whenNot, 0));
  out.push("");
  const usage = line
    ? [line.synopsis]
    : (w.usage ?? w.lines.map((l) => l.synopsis));
  for (const u of usage) out.push(...wrap(`herdr-world ${u}`, 6, 2));
  const args = line
    ? w.args.filter((a) => line.synopsis.includes(firstToken(a.name)))
    : w.args;
  if (args.length) out.push("", ...argRows(args));
  if (w.who && !line) out.push("", ...wrap(w.who, 0));
  out.push(
    "",
    "Example:",
    `  ${line?.example ?? w.example}`,
    "",
    ...wrap(replies(w), 0),
  );
  if (w.seeAlso) out.push(`See also: ${w.seeAlso.join(", ")}.`);
  const marks = (line ? [line] : w.lines)
    .map((l) => (l.step ? `step ${l.step}` : "works today"))
    .filter((v, i, a) => a.indexOf(v) === i);
  out.push(`(Design status: ${marks.join(", ")}.)`);
  return out.join("\n");
}

const KIND_TEXT: Record<string, string> = {
  agent: "an agent in a desk, on any connected computer",
  desk: "a tab or terminal where an agent or shell runs",
  room: "a workspace holding desks",
  host: "a computer World is connected to, by its label",
  runtime: "Herdr or herdr-core on one computer",
  project: "a repository; project:NAME@host is its checkout there",
  group: "a named group of agents (was: Pod, Team)",
  ask: "a question to the owner or an agent",
  result: "how a handed-over task ended",
  change: "one entry in World's history",
  card: "a document or link on the Board",
  memory: "a harness memory file",
  harness: "an agent program World integrates (claude, codex, …)",
  profile: "a saved way to start an agent",
  pr: "a pull request (pr:REPO#N or its URL)",
  release: "a release (release:REPO#TAG or its URL)",
  issue: "a tracker issue (issue:ABC-12 or its URL)",
  file: "a path on a host (file:docs/notes.md@mac)",
};

export function helpTopic(topic: string): string | undefined {
  switch (topic) {
    case "names":
      return [
        "Names: every thing has one name you can type, and ls prints it.",
        "",
        "  kind:name[@host]  agent:builder@mac · room:Ops@local · group:reviewers",
        "  @me               you: your verified agent, or your desk",
        "  kind:ID           agent:a-7q2c · ask:q-7f3a (survives renames)",
        "  a locator         agent://w-k3m9p2xa.world.internal/a-7q2c, a pull request",
        "                    URL, a remote URL, a path",
        "",
        ...wrap(
          "@host is World's label for a connection (ls hosts), never a hostname. Add it only when the name is on two computers. World-wide things (groups, asks, results, changes, cards) take no @host.",
          0,
        ),
        ...wrap(
          "A name that matches several things is refused with every match listed; World never guesses. While a host can't be observed, a name without @host is refused too: the listing can't prove it is unique.",
          0,
        ),
        ...wrap(
          "Locators holding private hosts, user names or paths (SSH targets, paths, private remotes) are shown only to you on this computer, never published or sent anywhere. Share the short name.",
          0,
        ),
      ].join("\n");
    case "replies":
      return [
        "Replies: every command answers the same way.",
        ...wrap(
          'On a terminal: plain lines. With --json, or when the output is piped: one JSON envelope {ok, code, error, actor, result}; exit 7 adds outcome: "uncertain" and the attempt.',
          0,
        ),
        "",
        ...Object.entries(REPLY_TEXT).flatMap(([code, text]) =>
          wrap(text, 4).map((l, i) =>
            i === 0 ? `  ${code} ${l.trimStart()}` : l,
          ),
        ),
      ].join("\n");
    case "kinds":
      return [
        "Kinds: the first part of every name (kind:name). ls KINDs lists them.",
        "",
        ...KINDS.map((k) => `  ${k.padEnd(9)} ${KIND_TEXT[k] ?? ""}`),
      ].join("\n");
    case "tree":
      return tree();
    case "prototype":
      return [
        "This is a PROTOTYPE of the design in PR #1891, with made-up data.",
        ...wrap(
          "Nothing is real and nothing is stored: no World, Herdr or network is used, and nothing you type changes anything. Sends, starts and asks say what World would do; a second command doesn't see the first one's effect.",
          0,
        ),
        ...wrap(
          "You are agent:lead@local. Step 1 words (agent ..., ask --to, ls agents, runtime ls) and read-only step 2 words (ls, show, ask wait, help) answer from the data. Other step 2 words check your names and facts, then say what they would do.",
          0,
        ),
        "",
        "Switches (environment variables, for trying rare states):",
        "  HWP_SCENARIO=mac-offline   mac can't be observed: stale rows, incomplete lists",
        "  HWP_SCENARIO=lost-reply    replies to send, start and ask --to get lost (exit 7)",
        "  HWP_SCENARIO=unverified    World can't verify who you are (@me refused)",
        "  HWP_AS=agent:tester@local  act as another agent (try answering asks)",
        "  HWP_RELEASE=R+1            old names refuse (exit 2); R+2: they are gone",
        "  (Several scenarios: HWP_SCENARIO=mac-offline,lost-reply.)",
        "",
        'Try: ls · agent read agent:builder · ask --to agent:builder@mac "Safe to push?" --wait',
      ].join("\n");
    default:
      return undefined;
  }
}

function tree(): string {
  const out = [
    "The design's tree. Marks: = same, ~ changed, + new; the number is the build step.",
  ];
  for (const group of GROUPS) {
    out.push("", group);
    for (const w of WORDS.filter((x) => x.group === group))
      for (const l of w.lines) {
        const mark = `${l.mark} ${l.step ?? " "}`;
        const body = `${mark}  ${l.synopsis}`;
        out.push(l.comment ? `${body.padEnd(44)} ${l.comment}` : body);
      }
  }
  out.push(
    "",
    ...wrap(
      "In this prototype: step 1 and read-only words answer from made-up data; the rest check what you type and say what World would do.",
      0,
    ),
  );
  return out.join("\n");
}
