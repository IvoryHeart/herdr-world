import { afterEach, expect, test } from "bun:test";
import {
  chmodSync,
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { HERDR_APP_FILES } from "./herdr-app-files.gen";
import { integrationCommand } from "./integration";
import { syncWorldIntegrations } from "./integration-sync";
import { createTestCli, type TestCli } from "./test-context";

const open: TestCli[] = [];
afterEach(() => {
  for (const cli of open.splice(0)) cli.cleanup();
});
function app(made = true) {
  const cli = createTestCli();
  open.push(cli);
  const root = join(cli.home, ".config/herdr-app");
  if (made) mkdirSync(root, { recursive: true });
  const run = (...args: string[]) => integrationCommand.run(args, cli.context);
  return { ...cli, root, run };
}
const files = (root: string) =>
  readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(root.length + 1))
    .sort();

test("the view installs, reports itself, and leaves nothing behind", async () => {
  const { root, run, output } = app();
  mkdirSync(join(root, "layouts"));
  writeFileSync(join(root, "layouts/mine.json"), "{}");
  await run("status", "herdr-app");
  await run("install", "herdr-app");
  await run("install", "herdr-app");
  await run("status", "herdr-app");
  expect(output.map((line) => line.slice(0, 40))).toEqual([
    "herdr-app: not installed (~/.config/herd",
    "herdr-app: installed World's view. In th",
    "herdr-app: World's view is already curre",
    "herdr-app: current (~/.config/herdr-app/",
  ]);
  for (const [file, text] of Object.entries(HERDR_APP_FILES))
    expect(readFileSync(join(root, file), "utf8")).toBe(text);
  await run("uninstall", "herdr-app");
  expect(files(root)).toEqual(["layouts/mine.json"]);
  expect(existsSync(join(root, "mods/world"))).toBe(false);
});

test("a person's own layout, and anything behind a link, is never replaced", async () => {
  const { root, run, home } = app();
  mkdirSync(join(root, "layouts"));
  writeFileSync(join(root, "layouts/world.json"), "mine");
  await expect(run("install", "herdr-app")).rejects.toThrow("not World's");
  await run("uninstall", "herdr-app");
  expect(files(root)).toEqual(["layouts/world.json"]);
  const linked = app();
  mkdirSync(join(home, "elsewhere"));
  symlinkSync(join(home, "elsewhere"), join(linked.root, "mods"));
  await expect(linked.run("install", "herdr-app")).rejects.toThrow("refusing");
  expect(files(join(home, "elsewhere"))).toEqual([]);
  await expect(app(false).run("install", "herdr-app")).rejects.toThrow(
    "Open the Herdr app once",
  );
});

test("an update refreshes an installed view and never adds one", async () => {
  const { root, run, context } = app();
  await syncWorldIntegrations(context);
  expect(files(root)).toEqual([]);
  await run("install", "herdr-app");
  const marker = join(root, "mods/world/herdr-world.json");
  const old = JSON.parse(readFileSync(marker, "utf8"));
  old.files.push("mods/world/retired.js", "../../outside");
  writeFileSync(marker, JSON.stringify(old));
  writeFileSync(join(root, "mods/world/retired.js"), "old");
  writeFileSync(join(root, "mods/world/main.js"), "old");
  await syncWorldIntegrations(context);
  expect(files(root)).toEqual(
    [...Object.keys(HERDR_APP_FILES), "mods/world/herdr-world.json"].sort(),
  );
  expect(readFileSync(join(root, "mods/world/main.js"), "utf8")).toBe(
    HERDR_APP_FILES["mods/world/main.js"]!,
  );
  await run("uninstall", "herdr-app");
  await syncWorldIntegrations(context);
  expect(files(root)).toEqual([]);
});

test("what the app saved in the layout outlives an update", async () => {
  const { root, run, output, context } = app();
  await run("install", "herdr-app");
  const at = join(root, "layouts/world.json");
  const marker = join(root, "mods/world/herdr-world.json");
  const used = JSON.parse(readFileSync(at, "utf8"));
  used.children[0].content.props = {
    piece: "strip",
    world: "desk",
    example: true,
  };
  used.children[1].children[0].active = "board";
  writeFileSync(at, JSON.stringify(used));
  // Using the app does not make the view outdated.
  await run("status", "herdr-app");
  expect(output.at(-1)).toContain("herdr-app: current");
  // The same layout with a newer mod: the layout stays exactly as it is.
  writeFileSync(join(root, "mods/world/main.js"), "old");
  await syncWorldIntegrations(context);
  expect(readFileSync(at, "utf8")).toBe(JSON.stringify(used));
  expect(readFileSync(join(root, "mods/world/main.js"), "utf8")).not.toBe(
    "old",
  );
  // A newer layout replaces it, and still asks the World the person chose.
  const old = JSON.parse(readFileSync(marker, "utf8"));
  writeFileSync(marker, JSON.stringify({ ...old, layout: "older" }));
  await syncWorldIntegrations(context);
  const next = JSON.parse(readFileSync(at, "utf8"));
  expect(next.children[0].content.props).toEqual({
    piece: "strip",
    world: "desk",
  });
  expect(next.children[1].children[0].active).toBe("town");
});

/** The two installers: World's own, and the script for another computer. */
const INSTALLERS = ["install", "export"] as const;
/** Installs into `one`'s app the given way; false when it refused. */
async function put(
  way: (typeof INSTALLERS)[number],
  one: ReturnType<typeof app>,
  env: Record<string, string> = {},
  cwd = one.home,
) {
  if (way === "install")
    return one.run("install", "herdr-app").then(
      () => true,
      () => false,
    );
  one.output.length = 0;
  await one.run("export", "herdr-app");
  const { exitCode } = Bun.spawnSync(["sh"], {
    stdin: Buffer.from(`${one.output[0]}\n`),
    env: { PATH: process.env.PATH, HOME: one.home, ...env },
    cwd,
    stderr: "ignore",
  });
  return exitCode === 0;
}
const everything = (root: string) =>
  Object.fromEntries(
    files(root).map((file) => [file, readFileSync(join(root, file), "utf8")]),
  );
const MARKER = "mods/world/herdr-world.json";
const LAYOUT = "layouts/world.json";
const edit = (path: string, change: (value: any) => void) => {
  const value = JSON.parse(readFileSync(path, "utf8"));
  change(value);
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
};

test("the exported script installs the same files, and World can take over", async () => {
  const ours = app();
  const other = app();
  await ours.run("install", "herdr-app");
  expect(await put("export", other)).toBe(true);
  expect(everything(other.root)).toEqual(everything(ours.root));
  expect(readdirSync(other.root).sort()).toEqual(["layouts", "mods"]);
  await other.run("status", "herdr-app");
  expect(other.output.at(-1)).toContain("herdr-app: current");
});

test.each(INSTALLERS)(
  "%s refuses what is not World's before it writes anything",
  async (way) => {
    const cases: ((root: string, outside: string) => void)[] = [
      // Somebody's own mod, with or without a file World would write.
      (root) => {
        mkdirSync(join(root, "mods/world"), { recursive: true });
        writeFileSync(join(root, "mods/world/mine.js"), "mine");
      },
      (root) => {
        mkdirSync(join(root, "layouts"));
        writeFileSync(join(root, LAYOUT), "mine");
      },
      // A marker of somebody else's, or half of one.
      ...["{}", '{\n  "managed_by": "herdr-world",\n  "files": [\n'].map(
        (text) => (root: string) => {
          mkdirSync(join(root, "mods/world"), { recursive: true });
          writeFileSync(join(root, MARKER), text);
          writeFileSync(join(root, "mods/world/main.js"), "mine");
        },
      ),
      (root, outside) => symlinkSync(outside, join(root, "mods")),
    ];
    for (const prepare of cases) {
      const one = app();
      const outside = join(one.home, "outside");
      mkdirSync(outside);
      prepare(one.root, outside);
      const before = everything(one.root);
      expect(await put(way, one)).toBe(false);
      expect(everything(one.root)).toEqual(before);
      expect(readdirSync(outside)).toEqual([]);
    }
  },
);

test.each(INSTALLERS)(
  "%s updates World's files only: links, and a file the person added, stop it",
  async (way) => {
    for (const file of ["mods/world/main.js", MARKER, LAYOUT]) {
      const one = app();
      expect(await put("install", one)).toBe(true);
      const target = join(one.home, "target");
      writeFileSync(target, readFileSync(join(one.root, file)));
      const kept = readFileSync(target, "utf8");
      unlinkSync(join(one.root, file));
      symlinkSync(target, join(one.root, file));
      writeFileSync(join(one.root, "mods/world/kit.js"), "old");
      expect(await put(way, one)).toBe(false);
      expect(readFileSync(target, "utf8")).toBe(kept);
      expect(readFileSync(join(one.root, "mods/world/kit.js"), "utf8")).toBe(
        "old",
      );
    }
    // The release before had no kit.js; the person made one.
    const one = app();
    await put("install", one);
    edit(join(one.root, MARKER), (marker) => {
      marker.files = marker.files.filter(
        (file: string) => file !== "mods/world/kit.js",
      );
    });
    writeFileSync(join(one.root, "mods/world/kit.js"), "mine");
    expect(await put(way, one)).toBe(false);
    expect(readFileSync(join(one.root, "mods/world/kit.js"), "utf8")).toBe(
      "mine",
    );
    // A second name for one of World's files keeps what it had.
    const linked = app();
    await put("install", linked);
    const main = join(linked.root, "mods/world/main.js");
    writeFileSync(main, "old");
    linkSync(main, join(linked.home, "second"));
    expect(await put(way, linked)).toBe(true);
    expect(readFileSync(join(linked.home, "second"), "utf8")).toBe("old");
    expect(readFileSync(main, "utf8")).toBe(
      HERDR_APP_FILES["mods/world/main.js"]!,
    );
  },
);

test.each(INSTALLERS)(
  "%s keeps a layout in use, and the chosen World in a new one",
  async (way) => {
    const one = app();
    await put("install", one);
    const at = join(one.root, LAYOUT);
    edit(at, (layout) => {
      layout.children[0].content.props.world = 'desk "\\ & $HOME';
      layout.children[0].content.props.program = "/opt/world";
      layout.children[0].content.props.start = "/opt/world serve &";
      layout.children[1].children[0].active = "board";
    });
    const used = readFileSync(at, "utf8");
    expect(await put(way, one)).toBe(true);
    expect(readFileSync(at, "utf8")).toBe(used);
    // A release with another layout, and a file it no longer has.
    writeFileSync(join(one.root, "mods/world/retired.js"), "old");
    edit(join(one.root, MARKER), (marker) => {
      marker.layout = "0abc";
      marker.files.push("mods/world/retired.js");
    });
    expect(await put(way, one)).toBe(true);
    const next = JSON.parse(readFileSync(at, "utf8"));
    expect(next.children[0].content.props).toEqual({
      piece: "strip",
      world: 'desk "\\ & $HOME',
      program: "/opt/world",
      start: "/opt/world serve &",
    });
    expect(next.children[1].children[0].active).toBe("town");
    expect(files(one.root)).toEqual(
      [...Object.keys(HERDR_APP_FILES), MARKER].sort(),
    );
    await one.run("status", "herdr-app");
    expect(one.output.at(-1)).toContain("herdr-app: current");
  },
);

test("the script takes a file for World's only from its marker's own list", async () => {
  const one = app();
  await put("install", one);
  writeFileSync(join(one.root, "mods/world/mine.js"), "mine");
  edit(join(one.root, MARKER), (marker) => {
    marker.keep = ["mods/world/mine.js"];
  });
  const before = everything(one.root);
  expect(await put("export", one)).toBe(false);
  expect(everything(one.root)).toEqual(before);
});

test.each(INSTALLERS)(
  "%s cut short on a first install is finished by the next one",
  async (way) => {
    // Nothing may be made in one of the folders: the first write there fails.
    for (const folder of ["mods", "layouts"]) {
      const one = app();
      mkdirSync(join(one.root, folder));
      chmodSync(join(one.root, folder), 0o555);
      expect(await put(way, one)).toBe(false);
      chmodSync(join(one.root, folder), 0o755);
      expect(
        readdirSync(one.root).filter((name) => name.startsWith(".herdr-world")),
      ).toEqual([]);
      expect(await put(way, one)).toBe(true);
      expect(files(one.root)).toEqual(
        [...Object.keys(HERDR_APP_FILES), MARKER].sort(),
      );
    }
  },
);

test("status reads no file through a link", async () => {
  for (const name of ["mods/world/main.js", LAYOUT]) {
    const { root, run, output } = app();
    await run("install", "herdr-app");
    const file = join(root, name);
    const twin = join(root, "twin");
    writeFileSync(twin, readFileSync(file));
    unlinkSync(file);
    symlinkSync(twin, file);
    await run("status", "herdr-app");
    expect(output.at(-1)).toContain("outdated");
  }
});

test("a script cut short before the layout is finished by the next one", async () => {
  const one = app();
  await put("install", one);
  edit(join(one.root, LAYOUT), (layout) => {
    layout.children[0].content.props.world = "desk";
    layout.old = true;
  });
  edit(join(one.root, MARKER), (marker) => {
    marker.layout = "0abc";
  });
  // This computer's mv stops at the layout.
  const bin = join(one.home, "bin");
  mkdirSync(bin);
  writeFileSync(
    join(bin, "mv"),
    `#!/bin/sh\nfor to; do :; done\n[ "$to" != ${LAYOUT} ] || exit 1\nexec ${Bun.which("mv")} "$@"\n`,
    { mode: 0o755 },
  );
  const cut = { PATH: `${bin}:${process.env.PATH}` };
  expect(await put("export", one, cut)).toBe(false);
  expect(JSON.parse(readFileSync(join(one.root, LAYOUT), "utf8")).old).toBe(
    true,
  );
  expect(await put("export", one)).toBe(true);
  const next = JSON.parse(readFileSync(join(one.root, LAYOUT), "utf8"));
  expect(next.old).toBeUndefined();
  expect(next.children[0].content.props.world).toBe("desk");
  expect(readdirSync(one.root).sort()).toEqual(["layouts", "mods"]);
});

test("both installers read HERDR_APP_HOME alike", async () => {
  for (const [set, folder] of [
    ["~/app", "app"],
    ["~other", "~other"],
    ["app", "app"],
  ] as const) {
    const one = app(false);
    const cwd = realpathSync(one.home);
    mkdirSync(join(cwd, folder));
    // A search path of the shell's never leads the script elsewhere.
    mkdirSync(join(cwd, "decoy/app"), { recursive: true });
    const env = { HERDR_APP_HOME: set, CDPATH: join(cwd, "decoy") };
    expect(await put("export", one, env, cwd)).toBe(true);
    expect(files(join(cwd, folder))).toContain(LAYOUT);
    expect(files(join(cwd, "decoy"))).toEqual([]);
    const before = process.cwd();
    process.chdir(cwd);
    try {
      one.context.runtime.env.HERDR_APP_HOME = set;
      await one.run("status", "herdr-app");
    } finally {
      process.chdir(before);
    }
    expect(one.output.at(-1)).toContain("herdr-app: current");
  }
});

test("removing the view takes all of it, or nothing", async () => {
  const one = app();
  await put("install", one);
  const last = JSON.parse(
    readFileSync(join(one.root, MARKER), "utf8"),
  ).files.at(-1);
  const target = join(one.home, "target");
  writeFileSync(target, "mine");
  unlinkSync(join(one.root, last));
  symlinkSync(target, join(one.root, last));
  const before = everything(one.root);
  await expect(one.run("uninstall", "herdr-app")).rejects.toThrow("refusing");
  expect(everything(one.root)).toEqual(before);
  // Updates still look after it.
  unlinkSync(join(one.root, last));
  await syncWorldIntegrations(one.context);
  expect(files(one.root)).toContain(last);
});

/** What the app writes into every mod folder it runs (#1916). */
const appRuns = (root: string) => {
  writeFileSync(join(root, "mods/world/gpui-kit.d.ts"), "declare module x;");
  writeFileSync(join(root, "mods/world/jsconfig.json"), "{}");
};

test.each(INSTALLERS)(
  "%s puts the view back after an uninstall of a view the app ran",
  async (way) => {
    const one = app();
    expect(await put("install", one)).toBe(true);
    appRuns(one.root);
    await one.run("uninstall", "herdr-app");
    // The app's own files go with World's, and so does the folder.
    expect(files(one.root)).toEqual([]);
    expect(existsSync(join(one.root, "mods/world"))).toBe(false);
    // An uninstall from before left them: the folder is still free.
    mkdirSync(join(one.root, "mods/world"));
    appRuns(one.root);
    expect(await put(way, one)).toBe(true);
    expect(files(one.root)).toEqual(
      [...Object.keys(HERDR_APP_FILES), MARKER].sort(),
    );
    // Beside a file of the person's they are the person's folder.
    const mine = app();
    mkdirSync(join(mine.root, "mods/world"), { recursive: true });
    appRuns(mine.root);
    writeFileSync(join(mine.root, "mods/world/mine.js"), "mine");
    const before = everything(mine.root);
    expect(await put(way, mine)).toBe(false);
    expect(everything(mine.root)).toEqual(before);
  },
);
