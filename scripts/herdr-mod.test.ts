import { expect, mock, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SETTINGS_PLACES } from "../shared/placeSettings";
import { TOWN_PLAN } from "../shared/townPlan";
import { defaultRoomColorFor } from "../shared/terminalColor";
import { townCarpetFor, townHostTheme } from "../web/src/world/town/townPaint";
import { townLookFor } from "../web/src/world/town/townSprites";
import { townLookOf } from "../web/src/world/agentProfiles";
import { TERMINAL_COLOR_HEX } from "../web/src/world/terminalColor";
import { LIST, listing } from "./herdr-app/files";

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

type Exec = { code: number; stdout: string; stderr: string };
const layoutFile = () =>
  JSON.parse(readFileSync(join(ROOT, "layouts/world.json"), "utf8"));
const app = {
  exec: (async () => {
    throw new Error("not installed");
  }) as (program: string, args: string[], on: string | null) => Promise<Exec>,
  props: null as unknown,
  terminals: [] as { address: string }[],
  layout: layoutFile(),
  ran: [] as [string, any][],
  machines: [{ name: null, layout: "ready" }] as {
    name: string | null;
    layout: string;
  }[],
  cores: "{}",
  visible: true,
};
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
  InputState: { new: () => ({ value: () => "", on: () => true }) },
  TextView: {
    markdown: (_id: string, text: string) => element().child(text),
  },
}));
mock.module("herdr", () => ({
  checking: () => false,
  exec: (program: string, args: string[], options: any) =>
    app.exec(program, args, options?.on ?? null),
  hc: async (args: string[]) => ({
    code: 0,
    stdout: args[0] === "server" ? '{"core":{"id":"core-here"}}' : app.cores,
    stderr: "",
  }),
  machines: () => app.machines,
  home: () => "/work",
  layout: () => structuredClone(app.layout),
  notify() {},
  props: () => app.props,
  run: (name: string, args: any) => {
    app.ran.push([name, args]);
    if (name === "layout.set") app.layout = args.layout;
    if (name === "layout.select") app.layout.children[1].active = args.child;
  },
  terminals: () => app.terminals,
  window: () => ({ visible: app.visible }),
}));

// Fixed order: the first import of the mod evaluates against the stand-ins.
const load = (file: string) => import(join(MOD, file)) as Promise<any>;
const office = await load("office-model.js");
const look = await load("look.js");
const { demoReply, demoWorld } = await load("demo.js");
const books = await load("library-model.js");
const crates = await load("warehouse-model.js");
const feeds = await load("feeds.js");
const { NEEDS_WORLD, site } = await load("world.js");
const { skyNow, perHost, streets } = await load("town.js");
const { default: World } = await load("main.js");

/** One block of the layout; `settle` waits for everything it started. */
async function block(role: string, more: object = {}) {
  const tasks: Promise<unknown>[] = [];
  const opened: string[] = [];
  const ticks: ((cx: unknown) => void)[] = [];
  const cx: any = {
    notify() {},
    open_url: (url: string) => opened.push(url),
    write_to_clipboard() {},
    sleep: async () => {},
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
  const click = async (id: string) => {
    find(draw(), id)!.clicks[0]!({}, cx);
    await settle();
  };
  return { draw, click, opened, tick, text: () => words(draw()).join("\n") };
}
/** A window just opened on `place`, with nothing read yet. */
function fresh(place: string, exec: typeof app.exec) {
  app.exec = exec;
  app.layout = layoutFile();
  app.layout.children[1].active = place;
  app.ran = [];
  app.terminals = [];
  app.machines = [{ name: null, layout: "ready" }];
  app.cores = "{}";
  site.found = null;
  feeds.setExample(false);
  feeds.show(place);
}
const said = (value: unknown): Exec => ({
  code: 0,
  stdout: JSON.stringify(value),
  stderr: "",
});

const ls = (now = Date.now()) => said({ ok: true, result: demoWorld(now) });

test("the Office repeats World's count, order, names and hosts", () => {
  const view = office.office(demoWorld(NOW));
  expect([view.needsYou, view.working, view.finished]).toEqual([3, 3, 3]);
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
  const names = (rows: any[]) => rows.map((one) => one.agent.name);
  expect(names(view.letters)).toEqual(["Rowan", "Aspen", "Hazel"]);
  expect(names(view.parcels)).toEqual(["Maple", "Fern", "Willow"]);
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
  world.groups[0].colour = "teal";
  const [host] = office.office(world).hosts;
  expect(host.rooms[0].carpet).toBe(townCarpetFor("demo:garden"));
  expect(host.rooms[0].colour).toBe(
    TERMINAL_COLOR_HEX[defaultRoomColorFor("demo:garden")],
  );
  expect(host.rooms[0].agents[0].colour).toBe(TERMINAL_COLOR_HEX.pink);
  const { roof, wall } = townHostTheme("demo", undefined, "teal");
  expect(host.theme).toMatchObject({ roof, wall });
});

test("a desk names this window's terminal only when it can be no other", () => {
  const terminals = (result: any, cores = {}, on: string | null = null) =>
    office
      .office(result, cores, on)
      .hosts.map((host: any) => host.rooms[0].agents[0].terminal);
  const result: any = demoWorld(NOW);
  // The other machine is not one this Herdr app knows.
  expect(terminals(result)).toEqual(["d1", null]);
  result.groups[1].aliases = ["core-b"];
  expect(terminals(result, { "core-b": "studio-mac" })).toEqual([
    "d1",
    "studio-mac/s1",
  ]);
  // World on another machine: its own computer is that machine from here, and
  // this computer's core is the bare one, by core id and never by name.
  expect(terminals(result, { "core-b": "" }, "desk")).toEqual([
    "desk/d1",
    "s1",
  ]);
  expect(
    office.coreNames(
      '{"core":{"id":"core-b"}}',
      '{"machines":[{"id":"core-a","name":"desk"},{"id":"x","name":"t","temporary":true}]}',
    ),
  ).toEqual({ "core-a": "desk", "core-b": "" });
  // Two cores on one host share short terminal ids.
  result.groups[0].runtimes.push({
    ...result.groups[0].runtimes[0],
    connection_id: "demo-second",
  });
  expect(terminals(result)[0]).toBeNull();
  // The Herdr TUI's panes are not the app's terminals.
  result.groups[0].runtimes = [
    { ...result.groups[0].runtimes[0], runtime: "herdr" },
  ];
  expect(terminals(result)[0]).toBeNull();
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

test("a click opens a desk here, or in World when its terminal is not here", async () => {
  const calls: string[][] = [];
  fresh("post", async (_program, args) => {
    calls.push(args);
    if (args[0] === "ls") return ls();
    if (args[0] === "open")
      return said({ ok: true, result: { link: "http://localhost:1/#go" } });
    return said({});
  });
  app.terminals = [{ address: "d2" }];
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
  await click('letter-["demo-studio","s1"]');
  expect(office.openDesks(app.layout)).toEqual(["d2"]);
  expect(calls.at(-1)).toEqual([
    "open",
    "agent",
    "pane:s1",
    "--connection",
    "demo-studio",
    "--print",
    "--json",
  ]);
  expect(opened).toEqual(["http://localhost:1/#go"]);
  // Nothing it ran can change World.
  expect(new Set(calls.map((args) => args[0]))).toEqual(
    new Set(["--version", "ls", "open"]),
  );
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
  const now = Date.now;
  try {
    const place = await block("office");
    expect(place.text()).toContain("laptop");
    const start = now();
    Date.now = () => start + 60_000;
    await place.tick();
    expect(asked).toBe(1);
    Date.now = () => start + 6 * 60_000;
    await place.tick();
    expect(asked).toBe(2);
    // In sight again, it reads as often as before.
    app.visible = true;
    Date.now = () => start + 7 * 60_000;
    await place.tick();
    expect(asked).toBe(3);
  } finally {
    Date.now = now;
    app.visible = true;
  }
});

test("without World here, a connected machine's World is asked through Herdr", async () => {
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
          link: "http://localhost:8787/#go",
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
  // localhost would be this computer: the link is one it can reach.
  await sign.click("browser");
  expect(sign.opened).toEqual(["http://192.0.2.7:8787/#go"]);
});

test.each(["--version", "ls"])(
  "a window reloaded while %s was under way asks again",
  async (under) => {
    const never = new Promise<Exec>(() => {});
    let dropping = true;
    fresh("town", async (_program, args) =>
      dropping && args[0] === under
        ? never
        : args[0] === "ls"
          ? ls()
          : said({ ok: true, result: {} }),
    );
    // The app drops these blocks' work: nothing they asked ever answers.
    void block("sign");
    void block("town");
    await Bun.sleep(0);
    dropping = false;
    const sign = await block("sign");
    const town = await block("town");
    expect(town.text()).toContain("laptop");
    expect(find(sign.draw(), "count-b-blocked")).toBeDefined();
  },
);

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
        projects: [{ id: "garden", label: "old name" }],
        agents: [{ id: "d1", project_id: "garden" }],
        sources: [
          {
            id: "s",
            kind: "instructions",
            scope: "project",
            shape: "file",
            path: "/work/AGENTS.md",
            state: "available",
            project_ids: ["garden"],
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
  // World's room name, its agent's name and the readers World lists.
  for (const seen of ["garden-planner", "Juniper", "1 reader"])
    expect(text()).toContain(seen);
  expect(calls.some((args) => args[1] === "read")).toBe(false);
  await click("book-garden-e");
  expect(text()).toContain("Water at dawn.");
  expect(books.browse({ tables: [], cases: [] }, { query: "x" }).cases).toEqual(
    [],
  );
});

test("the City hall lists who used most, and says what its list leaves out", async () => {
  const world = demoWorld(Date.now());
  const [first, second] = world.groups.flatMap((group: any) =>
    group.runtimes.flatMap((runtime: any) =>
      runtime.workspaces.map((room: any) => ({
        name: room.name,
        identity: {
          connection_id: runtime.connection_id,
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
  const bare = crates.storey({ repo: "a/c", state: "fresh", data: {} });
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
        { repo: "example-org/widgets", pulls: [{ number: 9, bay: "ready" }] },
      ],
    },
    [
      ["a/c", { reply: { repo: "a/c", data: {} } }],
      ["example-org/widgets", { reply }],
    ],
  );
  expect(all.map((each: any) => each.repo)).toEqual([
    "a/only-pulls",
    "example-org/widgets",
    "a/c",
  ]);
  expect(all[0].bays).toEqual([
    { id: "draft", label: "Draft", pulls: [{ number: 7, bay: "draft" }] },
  ]);
  expect(all[1].crates).toHaveLength(1);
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
  const { hosts } = office.office(demoWorld(NOW));
  expect(perHost(hosts, "apartments")).toBe("laptop 128, studio 41");
  expect(perHost(hosts, "library")).toBe("");
});

test("the town stands where World's plan puts it, whatever the plan says", () => {
  expect(demoWorld(NOW).town).toEqual(TOWN_PLAN as never);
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
