// Reading Herdr World, the same in each of this layout's mods (a mod may only
// use files in its own folder). Everything comes from World's own command
// line; nothing here writes to World.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { exec, home, notify } from "herdr";

const START_MS = 45_000;
const GUIDE = "https://github.com/IvoryHeart/herdr-world#quick-start";
const INSTALL =
  "curl -fsSL https://github.com/IvoryHeart/herdr-world/releases/latest/download/install-herdr-world.sh | HERDR_WORLD_VERSION= sh";

/** Town's colours. */
export const C = {
  outline: "#1c1722",
  night: "#17120e",
  wood: "#5b4535",
  woodDark: "#3a2f2b",
  woodLight: "#7a6250",
  gold: "#ffd166",
  brass: "#e3aa3a",
  cream: "#fffaf0",
  paper: "#f4ecd6",
  paperDim: "#d9cba6",
  ink: "#2a2116",
  inkDim: "#5c5140",
  text: "#f3ecd8",
  dim: "#c9c2ae",
  blocked: "#e8820c",
  ask: "#4f7cc9",
  done: "#2f9e55",
  working: "#5fcf7a",
};

/** FNV-1a: World's own hash, so names keep the colours World gives them. */
export function hash(value) {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Town's shading: towards black below zero, towards white above it. */
export function shade(hex, amount) {
  const n = Number.parseInt(hex.slice(1), 16);
  const part = (v) =>
    Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(part);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** "now", "12m", "3h", "2d": how long ago. */
export function span(ms) {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)}h`;
  return `${Math.floor(minutes / 1440)}d`;
}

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

/** World's program, shared by every block this mod draws. */
let program = null;
async function find() {
  if (program) return program;
  for (const one of ["herdr-world", `${home()}/.local/bin/herdr-world`]) {
    const answer = await exec(one, ["--version"], { timeout: 10_000 }).catch(
      () => null,
    );
    if (answer?.code === 0) return (program = one);
  }
  return null;
}

/** Runs one World command: its JSON, or a problem naming what is wrong. */
export async function world(args, valid) {
  const run = await find();
  if (!run) return { problem: { kind: "missing", detail: "" } };
  const answer = await exec(run, args, { timeout: 30_000 }).catch(() => null);
  if (!answer) {
    program = null;
    return { problem: { kind: "stopped", detail: "World did not answer." } };
  }
  const reply = parse(answer.stdout);
  const problem = problemOf(reply, valid);
  return problem ? { problem } : { reply };
}

/** World names the link; the browser opens it. */
export function openInWorld(args, cx) {
  cx.spawn(async (cx) => {
    const { reply, problem } = await world([
      "open",
      ...args,
      "--print",
      "--json",
    ]);
    const link = reply?.result?.link;
    if (link) cx.open_url(link);
    else
      notify({
        title: "World could not open that",
        body: problem?.detail || "World did not answer.",
        level: "warning",
      });
  });
}

let startingUntil = 0;
/** Starts World's own service again; only ever from a click. */
function start(cx, again) {
  if (Date.now() < startingUntil) return;
  startingUntil = Date.now() + START_MS;
  cx.notify();
  cx.spawn(async (cx) => {
    const run = (await find()) ?? "herdr-world";
    const answer = await exec(run, ["service", "restart"]).catch(() => null);
    startingUntil = 0;
    if (answer?.code !== 0)
      notify({
        title: "World did not start",
        body: "Run herdr-world doctor in a terminal to see why.",
        level: "warning",
      });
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
    "This building is drawn from Herdr World. Install it, then come back.",
  ],
  stopped: [
    "World is not running",
    "It is installed, but its service does not answer.",
  ],
  outdated: [
    "This World is too old for this building",
    "Run herdr-world update in a terminal.",
  ],
  refused: [
    "World refused to answer",
    "Run herdr-world doctor in a terminal to see why.",
  ],
};

/** What stands here when World gives nothing to show, and what to do. */
export function notice(problem, { again, example }) {
  const [title, usual] = NOTICES[problem.kind] ?? NOTICES.stopped;
  const help = (problem.kind === "refused" && problem.detail) || usual;
  const starting = Date.now() < startingUntil;
  const buttons = h_flex().gap(8).pt(6);
  if (problem.kind === "missing")
    buttons
      .child(
        button("copy", "Copy the install command", (cx) =>
          cx.write_to_clipboard(INSTALL),
        ),
      )
      .child(button("guide", "Read the guide", (cx) => cx.open_url(GUIDE)));
  if (problem.kind === "stopped")
    buttons.child(
      button("start", starting ? "Starting…" : "Start World", (cx) =>
        start(cx, again),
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
        .w(460)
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
