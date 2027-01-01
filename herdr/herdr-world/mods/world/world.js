// Reading Herdr World. Everything comes from World's own command line, here or
// on a machine this Herdr is connected to. The one change sent back is a desk's
// move, through World's own move command (play/move.js).
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, home, layout, machines, notify, run } from "herdr";
import { clock } from "./clock.js";
import { C } from "./colours.js";
import { node } from "./tree.js";

/**
 * The first release with everything this view asks for. An older one is known
 * by what its `ls` leaves out, so a build without a number is never refused.
 * The one place to change it; a test holds RECIPE.md to the same number.
 */
export const NEEDS_WORLD = "0.4.1";
const START_MS = 45_000;
const GUIDE = "https://github.com/IvoryHeart/herdr-world#quick-start";
const INSTALL =
  "curl -fsSL https://github.com/IvoryHeart/herdr-world/releases/latest/download/install-herdr-world.sh | HERDR_WORLD_VERSION= sh";

/** Nothing is known yet. */
export const LOADING = { kind: "loading", detail: "" };

/** The JSON a World command printed, or null. */
export function parse(stdout) {
  try {
    const value = JSON.parse(stdout);
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

/** Why a reply holds no answer: null when it does. */
export function problemOf(reply, valid = () => true) {
  if (!reply) return { kind: "outdated", detail: "" };
  if (reply.ok === false)
    return {
      kind: reply.code === "unavailable" ? "stopped" : "refused",
      detail: typeof reply.error === "string" ? reply.error : "",
    };
  return valid(reply) ? null : { kind: "outdated", detail: "" };
}

// ── Which World ───────────────────────────────────────────────────────

/**
 * World as this window reaches it: `on` is null for this computer, else a
 * machine Herdr is connected to. There the same program runs over Herdr's own
 * connection, so World needs no open port, login or token here.
 */
export const site = { found: null, turn: 0, key: null, last: null };

/** What was read from another World is not this one's: `turn` tells them apart. */
function settle(found) {
  const key = `${found.on ?? ""} ${found.program}`;
  if (site.key !== null && site.key !== key) site.turn += 1;
  site.key = key;
  site.found = found;
  // Kept when World stops answering: Start World starts this one.
  site.last = found;
  return found;
}

/** What the sign's props say about World. */
const given = () => node(layout(), "sign")?.content?.props ?? {};
/** The World the person chose; null: the nearest. */
export const chosen = () => given().world ?? null;
/**
 * Whether Start World can start the World this window reads. World's own
 * service is the installed World; a World the sign's `program` prop names (a
 * preview, say) starts only by the sign's `start` prop, its own command.
 */
export const canStart = () => !given().program || Boolean(given().start);
/** What to do when Start World can't start the World this window reads. */
export const startYourself = () =>
  `This window reads ${given().program}: start that World the way you started it.`;

const HOME_PROGRAM = [
  "-c",
  'exec "$HOME/.local/bin/herdr-world" "$@"',
  "herdr-world",
];

/**
 * World's program on one machine: the one the sign's `program` prop names
 * (a preview of World, say), else on its PATH, else where World installs it.
 */
async function probe(on) {
  const { program: named } = given();
  const programs = named
    ? [[named, []]]
    : on
      ? [
          ["herdr-world", []],
          ["sh", HOME_PROGRAM],
        ]
      : [
          ["herdr-world", []],
          [`${home()}/.local/bin/herdr-world`, []],
        ];
  for (const [program, first] of programs) {
    const answer = await exec(program, [...first, "--version"], {
      timeout: 10_000,
      on,
    }).catch(() => null);
    if (answer?.code === 0)
      return {
        on,
        program,
        first,
        version: /\d+\.\d+\.\d+\S*/.exec(answer.stdout)?.[0] ?? "",
      };
  }
  return null;
}

/** This computer first, then each machine Herdr is connected to. */
const candidates = () => [
  null,
  ...machines()
    .filter((one) => one.name && one.layout !== "unavailable")
    .map((one) => one.name),
];

/** Longer than any look for World takes, unless the app dropped it. */
const LOOK_MS = 45_000;
let finding = null;
let lookingSince = 0;
function find() {
  if (site.found) return site.found;
  if (finding && clock.now() - lookingSince < LOOK_MS) return finding;
  lookingSince = clock.now();
  const look = (async () => {
    const wanted = chosen();
    const order = candidates();
    // The chosen World is never swapped for another one behind your back.
    const tried = wanted === null ? order : [wanted || null];
    for (const on of tried) {
      const found = await probe(on);
      if (found) return settle(found);
    }
    return null;
  })().finally(() => {
    if (finding === look) finding = null;
  });
  finding = look;
  return look;
}

/** The next machine that has World; the choice stays with the layout. */
export async function nextWorld() {
  const order = candidates();
  const now = site.found ? order.indexOf(site.found.on) : -1;
  const others = order.filter((_on, place) => place !== now);
  const next = Math.max(0, now);
  for (const on of [...others.slice(next), ...others.slice(0, next)]) {
    const found = await probe(on);
    if (!found) continue;
    settle(found);
    const tree = layout();
    const sign = node(tree, "sign");
    if (sign?.content) {
      sign.content.props = { ...sign.content.props, world: on ?? "" };
      run("layout.set", { layout: tree });
    }
    return true;
  }
  return false;
}
export const otherWorlds = () => candidates().length > 1;

/** Herdr lends every program on it the same few places on a machine. */
const AT_ONCE = { here: 4, away: 2 };
let turns = { running: 0, queue: [] };
async function inTurn(work) {
  const mine = turns;
  const most = site.found?.on ? AT_ONCE.away : AT_ONCE.here;
  if (mine.running >= most) await new Promise((next) => mine.queue.push(next));
  mine.running += 1;
  try {
    return await work();
  } finally {
    mine.running -= 1;
    mine.queue.shift()?.();
  }
}

/** Forgets commands the app dropped: they never answer, nor free a turn. */
export function dropped() {
  finding = null;
  turns = { running: 0, queue: [] };
}

/** Runs one World command: its JSON, or a problem naming what is wrong. */
export async function world(args, valid) {
  const at = await find();
  if (!at)
    return {
      problem: chosen()
        ? { kind: "away", detail: "" }
        : { kind: "missing", detail: "" },
    };
  const { turn } = site;
  const answer = await inTurn(() =>
    exec(at.program, [...at.first, ...args], {
      timeout: 30_000,
      on: at.on,
    }).catch(() => null),
  );
  if (!answer) {
    if (site.turn === turn) site.found = null;
    return { problem: { kind: "stopped", detail: "World did not answer." } };
  }
  // Another World was chosen meanwhile: this is not its answer.
  if (site.turn !== turn) return { problem: LOADING };
  const reply = parse(answer.stdout);
  const problem = problemOf(reply, valid);
  return problem ? { problem } : { reply };
}

/** The first of these addresses this computer can reach. */
async function reachable(links) {
  const answers = await Promise.all(
    links.map((link) =>
      exec(
        "curl",
        ["-sk", "--max-time", "3", "-o", "/dev/null", link.split("#")[0]],
        { timeout: 5_000 },
      ).catch(() => null),
    ),
  );
  return links.find((_link, place) => answers[place]?.code === 0) ?? null;
}

const warn = (title, body) => notify({ title, body, level: "warning" });
const cannotOpen = (body) => warn("World could not open that", body);

/** World names the link; this computer's browser opens it. */
export function openInWorld(args, cx) {
  cx.spawn(async (cx) => {
    const { reply, problem } = await world([
      "open",
      ...args,
      "--print",
      "--json",
    ]);
    const result = reply?.result;
    if (!result?.link) {
      cannotOpen(problem?.detail || "World did not answer.");
      return;
    }
    const away = site.found?.on;
    // A localhost link would mean this computer, not the one World is on.
    const local = /^https?:\/\/(?:localhost|127\.|\[::1\])/.test(result.link);
    const link =
      away && local ? await reachable(result.network_links ?? []) : result.link;
    if (link) cx.open_url(link);
    else
      cannotOpen(
        `World on ${away} cannot be reached from this computer's browser. Open it on ${away}, or let World listen on your network.`,
      );
  });
}

let startingUntil = 0;
/** Whether a Start World pressed a moment ago may still be starting it. */
export const starting = () => clock.now() < startingUntil;
/** The World this window last read, while the sign still names it. */
function lastRead() {
  const last = site.last;
  if (!last) return null;
  const { program, world: on } = given();
  if (program && last.program !== program) return null;
  if (typeof on === "string" && (last.on ?? "") !== on) return null;
  return last;
}

/** How the World this window reads starts: its `start` prop, else its service. */
function starter(at) {
  const { start: own } = given();
  if (own) return ["sh", ["-c", own]];
  return [at.program, [...at.first, "service", "restart"]];
}

/**
 * Starts the World this window reads, on the machine it reads it from; only
 * ever from a click. A World that stopped answering is the one this window
 * read last, not the nearest a fresh look would find.
 */
export function start(cx, again) {
  if (clock.now() < startingUntil || !canStart()) return;
  startingUntil = clock.now() + START_MS;
  cx.notify();
  cx.spawn(async (cx) => {
    const at = site.found ?? lastRead() ?? (await find());
    const [program, args] = at ? starter(at) : [];
    const answer = at
      ? await exec(program, args, { on: at.on }).catch(() => null)
      : null;
    startingUntil = 0;
    if (answer?.code !== 0)
      warn(
        "World did not start",
        "Run herdr-world doctor in a terminal to see why.",
      );
    again(cx);
    cx.notify();
  });
}

/** A brass-edged wooden button. */
export function button(id, label, click) {
  return h_flex()
    .id(id)
    .flex_none()
    .h(28)
    .px(12)
    .items_center()
    .rounded(4)
    .cursor_pointer()
    .bg(C.gold)
    .border(1)
    .border_color(C.outline)
    .text_color("#2a1a04")
    .text_size(12)
    .font_semibold()
    .hover((s) => s.bg(C.cream))
    .on_click((_event, cx) => click(cx))
    .child(label);
}

const NOTICES = {
  loading: ["Opening World…", ""],
  missing: [
    "World is not installed here",
    "This town is drawn from Herdr World. Install it on this computer, or connect Herdr to a machine that has it.",
  ],
  away: [
    "The World you chose cannot be reached",
    "Its machine is not connected to Herdr, or World is no longer on it.",
  ],
  stopped: [
    "World is not running",
    "It is installed, but its service does not answer.",
  ],
  outdated: [
    "This needs a newer World",
    `It is drawn from Herdr World ${NEEDS_WORLD} or later. Run herdr-world update in a terminal on the computer World is on.`,
  ],
  refused: [
    "World refused to answer",
    "Run herdr-world doctor in a terminal to see why.",
  ],
};

/** What stands here when World gives nothing to show, and what to do. */
export function notice(problem, { again, example }) {
  const [title, usual] = NOTICES[problem.kind] ?? NOTICES.stopped;
  const has = problem.kind === "outdated" && site.found?.version;
  const own = problem.kind === "stopped" && !canStart();
  const usually = has ? `${usual} It has ${has} now.` : usual;
  const help =
    (problem.kind === "refused" && problem.detail) ||
    (own ? `${usually} ${startYourself()}` : usually);
  const buttons = h_flex().flex_wrap().gap(8).pt(6);
  if (problem.kind === "missing")
    buttons
      .child(
        button("copy", "Copy the install command", (cx) =>
          cx.write_to_clipboard(INSTALL),
        ),
      )
      .child(button("guide", "Read the guide", (cx) => cx.open_url(GUIDE)));
  if (problem.kind === "stopped" && !own)
    buttons.child(
      button("start", starting() ? "Starting…" : "Start World", (cx) =>
        start(cx, again),
      ),
    );
  // A chosen machine may be gone from Herdr for good: this computer's World
  // is always a way back, even when no other machine is connected.
  const gone = Boolean(chosen());
  if (
    ["missing", "away", "stopped", "outdated"].includes(problem.kind) &&
    (otherWorlds() || gone)
  )
    buttons.child(
      button(
        "elsewhere",
        otherWorlds()
          ? "Use World on another machine"
          : "Use this computer's World",
        (cx) =>
          cx.spawn(async (cx) => {
            if (await nextWorld()) again(cx);
            else
              warn(
                "No other World",
                otherWorlds()
                  ? "None of your connected machines has World."
                  : "World is not installed on this computer.",
              );
            cx.notify();
          }),
      ),
    );
  if (problem.kind !== "loading")
    buttons.child(button("example", "See an example", example));
  return v_flex()
    .size_full()
    .items_center()
    .justify_center()
    .child(
      v_flex()
        .max_w(460)
        .p(22)
        .gap(8)
        .rounded(4)
        .bg(C.paper)
        .border(2)
        .border_color(C.outline)
        .shadow_md()
        .text_color(C.ink)
        .child(div().text_size(17).font_semibold().child(title))
        .when(Boolean(help), (el) =>
          el.child(div().text_size(13).text_color(C.inkDim).child(help)),
        )
        .when(problem.kind === "missing", (el) =>
          el.child(
            div()
              .p(8)
              .rounded(3)
              .bg(C.paperDim)
              .text_size(11)
              .font_family("monospace")
              .child(INSTALL),
          ),
        )
        .child(buttons),
    );
}

/** A thin strip across a building: an example, or an old answer. */
export function strip(text, label, click) {
  return h_flex()
    .flex_none()
    .h(28)
    .px(14)
    .gap(10)
    .items_center()
    .bg("#4a3a12")
    .text_color(C.gold)
    .text_size(12)
    .child(div().flex_1().child(text))
    .when(Boolean(label), (el) =>
      el.child(
        div()
          .id("strip")
          .cursor_pointer()
          .hover((s) => s.text_color(C.cream))
          .on_click((_event, cx) => click(cx))
          .child(label),
      ),
    );
}
