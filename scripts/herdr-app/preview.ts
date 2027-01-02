/**
 * Draws herdr/herdr-world/preview.png, the layout's picture in Herdr's gallery:
 * the Town over close-ups of the Office with an open desk, the Post office, the
 * Warehouse, the Shipyard and the Observatory. With `panel` it draws
 * herdr/herdr-world-panel/preview.png instead: that mod in an ordinary window
 * of the app, beside a terminal.
 *
 *   bun scripts/herdr-app/preview.ts [panel] [out.png]
 *
 * Every part is the shipped layout in the real Herdr app, photographed by
 * `herdr-app shot`. The app runs on a screen of its own (Xvfb), with its own
 * home, herdr-core and a stand-in `herdr-world` that answers with made-up work,
 * so no real computer, project or agent can show. Needs Linux with `herdr-app`,
 * `hc`, `Xvfb` and ImageMagick's `convert`.
 */
import {
  execFileSync,
  spawn,
  spawnSync,
  type ChildProcess,
} from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const LAYOUT = join(import.meta.dir, "../../herdr/herdr-world");
const MOD = join(LAYOUT, "mods/world");
const PANEL = join(import.meta.dir, "../../herdr/herdr-world-panel");
const { demoReply } = await import(join(MOD, "demo.js"));
const { withDesks } = await import(join(MOD, "office-model.js"));

// ── The made-up work ──────────────────────────────────────────────────

/** More people for the example's first room; "ask" works on, with a question. */
const MORE = [
  ["Tansy", "claude", "working", "Companion planting"],
  ["Bryony", "codex", "working", "Watering reminders"],
  ["Lovage", "claude", "ask", "Bed layout editor"],
  ["Yarrow", "claude", "idle", "Import seed packets"],
  ["Borage", "codex", "working", "Moon phase sowing"],
] as const;

/** The desk that is open, and what its terminal shows. */
const AT_DESK = "d1";
const SCREEN = `
\x1b[1;33m●\x1b[0m \x1b[1mSeed calendar view\x1b[0m

  I'll show what to sow each week,
  from the frost dates we have.

\x1b[32m✓\x1b[0m Read \x1b[36mfrost.json\x1b[0m
\x1b[32m✓\x1b[0m Added \x1b[36mcalendar.tsx\x1b[0m
\x1b[2m   12\x1b[0m \x1b[32m+ const weeks = sowingWeeks(\x1b[0m
\x1b[2m   13\x1b[0m \x1b[32m+   garden.lastFrost,\x1b[0m
\x1b[2m   14\x1b[0m \x1b[32m+   plants,\x1b[0m
\x1b[2m   15\x1b[0m \x1b[32m+ );\x1b[0m
\x1b[2m   16\x1b[0m \x1b[31m- const month = "April";\x1b[0m
\x1b[32m✓\x1b[0m 24 tests pass

\x1b[1;33m●\x1b[0m Now the hill garden, two weeks
  behind the valley.

\x1b[32m✓\x1b[0m Read \x1b[36mgardens.json\x1b[0m
\x1b[32m✓\x1b[0m Changed \x1b[36mcalendar.tsx\x1b[0m
\x1b[2m   21\x1b[0m \x1b[32m+ shift(weeks, garden.delay)\x1b[0m
\x1b[32m✓\x1b[0m 26 tests pass

  \x1b[1mWeek 14\x1b[0m  \x1b[33m■■■■\x1b[0m\x1b[2m■■■■\x1b[0m  peas, leeks
  \x1b[1mWeek 16\x1b[0m  \x1b[33m■■■■■■\x1b[0m\x1b[2m■■\x1b[0m  beetroot
  \x1b[1mWeek 19\x1b[0m  \x1b[33m■■■■■■■■\x1b[0m  beans, squash

\x1b[33m◐\x1b[0m \x1b[2mDrawing the week view… 1m 12s\x1b[0m
`;

/** What the stand-in World prints; `core` and `terminal` are the desk's own. */
function answer(args: string[], core: string, terminal: string) {
  const reply = demoReply(args, Date.now());
  if (args[0] !== "ls") return reply;
  const { groups, town } = reply.result;
  const [laptop] = groups;
  laptop.aliases = [core];
  const [runtime] = laptop.runtimes;
  runtime.core_id = core;
  const [garden] = runtime.workspaces;
  for (const [name, agent, status, title] of MORE)
    garden.tabs.push({
      tab_id: name,
      name,
      panes: [
        {
          pane_id: name,
          agent,
          name,
          status: status === "ask" ? "working" : status,
          title,
          needs_you: status === "ask",
        },
      ],
    });
  town.working += MORE.filter((one) => one[2] !== "idle").length;
  reply.result.needs_you += MORE.filter((one) => one[2] === "ask").length;
  for (const tab of garden.tabs)
    for (const pane of tab.panes)
      if (pane.pane_id === AT_DESK) pane.pane_id = terminal;
  return reply;
}

if (process.argv[2] === "world") {
  const [core, terminal, ...args] = process.argv.slice(3);
  console.log(
    args[0] === "--version"
      ? "herdr-world 0.0.0"
      : JSON.stringify(answer(args, core, terminal)),
  );
  process.exit(0);
}

/** The person's own spaces beside the panel: name, status, tab. */
const SPACES = [
  ["garden-planner", "working", "Seed calendar"],
  ["recipe-box", "blocked", "Shopping list"],
  ["weather-station", "done", "Wind chart"],
] as const;

// ── The collage ───────────────────────────────────────────────────────

const WIDTH = 1600;
const HEIGHT = 1000;
/** Drawn this much larger, then made smaller, so small print stays clean. */
const FINE = 2;
/** Apps drawing at the same time. */
const AT_ONCE = 3;
/** The sign over every building is left out: each part has a name of its own. */
const SIGN = 52;
/** How wide the open desk is, in the app's pixels. */
const DESK = 380;

interface Part {
  place: string;
  /** Where it lies in the picture. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** The app's own zoom. */
  zoom: number;
}

/** A third of the bytes; mixing dots of two colours would spoil the letters. */
const SMALL = ["+dither", "-colors", "256"];

const PARTS: Part[] = [
  { place: "town", x: 12, y: 12, w: 1576, h: 446, zoom: 1 },
  { place: "office", x: 12, y: 470, w: 860, h: 518, zoom: 0.78 },
  { place: "post", x: 884, y: 470, w: 346, h: 253, zoom: 0.66 },
  { place: "warehouse", x: 1242, y: 470, w: 346, h: 253, zoom: 0.66 },
  { place: "shipyard", x: 884, y: 735, w: 346, h: 253, zoom: 0.66 },
  { place: "observatory", x: 1242, y: 735, w: 346, h: 253, zoom: 0.66 },
];

const root = mkdtempSync(join(tmpdir(), "world-preview-"));
const at = (...path: string[]) => join(root, ...path);
/** Each part has an app of its own, so several can be drawn at once. */
const home = (place: string, ...path: string[]) => at(`app-${place}`, ...path);
const running: ChildProcess[] = [];

const env: Record<string, string> = {
  LANG: "C.UTF-8",
  TERM: "xterm-256color",
  SHELL: "/bin/sh",
  USER: "demo",
  // The sky follows the clock: whenever this runs, it is about noon.
  TZ: noon(new Date().getUTCHours()),
  HOME: at("home"),
  TMPDIR: at("run"),
  XDG_RUNTIME_DIR: at("run"),
  PATH: `${at("bin")}:/usr/bin:/bin`,
  // Short: a socket's whole path may be 107 letters long.
  HC_SESSION: "p",
  HERDR_APP_NO_UPDATE: "1",
  HERDR_APP_NO_SOUND: "1",
  HERDR_TELEMETRY: "0",
  XAUTHORITY: at("xauthority"),
};

function noon(utc: number) {
  const east = 12 - utc;
  return `<noon>${east > 0 ? "-" : "+"}${Math.abs(east)}`;
}

const run = (program: string, args: string[], more = {}, timeout = 30_000) =>
  execFileSync(program, args, {
    timeout,
    killSignal: "SIGKILL",
    env: { ...env, ...more },
    encoding: "utf8",
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
  });
/** Starts a program that `leave` ends. */
function begin(program: string, args: string[], more = {}) {
  const one = spawn(program, args, {
    env: { ...env, ...more },
    stdio: "ignore",
    cwd: root,
  });
  // One that cannot start never exits; whoever waits for it says so.
  one.once("error", () => running.splice(running.indexOf(one), 1));
  running.push(one);
  return one;
}
async function until(what: string, ready: () => string) {
  for (let tries = 0; tries < 50; tries += 1) {
    try {
      return ready();
    } catch {
      await sleep(200);
    }
  }
  throw new Error(`${what} did not start`);
}
const program = (name: string) => {
  const path = Bun.which(name);
  if (!path) throw new Error(`${name} is not installed`);
  return path;
};

/** An Xauthority entry for any host and display: family, two empty, name, key. */
function ticket() {
  const field = (value: Buffer) =>
    Buffer.concat([Buffer.from([value.length >> 8, value.length]), value]);
  return Buffer.concat([
    Buffer.from([0xff, 0xff, 0, 0, 0, 0]),
    field(Buffer.from("MIT-MAGIC-COOKIE-1")),
    field(randomBytes(16)),
  ]);
}

/** A screen nobody sees or may use but this script; X picks a free number. */
async function screen() {
  writeFileSync(env.XAUTHORITY, ticket(), { mode: 0o600 });
  const size = `${WIDTH * FINE}x${HEIGHT * FINE}x24`;
  const server = spawn(
    program("Xvfb"),
    [
      ...["-displayfd", "3", "-screen", "0", size, "-nolisten", "tcp"],
      ...["-auth", env.XAUTHORITY],
    ],
    { stdio: ["ignore", "ignore", "ignore", "pipe"] },
  );
  running.push(server);
  const number = await new Promise<string>((done, fail) => {
    server.stdio[3]?.once("data", (data) => done(String(data).trim()));
    server.once("exit", () => fail(new Error("Xvfb did not start")));
  });
  env.DISPLAY = `:${number}`;
}

/** One word of a shell command, whatever is in it. */
const quoted = (word: string) => `'${word.replaceAll("'", "'\\''")}'`;

/** Its own core with the one live terminal, and the World that lists it. */
async function world() {
  for (const folder of ["home", "run", "bin"])
    mkdirSync(at(folder), { recursive: true, mode: 0o700 });
  for (const name of ["hc", "herdr-core", "herdr-app"])
    symlinkSync(program(name), at("bin", name));
  // Started here rather than by the first `hc run`, so it is this script's to end.
  begin(at("bin/herdr-core"), ["serve"]);
  const core = await until(
    "herdr-core",
    () => JSON.parse(run("hc", ["server", "status", "--json"])).core.id,
  );
  writeFileSync(at("screen.txt"), SCREEN.trim());
  const { address } = JSON.parse(
    run("hc", [
      ...["run", "--bg", "--json", "--no-parent", "--no-notify", "--"],
      ...[
        "sh",
        "-c",
        "printf '\\033[?25l'; cat \"$1\"; sleep 9999",
        "desk",
        at("screen.txt"),
      ],
    ]),
  );
  const self = [process.execPath, import.meta.path, "world", core, address];
  const command = self.map(quoted).join(" ");
  writeFileSync(at("bin/herdr-world"), `#!/bin/sh\nexec ${command} "$@"\n`);
  chmodSync(at("bin/herdr-world"), 0o755);
  return address as string;
}

/** A folder for one app, with nothing of a first start left to show. */
function settle(place: string, size: number[], zoom: number) {
  const app = (file: string, value: unknown) =>
    writeFileSync(home(place, file), JSON.stringify(value));
  mkdirSync(home(place, "layouts"), { recursive: true });
  app("shared.json", { "frame.welcomed": "skipped" });
  // Else each new home says that the app was updated.
  app("update-notes.json", { last_run: version, presented: [] });
  app("settings.json", {
    updates: "off",
    telemetry: false,
    sounds: { enabled: false },
    appearance: "dark",
    zoom,
  });
  app("window.json", { state: "windowed", bounds: [0, 0, ...size] });
  return app;
}

/**
 * Photographs an app's window once nothing in it changes any more, or, when a
 * sidebar with a turning mark is `busy` for ever, after a while.
 */
async function still(
  place: string,
  mine: Record<string, string>,
  busy = false,
) {
  const picture = at(`${place}.png`);
  let last = "";
  let same = 0;
  for (let tries = 0; same < 3 && !(busy && tries > 15); tries += 1) {
    if (tries > 120) throw new Error(`${place} never came to rest`);
    await sleep(500);
    try {
      run("herdr-app", ["shot", picture], mine);
    } catch {
      continue; // Not open yet.
    }
    const now = Bun.hash(readFileSync(picture)).toString();
    same = tries > 8 && now === last ? same + 1 : 0;
    last = now;
  }
  const { errors } = JSON.parse(run("herdr-app", ["status"], mine));
  if (errors.length) throw new Error(`${place}: ${JSON.stringify(errors)}`);
  return picture;
}

/** The app's own zoom in the panel's picture, so a card of it can be read. */
const PANEL_ZOOM = 1.2;
/** How wide the panel is there, in the app's pixels. */
const PANEL_WIDTH = 540;

/**
 * The panel as someone gets it: the app's own first layout, copied to be
 * theirs, where the app itself puts a new mod.
 */
async function shootPanel() {
  const place = "panel";
  const size = [WIDTH * FINE, HEIGHT * FINE];
  settle(place, size, PANEL_ZOOM * FINE);
  cpSync(join(PANEL, "mods"), home(place, "mods"), { recursive: true });
  const mine = { HERDR_APP_HOME: home(place) };
  begin(at("bin/herdr-app"), [], mine);
  const ask = (...args: string[]) => run("herdr-app", ["do", ...args], mine);
  await until("the app", () => run("herdr-app", ["status"], mine));
  for (const [name, status, tab] of SPACES) {
    const show = `printf '\\033]7501;%s\\007\\033[?25l' "$1"; cat "$2"; sleep 9999`;
    const report = `state=${status}:app=claude-code`;
    ask(
      ...["space.new", "--name", name, "--tab", tab, "--argv"],
      JSON.stringify(["sh", "-c", show, "agent", report, at("screen.txt")]),
    );
  }
  ask("space.select:1");
  ask("layout.clone", "--name", "main", "--as", "mine");
  const docked = await until("the panel", () => {
    const { children } = JSON.parse(
      readFileSync(home(place, "layouts/mine.json"), "utf8"),
    );
    return children.find((one: any) => one.content?.mod === "world-panel").id;
  });
  ask("layout.resize", "--id", docked, "--px", String(PANEL_WIDTH));
  const picture = await still(place, mine, true);
  return [picture, "-filter", "Lanczos", "-resize", `${WIDTH}x${HEIGHT}!`];
}

/** One building in a window of its part's shape, as a picture. */
async function shoot(part: Part, terminal: string) {
  const { place, w, h, zoom } = part;
  const scale = zoom * FINE;
  const top = Math.round(SIGN * scale);
  const size = [w * FINE, h * FINE + top];
  const layout = JSON.parse(
    readFileSync(join(LAYOUT, "layouts/world.json"), "utf8"),
  );
  layout.children[1].active = place;
  if (place === "office") {
    withDesks(layout, [terminal]);
    layout.children[1].children[1].children[1].size = { px: DESK };
  }
  const app = settle(place, size, scale);
  cpSync(MOD, home(place, "mods/world"), { recursive: true });
  app("shared.json", { layout: "world", "frame.welcomed": "skipped" });
  app("layouts/world.json", layout);

  const mine = { HERDR_APP_HOME: home(place) };
  const window = begin(at("bin/herdr-app"), [], mine);
  const picture = await still(place, mine);
  const closed = new Promise((done) => window.once("exit", done));
  window.kill();
  await closed;
  return ["(", picture, "-crop", `${size[0]}x${h * FINE}+0+${top}`, "+repage"]
    .concat("-filter", "Lanczos", "-resize", `${w}x${h}!`)
    .concat("-bordercolor", "#7a5536", "-border", "3", ")")
    .concat("-geometry", `+${part.x - 3}+${part.y - 3}`, "-composite");
}

/** Ends everything this script started, and only then takes its folder away. */
async function leave() {
  if (existsSync(at("bin/hc")))
    try {
      // Asked first, so it ends its terminals too.
      run("hc", ["server", "stop"], {}, 5_000);
    } catch {
      // Not started yet, or it does not answer: ended like the rest.
    }
  await Promise.all(
    running.map(
      (one) =>
        one.exitCode !== null ||
        one.signalCode !== null ||
        new Promise((done) => {
          one.once("exit", done);
          one.kill("SIGKILL");
        }),
    ),
  );
  // A core that had to be killed leaves the process that holds its terminals.
  // It is known by this run's own folder, whose name no other has.
  const holder = `herdr-core hold .*/${basename(root)}/`;
  const { error } = spawnSync("pkill", ["-KILL", "-f", holder]);
  if (error) console.error(`Look for a process left behind: ${holder}`, error);
  rmSync(root, { recursive: true, force: true });
}

let leaving: Promise<never> | undefined;
/** Once, however it ends: done, failed, or stopped by the person. */
function finish(code: number) {
  leaving ??= leave().then(() => process.exit(code));
  return leaving;
}
for (const [signal, code] of [
  ["SIGINT", 130],
  ["SIGTERM", 143],
  ["SIGHUP", 129],
] as const)
  process.on(signal, () => finish(code));

const version = run("herdr-app", ["--version"], { PATH: process.env.PATH })
  .trim()
  .split(" ")
  .at(-1);
const panel = process.argv[2] === "panel";
const out = resolve(
  process.argv[panel ? 3 : 2] ?? join(panel ? PANEL : LAYOUT, "preview.png"),
);
/** Writes the finished picture, small, with nothing about how it was made. */
const save = (drawing: string[]) =>
  run("convert", [...drawing, "-strip", ...SMALL, `PNG8:${out}`]);
try {
  await screen();
  if (leaving) await leaving;
  const terminal = await world();
  if (leaving) await leaving;
  if (panel) save(await shootPanel());
  const drawn: string[][] = [];
  const queue = panel ? [] : [...PARTS.entries()];
  const draw = async () => {
    for (let next = queue.shift(); next && !leaving; next = queue.shift())
      drawn[next[0]] = await shoot(next[1], terminal);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, draw));
  if (!leaving) {
    const size = `${WIDTH}x${HEIGHT}`;
    const canvas = ["-size", size, "xc:#17120e", ...drawn.flat()];
    if (!panel) save(canvas);
    console.log(out);
  }
  await finish(0);
} catch (error) {
  // Stopping takes the windows away, so what fails after that is no news.
  if (!leaving) console.error(error);
  await finish(1);
}
