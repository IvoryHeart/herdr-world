import { expect, mock, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { defaultRoomColorFor } from "../shared/terminalColor";
import { townCarpetFor } from "../web/src/world/town/townPaint";
import { townLookFor } from "../web/src/world/town/townSprites";
import { TERMINAL_COLOR_HEX } from "../web/src/world/terminalColor";

/**
 * World's layout for the Herdr desktop app (`herdr/herdr-world`): the Office,
 * the Library and the Warehouse. The app's own `herdr-app check` needs the
 * app; these cases need neither it nor World. `gpui-kit`, `gpui-base` and
 * `herdr` are stood in for by a recorder of what is drawn.
 */
const ROOT = join(import.meta.dir, "../herdr/herdr-world");
const MODS = ["world-office", "world-library", "world-warehouse"];
const NOW = 1_800_000_000_000;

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
  }) as (program: string, args: string[]) => Promise<Exec>,
  props: null as unknown,
  terminals: [] as { address: string }[],
  layout: layoutFile(),
  ran: [] as [string, any][],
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
  exec: (program: string, args: string[]) => app.exec(program, args),
  hc: async () => ({ code: 0, stdout: '{"machines":[]}', stderr: "" }),
  home: () => "/work",
  layout: () => structuredClone(app.layout),
  notify() {},
  props: () => app.props,
  run: (name: string, args: any) => {
    app.ran.push([name, args]);
    if (name === "layout.set") app.layout = args.layout;
  },
  terminals: () => app.terminals,
  window: () => ({ visible: true }),
}));

const load = (mod: string, file: string) =>
  import(join(ROOT, "mods", mod, file)) as Promise<any>;
const office = await load("world-office", "model.js");
const look = await load("world-office", "look.js");
const { demoWorld } = await load("world-office", "demo.js");
const books = await load("world-library", "model.js");
const crates = await load("world-warehouse", "model.js");

/** One block of a mod; `settle` waits for everything it started. */
async function block(mod: string, props: unknown = null, copy = "") {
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
  const { default: Block } = await load(mod, `main.js${copy}`);
  app.props = props;
  const view = new Block();
  view.init({}, cx);
  const settle = async () => {
    for (let done = 0; done < tasks.length; done++) await tasks[done];
  };
  await settle();
  const draw = () => view.render().node as Node;
  const click = async (id: string) => {
    find(draw(), id)!.clicks[0]!({}, cx);
    await settle();
  };
  return { draw, click, opened, text: () => words(draw()).join("\n") };
}
const said = (value: unknown): Exec => ({
  code: 0,
  stdout: JSON.stringify(value),
  stderr: "",
});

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
  expect(view.hosts[0].rooms[1].agents.map((one: any) => one.mood)).toEqual([
    "done",
    "ask",
  ]);
});

test("people, carpets and colours are the ones Town draws", () => {
  for (const id of ["a", '["local","terminal","t1"]', "studio"])
    expect(look.lookFor(id)).toEqual(townLookFor(id));
  const world: any = demoWorld(NOW);
  const room = world.groups[0].runtimes[0].workspaces[0];
  room.colour = null;
  const [drawn] = office.office(world).hosts[0].rooms;
  expect(drawn.carpet).toBe(townCarpetFor("demo:garden"));
  expect(drawn.colour).toBe(
    TERMINAL_COLOR_HEX[defaultRoomColorFor("demo:garden")],
  );
});

test("a desk names this window's terminal only when it can be no other", () => {
  const terminals = (result: any, machines = {}) =>
    office
      .office(result, machines)
      .hosts.map((host: any) => host.rooms[0].agents[0].terminal);
  const result: any = demoWorld(NOW);
  // The other machine is not one this Herdr app knows.
  expect(terminals(result)).toEqual(["d1", null]);
  result.groups[1].aliases = ["core-b"];
  expect(terminals(result, { "core-b": "studio-mac" })).toEqual([
    "d1",
    "studio-mac/s1",
  ]);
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
  const desks = office.node(open, "desks");
  expect(desks.hidden).toBeUndefined();
  expect(desks.children).toHaveLength(2);
  const shut = office.withDesks(open, []);
  expect(office.node(shut, "desks").hidden).toBe(true);
  expect(office.node(shut, "desks").children).toEqual(
    office.node(asShipped, "desks").children,
  );
});

test("a click opens a desk here, or in World when its terminal is not here", async () => {
  const calls: string[][] = [];
  app.exec = async (_program, args) => {
    calls.push(args);
    if (args[0] === "ls")
      return said({ ok: true, result: demoWorld(Date.now()) });
    if (args[0] === "open")
      return said({ ok: true, result: { link: "http://localhost:1/#go" } });
    return said({});
  };
  app.terminals = [{ address: "d2" }];
  app.layout = layoutFile();
  const { click, text, opened } = await block("world-office");
  expect(text()).toContain("garden-planner");
  await click('desk-["demo","d2"]');
  expect(office.openDesks(app.layout)).toEqual(["d2"]);
  expect(app.ran.at(-1)).toEqual(["pane.focus", { terminal: "d2" }]);
  await click('desk-["demo-studio","s1"]');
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

test("the sign counts for itself, whichever building shows", async () => {
  let reads = 0;
  app.exec = async (_program, args) => {
    if (args[0] === "ls") reads += 1;
    return said({ ok: true, result: demoWorld(Date.now()) });
  };
  // A fresh copy of the mod: nothing read yet, and no floor in it.
  const { text } = await block("world-office", { role: "sign" }, "?sign");
  expect(reads).toBe(1);
  expect(text()).toContain("3 need you");
});

test("a stopped World is started only by the person's click", async () => {
  const calls: string[][] = [];
  app.exec = async (_program, args) => {
    calls.push(args);
    return said({ ok: false, code: "unavailable", error: "not reachable" });
  };
  const { click, text } = await block("world-library");
  expect(text()).toContain("World is not running");
  expect(calls.some((args) => args[0] === "service")).toBe(false);
  await click("start");
  expect(calls).toContainEqual(["service", "restart"]);
});

test("the Library shelves World's catalogue and reads a book on a click", async () => {
  const calls: string[][] = [];
  app.exec = async (_program, args) => {
    calls.push(args);
    if (args[0] === "ls")
      return said({ ok: true, result: demoWorld(Date.now()) });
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
  };
  const { click, text } = await block("world-library");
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

test("the Warehouse stores what waits for a release, by repository", () => {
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
});

test("every example draws, and says it is one", async () => {
  for (const mod of MODS) {
    const { text } = await block(mod, { example: true });
    expect(text()).toContain("An example. None of this is yours.");
  }
});

test("each mod folder holds all it draws and runs, and nothing else", () => {
  const read = (mod: string, file: string) =>
    readFileSync(join(ROOT, "mods", mod, file), "utf8");
  for (const mod of MODS) {
    const files = readdirSync(join(ROOT, "mods", mod));
    expect(files.filter((file) => !/\.(?:js|svg|json)$/.test(file))).toEqual(
      [],
    );
    // A mod may only use its own files, so the shared ones are copies.
    expect(read(mod, "world.js")).toBe(read("world-office", "world.js"));
    if (files.includes("look.js"))
      expect(read(mod, "look.js")).toBe(read("world-office", "look.js"));
  }
  // Drawn by the cases above.
  expect(art.size).toBeGreaterThan(30);
  for (const path of art) expect(existsSync(join(ROOT, path))).toBe(true);
  expect(existsSync(join(ROOT, layoutFile().preview))).toBe(true);
  expect(existsSync(join(ROOT, "RECIPE.md"))).toBe(true);
});
