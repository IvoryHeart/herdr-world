import { afterEach, expect, test } from "bun:test";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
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
    role: "sign",
    world: "desk",
    example: true,
  };
  used.children[1].active = "office";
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
    role: "sign",
    world: "desk",
  });
  expect(next.children[1].active).toBe("town");
});

test("the exported script installs the same files, and refuses the same", async () => {
  const { root, run, output } = app();
  const other = app();
  await run("install", "herdr-app");
  output.length = 0;
  await run("export", "herdr-app");
  const install = () =>
    Bun.spawnSync(["sh"], {
      stdin: Buffer.from(`${output[0]}\n`),
      env: { PATH: process.env.PATH, HOME: other.home },
    });
  expect(install().exitCode).toBe(0);
  expect(files(other.root)).toEqual(files(root));
  for (const file of files(root))
    expect(readFileSync(join(other.root, file), "utf8")).toBe(
      readFileSync(join(root, file), "utf8"),
    );
  // Run again, it leaves the layout the app has saved into.
  const saved = join(other.root, "layouts/world.json");
  writeFileSync(saved, `${readFileSync(saved, "utf8")}\n`);
  const kept = readFileSync(saved, "utf8");
  expect(install().exitCode).toBe(0);
  expect(readFileSync(saved, "utf8")).toBe(kept);
  // World there can take over what the script put there.
  await other.run("status", "herdr-app");
  expect(other.output.at(-1)).toContain("herdr-app: current");
  await other.run("uninstall", "herdr-app");
  mkdirSync(join(other.root, "mods/world"), { recursive: true });
  expect(install().exitCode).toBe(1);
});
