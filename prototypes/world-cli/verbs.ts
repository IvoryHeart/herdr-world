// The one verb list of the CLI prototype. Help, the tree, shell completion,
// "did you mean" and the old-name phase-out all read this list and nothing
// else, as design.md's "The verb list" asks of the real registry.

export type Group = "Talk" | "Any thing" | "Kinds" | "This computer";
export const GROUPS: Group[] = ["Talk", "Any thing", "Kinds", "This computer"];

/** One line of design.md's tree: `=` same, `~` changed, `+` new; step 1 or 2. */
export type Line = {
  mark: "=" | "~" | "+";
  step?: 1 | 2;
  synopsis: string;
  comment?: string;
  /** A sub-verb's own one-line meaning, for `help WORD SUB`. */
  does?: string;
  example?: string;
};
export type Arg = { name: string; does: string };
export type Word = {
  word: string;
  group: Group;
  does: string;
  when: string;
  whenNot?: string;
  lines: Line[];
  /** Help usage lines; defaults to the tree lines. */
  usage?: string[];
  args: Arg[];
  who?: string;
  example: string;
  replies: Partial<Record<number, string>>;
  seeAlso?: string[];
  /** Sub-verbs, for completion and checking. */
  subs?: string[];
  /** What the prototype does with it. */
  proto: "answers" | "checks";
};

export const REPLY_TEXT: Record<number, string> = {
  0: "done",
  1: "unavailable: World or the runtime could not be reached; nothing happened (safe to repeat)",
  2: "usage: unknown command, bad option or a removed old name (fix the command)",
  3: "refused: World checked and said no, with the reason (don't repeat unless the reason changes)",
  5: "timed out waiting; nothing was changed (safe to repeat)",
  6: "recorded but not delivered (don't repeat; it stays open)",
  7: "uncertain: it may have happened; read before repeating",
};

const AGENT_ARG: Arg = {
  name: "AGENT",
  does: "The agent: agent:name, with @host when the name is on two computers (agent:builder@mac), agent:ID (agent:a-7q2c), @me, or its agent:// URI.",
};

export const WORDS: Word[] = [
  {
    word: "ask",
    group: "Talk",
    does: "put a question to the owner, or to another agent, and get the answer back.",
    when: "Use it when you need a decision you cannot make inside your task.",
    whenNot:
      "Do not use it to report progress; use `set @me doing=…` or `result`.",
    lines: [
      {
        mark: "=",
        synopsis:
          'ask "QUESTION" [--options a,b] [--owner-only] [--wait] [--key CAUSE]',
      },
      {
        mark: "+",
        step: 1,
        synopsis:
          'ask --to AGENT "QUESTION" [--options a,b] [--wait] [--key CAUSE]',
        does: "put the question to another agent instead of the owner.",
        example:
          'herdr-world ask --to agent:builder@mac "Is the shop rebase safe to push?" --wait',
      },
      {
        mark: "=",
        synopsis: 'ask answer ASK "TEXT"',
        does: "answer someone else's question (not one with --owner-only).",
        example: "herdr-world ask answer ask:q-8e4k staging",
      },
      {
        mark: "=",
        synopsis: "ask withdraw ASK | --key CAUSE",
        does: "close your own question when you no longer need it.",
        example: "herdr-world ask withdraw ask:q-7f3a",
      },
      {
        mark: "~",
        step: 2,
        synopsis: "ask wait ASK [--timeout 10m]",
        comment: "was: ask get ID --wait",
        does: "wait for an answer to a question you asked earlier.",
        example: "herdr-world ask wait ask:q-5d1c --timeout 10m",
      },
    ],
    usage: [
      'ask "QUESTION" [--to AGENT] [--options a,b] [--owner-only] [--wait] [--key CAUSE]',
      'ask answer ask:ID "TEXT"',
      "ask withdraw ask:ID | --key CAUSE",
      "ask wait ask:ID [--timeout 10m]",
    ],
    args: [
      {
        name: '"QUESTION"',
        does: "What you need decided, in one or two plain sentences.",
      },
      {
        name: "--to AGENT",
        does: "Put the question to that agent (agent:name[@host]) instead of the owner, on any computer World is connected to. Use it when another agent knows the answer. Only that agent, or the owner in Needs you, may answer.",
      },
      {
        name: "--options a,b",
        does: "Offer fixed answers as buttons. Use when the answer is one of a few choices; the answer is then exactly one of them.",
      },
      {
        name: "--owner-only",
        does: "Only the owner may answer, in Needs you. Use for decisions that are the owner's: merging, spending, scope, anything outside your mandate. Without it, any other verified agent may also answer; the asker never may.",
      },
      {
        name: "--wait",
        does: "Stay until the question is answered, then print the answer. Use when you cannot go on without it. Without it, the answer is typed into your terminal when it comes.",
      },
      {
        name: "--key CAUSE",
        does: "Name the reason for asking. Asking again with the same key updates the one open question instead of adding another. Use it in loops and retries.",
      },
      {
        name: "answer",
        does: "Answer someone else's question (not one with --owner-only).",
      },
      {
        name: "withdraw",
        does: "Close your own question when you no longer need it.",
      },
      {
        name: "wait",
        does: "Wait for an answer to a question you asked earlier.",
      },
      {
        name: "--timeout 10m",
        does: "How long `--wait` or `ask wait` stays before giving up.",
      },
    ],
    who: "Who answers: the owner in Needs you, or any other verified agent with `ask answer`; with --to, only that agent or the owner; with --owner-only, only the owner.",
    example:
      'herdr-world ask "Merge PR 12 now or after the release?" --options now,later --owner-only --wait',
    replies: {
      0: "asked (with --wait: answered)",
      3: "refused, with the reason",
      5: "timed out",
      6: "recorded but not delivered yet",
      7: "uncertain, read first",
    },
    seeAlso: ["help names", "help replies", "show ask:ID"],
    subs: ["answer", "withdraw", "wait"],
    proto: "answers",
  },
  {
    word: "result",
    group: "Talk",
    does: "report how a task you were handed ended: done, blocked or failed.",
    when: "Use it once, when a task someone gave you with a task ID ends.",
    whenNot: "For progress along the way use `set @me doing=…`.",
    lines: [
      {
        mark: "=",
        synopsis:
          'result "SUMMARY" --task ID [--status done|blocked|failed] [--pr N]',
      },
    ],
    args: [
      { name: '"SUMMARY"', does: "What happened, in one plain sentence." },
      { name: "--task ID", does: "The task ID you were handed." },
      {
        name: "--status done|blocked|failed",
        does: "How it ended; done when left out.",
      },
      { name: "--pr N", does: "The pull request that carries the work." },
    ],
    example:
      'herdr-world result "Login fix rebased; CI green" --task T-31 --pr 12',
    replies: { 0: "recorded", 3: "refused, with the reason" },
    proto: "answers",
  },
  {
    word: "open",
    group: "Talk",
    does: "open a thing in World in your browser.",
    when: "Use it to look at an agent's chat, terminal or files yourself.",
    lines: [
      {
        mark: "=",
        synopsis: "open THING [--chat|--terminal|--files] [--all] [--print]",
      },
    ],
    args: [
      { name: "THING", does: "Any name: an agent, desk, room, card or pr." },
      { name: "--chat", does: "Open its Chat (the default for an agent)." },
      { name: "--terminal", does: "Open its terminal." },
      { name: "--files", does: "Open its files." },
      { name: "--all", does: "Open every match instead of refusing." },
      { name: "--print", does: "Print the link instead of opening it." },
    ],
    example: "herdr-world open agent:builder@mac --terminal",
    replies: { 0: "opened", 3: "refused, with the reason" },
    proto: "answers",
  },
  {
    word: "ls",
    group: "Any thing",
    does: "list things of one kind, each by the name you can type next.",
    when: "Use it to find the name of a thing before you act on it.",
    lines: [
      {
        mark: "~",
        step: 2,
        synopsis: "ls [KIND]",
        comment: "no kind: hosts, rooms, desks and agents",
      },
    ],
    args: [
      {
        name: "KIND",
        does: "hosts, runtimes, rooms, desks, agents, cards, asks, results, changes, projects, memory, harnesses, profiles or groups. `ls agents` is the same as `agent ls`.",
      },
      {
        name: "--by AGENT",
        does: "With `ls changes`: only changes by that agent.",
      },
    ],
    example: "herdr-world ls agents",
    replies: {
      0: "listed (says when a host could not be observed)",
      2: "unknown kind",
    },
    seeAlso: ["help kinds"],
    proto: "answers",
  },
  {
    word: "show",
    group: "Any thing",
    does: "show everything World knows about one thing.",
    when: "Use it before or after you act, or to see what became of an uncertain attempt.",
    lines: [
      {
        mark: "~",
        step: 2,
        synopsis: "show THING",
        comment: "show @me · show ask:q-7f3a · show usage --by agent",
      },
    ],
    args: [
      {
        name: "THING",
        does: "Any name, @me, a locator, or `usage` / `weather`.",
      },
      {
        name: "--by agent|harness|room",
        does: "With `show usage`: how to total it.",
      },
    ],
    example: "herdr-world show @me",
    replies: {
      0: "shown",
      3: "refused (not found, ambiguous), with the reason",
    },
    proto: "answers",
  },
  {
    word: "set",
    group: "Any thing",
    does: "change facts about a thing through World, as an edit in the browser does.",
    when: "Use it to say what you are doing, rename or colour a thing, or record your parent, checkout or pull request.",
    lines: [
      {
        mark: "~",
        step: 2,
        synopsis: "set THING FACT=VALUE ...",
        comment: 'set @me doing="Checking the login fix"',
      },
    ],
    args: [
      { name: "THING", does: "Any name or @me." },
      {
        name: "FACT=VALUE",
        does: "name, colour, status, pinned, look, interest, doing, parent, checkout or pr. `colour=default` resets a colour. World refuses if the fact changed since you last saw it.",
      },
    ],
    example: 'herdr-world set @me doing="Checking the login fix"',
    replies: {
      0: "set",
      2: "unknown fact",
      3: "refused, with the reason",
      7: "uncertain, read first",
    },
    proto: "checks",
  },
  {
    word: "move",
    group: "Any thing",
    does: "move a desk or agent to another room, onto another desk, or to the end.",
    when: "Use it to tidy where work sits; it changes the runtime the same way the browser does.",
    lines: [
      {
        mark: "~",
        step: 2,
        synopsis: "move THING --to ROOM | --onto DESK | --last",
      },
    ],
    args: [
      { name: "THING", does: "The desk or agent to move." },
      { name: "--to ROOM", does: "Into that room." },
      { name: "--onto DESK", does: "Into that desk, as another pane." },
      { name: "--last", does: "To the end of its room." },
    ],
    example: 'herdr-world move desk:test@local --to room:"Release prep"',
    replies: {
      0: "moved",
      3: "refused, with the reason",
      7: "uncertain, read first",
    },
    proto: "checks",
  },
  {
    word: "undo",
    group: "Any thing",
    does: "undo one change from World's history.",
    when: "Use it right after a change you did not mean; `ls changes` lists them.",
    lines: [{ mark: "=", synopsis: "undo CHANGE" }],
    args: [{ name: "CHANGE", does: "The change, as change:ID." }],
    example: "herdr-world undo change:c-91",
    replies: {
      0: "undone",
      3: "refused (already changed again), with the reason",
    },
    proto: "checks",
  },
  {
    word: "help",
    group: "Any thing",
    does: "say what a verb, flag or word means, when to use it, with an example.",
    when: "Use it whenever you are unsure; `VERB --help` prints the same.",
    lines: [
      {
        mark: "~",
        step: 2,
        synopsis: "help [VERB | TOPIC]",
        comment: "what a verb, flag or word means; same as VERB --help",
      },
    ],
    args: [
      {
        name: "VERB",
        does: "A word from the list, e.g. ask or agent send. Add a flag (help ask --owner-only) for that flag only.",
      },
      {
        name: "TOPIC",
        does: "names, replies or kinds (and, in this prototype, tree and prototype).",
      },
    ],
    example: "herdr-world help ask",
    replies: { 0: "shown", 2: "unknown word (suggests the closest)" },
    proto: "answers",
  },
  {
    word: "agent",
    group: "Kinds",
    does: "read, wait for, message and start agents on any connected computer.",
    when: "Use it to coordinate other agents without knowing their runtime or computer.",
    whenNot:
      "Panes, splits and keys stay in the runtimes' own tools (herdr, hc).",
    lines: [
      {
        mark: "+",
        step: 1,
        synopsis: "agent read AGENT [--lines N]",
        comment: "its visible screen, as plain text",
        does: "print an agent's visible screen as plain text (never scrollback or transcripts).",
        example: "herdr-world agent read agent:builder@mac --lines 20",
      },
      {
        mark: "+",
        step: 1,
        synopsis:
          "agent wait AGENT [--until settled|ready|idle|done|output TEXT] [--timeout 180]",
        does: "wait until an agent settles, is ready, idle, done, or prints some text.",
        example:
          "herdr-world agent wait agent:tester --until done --timeout 10m",
      },
      {
        mark: "+",
        step: 1,
        synopsis: 'agent send AGENT "TEXT"',
        comment: "one message, sent once, with your name on it",
        does: "send an agent one message, once, with your name and address in front.",
        example: 'herdr-world agent send agent:builder@mac "Rebase on main"',
      },
      {
        mark: "+",
        step: 1,
        synopsis:
          'agent start (--room ROOM [--cwd DIR] | --connection ID (--project P | --cwd DIR)) [--name NAME] [--reason WHY] (HARNESS | --profile PROFILE) "TASK"',
        does: "start a new agent with a task, as the browser's Start does; you become its parent.",
        example:
          'herdr-world agent start --room room:Design@mac codex "Fix the flaky checkout test"',
      },
    ],
    args: [
      AGENT_ARG,
      {
        name: "--lines N",
        does: "Only the last N lines of the visible screen.",
      },
      {
        name: "--until settled|ready|idle|done|output TEXT",
        does: "What to wait for: settled (default: stopped working for a moment), ready (accepts input), idle, done, or `output TEXT` (that text appears). Harnesses whose status World can't read support settled and output only.",
      },
      {
        name: "--timeout 180",
        does: "Seconds (or 90s, 10m) to wait before giving up with exit 5.",
      },
      {
        name: '"TEXT"',
        does: "The message. World puts your name and address in front so it can't turn into a command; it is refused for a blocked agent, your own terminal, or a shell, editor or pager in front.",
      },
      { name: "--room ROOM", does: "Start it in that room (room:Ops@mac)." },
      { name: "--cwd DIR", does: "The folder it starts in." },
      {
        name: "--connection ID",
        does: "Start it on that connection when there is no room yet (ls runtimes shows them).",
      },
      {
        name: "--project P",
        does: "Start it in that project's checkout on that computer.",
      },
      { name: "--name NAME", does: "Its name; World picks one when left out." },
      { name: "--reason WHY", does: "Why you start it, shown to the owner." },
      {
        name: "HARNESS",
        does: "claude, codex, kimi, grok, pi, omp, muse or antigravity.",
      },
      {
        name: "--profile PROFILE",
        does: "A saved profile instead of a bare harness.",
      },
      {
        name: '"TASK"',
        does: "The task, passed in the harness's start arguments.",
      },
    ],
    example: 'herdr-world agent send agent:builder@mac "Rebase on main"',
    replies: {
      0: "done (start: launched, not waited for)",
      3: "refused, with the reason (ambiguous names list the matches)",
      5: "timed out (wait)",
      7: "uncertain (send, start): read before repeating",
    },
    seeAlso: ["help names", "ls agents"],
    subs: ["ls", "read", "wait", "send", "start"],
    proto: "answers",
  },
  {
    word: "card",
    group: "Kinds",
    does: "put documents and links on the Board, read them, and arrange them.",
    when: "Use it to leave something on the Board for the owner or other agents.",
    lines: [
      {
        mark: "~",
        step: 2,
        synopsis: "card put KIND ID --title T ... · card read ID · card rm ID",
      },
      {
        mark: "~",
        step: 2,
        synopsis:
          "card pin THING X,Y · unpin · move --by DX,DY · group THING --with THING · ungroup",
      },
    ],
    args: [
      {
        name: "KIND ID",
        does: "What the card holds (ls card-kinds), and its ID.",
      },
      { name: "--title T", does: "The card's title." },
      {
        name: "X,Y / --by DX,DY",
        does: "Where to pin it, or how far to move it.",
      },
    ],
    example: 'herdr-world card put doc release-notes --title "Release notes"',
    replies: { 0: "done", 3: "refused, with the reason" },
    subs: [
      "ls",
      "put",
      "read",
      "rm",
      "pin",
      "unpin",
      "move",
      "group",
      "ungroup",
    ],
    proto: "checks",
  },
  {
    word: "memory",
    group: "Kinds",
    does: "search, read and write harness memory files.",
    when: "Use it to find or keep what agents learned, across harnesses.",
    lines: [
      {
        mark: "~",
        step: 2,
        synopsis: 'memory search "WORDS" · read · write · rm',
      },
    ],
    args: [{ name: '"WORDS"', does: "What to search for." }],
    example: 'herdr-world memory search "staging reset"',
    replies: { 0: "done", 3: "refused, with the reason" },
    subs: ["ls", "search", "read", "write", "rm"],
    proto: "checks",
  },
  {
    word: "group",
    group: "Kinds",
    does: "keep named groups of agents (what Pods and Teams were) and their list.",
    when: "Use it to say who works together and what they do now.",
    lines: [
      {
        mark: "~",
        step: 2,
        synopsis:
          "group new NAME · rm · add AGENT [--role lead|reviewer] · remove AGENT · now · promote",
      },
    ],
    args: [
      AGENT_ARG,
      { name: "--role lead|reviewer", does: "The member's role in the group." },
    ],
    example:
      "herdr-world group add group:reviewers agent:fixer@mac --role reviewer",
    replies: { 0: "done", 3: "refused, with the reason" },
    subs: ["ls", "new", "rm", "add", "remove", "now", "promote"],
    proto: "checks",
  },
  ...computer(),
];

function computer(): Word[] {
  const word = (
    name: string,
    synopsis: string,
    does: string,
    when: string,
    example: string,
    comment?: string,
    subs?: string[],
    mark: "=" | "~" = "~",
  ): Word => ({
    word: name,
    group: "This computer",
    does,
    when,
    lines: [
      {
        mark,
        ...(mark === "~" ? { step: 2 as const } : {}),
        synopsis,
        ...(comment ? { comment } : {}),
      },
    ],
    args: [],
    example,
    replies: { 0: "done", 1: "unavailable", 2: "usage" },
    ...(subs ? { subs } : {}),
    proto: "checks",
  });
  return [
    word(
      "serve",
      "serve [options]",
      "run the World server; bare `herdr-world` still does this.",
      "Use it to run World by hand; `service` runs it in the background.",
      "herdr-world serve --port 8790",
      "run the server; bare `herdr-world` still does this",
    ),
    word(
      "service",
      "service install|uninstall|status|restart|logs",
      "run World as a background service.",
      "Use it to install World so it starts with the computer.",
      "herdr-world service status",
      undefined,
      ["install", "uninstall", "status", "restart", "logs"],
    ),
    word(
      "login",
      "login url|show|rotate|sign-out",
      "the link and secret that open World in a browser.",
      "Use it to open World on another device or to sign every browser out.",
      "herdr-world login url",
      "was: url, auth",
      ["url", "show", "rotate", "sign-out"],
    ),
    word(
      "config",
      "config show|get|set|unset|edit|path",
      "World's settings on this computer.",
      "Use it to change a setting without the browser.",
      "herdr-world config set weather.place=Lisbon",
      "now also weather",
      ["show", "get", "set", "unset", "edit", "path"],
    ),
    word(
      "host",
      "host ls|add|rm|scan|test|default",
      "the computers World is connected to.",
      "Use it to add a computer over SSH or test a connection.",
      "herdr-world host test host:mac",
      "was: connections",
      ["ls", "add", "rm", "scan", "test", "default"],
    ),
    word(
      "runtime",
      "runtime ls|setup|status|upgrade",
      "the runtimes (Herdr and herdr-core) World talks to.",
      "Use it to install or upgrade a runtime.",
      "herdr-world runtime ls",
      "was: herdr (it installs herdr-core too)",
      ["ls", "setup", "status", "upgrade"],
    ),
    word(
      "harness",
      "harness ls|connect|disconnect|sync",
      "World's integration with each agent harness.",
      "Use it to connect a harness so its agents report to World.",
      "herdr-world harness connect codex",
      "was: integration, harnesses",
      ["ls", "connect", "disconnect", "sync"],
    ),
    word(
      "update",
      "update [--check | --undo]",
      "update World, or go back to the version before.",
      "Use it when World says an update is ready.",
      "herdr-world update --check",
      "was: update, rollback",
    ),
    word(
      "doctor",
      "doctor [--push]",
      "check World's setup and say what to fix.",
      "Use it when something does not work.",
      "herdr-world doctor",
      "was: doctor, push test",
    ),
    word(
      "completion",
      "completion bash|zsh|fish",
      "print shell completion for World's commands.",
      "Use it once in your shell's startup file.",
      "source <(herdr-world completion bash)",
      undefined,
      ["bash", "zsh", "fish"],
      "=",
    ),
  ];
}

export const word = (name: string) => WORDS.find((w) => w.word === name);

export type Old = {
  /** The old words as typed. */
  old: string[];
  /** The new command, as shown in the notice. */
  now: string;
  /** Rewrite the rest of the arguments to the new command's. */
  to: (rest: string[]) => string[];
};

const flag = (rest: string[], name: string) => {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : undefined;
};

/** Old names from design.md's old-to-new map (a sample of the real ones). */
export const OLD: Old[] = [
  {
    old: ["task-summary"],
    now: "set @me doing=…",
    to: (r) => ["set", "@me", `doing=${r[0] ?? ""}`],
  },
  { old: ["whoami"], now: "show @me", to: () => ["show", "@me"] },
  {
    old: ["ask", "get"],
    now: "show ask:ID (with --wait: ask wait ask:ID)",
    to: (r) =>
      r.includes("--wait")
        ? ["ask", "wait", ...r.filter((x) => x !== "--wait")]
        : ["show", ...r],
  },
  { old: ["ask", "ls"], now: "ls asks", to: () => ["ls", "asks"] },
  { old: ["result", "ls"], now: "ls results", to: () => ["ls", "results"] },
  { old: ["harnesses"], now: "ls harnesses", to: () => ["ls", "harnesses"] },
  {
    old: ["history"],
    now: "ls changes --by A",
    to: (r) => [
      "ls",
      "changes",
      ...(flag(r, "--actor") ? ["--by", flag(r, "--actor") as string] : []),
    ],
  },
  {
    old: ["spawned-by"],
    now: "set @me parent=P",
    to: (r) => ["set", "@me", `parent=${r[0] ?? ""}`],
  },
  {
    old: ["stamp"],
    now: "set CHILD parent=P",
    to: (r) => ["set", r[0] ?? "", `parent=${r[1] ?? ""}`],
  },
  {
    old: ["agent-checkout"],
    now: "set @me checkout=PATH pr=URL",
    to: (r) => [
      "set",
      "@me",
      `checkout=${r[0] ?? ""}`,
      ...(flag(r, "--pr") ? [`pr=${flag(r, "--pr")}`] : []),
    ],
  },
  {
    old: ["colour", "set"],
    now: "set THING colour=C",
    to: (r) => ["set", r[0] ?? "", `colour=${r[1] ?? ""}`],
  },
  {
    old: ["colour", "reset"],
    now: "set THING colour=default",
    to: (r) => ["set", r[0] ?? "", "colour=default"],
  },
  {
    old: ["shipyard", "list"],
    now: "ls projects",
    to: () => ["ls", "projects"],
  },
  {
    old: ["shipyard", "show"],
    now: "show project:REPO",
    to: (r) => ["show", `project:${r[0] ?? ""}`],
  },
  { old: ["weather"], now: "show weather", to: () => ["show", "weather"] },
  {
    old: ["usage"],
    now: "show usage --by agent",
    to: (r) => ["show", "usage", "--by", flag(r, "--group-by") ?? "agent"],
  },
  { old: ["connections", "list"], now: "host ls", to: () => ["host", "ls"] },
  {
    old: ["connections", "discover"],
    now: "host scan",
    to: (r) => ["host", "scan", ...r],
  },
  {
    old: ["herdr", "setup"],
    now: "runtime setup",
    to: (r) => ["runtime", "setup", ...r],
  },
  {
    old: ["herdr", "status"],
    now: "runtime status",
    to: (r) => ["runtime", "status", ...r],
  },
  {
    old: ["herdr", "upgrade"],
    now: "runtime upgrade",
    to: (r) => ["runtime", "upgrade", ...r],
  },
  {
    old: ["integration", "sync"],
    now: "harness sync",
    to: (r) => ["harness", "sync", ...r],
  },
  {
    old: ["integration", "status"],
    now: "harness ls",
    to: () => ["harness", "ls"],
  },
  { old: ["url"], now: "login url", to: () => ["login", "url"] },
  {
    old: ["auth", "revoke-sessions"],
    now: "login sign-out",
    to: () => ["login", "sign-out"],
  },
  { old: ["rollback"], now: "update --undo", to: () => ["update", "--undo"] },
  {
    old: ["push", "test"],
    now: "doctor --push",
    to: () => ["doctor", "--push"],
  },
  {
    old: ["service", "reload"],
    now: "service restart",
    to: () => ["service", "restart"],
  },
  { old: ["pod"], now: "group …", to: (r) => groupOld(r) },
  { old: ["team"], now: "group …", to: (r) => groupOld(r) },
  {
    old: ["group", "create"],
    now: "group new NAME",
    to: (r) => ["group", "new", ...r],
  },
  { old: ["group", "list"], now: "ls groups", to: () => ["ls", "groups"] },
  {
    old: ["group", "show"],
    now: "show group:NAME",
    to: (r) => ["show", `group:${r[0] ?? ""}`],
  },
  {
    old: ["group", "delete"],
    now: "group rm group:NAME",
    to: (r) => ["group", "rm", ...r],
  },
  { old: ["memory", "list"], now: "ls memory", to: () => ["ls", "memory"] },
  {
    old: ["board", "element", "list"],
    now: "ls cards",
    to: () => ["ls", "cards"],
  },
  {
    old: ["town", "desk", "move"],
    now: "move DESK --onto DESK",
    to: (r) => ["move", ...r.filter((x) => x !== "--herdr")],
  },
];

function groupOld(rest: string[]): string[] {
  const [sub, ...more] = rest;
  if (sub === "list") return ["ls", "groups"];
  if (sub === "show") return ["show", `group:${more[0] ?? ""}`];
  if (sub === "create") return ["group", "new", ...more];
  if (sub === "delete") return ["group", "rm", ...more];
  return ["group", ...rest];
}
