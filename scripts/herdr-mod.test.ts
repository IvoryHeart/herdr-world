import { expect, mock, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SETTINGS_PLACES } from "../shared/placeSettings";
import { TOWN_PLAN } from "../shared/townPlan";
import { CORE_FLOAT_LABEL } from "../server/src/herdr-core/topology";
import { defaultRoomColorFor } from "../shared/terminalColor";
import { townCarpetFor, townHostTheme } from "../web/src/world/town/townPaint";
import { townLookFor } from "../web/src/world/town/townSprites";
import { townLookOf } from "../web/src/world/agentProfiles";
import { TERMINAL_COLOR_HEX } from "../web/src/world/terminalColor";
import { LIST, listing } from "./herdr-app/files";
import { filesIn, PANEL, panelFiles } from "./herdr-app/panel";

/**
 * World's view for the Herdr desktop app (`herdr/herdr-world`): one mod, a
 * file for each building. The app's own `herdr-app check` needs the app; these
 * cases need neither it nor World. `gpui-kit`, `gpui-base` and `herdr` are
 * stood in for by a recorder of what is drawn.
 */
const ROOT = join(import.meta.dir, "../herdr/herdr-world");
const MOD = join(ROOT, "mods/world");
const NOW = 1_800_000_000_000;
const PLACES = [
  "town",
  "office",
  "post",
  "warehouse",
  "shipyard",
  "library",
  "university",
  "observatory",
  "apartments",
  "center",
];

type Node = {
  words: string[];
  id?: string;
  clicks: ((event: unknown, cx: unknown) => void)[];
  children: Node[];
  bg?: string;
  ink?: string;
  /** What it turns into under the pointer. */
  over?: { bg?: string; ink?: string };
};
const art = new Set<string>();
function element(path?: unknown): any {
  const node: Node = { words: [], clicks: [], children: [] };
  if (typeof path === "string") art.add(path);
  const add = (child: any) => {
    if (typeof child === "string") node.words.push(child);
    else node.children.push(child.node);
  };
  const self: any = new Proxy(
    {},
    {
      get(_target, name) {
        if (name === "node") return node;
        return (...args: any[]) => {
          if (name === "child") add(args[0]);
          else if (name === "children") for (const one of args[0]) add(one);
          else if (name === "when") {
            if (args[0]) args[1](self);
          } else if (name === "id") node.id = args[0];
          else if (name === "on_click") node.clicks.push(args[0]);
          else if (name === "hover") {
            const over = element();
            args[0](over);
            node.over = { bg: over.node.bg, ink: over.node.ink };
          } else if (name === "bg") node.bg = args[0];
          else if (name === "text_color") node.ink = args[0];
          return self;
        };
      },
    },
  );
  return self;
}
const words = (node: Node): string[] => [
  ...node.words,
  ...node.children.flatMap(words),
];
const find = (node: Node, id: string): Node | undefined =>
  node.id === id
    ? node
    : node.children.map((child) => find(child, id)).find(Boolean);

/** WCAG contrast of two `#rrggbb` colours. */
function contrast(one: string, other: string) {
  const light = (colour: string) => {
    const [r, g, b] = [1, 3, 5].map((k) => {
      const part = Number.parseInt(colour.slice(k, k + 2), 16) / 255;
      return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05;
  };
  const [dark, bright] = [light(one), light(other)].sort((a, b) => a - b);
  return bright! / dark!;
}
/** `#rrggbbaa` over another colour, as one colour. */
function over(colour: string, under: string) {
  const part = (hex: string, k: number) =>
    Number.parseInt(hex.slice(k, k + 2), 16);
  if (!/^#\w{8}$/.test(colour)) return colour;
  const alpha = part(colour, 7) / 255;
  return `#${[1, 3, 5]
    .map((k) => part(colour, k) * alpha + part(under, k) * (1 - alpha))
    .map((value) => Math.round(value).toString(16).padStart(2, "0"))
    .join("")}`;
}
/** Every text a person could not read well, on the nearest colour behind it. */
const faint = (
  node: Node,
  bg = "none",
  ink = "the app's own",
  pointed = false,
): string[] => {
  const look = pointed ? { ...node, ...clean(node.over) } : node;
  const behind = look.bg ? over(look.bg, bg) : bg;
  const colour = look.ink ?? ink;
  return [
    // The same again with the pointer on it.
    ...(node.over && !pointed ? faint(node, bg, ink, true) : []),
    ...node.words
      .filter((word) => word.trim())
      .flatMap((word) => {
        const known = [behind, colour].every((one) => /^#\w{6}/.test(one));
        const ratio = known ? contrast(behind, colour) : 0;
        return ratio >= 4.5
          ? []
          : [
              `${word.slice(0, 40)}: ${colour} on ${behind}, ${ratio.toFixed(1)}`,
            ];
      }),
    ...node.children.flatMap((child) => faint(child, behind, colour)),
  ];
};
const clean = (look: object = {}) =>
  Object.fromEntries(Object.entries(look).filter(([, value]) => value));

type Exec = { code: number; stdout: string; stderr: string };
const layoutFile = () =>
  JSON.parse(readFileSync(join(ROOT, "layouts/world.json"), "utf8"));
type Terminal = {
  address: string;
  labels?: Record<string, string>;
  argv?: string[];
};
const app = {
  exec: (async () => {
    throw new Error("not installed");
  }) as (program: string, args: string[], on: string | null) => Promise<Exec>,
  props: null as unknown,
  terminals: [] as Terminal[],
  hc: [] as string[][],
  told: [] as string[],
  /** The terminal ends as soon as it starts: another window holds it. */
  taken: false,
  /** The terminal is not seen for a while after it starts. */
  slow: false,
  unseen: [] as Terminal[],
  /** How often the app was asked for its whole list of terminals. */
  listed: 0,
  starts: () => {},
  layout: layoutFile(),
  ran: [] as [string, any][],
  machines: [{ name: null, layout: "ready" }] as {
    name: string | null;
    layout: string;
  }[],
  cores: "{}",
  visible: true,
  /** The terminals in the person's own tabs. */
  tabs: [] as string[],
  /** The windows over the layout: what each holds, by its id. */
  windows: new Map<string, any>(),
  shared: {} as Record<string, unknown>,
  zoom: 1,
  theme: { surface: "#1a1d21", foreground: "#f4f5f6", muted: "#a0a4aa" },
  typed: "",
};
let windowsOpened = 0;
mock.module("gpui-kit", () => ({
  View: class {},
  div: element,
  svg: element,
  image: element,
}));
mock.module("gpui-base", () => ({
  h_flex: () => element(),
  v_flex: () => element(),
  Input: { new: () => element() },
  InputState: { new: () => ({ value: () => app.typed, on: () => true }) },
  TextView: {
    // The app writes it in its own colours, whatever is set around it.
    markdown: (_id: string, text: string) =>
      element().text_color(app.theme.foreground).child(text),
  },
}));
mock.module("herdr", () => ({
  checking: () => false,
  exec: (program: string, args: string[], options: any) =>
    app.exec(program, args, options?.on ?? null),
  hc: async (args: string[]) => {
    const reply = (stdout: string) => ({ code: 0, stdout, stderr: "" });
    if (args[0] === "server") return reply('{"core":{"id":"core-here"}}');
    if (args[0] === "machine") return reply(app.cores);
    // Known to the core, though this window may not have seen it yet.
    if (args[0] === "get")
      return reply(
        JSON.stringify(
          [...app.terminals, ...app.unseen].find(
            (one) => one.address === args[1],
          ) ?? {},
        ),
      );
    app.hc.push(args);
    if (args[0] === "kill")
      app.terminals = app.terminals.filter((one) => one.address !== args[1]);
    if (args[0] !== "run") return reply("{}");
    const end = args.indexOf("--");
    const on = args.indexOf("--on");
    const address = `${on > 0 && on < end ? `${args[on + 1]}/` : ""}h${app.hc.length}`;
    const labels = Object.fromEntries(
      args
        .slice(0, end)
        .flatMap((word, k) => (args[k - 1] === "--label" ? [word] : []))
        .map((word) => [word.split("=")[0], word.slice(word.indexOf("=") + 1)]),
    );
    (app.slow ? app.unseen : app.terminals).push({
      address,
      labels,
      argv: args.slice(end + 1),
    });
    app.starts();
    return reply(JSON.stringify({ address }));
  },
  machines: () => app.machines,
  home: () => "/work",
  layout: () => structuredClone(app.layout),
  notify: ({ body }: { body: string }) => app.told.push(body),
  props: () => app.props,
  run: (name: string, args: any) => {
    app.ran.push([name, args]);
    // The app takes these one after another, a moment after they are asked.
    queueMicrotask(() => {
      if (name === "layout.set") app.layout = args.layout;
      if (name === "terminal.kill")
        app.terminals = app.terminals.filter(
          (one) => one.address !== args.terminal,
        );
      if (name === "layout.select") app.layout.children[1].active = args.child;
    });
  },
  terminals: () => {
    app.listed += 1;
    return app.terminals;
  },
  theme: () => app.theme,
  settings: () => ({ zoom: app.zoom }),
  panes: () => app.tabs.map((terminal) => ({ terminal })),
  openOverlay: (spec: any) => {
    const id = `window-${++windowsOpened}`;
    app.windows.set(id, spec);
    return id;
  },
  closeOverlay: (id: string) => app.windows.delete(id),
  shared: (key: string) => app.shared[key],
  setShared: (key: string, value: unknown) => {
    app.shared[key] = value;
  },
  window: () => ({ visible: app.visible }),
}));

// Fixed order: the first import of the mod evaluates against the stand-ins.
const load = (file: string) => import(join(MOD, file)) as Promise<any>;
const office = await load("office-model.js");
const look = await load("look.js");
const { demoReply, demoWorld } = await load("demo.js");
const { clock } = await load("clock.js");
/** The window's clock stands still until a test moves it. */
let now = NOW;
clock.now = () => now;
const books = await load("library-model.js");
const crates = await load("warehouse-model.js");
const feeds = await load("feeds.js");
const { NEEDS_WORLD, site } = await load("world.js");
const { Measured } = await load("kit.js");
const { skyNow, perHost, streets } = await load("town.js");
const { default: World } = await load("main.js");

/** One block of the layout; `settle` waits for everything it started. */
async function block(role: string, more: object = {}) {
  const tasks: Promise<unknown>[] = [];
  const opened: string[] = [];
  const ticks: ((cx: unknown) => void)[] = [];
  let asked = 0;
  const cx: any = {
    notify: () => {
      asked += 1;
    },
    open_url: (url: string) => opened.push(url),
    write_to_clipboard() {},
    sleep: async (ms: number) => {
      if (app.taken && ms > 500) app.terminals = [];
    },
    timer: { every: (_ms: number, tick: any) => ticks.push(tick) },
    spawn: (body: (cx: unknown) => Promise<unknown>) => {
      tasks.push(body(cx));
    },
  };
  app.props = { role, ...more };
  const view = new World();
  view.init({}, cx);
  const settle = async () => {
    for (let done = 0; done < tasks.length; done++) await tasks[done];
  };
  await settle();
  /** What the timer does next: feeds that became due are read. */
  const tick = async () => {
    for (const one of ticks) one(cx);
    await settle();
  };
  const draw = () => view.render().node as Node;
  const press = (id: string) => find(draw(), id)!.clicks[0]!({}, cx);
  const click = async (id: string) => {
    press(id);
    await settle();
  };
  return {
    draw,
    press,
    click,
    opened,
    tick,
    close: () => view.close(),
    /** How often it asked to be drawn again. */
    asked: () => asked,
    text: () => words(draw()).join("\n"),
  };
}
/** A window just opened on `place`, with nothing read yet. */
function fresh(place: string, exec: typeof app.exec) {
  app.exec = exec;
  app.layout = layoutFile();
  app.layout.children[1].active = place;
  app.ran = [];
  app.terminals = [];
  app.hc = [];
  app.told = [];
  app.taken = false;
  app.slow = false;
  app.unseen = [];
  app.starts = () => {};
  app.machines = [{ name: null, layout: "ready" }];
  app.cores = "{}";
  app.typed = "";
  app.tabs = [];
  app.windows.clear();
  app.shared = {};
  app.zoom = 1;
  site.found = null;
  now = NOW;
  feeds.setExample(false);
  feeds.show(place);
}
const said = (value: unknown): Exec => ({
  code: 0,
  stdout: JSON.stringify(value),
  stderr: "",
});

const ls = () => said({ ok: true, result: demoWorld(now) });

test("the Office repeats World's count, order, names and hosts", () => {
  const view = office.office(demoWorld(NOW));
  // One of the four at work also waits for an answer: she counts in both.
  expect([view.needsYou, view.working, view.finished]).toEqual([5, 4, 3]);
  expect(view.hosts.map((host: any) => host.name)).toEqual([
    "laptop",
    "studio",
  ]);
  expect(
    view.hosts[0].queue.map((one: any) => [one.kind, one.agent.name]),
  ).toEqual([
    ["blocked", "Rowan"],
    ["done", "Maple"],
    ["done", "Fern"],
  ]);
  // The Post office has the same people: World's queue, then questions.
  const names = (rows: any[]) => rows.map((one) => one.agent?.name ?? null);
  expect(names(view.letters)).toEqual([
    "Rowan",
    "Aspen",
    null,
    "dev server",
    "Hazel",
  ]);
  expect(names(view.parcels)).toEqual(["Maple", "Fern", "Willow"]);
});

test("every question World counts is a letter, also one from a plain terminal", () => {
  const world: any = demoWorld(NOW);
  const view = office.office(world);
  // As many letters as World counts, each question with its age.
  expect(view.letters).toHaveLength(world.needs_you);
  expect(
    view.letters
      .filter((one: any) => one.kind === "ask")
      .map((one: any) => [one.askId, (NOW - one.at) / 60_000]),
  ).toEqual([
    ["ask-demo-1", 40],
    ["ask-demo-2", 12],
    ["ask-demo-3", 7],
  ]);
  // The terminal that asked is marked, and its building counts it with the
  // blocked agent and the agent's question.
  const [laptop, studio] = view.hosts;
  const shells = laptop.rooms.flatMap((room: any) => room.shells);
  expect(shells.map((one: any) => [one.name, one.asks])).toEqual([
    ["dev server", true],
    ["tests", false],
  ]);
  expect([laptop.needs, studio.needs]).toEqual([3, 1]);
  expect(laptop.rooms.map((room: any) => [room.name, room.needs])).toEqual([
    ["garden-planner", 2],
    ["recipe-box", 1],
    ["notes", 0],
  ]);
  // A World before it listed its questions: its agents' marks stand for them.
  delete world.asks;
  const before = office.office(world);
  expect(
    before.letters.map((one: any) => [one.kind, one.agent.name, one.at]),
  ).toEqual([
    ["blocked", "Rowan", NOW - 4 * 60_000],
    ["blocked", "Aspen", NOW - 2 * 60_000],
    ["ask", "Hazel", null],
  ]);
});

test("badges show World's counts: two questions from one terminal count twice", async () => {
  // A second question from the dev server, in the room where Rowan is
  // blocked: World counts the room 3 and the laptop 4 (shared/needsYou.ts).
  const world: any = demoWorld(NOW);
  world.asks.push({
    ask_id: "ask-demo-4",
    at: NOW - 3 * 60_000,
    connection_id: "demo",
    pane_id: "d6",
  });
  world.needs_you = 6;
  world.groups[0].runtimes[0].workspaces[0].needs_you = 3;
  world.town.buildings[0].needs_you = 4;
  const view = office.office(world);
  expect(view.letters).toHaveLength(6);
  expect(view.hosts[0].rooms[0].needs).toBe(3);
  fresh("office", async (_program, args) =>
    args[0] === "ls" ? said({ ok: true, result: world }) : said({}),
  );
  const floor = await block("office");
  expect(floor.text()).toContain("!3");
  feeds.show("town");
  expect((await block("town")).text()).toContain("!4");
});

test("the Post office shows every question with its age, and opens it", async () => {
  const calls: string[][] = [];
  fresh("post", async (_program, args) => {
    calls.push(args);
    return args[0] === "ls" ? ls() : said({});
  });
  const { click, text } = await block("post");
  expect(text()).toContain("5 things for you");
  // A plain terminal's question, and one World placed on no terminal here.
  expect(text()).toContain("dev server");
  expect(text()).toContain("A question for you");
  for (const age of ["\n40m", "· 12m", "· 7m"]) expect(text()).toContain(age);
  await click("letter-ask-demo-1");
  expect(calls.at(-1)).toEqual([
    "open",
    "question",
    "ask-demo-1",
    "--print",
    "--json",
  ]);
});

test("people, carpets and roofs are the ones World published, else Town's", () => {
  for (const id of ["a", '["local","terminal","t1"]', "studio"])
    expect(look.lookOf(null, id)).toEqual(townLookFor(id));
  const chosen = {
    skin: "#111111",
    hair: "#222222",
    hair_style: "shaved",
    outfit: "coat",
    shirt: "#333333",
    pants: "#444444",
    accessory: "none",
  } as const;
  const { style, skin } = townLookOf(chosen);
  expect(look.lookOf(chosen, "a")).toMatchObject({ style, skin });
  const world: any = demoWorld(NOW);
  const room = world.groups[0].runtimes[0].workspaces[0];
  room.colour = null;
  room.tabs[0].panes[0].colour = "pink";
  Object.assign(world.town.buildings[0], { theme: 4, colour: "teal" });
  const [host] = office.office(world).hosts;
  expect(host.rooms[0].carpet).toBe(townCarpetFor("demo:garden"));
  expect(host.rooms[0].colour).toBe(
    TERMINAL_COLOR_HEX[defaultRoomColorFor("demo:garden")],
  );
  expect(host.rooms[0].agents[0].colour).toBe(TERMINAL_COLOR_HEX.pink);
  const { roof, wall } = townHostTheme("demo", 4, "teal");
  expect(host.theme).toMatchObject({ roof, wall });
});

test("a desk names this window's terminal only when it can be no other", () => {
  const terminals = (result: any, cores = {}) =>
    office
      .office(result, cores)
      .hosts.map((host: any) => host.rooms[0].agents[0].terminal);
  const result: any = demoWorld(NOW);
  // Neither machine's core is one this app knows, by name or by place: a
  // terminal here may have the same short id and be another one.
  expect(terminals(result)).toEqual([null, null]);
  result.groups[0].runtimes[0].core_id = "core-a";
  result.groups[1].runtimes[0].core_id = "core-b";
  expect(terminals(result, { "core-c": "" })).toEqual([null, null]);
  expect(terminals(result, { "core-a": "", "core-b": "studio-mac" })).toEqual([
    "d1",
    "studio-mac/s1",
  ]);
  // World on another machine: this computer's core is the bare one.
  const away = { "core-a": "desk", "core-b": "" };
  expect(terminals(result, away)).toEqual(["desk/d1", "s1"]);
  expect(
    office.coreNames(
      '{"core":{"id":"core-b"}}',
      '{"machines":[{"id":"core-a","name":"desk"},{"id":"x","name":"t","temporary":true}]}',
    ),
  ).toEqual(away);
  // Two cores on one host share short terminal ids: only the one this app
  // knows opens here, whatever else its machine is known by.
  const [first] = result.groups[0].runtimes;
  result.groups[0].aliases = ["core-a", "core-old"];
  first.core_id = "core-new";
  expect(terminals(result, away)[0]).toBeNull();
  // The Herdr TUI's panes are not the app's terminals.
  result.groups[0].runtimes = [{ ...first, runtime: "herdr" }];
  expect(terminals(result, away)[0]).toBeNull();
});

test("the Office's buildings and counts are the ones World published", () => {
  const result: any = demoWorld(NOW);
  const [home] = result.groups;
  const [first] = home.runtimes;
  // The Herdr TUI and herdr-core on one computer, and a second view of the TUI.
  home.runtimes = [
    first,
    { ...first, connection_id: "tui", runtime: "herdr", workspaces: [] },
    { ...first, connection_id: "tui-again", runtime: "herdr" },
  ];
  const buildings = (published: object[]) => {
    result.town.buildings = published;
    return office.office(result).hosts.map((one: any) => [one.key, one.name]);
  };
  const one = (key: string, label: string, connection_ids: string[]) => ({
    key,
    label,
    host: "demo",
    connection_ids,
  });
  // "One per runtime", then "One per machine": World's order and names.
  expect(
    buildings([
      one("r:tui", "laptop TUI", ["tui"]),
      one("r:c", "laptop", ["demo"]),
    ]),
  ).toEqual([
    ["r:tui", "laptop TUI"],
    ["r:c", "laptop"],
  ]);
  expect(buildings([one("m", "laptop", ["demo", "tui"])])).toEqual([
    ["m", "laptop"],
  ]);
  // The second view is World's to leave out: nobody is drawn twice.
  const agents = office
    .office(result)
    .hosts.flatMap((host: any) =>
      host.rooms.flatMap((room: any) => room.agents),
    )
    .map((agent: any) => agent.key);
  expect(new Set(agents).size).toBe(agents.length);
  result.town.working = 7;
  result.town.finished = 5;
  expect(office.office(result)).toMatchObject({ working: 7, finished: 5 });
});

test("desks open beside the floor and leave the layout as it was", () => {
  const asShipped = layoutFile();
  expect(office.openDesks(asShipped)).toEqual([]);
  const open = office.withDesks(layoutFile(), ["t1", "mac/t2", "t3"]);
  expect(office.openDesks(open)).toEqual(["t1", "mac/t2", "t3"]);
  const row = (tree: any) => tree.children[1].children[1].children[1];
  expect(row(open).hidden).toBeUndefined();
  expect(row(open).children).toHaveLength(2);
  const shut = office.withDesks(open, []);
  expect(row(shut).hidden).toBe(true);
  expect(row(shut).children).toEqual(row(asShipped).children);
});

/** A live `ls` whose laptop is this computer's core, with a Herdr TUI beside. */
function mixed() {
  const result: any = demoWorld(now);
  result.groups[0].aliases = ["core-here"];
  result.groups[0].runtimes[0].core_id = "core-here";
  const [studio] = result.groups[1].runtimes;
  studio.runtime = "herdr";
  for (const room of studio.workspaces)
    for (const tab of room.tabs)
      for (const pane of tab.panes) pane.terminal_id = `term-${pane.pane_id}`;
  return result;
}
/** The program World names for the terminal `open agent pane:<id>` found. */
const attachTo = (id: string) => ({
  on_world_host: true,
  argv: ["env", "herdr", "terminal", "attach", `term-${id}`, "--takeover"],
});
const attach = attachTo("s1");
/** World's answer to `open agent pane:<id>`. */
const opens = (
  args: string[],
  how: object | undefined = attachTo(args[2]!.slice(5)),
  more = {},
) => ({
  ok: true,
  result: {
    link: "http://x/",
    target: {
      terminal_id: `term-${args[2]!.slice(5)}`,
      generation: 1,
      ...more,
    },
    attach: how,
  },
});

test("a letter opens its agent's terminal here, whichever runtime has it", async () => {
  const calls: string[][] = [];
  let how: object | undefined = attach;
  fresh("post", async (_program, args) => {
    calls.push(args);
    if (args[0] === "ls") return said({ ok: true, result: mixed() });
    if (args[0] === "open")
      return said({ ...opens(args), ...(how ? {} : { result: {} }) });
    return said({});
  });
  app.terminals = [{ address: "d2" }];
  // The sign learns which herdr-core is this computer's.
  await block("sign");
  const { click, text, opened } = await block("post");
  expect(text()).toContain("Rowan");
  await click('letter-["demo","d2"]');
  expect(office.openDesks(app.layout)).toEqual(["d2"]);
  expect(app.ran.map(([name]) => name)).toEqual([
    "layout.set",
    "layout.select",
    "pane.focus",
  ]);
  expect(app.layout.children[1].active).toBe("office");
  expect(app.hc).toEqual([]);
  // The Herdr TUI's agent: World says how, a helper terminal shows it.
  const letter = 'letter-["demo-studio","s1"]';
  await click(letter);
  expect(calls.at(-1)).toEqual([
    "open",
    "agent",
    "pane:s1",
    "--connection",
    "demo-studio",
    "--print",
    "--json",
  ]);
  expect(app.hc).toEqual([
    [
      ...["run", "--bg", "--json", "--rm", "--no-parent", "--no-notify"],
      // World's own word for a terminal that is nobody's desk.
      ...["--label", `${CORE_FLOAT_LABEL}=desk`],
      ...["--label", expect.stringContaining('"demo-studio","term-s1"]')],
      ...["--label", `world.runs=${JSON.stringify(attach.argv)}`, "--"],
      ...attach.argv,
    ],
  ]);
  const helper = app.terminals.at(-1)!.address;
  expect(office.openDesks(app.layout)).toEqual(["d2", helper]);
  // Again: the same desk, not a second viewer.
  await click(letter);
  expect(app.hc).toHaveLength(1);
  expect(office.openDesks(app.layout)).toEqual(["d2", helper]);
  // Its plate names the agent; Close ends the helper, and no other terminal.
  const plate = await block("plate", { terminal: helper });
  expect(plate.text()).toContain("Aspen");
  // Closing takes the plate away, so nothing it waits for later is done.
  plate.press("close");
  expect(app.hc.at(-1)).toEqual(["kill", helper]);
  await plate.tick();
  expect(office.openDesks(app.layout)).toEqual(["d2"]);
  await (await block("plate", { terminal: "d2" })).click("close");
  expect(app.hc).toHaveLength(2);
  // Nothing about an agent goes to the browser, not even when it fails.
  how = undefined;
  await click(letter);
  how = attach;
  app.taken = true;
  await click(letter);
  expect(office.openDesks(app.layout)).toEqual([]);
  expect(app.told).toEqual([
    "World knows no way to show this terminal here.",
    "Aspen's terminal is in use in another window. Close it there and try again.",
  ]);
  expect(opened).toEqual([]);
});

test("a crowded town is drawn from one list of the app's terminals", async () => {
  // The app makes that list anew on every ask, and stops a slow drawing: its
  // picture stays, but no click on it opens a terminal any more.
  const result = mixed();
  for (const { runtimes } of result.groups)
    for (const { workspaces } of runtimes)
      for (const { tabs } of workspaces)
        for (const tab of tabs)
          tab.panes = tab.panes.flatMap((pane: any) =>
            Array.from({ length: 12 }, (_, n) =>
              n
                ? {
                    ...pane,
                    pane_id: `${pane.pane_id}x${n}`,
                    terminal_id: `term-${pane.pane_id}x${n}`,
                  }
                : pane,
            ),
          );
  const live = async (_program: string, args: string[]) => {
    if (args[0] === "ls") return said({ ok: true, result });
    return said(args[0] === "open" ? opens(args) : {});
  };
  for (const place of PLACES) {
    fresh(place, live);
    app.terminals = Array.from({ length: 60 }, (_, n) => ({
      address: `other${n}`,
    }));
    const { draw } = await block(place);
    app.listed = 0;
    draw();
    expect([place, app.listed <= 1]).toEqual([place, true]);
  }
  fresh("office", live);
  await block("sign");
  const { click, draw } = await block("office");
  const desk = 'desk-["demo-studio","s1x7"]';
  await click(desk);
  const [helper] = office.openDesks(app.layout);
  expect(app.terminals.map((one) => one.address)).toEqual([helper]);
  const { draw: plate } = await block("plate", { terminal: helper });
  app.listed = 0;
  expect(words(plate()).join()).toContain("Aspen");
  expect(app.listed).toBe(1);
  // The floor marks the one agent whose desk is open.
  const gold = (node: Node): string[] => [
    ...(node.bg === "#ffd166" ? node.words : []),
    ...node.children.flatMap(gold),
  ];
  expect(gold(draw())).toHaveLength(1);
});

test("a drawing the app cut off is tried again, a finished one is left alone", async () => {
  fresh("office", async () => ls());
  const { draw, tick, asked } = await block("office");
  await tick();
  draw();
  const before = asked();
  await tick();
  expect(asked()).toBe(before);
  const { terminals } = app;
  // As when the app stops the script halfway.
  const stop = () =>
    Object.defineProperty(app, "terminals", {
      configurable: true,
      get: () => {
        throw new Error("interrupted");
      },
    });
  const go = () =>
    Object.defineProperty(app, "terminals", {
      configurable: true,
      writable: true,
      value: terminals,
    });
  stop();
  expect(draw).toThrow("interrupted");
  go();
  await tick();
  expect(asked()).toBe(before + 1);
  draw();
  await tick();
  expect(asked()).toBe(before + 1);
  // One that never finishes is not drawn for ever, until there is news.
  stop();
  for (let k = 0; k < 6; k += 1) {
    expect(draw).toThrow("interrupted");
    await tick();
  }
  const tired = asked();
  expect(tired).toBeLessThanOrEqual(before + 4);
  go();
  feeds.changed();
  await tick();
  expect(asked()).toBe(tired + 1);
});

test("a terminal on another computer is shown over Herdr's connection to it", async () => {
  let known = false;
  fresh("post", async (_program, args) => {
    const result = mixed();
    if (known) result.groups[1].aliases = ["core-b"];
    if (args[0] === "ls") return said({ ok: true, result });
    if (args[0] !== "open") return said({});
    return said(opens(args, { ...attach, on_world_host: false }));
  });
  app.cores = '{"machines":[{"id":"core-b","name":"studio-mac"}]}';
  now += 60_000;
  await block("sign");
  const place = await block("post");
  const letter = 'letter-["demo-studio","s1"]';
  await place.click(letter);
  expect(app.hc).toEqual([]);
  expect(app.told).toEqual([
    "Connect this Herdr to studio to open its terminals here.",
  ]);
  known = true;
  now += 60_000;
  await place.tick();
  await place.click(letter);
  expect(app.hc[0]!.join(" ")).toContain("--on studio-mac -- env herdr");
  expect(office.openDesks(app.layout)).toEqual(["studio-mac/h1"]);

  // Out of reach, its desk waits; ended while the machine answers, it goes.
  const sign = await block("sign");
  app.unseen = app.terminals;
  app.terminals = [{ address: "here" }];
  await sign.tick();
  expect(office.openDesks(app.layout)).toEqual(["studio-mac/h1"]);
  app.terminals = [{ address: "here" }, { address: "studio-mac/other" }];
  await sign.tick();
  expect(office.openDesks(app.layout)).toEqual([]);
  // This window only missed it: what nobody closed is not ended.
  expect(app.hc.some(([verb]) => verb === "kill")).toBe(false);
});

test("a click opens only the terminal it was meant for, and leaves no helper behind", async () => {
  let more = {};
  let during = () => {};
  fresh("post", async (_program, args) => {
    if (args[0] === "ls") return said({ ok: true, result: mixed() });
    if (args[0] !== "open") return said({});
    during();
    return said(opens(args, attach, more));
  });
  const sign = await block("sign");
  const place = await block("post");
  const letter = 'letter-["demo-studio","s1"]';
  const helpers = () => app.terminals.length;
  // The pane is somebody else's since World last looked, or its Herdr began
  // again: nothing is started.
  for (more of [{ terminal_id: "term-other" }, { generation: 2 }]) {
    await place.click(letter);
    expect(app.hc).toEqual([]);
    expect(app.told.pop()).toContain("Aspen is no longer there");
  }
  more = {};
  // It appears too late to be shown: it is ended, not left holding it.
  app.slow = true;
  await place.click(letter);
  expect(app.hc.at(-1)).toEqual(["kill", "h1"]);
  expect(office.openDesks(app.layout)).toEqual([]);
  app.slow = false;
  // Another World is chosen while the helper starts.
  app.starts = () => {
    app.layout.children[0].content.props.world = "studio-mac";
  };
  await place.click(letter);
  expect(helpers()).toBe(0);
  expect(office.openDesks(app.layout)).toEqual([]);
  expect(app.ran).toEqual([]);
  // A program put in the helper's place meanwhile keeps its address and
  // labels, and is not this view's to end.
  delete app.layout.children[0].content.props.world;
  app.starts = () => {
    // Another session's viewer of a terminal with the same id.
    app.terminals.at(-1)!.argv!.splice(2, 0, "--session", "other");
    app.layout.children[0].content.props.world = "studio-mac";
  };
  await place.click(letter);
  expect(helpers()).toBe(1);
  app.terminals = [];
  // Or while World is asked: none is started at all.
  app.starts = () => {};
  delete app.layout.children[0].content.props.world;
  const runs = () => app.hc.filter(([verb]) => verb === "run").length;
  const before = runs();
  during = () => {
    app.layout.children[0].content.props.world = "studio-mac";
  };
  await place.click(letter);
  expect(runs()).toBe(before);
  during = () => {};
  delete app.layout.children[0].content.props.world;

  // The same pane id in another World is another agent: its plate does not
  // name them, and a click there starts a helper of its own.
  await place.click(letter);
  const [first] = office.openDesks(app.layout);
  const plate = () => block("plate", { terminal: first });
  expect((await plate()).text()).toContain("Aspen");
  app.layout.children[0].content.props.program = "/opt/other-world";
  site.found = null;
  now += 60_000;
  await sign.tick();
  await place.tick();
  expect((await plate()).text()).not.toContain("Aspen");
  await place.click(letter);
  expect(office.openDesks(app.layout)).toHaveLength(2);
});

test("a row of an earlier run of a runtime is nobody's", async () => {
  fresh("center", async (_program, args) => {
    if (args[0] === "--version") return said("0.4.1");
    const reply = demoReply(args, now);
    for (const row of reply.result.rows ?? [])
      if (row.identity?.connection_id === "demo")
        row.identity.connection_generation = 0;
    return said(reply);
  });
  const hall = await block("center");
  await hall.tick();
  expect(hall.text()).toContain("weather-station");
  expect(hall.text()).not.toContain("garden-planner");
});

test("a reader, a room and a row of the accounts lead to terminals; a finished agent says it has none", async () => {
  fresh("library", async (_program, args) => {
    if (args[0] === "ls") return said({ ok: true, result: mixed() });
    if (args[0] === "open") return said(opens(args));
    return said(demoReply(args, now));
  });
  app.terminals = ["d1", "d2", "d3"].map((address) => ({ address }));
  await block("sign");
  const library = await block("library");
  await library.tick();
  await library.click("reader-d1");
  expect(office.openDesks(app.layout)).toEqual(["d1"]);
  feeds.show("office");
  const floor = await block("office");
  const room = Object.values(
    mixed().groups[1].runtimes[0].workspaces,
  )[0] as any;
  await floor.click(`room-demo-studio:${room.workspace_id}`);
  expect(app.hc.filter(([verb]) => verb === "run").length).toBeGreaterThan(1);
  expect(
    office.openDesks(app.layout).every((one: string) => one[0] === "h"),
  ).toBe(true);
  // A room whose terminals are all here: the list is read to draw the floor
  // for the click, and once more for everyone in the room.
  app.listed = 0;
  await floor.click(
    `room-demo:${mixed().groups[0].runtimes[0].workspaces[0].workspace_id}`,
  );
  expect(office.openDesks(app.layout)).toEqual(["d1", "d2"]);
  expect(
    app.listed - app.hc.filter(([verb]) => verb === "kill").length,
  ).toBeLessThanOrEqual(2);
  feeds.show("apartments");
  const flats = await block("apartments");
  await flats.click("flat-r0");
  expect(app.told.at(-1)).toContain("has left its terminal");
  for (const one of [library, floor, flats]) expect(one.opened).toEqual([]);
});

test("only the building on show reads World, and the sign always counts", async () => {
  const reads: string[] = [];
  fresh("observatory", async (_program, args) => {
    reads.push(args[0]!);
    return args[0] === "ls" ? ls() : said({ ok: true, result: {} });
  });
  const library = await block("library");
  const sign = await block("sign");
  expect(reads.filter((one) => one !== "--version")).toEqual(["ls"]);
  expect(sign.text()).toContain("3");
  expect(find(sign.draw(), "count-b-blocked")).toBeDefined();
  // Going in starts its reads.
  await sign.click("go-library");
  await library.tick();
  expect(reads).toContain("memory");
});

test("a hidden window gets its first answers, then rests", async () => {
  let asked = 0;
  fresh("office", async (_program, args) => {
    if (args[0] === "ls") asked += 1;
    return ls();
  });
  app.visible = false;
  try {
    const place = await block("office");
    expect(place.text()).toContain("laptop");
    now = NOW + 60_000;
    await place.tick();
    expect(asked).toBe(1);
    now = NOW + 6 * 60_000;
    await place.tick();
    expect(asked).toBe(2);
    // In sight again, it reads as often as before.
    app.visible = true;
    now = NOW + 7 * 60_000;
    await place.tick();
    expect(asked).toBe(3);
  } finally {
    app.visible = true;
  }
});

test.each(["localhost", "127.0.0.1", "[::1]"])(
  "without World here, a connected machine's World is asked through Herdr, never at %s",
  async (host) => {
    const asked: [string | null, string][] = [];
    fresh("town", async (program, args, on) => {
      asked.push([on, args[0]!]);
      if (program === "curl")
        return {
          code: args.at(-1)!.includes("192.0.2.7") ? 0 : 7,
          stdout: "",
          stderr: "",
        };
      if (on !== "desk") throw new Error("not installed");
      if (program !== "sh") return { code: 127, stdout: "", stderr: "" };
      const command = args.slice(3);
      if (command[0] === "ls") return ls();
      if (command[0] === "open")
        return said({
          ok: true,
          result: {
            link: `http://${host}:8787/#go`,
            network_links: [
              "http://198.51.100.1:8787/#go",
              "http://192.0.2.7:8787/#go",
            ],
          },
        });
      return said({ ok: true });
    });
    app.machines = [
      { name: null, layout: "ready" },
      { name: "asleep", layout: "unavailable" },
      { name: "desk", layout: "ready" },
    ];
    const sign = await block("sign");
    expect(site.found.on).toBe("desk");
    expect(asked.some(([on]) => on === "asleep")).toBe(false);
    expect(sign.text()).toContain("on desk");
    // That address would be this computer: the link is one it can reach.
    await sign.click("browser");
    expect(sign.opened).toEqual(["http://192.0.2.7:8787/#go"]);
  },
);

test.each(["--version", "ls"])(
  "a window reloaded while %s was under way asks again",
  async (under) => {
    const never = new Promise<Exec>(() => {});
    const asked = Promise.withResolvers<void>();
    let dropping = true;
    fresh("town", async (_program, args) => {
      if (dropping && args[0] === under) {
        asked.resolve();
        return never;
      }
      return args[0] === "ls" ? ls() : said({ ok: true, result: {} });
    });
    // The app drops these blocks' work: nothing they asked ever answers.
    void block("sign");
    void block("town");
    await asked.promise;
    dropping = false;
    const sign = await block("sign");
    const town = await block("town");
    expect(town.text()).toContain("laptop");
    expect(find(sign.draw(), "count-b-blocked")).toBeDefined();
  },
);

test("the harbour's sign counts the projects with a release, as World's Town does", async () => {
  const repositories = ["a", "b", "c", "d", "e", "f"].map((id) => `demo/${id}`);
  const shown = async (withRelease: string[]) => {
    fresh("town", async (_program, args) => {
      const reply: any = demoReply(args, NOW);
      if (args[0] !== "shipyard") return said(reply ?? { ok: true });
      if (args[1] === "list") return said({ ...reply, repositories });
      const items = withRelease.includes(args[2]!)
        ? [{ tag: "v1.0.0", channel: "stable" }]
        : [];
      return said({
        repo: args[2],
        state: "fresh",
        data: { releases: { items } },
      });
    });
    const town = await block("town");
    // The list first, then the projects, a few at a time.
    await town.tick();
    await town.tick();
    return town.text();
  };
  // The one with a release comes last: it is counted and moored all the same.
  const one = await shown(["demo/f"]);
  expect(one).toContain("1 project");
  expect(one).not.toContain("1 projects");
  expect(one).toContain("f v1.0.0");
  expect(await shown([])).toContain("0 projects");
});

const twelve = Array.from({ length: 12 }, (_, k) => `demo/r${k}`);
/** World with these repositories, this catalog and GitHub in this state. */
function harbourOf(
  place: string,
  catalog: () => object,
  {
    github = () => "connected",
    show = () => ({ ships: 1 }),
  }: { github?: () => string; show?: (repo: string) => object } = {},
) {
  const read: string[] = [];
  fresh(place, async (_program, args) => {
    const reply: any = demoReply(args, NOW);
    if (args[0] === "pulls")
      return said({
        ...reply,
        result: {
          bays: [],
          projects: [],
          github: { state: github(), detail: "GitHub is turned off." },
        },
      });
    if (args[0] !== "shipyard") return said(reply ?? { ok: true });
    if (args[1] === "list")
      return said({ ...reply, repositories: twelve, ...catalog() });
    read.push(args[2]!);
    const { ships, ...more }: any = show(args[2]!);
    const items = ships ? [{ tag: "v1.0.0", channel: "stable" }] : [];
    const waiting = { state: ships ? "ready" : "no_baseline", complete: true };
    return said({
      repo: args[2],
      state: "fresh",
      data: { releases: { items }, waiting },
      ...more,
    });
  });
  return read;
}
const none = { released: [], releasedPending: false, releasedUnknown: [] };
const NO_RELEASE = /No release yet|Nothing stored yet|0 projects/;
const NO_PULLS = "0 open pull requests";

test("only the pipelines of repositories with a release are read", async () => {
  const seen = async (place: string, catalog: object, more = {}) => {
    const read = harbourOf(place, () => catalog, more);
    const one = await block(place);
    for (let k = 0; k < 4; k += 1) await one.tick();
    return { read, text: one.text() };
  };
  const one = { ...none, released: ["demo/r3"] };
  for (const place of ["town", "warehouse", "shipyard"])
    expect((await seen(place, one)).read).toEqual(["demo/r3"]);
  expect((await seen("town", one)).text).toContain("1 project");
  // The others are named without a read, and never by the dozen.
  const yard = await seen("shipyard", one);
  expect(yard.text).toContain("v1.0.0");
  expect(yard.text).toContain("No release yet: demo/r0, demo/r1");
  expect(yard.text).toContain("and 5 more");
  // In the Warehouse the released one holds nothing either.
  expect((await seen("warehouse", one)).text).toContain("and 6 more");

  // Still being asked, off, or none at all: World's lists say nothing of any
  // repository, so neither does the view, and it reads none to find out.
  const asking = { ...none, releasedPending: true, releasedUnknown: twelve };
  const off = { github: () => "disabled" };
  for (const place of ["town", "warehouse", "shipyard"])
    for (const [catalog, more] of [[asking], [none, off], [none]] as [
      object,
      object?,
    ][]) {
      const { read, text } = await seen(place, catalog, more);
      expect(read).toEqual([]);
      expect(text).not.toMatch(NO_RELEASE);
      expect(text).not.toContain("No room in World");
    }
  expect((await seen("shipyard", asking)).text).toContain("asking GitHub");
  expect((await seen("warehouse", asking)).text).toContain("reading GitHub");
  // The Warehouse's sign counts pull requests only when GitHub can be asked.
  expect((await seen("town", none)).text).toContain(NO_PULLS);
  expect((await seen("town", none, off)).text).not.toContain(NO_PULLS);
  for (const place of ["warehouse", "shipyard"])
    expect((await seen(place, none, off)).text).toContain("turned off");
  expect((await seen("shipyard", none)).text).toContain("lists no release");
  expect((await seen("warehouse", none)).text).toContain("nothing to store");
  // A World that does not say which have releases has them all read.
  expect((await seen("shipyard", {})).read).toEqual(twelve);
});

test("GitHub coming on makes no older answer mean more than it did", async () => {
  let github = "disabled";
  let catalog = none as object;
  harbourOf("shipyard", () => catalog, { github: () => github });
  const yard = await block("shipyard");
  await yard.tick();
  // The pull requests know first; the catalog is still the old one.
  github = "connected";
  catalog = { ...none, released: ["demo/r3"] };
  now += 61_000;
  await yard.tick();
  expect(yard.text()).not.toContain("turned off");
  expect(yard.text()).not.toMatch(NO_RELEASE);
  now += 60_000;
  for (let k = 0; k < 2; k += 1) await yard.tick();
  expect(yard.text()).toContain("v1.0.0");
});

test("when GitHub cannot say which have releases, pipelines are read a few at a time", async () => {
  const unknown = twelve.filter((repo) => repo !== "demo/r0");
  const read = harbourOf(
    "shipyard",
    () => ({ ...none, releasedUnknown: unknown }),
    {
      // Only the search for pull requests failed: a pipeline may still answer.
      github: () => "error",
      show: (repo) => ({ ships: repo === "demo/r11" }),
    },
  );
  const yard = await block("shipyard");
  const after: number[] = [];
  for (let k = 0; k < 5; k += 1) {
    after.push(read.length);
    // Not read yet is not the same as none.
    if (read.length < unknown.length)
      expect(yard.text()).not.toContain("demo/r10,");
    await yard.tick();
  }
  expect(after).toEqual([0, 4, 8, 11, 11]);
  expect(read).toEqual(unknown);
  expect(yard.text()).toContain("v1.0.0");
  // None could be read: no number is made up for the Town.
  harbourOf("town", () => ({ ...none, releasedUnknown: ["demo/r3"] }), {
    show: () => ({ state: "error", data: null, detail: "No answer." }),
  });
  const street = await block("town");
  for (let k = 0; k < 2; k += 1) await street.tick();
  expect(street.text()).not.toMatch(NO_RELEASE);
});

test("a read World kept or is making again does not prove there is no release", async () => {
  const unknown = { ...none, releasedUnknown: ["demo/r3"] };
  for (const [reply, says] of [
    [{ state: "stale" }, "could not read its releases"],
    [{ state: "stale", refreshing: true }, "is reading this repository"],
    [{ refreshing: true }, "is reading this repository"],
    // All GitHub gave of a longer list were drafts.
    [
      { data: { releases: { items: [], complete: false } } },
      "could not read its releases",
    ],
  ] as const)
    for (const place of ["town", "warehouse", "shipyard"]) {
      harbourOf(place, () => unknown, { show: () => reply });
      const one = await block(place);
      for (let k = 0; k < 3; k += 1) await one.tick();
      if (place !== "town") expect(one.text()).toContain(says);
      expect(one.text()).not.toMatch(/0 projects|demo\/r2, demo\/r3/);
    }
  // What is known is counted, and not as if it were all.
  harbourOf("town", () => ({ ...unknown, released: ["demo/r5"] }), {
    show: (repo) => (repo === "demo/r5" ? { ships: 1 } : { state: "stale" }),
  });
  const street = await block("town");
  for (let k = 0; k < 3; k += 1) await street.tick();
  expect(street.text()).toContain("1+ projects");
  // Kept ships are still ships, marked as old.
  harbourOf("shipyard", () => unknown, {
    show: () => ({ ships: 1, state: "stale" }),
  });
  const yard = await block("shipyard");
  for (let k = 0; k < 3; k += 1) await yard.tick();
  expect(yard.text()).toContain("v1.0.0");
  expect(yard.text()).toContain("GitHub out of date");
});

test("a first release is known as soon as the catalog names it", async () => {
  for (const place of ["town", "warehouse", "shipyard"]) {
    let catalog: object = { ...none, releasedUnknown: ["demo/r3"] };
    let shown: object = {};
    const read = harbourOf(place, () => catalog, { show: () => shown });
    const one = await block(place);
    for (let k = 0; k < 3; k += 1) await one.tick();
    expect(read).toEqual(["demo/r3"]);
    expect(one.text()).toMatch(NO_RELEASE);
    catalog = { ...none, released: ["demo/r3"] };
    // World answers with what it held while it reads GitHub again.
    shown = { refreshing: true };
    now += 121_000;
    for (let k = 0; k < 2; k += 1) {
      await one.tick();
      if (place === "town") expect(one.text()).toContain("1 project");
      else {
        expect(one.text()).toContain("World is reading this repository");
        expect(one.text()).not.toMatch(/No release yet, so|demo\/r2, demo\/r3/);
      }
    }
    shown = { ships: 1 };
    now += 7_000;
    for (let k = 0; k < 2; k += 1) await one.tick();
    expect(read).toHaveLength(3);
    if (place !== "warehouse") expect(one.text()).toContain("v1.0.0");
  }
});

test("two configurations of one harness keep their own limits", async () => {
  const folders = [
    { key: "a".repeat(12), label: "work" },
    { key: "b".repeat(12), label: "personal" },
  ];
  fresh("observatory", async (_program, args) => {
    const result: any = demoReply(args, NOW)?.result;
    if (args[0] !== "usage") return said({ ok: true, result });
    const pace = result.paces[0];
    const limit = result.limits[0];
    return said({
      ok: true,
      result: {
        ...result,
        limits: [
          { ...limit, folder: folders[0] },
          {
            ...limit,
            folder: folders[1],
            state: "missing",
            reason: "needs a login",
          },
        ],
        paces: [{ ...pace, folder: folders[0] }],
      },
    });
  });
  const text = (await block("observatory")).text();
  expect(text).toContain("Claude Code · work");
  expect(text).toContain("Claude Code · personal on laptop (needs a login)");
});

test("two hosts of one name each say what was not read there", async () => {
  fresh("observatory", async (_program, args) => {
    const result: any = demoReply(args, NOW)?.result;
    if (args[0] === "ls") for (const one of result.groups) one.label = "studio";
    if (args[0] !== "usage") return said({ ok: true, result });
    const pace = { ...result.paces[0], connection_id: "demo" };
    const limit = { ...result.limits[0], connection_id: "demo" };
    return said({
      ok: true,
      result: {
        ...result,
        paces: [pace],
        limits: [
          limit,
          {
            ...limit,
            connection_id: "demo-studio",
            state: "missing",
            reason: "needs a login",
          },
        ],
      },
    });
  });
  const text = (await block("observatory")).text();
  expect(text).toContain("on studio (needs a login)");
});

test("every building leads to its own page of World's settings", async () => {
  for (const place of PLACES) {
    const asked: string[] = [];
    fresh(place, async (_program, args) => {
      if (args[0] !== "open")
        return said({ ok: true, ...demoReply(args, NOW) });
      asked.push(args.slice(1, 3).join(" "));
      return said({
        ok: true,
        result: { link: "http://localhost:8787/?setting=example" },
      });
    });
    const one = await block(place);
    const id = place === "office" ? "hosts" : place;
    expect(SETTINGS_PLACES as string[]).toContain(id);
    await one.click(`settings-${id}`);
    expect(asked).toEqual([`settings ${id}`]);
    expect(one.opened).toEqual(["http://localhost:8787/?setting=example"]);
  }
});

test("another World's book and people are put away, and its late answers too", async () => {
  const late = Promise.withResolvers<Exec>();
  const reading = Promise.withResolvers<void>();
  fresh("library", async (program, args) => {
    if (args[1] === "read" && program === "/one/world") {
      reading.resolve();
      return late.promise;
    }
    return args[0] === "ls" ? ls() : said(demoReply(args, now));
  });
  const choose = async (program: string) => {
    app.layout.children[0].content.props.program = program;
    now += 10 * 60_000;
    site.found = null;
  };
  await choose("/one/world");
  const library = await block("library", { program: "/one/world" });
  await library.tick();
  const opening = library.click("book-garden-gar");
  await reading.promise;
  // Another World answers from here on, before the first one's page came.
  await choose("/two/world");
  const sign = await block("sign", { program: "/two/world" });
  late.resolve(
    said({ ok: true, result: { content: "The first World's page." } }),
  );
  await opening;
  await sign.tick();
  await library.tick();
  expect(library.text()).not.toContain("The first World's page.");
  expect(find(library.draw(), "book-garden-gar")).toBeDefined();
});

test("a search is asked again of the World now chosen", async () => {
  fresh("apartments", async (program, args) => {
    const reply: any = demoReply(args, now);
    if (args.includes("--search"))
      reply.result.residents = [
        { ...reply.result.residents[0], name: `Found in ${program}` },
      ];
    return said(reply);
  });
  const choose = (program: string) => {
    app.layout.children[0].content.props.program = program;
    now += 10 * 60_000;
    site.found = null;
  };
  choose("/one/world");
  const place = await block("apartments");
  app.typed = "found";
  await place.tick();
  // Typing starts the search; here the next World's arrival does.
  choose("/two/world");
  await place.tick();
  await place.tick();
  expect(place.text()).toContain("Found in /two/world");
  choose("/three/world");
  await place.tick();
  expect(place.text()).not.toContain("Found in /two/world");
  await place.tick();
  expect(place.text()).toContain("Found in /three/world");
});

test("a chosen World is never swapped for another", async () => {
  fresh("town", async (_program, _args, on) => {
    if (on === "desk") throw new Error("asleep");
    return ls();
  });
  app.machines.push({ name: "desk", layout: "ready" });
  app.layout.children[0].content.props.world = "desk";
  const town = await block("town");
  expect(town.text()).toContain("The World you chose cannot be reached");
  await town.click("elsewhere");
  expect(app.layout.children[0].content.props).toEqual({
    role: "sign",
    world: "",
  });
  expect(town.text()).toContain("laptop");
});

test("a chosen machine that Herdr no longer has still leads back to this computer's World", async () => {
  // The machine was removed (`hc machine rm`): only this computer is left.
  fresh("town", async (_program, _args, on) => {
    if (on) throw new Error(`no machine ${on}`);
    return ls();
  });
  app.layout.children[0].content.props.world = "desk";
  const town = await block("town");
  expect(town.text()).toContain("The World you chose cannot be reached");
  expect(town.text()).toContain("Use this computer's World");
  await town.click("elsewhere");
  expect(app.layout.children[0].content.props).toEqual({
    role: "sign",
    world: "",
  });
  expect(town.text()).toContain("laptop");
});

test("the sign can name another World program, and then only that one runs", async () => {
  const ran = new Set<string>();
  fresh("town", async (program) => {
    ran.add(program);
    return ls();
  });
  app.layout.children[0].content.props.program = "/work/preview/herdr-world";
  expect((await block("town")).text()).toContain("laptop");
  expect([...ran]).toEqual(["/work/preview/herdr-world"]);
});

test("a stopped World is started only by the person's click", async () => {
  const calls: string[][] = [];
  fresh("library", async (_program, args) => {
    calls.push(args);
    return said({ ok: false, code: "unavailable", error: "not reachable" });
  });
  const { click, text } = await block("library");
  expect(text()).toContain("World is not running");
  expect(calls.some((args) => args[0] === "service")).toBe(false);
  await click("start");
  expect(calls).toContainEqual(["service", "restart"]);
});

test("a World that stops leaves every building as it last was, marked old", async () => {
  const calls: string[][] = [];
  let stopped = false;
  fresh("office", async (_program, args) => {
    calls.push(args);
    if (args[0] === "--version") return said("0.4.1");
    if (stopped && args[0] !== "service")
      return said({ ok: false, code: "unavailable", error: "not reachable" });
    if (args[0] === "service") stopped = false;
    return said(demoReply(args, now));
  });
  const floor = await block("office");
  const hall = await block("center");
  expect(floor.text()).toContain("garden-planner");
  expect(hall.text()).not.toContain("stopped answering");
  stopped = true;
  // Each look past a read finds World stopped; the last view stays.
  for (const after of [11_000, 22_000, 33_000, 95_000]) {
    now = NOW + after;
    await floor.tick();
    await hall.tick();
    expect(floor.text()).toContain("garden-planner");
    expect(floor.text()).not.toContain("World is not running");
    // City hall reads its numbers less often; the town's read marks them old.
    expect(hall.text()).toContain("World stopped answering");
  }
  expect(floor.text()).not.toContain("now ago");
  expect(floor.text()).toContain("World stopped answering 1m ago");
  // Its strip starts World again, and the next answer clears it.
  await floor.click("strip");
  expect(calls).toContainEqual(["service", "restart"]);
  await floor.tick();
  expect(floor.text()).not.toContain("stopped answering");
});

test("an open desk's plate says World is not answering when it never did", async () => {
  fresh("office", async () =>
    said({ ok: false, code: "unavailable", error: "not reachable" }),
  );
  app.terminals = [{ address: "d1" }];
  await block("office");
  const plate = await block("plate", { terminal: "d1" });
  expect(plate.text()).toContain("World is not answering");
  expect(plate.text()).not.toContain("does not list");
});

test("rooms of a runtime World cannot reach are marked, and a desk that ends says so", async () => {
  // The Herdr TUI stopped while the core beside it runs: World keeps its
  // rooms as last seen, and says its runtime is not current.
  const world: any = demoWorld(NOW);
  const tui = structuredClone(world.groups[0].runtimes[0]);
  Object.assign(tui, {
    connection_id: "demo-tui",
    runtime: "herdr",
    current: false,
  });
  tui.workspaces = [structuredClone(tui.workspaces[0])];
  tui.workspaces[0].workspace_id = "tui-room";
  world.groups[0].runtimes.push(tui);
  world.town.buildings[0].connection_ids.push("demo-tui");
  world.town.buildings[0].unreachable_rooms = 1;
  const [laptop] = office.office(world).hosts;
  expect([laptop.live, laptop.away]).toEqual([true, 1]);
  fresh("office", async (_program, args) =>
    args[0] === "ls" ? said({ ok: true, result: world }) : said({}),
  );
  const floor = await block("office");
  expect(floor.text()).toContain("in 4 rooms; 1 not reachable");
  expect(floor.text()).toContain("not reachable");
  feeds.show("town");
  expect((await block("town")).text()).toContain(", 1 not reachable");
  // Its open desk's viewer ends with it: the desk goes with a word.
  app.terminals = [{ address: "d1" }, { address: "d6" }];
  const sign = await block("sign");
  app.layout = office.withDesks(app.layout, ["d1"]);
  app.told = [];
  await sign.tick();
  expect(app.told).toEqual([]);
  app.terminals = [{ address: "d6" }];
  await sign.tick();
  expect(office.openDesks(app.layout)).toEqual([]);
  expect(app.told.join()).toContain("Its terminal ended");
});

test("reception's carpet ends inside a narrow Office, and still shows someone", async () => {
  const { carpetFor } = await load("office.js");
  // 900 by 640 with four desks open leaves the floor about 280 px wide.
  for (const width of [200, 280, 400, 520, 700, 1200, 1600])
    for (const queued of [0, 1, 2, 3, 9]) {
      const { left, room, shown } = carpetFor(width, queued);
      expect(left).toBeGreaterThanOrEqual(14);
      expect(left + room).toBeLessThanOrEqual(width - 14);
      // A visitor is 84 px; the frame 26 px, and "+N" 36 px more.
      const rest = queued > shown ? 36 : 0;
      expect(shown * 84 + 26 + rest).toBeLessThanOrEqual(room);
      expect(shown).toBeLessThanOrEqual(queued);
      if (queued) expect(shown).toBeGreaterThan(0);
    }
  // A wide floor keeps the carpet right of the counter, with everyone on it.
  expect(carpetFor(1200, 3)).toMatchObject({ left: 232, shown: 3 });
});

test("a building whose command this World lacks says so, and the rest stay", async () => {
  fresh("university", async (_program, args) =>
    args[0] === "ls" || args[0] === "--version"
      ? ls()
      : { code: 2, stdout: "", stderr: "unknown command" },
  );
  const { text } = await block("university");
  expect(text()).toContain("This needs a newer World");
  expect((await block("sign")).text()).toContain("Town");
  fresh("office", app.exec);
  expect((await block("office")).text()).toContain("garden-planner");
});

test("an older World asks to be updated in every building, and names both versions", async () => {
  const old: any = structuredClone(demoWorld(NOW));
  delete old.town;
  for (const place of PLACES) {
    fresh(place, async (_program, args) =>
      args[0] === "--version"
        ? { code: 0, stdout: "herdr-world 0.4.0\n", stderr: "" }
        : args[0] === "ls"
          ? said({ ok: true, result: old })
          : said({ ok: true, ...demoReply(args, NOW) }),
    );
    await block("sign");
    const text = (await block(place)).text();
    expect(text).toContain("This needs a newer World");
    expect(text).toContain(`Herdr World ${NEEDS_WORLD} or later`);
    expect(text).toContain("It has 0.4.0 now.");
  }
  // The recipe names the same release.
  const recipe = await Bun.file(
    new URL("../herdr/herdr-world/RECIPE.md", import.meta.url),
  ).text();
  expect(recipe.match(/\d+\.\d+\.\d+(?= or later)/g)).toEqual([NEEDS_WORLD]);
});

test("the Library shelves World's catalogue and reads a book on a click", async () => {
  const calls: string[][] = [];
  fresh("library", async (_program, args) => {
    calls.push(args);
    if (args[0] === "ls") return ls();
    if (args[1] === "read")
      return said({ ok: true, result: { content: "Water at dawn." } });
    return said({
      ok: true,
      result: {
        // A project is its folder's repository, not the room the agent sits in.
        projects: [{ id: "github:example-org/widgets", label: "widgets" }],
        room_projects: { garden: "github:example-org/widgets" },
        agents: [{ id: "d1", project_id: "github:example-org/widgets" }],
        sources: [
          {
            id: "s",
            kind: "instructions",
            scope: "project",
            shape: "file",
            path: "/work/AGENTS.md",
            state: "available",
            project_ids: ["github:example-org/widgets"],
          },
        ],
        entries: [
          {
            id: "e",
            source_id: "s",
            path: "AGENTS.md",
            size: 9,
            state: "available",
          },
        ],
        readers: [
          {
            agent_id: "d1",
            harness: "claude",
            counts: { instructions: 1, rules: 0, memory: 0 },
            files: [
              { entry_id: "e", mode: "startup-candidate" },
              { entry_id: "e", mode: "empty" },
            ],
          },
        ],
      },
    });
  });
  const { click, text, tick } = await block("library");
  // Whose books to read comes from the first answer.
  await tick();
  // World's project name, its agent's name and the readers World lists.
  for (const seen of ["widgets", "Juniper", "1 reader"])
    expect(text()).toContain(seen);
  expect(calls.some((args) => args[1] === "read")).toBe(false);
  await click("book-github:example-org/widgets-e");
  expect(text()).toContain("Water at dawn.");
  expect(books.browse({ tables: [], cases: [] }, { query: "x" }).cases).toEqual(
    [],
  );
});

test("the City hall lists who used most, and says what its list leaves out", async () => {
  const world = demoWorld(now);
  const [first, second] = world.groups.flatMap((group: any) =>
    group.runtimes.flatMap((runtime: any) =>
      runtime.workspaces.map((room: any) => ({
        name: room.name,
        identity: {
          connection_id: runtime.connection_id,
          connection_generation: runtime.connection_generation,
          workspace_id: room.workspace_id,
        },
      })),
    ),
  );
  const row = (key: string, identity: object, tokens: number) => ({
    key,
    identity,
    total_tokens: { value: tokens, coverage: "complete" },
    active_ms: { value: 0, coverage: "complete" },
  });
  fresh("center", async (_program, args) =>
    args[0] === "usage"
      ? said({
          ok: true,
          result: {
            total: row("total", {}, 9_500_000),
            projects: [],
            rows: [
              row("small", first.identity, 1_000_000),
              row(
                "closed",
                { connection_id: "gone", workspace_id: "w9" },
                3_500_000,
              ),
              row("large", second.identity, 5_000_000),
            ],
          },
        })
      : said({ ok: true, result: world }),
  );
  const text = (await block("center")).text();
  const list = text.slice(text.indexOf("by tokens used"));
  expect(list.indexOf(second.name)).toBeGreaterThan(0);
  expect(list.indexOf(first.name)).toBeGreaterThan(list.indexOf(second.name));
  expect(list).toContain("3.5 M more tokens went to rooms not listed here");
});

test("the Warehouse keeps World's order and bays, then what waits for a release", () => {
  const reply = {
    repo: "example-org/widgets",
    state: "fresh",
    data: {
      main: { health: "fail" },
      releases: { items: [{ id: 1, tag: "v1.0.0" }] },
      waiting: {
        baseline: { tag: "v1.0.0" },
        pullRequests: [{ number: 42 }],
        complete: false,
      },
    },
  };
  const one = crates.storey(reply);
  expect([one.lamp, one.baseline, one.crates.length, one.complete]).toEqual([
    "failing",
    "v1.0.0",
    1,
    false,
  ]);
  const reading = crates.storey({ repo: "a/b", refreshing: true, data: null });
  expect(reading.state).toBe("reading");
  const bare = crates.storey({
    repo: "a/c",
    state: "fresh",
    data: { waiting: { state: "ready" } },
  });
  expect(crates.floors([bare, one, reading])).toEqual({
    stocked: [one, reading],
    bare: [bare],
  });
  const all = crates.storeys(
    {
      bays: [
        { id: "ready", label: "Ready" },
        { id: "draft", label: "Draft" },
      ],
      projects: [
        { repo: "a/only-pulls", pulls: [{ number: 7, bay: "draft" }] },
        { repo: "Example-Org/Widgets", pulls: [{ number: 9, bay: "ready" }] },
      ],
    },
    {
      repositories: ["a/c", "a/unreleased", "example-org/widgets"],
      released: ["a/c", "example-org/widgets"],
    },
    [crates.storey({ repo: "a/c", data: {} }), crates.storey(reply)],
  );
  expect(all.map((each: any) => each.repo)).toEqual([
    "a/only-pulls",
    // One storey, under the name its owner gave it.
    "Example-Org/Widgets",
    "a/c",
    "a/unreleased",
  ]);
  // Its pipeline was not read, so nothing is said of main's checks.
  expect(all[3].lamp).toBe(null);
  expect(all[0].bays).toEqual([
    { id: "draft", label: "Draft", pulls: [{ number: 7, bay: "draft" }] },
  ]);
  expect(all[1].crates).toHaveLength(1);
});

test("a storey says only what World is sure of", () => {
  const storey = (state: string, waiting: object, data = {}) =>
    crates.storey({
      repo: "a/b",
      state,
      data: { main: { health: "pass" }, waiting, ...data },
    });
  const bare = (one: object) => crates.floors([one]).bare.length === 1;
  // Prereleases only: there are ships, so it is not without a release.
  const early = storey(
    "fresh",
    { state: "no_baseline", detail: "No stable release in what was read." },
    { releases: { items: [{ tag: "v2.0.0-rc.1" }], complete: false } },
  );
  expect(early.note).toBe("No stable release in what was read.");
  expect(bare(early)).toBe(false);
  // The comparison failed: nothing known is not nothing stored.
  for (const state of ["unavailable", "limited", "diverged"]) {
    const one = storey("fresh", { state, complete: false });
    expect([one.note?.length > 0, bare(one)]).toEqual([true, false]);
  }
  expect(bare(storey("fresh", { state: "ready" }))).toBe(true);
  // An old read says nothing of main's checks now.
  const old = storey("stale", { state: "ready" });
  expect([old.lamp, old.old, bare(old)]).toEqual(["unknown", true, false]);
});

test("folders World has not read are said, and no number is exact without them", async () => {
  const one = { ...none, released: ["demo/r3"] };
  for (const [more, says] of [
    [{ pending: 2 }, "still reading 2 folders"],
    [{ omitted: 3 }, "left out 3"],
  ] as const) {
    for (const place of ["warehouse", "shipyard"]) {
      harbourOf(place, () => ({ ...none, repositories: [], ...more }));
      const hall = await block(place);
      await hall.tick();
      expect(hall.text()).toContain(says);
      expect(hall.text()).not.toContain("No room in World");
    }
    harbourOf("town", () => ({ ...one, ...more }));
    const street = await block("town");
    for (let k = 0; k < 2; k += 1) await street.tick();
    expect(street.text()).toContain("1+ projects");
  }
});

test("the street's sky is World's weather, by the clock when it has none", () => {
  const current = { condition: "rain", temperatureC: 6.6, isDay: false };
  expect(skyNow({ state: "available", current }, 12)).toEqual({
    light: "night",
    condition: "rain",
    words: "Rain 7°",
  });
  expect(skyNow({ state: "unavailable", current: null }, 12)).toEqual({
    light: "day",
    condition: "clear",
    words: "",
  });
  const { machines } = office.office(demoWorld(NOW));
  expect(perHost(machines, "apartments")).toBe("laptop 128, studio 41");
  expect(perHost(machines, "library")).toBe("");
});

test("the town stands where World's plan puts it, whatever the plan says", () => {
  expect(demoWorld(NOW).town).toMatchObject(TOWN_PLAN);
  const lot = (id: string) => ({ id, picture: ["", 184, 96] });
  const names = [
    ...TOWN_PLAN.rows.flatMap((row) => [...row.places, ...row.right]),
    ...TOWN_PLAN.edge,
  ].filter((id) => id !== "hosts");
  const lots: Record<string, unknown[]> = {
    ...Object.fromEntries(names.map((id) => [id, [lot(id)]])),
    hosts: [lot("one"), lot("two")],
  };
  const ids = (plan: unknown, width: number) => {
    const { streets: all, edge } = streets(plan, lots, width);
    return [
      ...all.map((one: any) =>
        [one.middle, one.right].map((side) =>
          side.map((each: any) => each.id).join(" "),
        ),
      ),
      edge.map((one: any) => one.id).join(" "),
    ];
  };
  expect(ids(TOWN_PLAN, 1400)).toEqual([
    ["post center university library observatory", "warehouse"],
    ["one two", ""],
    ["apartments", ""],
    "shipyard",
  ]);
  // A little too narrow, the town is drawn smaller and no row breaks.
  expect(ids(TOWN_PLAN, 1000)).toEqual(ids(TOWN_PLAN, 1400));
  expect(streets(TOWN_PLAN, lots, 1000).scale).toBeLessThan(1);
  // A narrow window breaks a row where it must, and keeps its order.
  expect(ids(TOWN_PLAN, 700)).toEqual([
    ["post center", "warehouse"],
    ["university library observatory", ""],
    ["one two", ""],
    ["apartments", ""],
    "shipyard",
  ]);
  // Another plan is another town: nothing here knows the order.
  const other = {
    rows: [{ places: ["library", "hosts", "new-place"], right: ["shipyard"] }],
    edge: ["post"],
  };
  expect(ids(other, 1400)).toEqual([["library one two", "shipyard"], "post"]);
  // A World too old to say still shows every place.
  expect(ids(null, 4000).flat().join(" ").split(" ").filter(Boolean)).toEqual(
    Object.values(lots)
      .flat()
      .map((one: any) => one.id),
  );
});

test("every text of every building can be read", async () => {
  fresh("town", async () => said({}));
  feeds.setExample(true);
  const seen: Record<string, string[]> = {};
  for (const place of [...PLACES, "sign", "panel"]) {
    feeds.show(place);
    const one = await block(place);
    seen[place] = faint(one.draw());
    if (place !== "library") continue;
    await one.click("book-garden-gar");
    const dark = app.theme;
    seen["a book in the dark"] = faint(one.draw());
    app.theme = { surface: "#ffffff", foreground: "#16181b", muted: "#5b6068" };
    seen["a book in the light"] = faint(one.draw());
    app.theme = dark;
  }
  feeds.setExample(false);
  // Every colour a person can give a host or room, and a desk of every mood.
  for (const colour of Object.keys(TERMINAL_COLOR_HEX)) {
    fresh("office", async () => {
      const result: any = demoWorld(now);
      result.groups[0].aliases = ["core-here"];
      for (const group of result.groups) {
        group.colour = colour;
        for (const room of group.runtimes[0].workspaces) room.colour = colour;
      }
      return said({ ok: true, result });
    });
    seen[`the Office in ${colour}`] = faint((await block("office")).draw());
  }
  for (const terminal of ["d1", "d2", "d3", "d5", "d9", "gone"]) {
    const plate = await block("plate", { terminal });
    seen[`the desk ${terminal}`] = faint(plate.draw());
  }
  // World missing, stopped, and too old.
  for (const answer of [
    null,
    said({ ok: false, code: "unavailable", error: "not reachable" }),
    said({ ok: true, result: {} }),
  ]) {
    fresh("office", async (_program, args) => {
      if (!answer) throw new Error("not installed");
      return args[0] === "ls" ? answer : said("0.4.0");
    });
    const one = await block("office");
    expect(one.text()).not.toContain("laptop");
    seen[one.text().slice(0, 60)] = faint(one.draw());
  }
  expect(
    Object.fromEntries(Object.entries(seen).filter(([, all]) => all.length)),
  ).toEqual({});
});

test("every place draws its example, and says it is one", async () => {
  for (const place of PLACES) {
    fresh(place, async () => {
      throw new Error("an example asks World nothing");
    });
    const { text } = await block(place, { example: true });
    expect(text()).toContain("An example. None of this is yours.");
  }
});

test("the layout has every place, and the mod folder all it draws", () => {
  expect(layoutFile().children[1].children.map((one: any) => one.id)).toEqual(
    PLACES,
  );
  const files = readdirSync(MOD);
  expect(files.filter((file) => !/\.(?:js|json)$|^art$/.test(file))).toEqual(
    [],
  );
  // Drawn by the cases above.
  expect(art.size).toBeGreaterThan(80);
  for (const path of art) expect(existsSync(join(ROOT, path))).toBe(true);
  expect(existsSync(join(ROOT, layoutFile().preview))).toBe(true);
  expect(existsSync(join(ROOT, "RECIPE.md"))).toBe(true);
});

test("its pictures are Town's, and World's installer has every file", async () => {
  // In a process of its own: drawing needs a stand-in page.
  const drawn = Bun.spawnSync(
    [process.execPath, join(import.meta.dir, "herdr-app/art.ts"), "--check"],
    { stderr: "pipe" },
  );
  expect(drawn.stderr.toString()).toBe("");
  expect(drawn.exitCode).toBe(0);
  expect(readFileSync(LIST, "utf8")).toBe(listing());
});

/** A window with the person's own layout, and World's panel in it. */
async function ownWindow(exec: typeof app.exec, more: object = {}) {
  fresh("town", exec);
  app.layout = {
    id: "root",
    type: "row",
    children: [
      { id: "main", type: "block", content: { tab: "active" } },
      // Names World's layout uses too, on blocks that are the person's.
      { id: "sign", type: "block", content: { mod: "clock" } },
      // World's layout without its sign: a desk whose terminal has ended.
      office.withDesks({ id: "desks", type: "row", children: [] }, ["gone"]),
      { id: "buildings", type: "stack", active: "notes", children: [] },
    ],
  };
  const before = structuredClone(app.layout);
  const panel = await block("none", more);
  return {
    panel,
    untouched: () => {
      expect(app.layout).toEqual(before);
      expect(app.ran.map(([name]) => name)).not.toContain("layout.set");
    },
  };
}

test("a place knows its width at any zoom of the app", () => {
  fresh("town", async () => said({}));
  const place = new Measured();
  let tell: any;
  place.measured({ on_size_change: (told: any) => (tell = told) });
  tell({ width: 1300, height: 900 }, { notify() {} });
  expect(place.width).toBe(1300);
  // Zoomed after it was told: the app does not tell the same size again.
  app.zoom = 2.6;
  expect(place.width).toBe(500);
});

test("the panel shows every building in a window of the person's own", async () => {
  const asked: string[] = [];
  const { panel, untouched } = await ownWindow(async (_program, args) => {
    asked.push(args[0]!);
    return args[0] === "ls"
      ? ls()
      : said({ ok: true, ...demoReply(args, now) });
  });
  // The Office first, with World's counts over it.
  expect(panel.text()).toContain("7 agents");
  // Nothing is read for a building nobody opened.
  expect(asked).not.toContain("pulls");
  for (const place of PLACES) {
    await panel.click(`go-${place}`);
    await panel.tick();
    expect(panel.text()).not.toContain("Opening World");
  }
  expect(asked).toContain("pulls");
  // A building of the Town goes in, inside the panel.
  await panel.click("go-town");
  await panel.click("lot-post");
  expect(panel.text()).toContain("POST OFFICE");
  untouched();
  const other = await ownWindow(async () => ls(), { place: "post" });
  expect(other.panel.text()).toContain("POST OFFICE");
});

test("outside World's layout an agent opens in its own tab, else in one window", async () => {
  const { panel, untouched } = await ownWindow(async (_program, args) => {
    if (args[0] === "open") return said(opens(args));
    return said({ ok: true, result: mixed() });
  });
  await panel.click("go-post");
  app.terminals = [{ address: "d2" }];
  app.tabs = ["d2"];
  await panel.click('letter-["demo","d2"]');
  expect(app.ran.at(-1)).toEqual(["pane.focus", { terminal: "d2" }]);
  expect(app.windows.size).toBe(0);

  app.tabs = [];
  await panel.click('letter-["demo","d2"]');
  const [[id, held]] = [...app.windows] as [string, any][];
  expect(held.layout.children[1].content).toEqual({ terminal: "d2" });
  // Its plate closes the window and leaves the agent's terminal alone.
  const plate = await block("plate", { terminal: "d2", overlay: id });
  await plate.click("close");
  expect(app.windows.size).toBe(0);
  await plate.close();
  expect(app.hc).toEqual([]);

  // An agent of the Herdr TUI: a helper, which ends with its window.
  await panel.click('letter-["demo-studio","s1"]');
  const [[second, shown]] = [...app.windows] as [string, any][];
  const { terminal } = shown.layout.children[1].content;
  expect(app.terminals.map((one) => one.address)).toContain(terminal);
  const viewer = await block("plate", { terminal, overlay: second });
  app.windows.delete(second!);
  await viewer.close();
  // The command the app still sends when it quits.
  expect(app.ran.at(-1)).toEqual(["terminal.kill", { terminal }]);
  await panel.tick();
  expect(app.terminals.map((one) => one.address)).toEqual(["d2"]);
  expect(app.told).toEqual([]);
  untouched();
});

test("the World chosen from a panel is the window's, and no layout's", async () => {
  const { panel, untouched } = await ownWindow(async (_program, args) =>
    args[0] === "ls" ? ls() : said("0.4.1"),
  );
  app.machines.push({ name: "studio", layout: "ready" });
  expect(panel.text()).toContain("on this computer");
  await panel.click("which");
  expect(panel.text()).toContain("on studio");
  expect(Object.values(app.shared)).toEqual(["studio"]);
  untouched();
});

test("the mod for other windows is the layout's, but for its name and place", () => {
  // `bun run herdr-app:build` writes it.
  expect(filesIn(PANEL)).toEqual(panelFiles());
  const text = Object.entries(filesIn(PANEL));
  // A mod may use only its own folder's pictures.
  expect(text.filter(([, one]) => one.includes("mods/world/"))).toEqual([]);
  const folder = join(PANEL, "../..");
  expect(readdirSync(folder).sort()).toEqual([
    "RECIPE.md",
    "mods",
    "preview.png",
  ]);
  expect(readFileSync(join(folder, "RECIPE.md"), "utf8")).toContain(
    `Herdr World ${NEEDS_WORLD}`,
  );
});
