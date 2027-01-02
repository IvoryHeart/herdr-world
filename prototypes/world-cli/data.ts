// Made-up World for the CLI prototype. Nothing here is real: hosts, paths,
// URLs and IDs are synthetic (reserved .test/.example domains). The prototype
// never reads or writes anything outside this file.

export const WORLD_ID = "w-k3m9p2xa";
export const agentUri = (id: string) =>
  `agent://${WORLD_ID}.world.internal/${id}`;

export type Status = "working" | "idle" | "blocked" | "done" | "unknown";

export type Host = { label: string; locator: string; note: string };
export type Runtime = {
  name: string;
  host: string;
  kind: string;
  connection: string;
  generation: number;
};
export type Room = { id: string; name: string; host: string; runtime: string };
export type Desk = {
  id: string;
  name: string;
  host: string;
  room: string;
  /** The program in the foreground of the desk's terminal. */
  program: string;
  /** Old address forms that still point here (phase-out). */
  legacy: string[];
};
export type Agent = {
  id: string;
  name: string;
  host: string;
  room: string;
  desk: string;
  harness: string;
  status: Status;
  doing: string;
  parent?: string;
  /** Simulated seconds until the agent settles or finishes its task. */
  busyFor: number;
  /** What a blocked agent is waiting on, or a refused foreground program. */
  blockedOn?: string;
  /** What the agent would answer if asked (simulated). */
  answers: string;
  screen: string[];
};

export const HOSTS: Host[] = [
  { label: "local", locator: "local", note: "this computer" },
  {
    label: "mac",
    locator: "mac.example.test (SSH alias)",
    note: "connected over SSH",
  },
];

export const RUNTIMES: Runtime[] = [
  {
    name: "herdr",
    host: "local",
    kind: "Herdr TUI",
    connection: "c-4f1a",
    generation: 4,
  },
  {
    name: "core",
    host: "local",
    kind: "herdr-core",
    connection: "c-8b2e",
    generation: 2,
  },
  {
    name: "core",
    host: "mac",
    kind: "herdr-core over SSH",
    connection: "c-2d7c",
    generation: 7,
  },
];

export const ROOMS: Room[] = [
  { id: "c-4f1a/w3", name: "Ops", host: "local", runtime: "herdr" },
  { id: "c-8b2e/sp-91", name: "Release prep", host: "local", runtime: "core" },
  { id: "c-2d7c/sp-12", name: "Design", host: "mac", runtime: "core" },
  { id: "c-2d7c/sp-14", name: "Ops", host: "mac", runtime: "core" },
];

const desk = (
  id: string,
  name: string,
  host: string,
  room: string,
  program: string,
  legacy: string[] = [],
): Desk => ({ id, name, host, room, program, legacy });

export const DESKS: Desk[] = [
  desk("c-4f1a/p11", "lead", "local", "Ops", "claude", ["pane:p11"]),
  desk("c-4f1a/p14", "build", "local", "Ops", "claude", [
    "pane:p14",
    "c-4f1a/p14",
  ]),
  desk("c-4f1a/p15", "notes", "local", "Ops", "zsh", ["pane:p15"]),
  desk("c-8b2e/t21", "review", "local", "Release prep", "codex", [
    "terminal:t21",
  ]),
  desk("c-8b2e/t22", "test", "local", "Release prep", "kimi", ["terminal:t22"]),
  desk("c-2d7c/t5", "build", "mac", "Design", "codex"),
  desk("c-2d7c/t6", "ui", "mac", "Design", "claude"),
  desk("c-2d7c/t8", "docs", "mac", "Ops", "vim"),
  desk("c-2d7c/t9", "edit", "mac", "Ops", "antigravity"),
  desk("c-2d7c/t10", "scout-1", "mac", "Ops", "grok"),
  desk("c-2d7c/t11", "scout-2", "mac", "Ops", "omp"),
];

export const ME = "a-1k4d";

export const AGENTS: Agent[] = [
  {
    id: "a-1k4d",
    name: "lead",
    host: "local",
    room: "Ops",
    desk: "lead",
    harness: "claude",
    status: "working",
    doing: "Coordinating the release",
    busyFor: 30,
    answers: "Go ahead.",
    screen: [
      "● Reading the open pull requests",
      "  shop#12  Fix login redirect     checks: passing",
      "  shop#14  Price list import      checks: running",
      "",
      "● Asking builder on mac about the rebase",
      "> _",
    ],
  },
  {
    id: "a-9x1d",
    name: "builder",
    host: "local",
    room: "Ops",
    desk: "build",
    harness: "claude",
    status: "idle",
    doing: "",
    parent: "a-1k4d",
    busyFor: 0,
    answers: "No, the local checkout has no rebase in progress.",
    screen: [
      "● Done. The price list importer reads CSV and JSON.",
      "  12 files changed, 340 insertions(+), 18 deletions(-)",
      "",
      "> _",
    ],
  },
  {
    id: "a-7q2c",
    name: "builder",
    host: "mac",
    room: "Design",
    desk: "build",
    harness: "codex",
    status: "working",
    doing: "Rebasing the shop checkout on main",
    parent: "a-1k4d",
    busyFor: 95,
    answers: "Yes, CI is green on the rebased branch.",
    screen: [
      "• Running git rebase origin/main",
      "  Successfully rebased and updated refs/heads/fix-login.",
      "• Running bun run test src/login",
      "  42 pass, 0 fail",
      "• Pushing fix-login (force-with-lease)",
    ],
  },
  {
    id: "a-3m8r",
    name: "reviewer",
    host: "local",
    room: "Release prep",
    desk: "review",
    harness: "codex",
    status: "blocked",
    doing: "Reviewing shop#12",
    busyFor: 9999,
    blockedOn: "a permission prompt (allow `git push`?)",
    answers: "Approved, with one nit.",
    screen: [
      "• Reviewing shop#12: Fix login redirect",
      "  2 findings so far",
      "",
      "  Allow command: git push origin review-notes ?",
      "  [y] yes  [n] no  [a] always",
    ],
  },
  {
    id: "a-5t2w",
    name: "tester",
    host: "local",
    room: "Release prep",
    desk: "test",
    harness: "kimi",
    status: "working",
    doing: "Running the login journey on staging",
    busyFor: 600,
    answers: "Staging, please.",
    screen: [
      "Running journey: login → checkout → receipt",
      "  step 3/9  open checkout     ok",
      "  step 4/9  apply coupon      ok",
      "  step 5/9  pay               waiting for staging…",
    ],
  },
  {
    id: "a-8p6n",
    name: "designer",
    host: "mac",
    room: "Design",
    desk: "ui",
    harness: "claude",
    status: "idle",
    doing: "",
    busyFor: 0,
    answers: "Use the teal header; the orange fails contrast.",
    screen: [
      "● Exported three header variants to the Board.",
      "  teal · orange · plain",
      "",
      "> _",
    ],
  },
  {
    id: "a-2h7v",
    name: "docs",
    host: "mac",
    room: "Ops",
    desk: "docs",
    harness: "pi",
    status: "done",
    doing: "Release notes drafted",
    busyFor: 0,
    blockedOn: "an editor (vim) in the foreground",
    answers: "The notes are in docs/release.md.",
    screen: [
      "## Release notes",
      "- Login redirect fixed",
      "- Price list import",
      "~",
      '"docs/release.md" 24L, 812B',
    ],
  },
  {
    id: "a-6c3j",
    name: "fixer",
    host: "mac",
    room: "Ops",
    desk: "edit",
    harness: "antigravity",
    status: "unknown",
    doing: "Fixing the flaky checkout test",
    busyFor: 120,
    answers: "The flake is a missing await in checkout.test.ts.",
    screen: [
      "Editing checkout.test.ts",
      "  + await page.waitForEvent('receipt')",
      "Applying change…",
    ],
  },
  {
    id: "a-4b9z",
    name: "scout",
    host: "mac",
    room: "Ops",
    desk: "scout-1",
    harness: "grok",
    status: "idle",
    doing: "",
    busyFor: 0,
    answers: "Nothing new upstream.",
    screen: ["Checked upstream: no new tags.", "> _"],
  },
  {
    id: "a-0e5f",
    name: "scout",
    host: "mac",
    room: "Ops",
    desk: "scout-2",
    harness: "omp",
    status: "working",
    doing: "Scanning open issues for duplicates",
    busyFor: 240,
    answers: "Two duplicates so far.",
    screen: ["Scanning issues 40–80 of 212", "  possible duplicate: #61 ~ #77"],
  },
];

/** Names agents had before; used to explain a name that matches nothing now. */
export const RENAMES = [
  { kind: "agent", old: "helper", host: "mac", id: "a-8p6n", when: "12-27" },
];

export type Ask = {
  id: string;
  from: string;
  to?: string;
  question: string;
  options?: string[];
  ownerOnly?: boolean;
  key?: string;
  state: "open" | "answered" | "withdrawn";
  answer?: string;
  answeredBy?: string;
};

export const ASKS: Ask[] = [
  {
    id: "q-7f3a",
    from: "a-1k4d",
    question: "Merge PR 12 now or after the release?",
    options: ["now", "later"],
    ownerOnly: true,
    key: "merge-pr-12",
    state: "open",
  },
  {
    id: "q-8e4k",
    from: "a-5t2w",
    question: "Should the login journey use staging or fixture data?",
    options: ["staging", "fixtures"],
    state: "open",
  },
  {
    id: "q-5d1c",
    from: "a-1k4d",
    to: "a-7q2c",
    question: "Is the shop rebase safe to push?",
    state: "open",
  },
  {
    id: "q-6w2p",
    from: "a-7q2c",
    to: "a-1k4d",
    question: "May I force-push fix-login after the rebase?",
    state: "open",
  },
  {
    id: "q-2b9e",
    from: "a-9x1d",
    question: "Keep CSV support in the price list importer?",
    options: ["yes", "no"],
    state: "answered",
    answer: "yes",
    answeredBy: "owner",
  },
];

export const RESULTS = [
  {
    id: "r-12",
    from: "a-7q2c",
    task: "T-31",
    status: "done",
    pr: 12,
    summary: "Login fix rebased; CI green",
  },
  {
    id: "r-13",
    from: "a-5t2w",
    task: "T-32",
    status: "blocked",
    summary: "Staging is down; waiting for a reset",
  },
];

export const CHANGES = [
  {
    id: "c-91",
    by: "a-1k4d",
    what: 'set room:Ops@local colour=teal (was "default")',
    outcome: "done",
  },
  {
    id: "c-92",
    by: "owner",
    what: 'move desk:test@local --to room:"Release prep"',
    outcome: "done",
  },
  {
    id: "c-93",
    by: "a-1k4d",
    what: 'agent send agent:builder@mac "Rebase on main"',
    outcome: "delivered",
  },
];

export const PROJECTS = [
  {
    name: "shop",
    remote: "https://forge.example.com/demo/shop",
    checkouts: { local: "/srv/work/shop", mac: "/work/shop" } as Record<
      string,
      string
    >,
  },
  {
    name: "herdr-world",
    remote: "https://forge.example.com/demo/herdr-world",
    checkouts: { local: "/srv/work/herdr-world" } as Record<string, string>,
  },
];

export const PRS = [
  {
    name: "shop#12",
    url: "https://forge.example.com/demo/shop/pull/12",
    title: "Fix login redirect",
    state: "open, checks passing",
  },
  {
    name: "shop#14",
    url: "https://forge.example.com/demo/shop/pull/14",
    title: "Price list import",
    state: "open, checks running",
  },
];

export const GROUPS = [
  {
    id: "reviewers",
    members: [
      { agent: "a-3m8r", role: "lead" },
      { agent: "a-6c3j", role: "reviewer" },
    ],
    now: ["Review shop#12", "Review shop#14"],
  },
  {
    id: "shop",
    members: [
      { agent: "a-7q2c", role: "lead" },
      { agent: "a-5t2w", role: "member" },
      { agent: "a-8p6n", role: "member" },
    ],
    now: ["Ship the login fix", "Price list import"],
  },
];

export const CARDS = [
  { id: "k-41", kind: "pr", title: "Login fix", ref: "pr:shop#12" },
  {
    id: "k-42",
    kind: "doc",
    title: "Release notes",
    ref: "file:docs/release.md@mac",
  },
];

export const MEMORY = [
  {
    name: "review-notes",
    host: "local",
    harness: "codex",
    path: "/srv/agents/codex/memory/review-notes.md",
  },
  {
    name: "shop-tips",
    host: "mac",
    harness: "claude",
    path: "/work/agents/claude/memory/shop-tips.md",
  },
];

/** The supported harnesses (made-up connection state). */
export const HARNESSES = [
  { id: "claude", state: "connected" },
  { id: "codex", state: "connected" },
  { id: "kimi", state: "connected" },
  { id: "grok", state: "connected" },
  { id: "pi", state: "connected" },
  { id: "omp", state: "connected" },
  { id: "muse", state: "not connected" },
  { id: "antigravity", state: "connected (status not readable)" },
];

export const PROFILES = [
  { id: "careful-reviewer", harness: "codex", note: "reviews, never pushes" },
  { id: "fast-builder", harness: "claude", note: "builds small fixes" },
];

export const USAGE = [
  { by: "agent:lead", tokens: "412k", cost: "$3.10" },
  { by: "agent:builder@mac", tokens: "298k", cost: "$1.95" },
  { by: "agent:tester", tokens: "120k", cost: "$0.40" },
  { by: "agent:reviewer", tokens: "88k", cost: "$0.61" },
];
