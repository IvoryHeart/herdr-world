/**
 * Makes herdr/herdr-world-panel, the mod for a person's own Herdr window, from
 * the layout's mod (herdr/herdr-world). Every file is the same but the two
 * here: they give the mod a name of its own, so it never stands in the way of
 * World's installer, and a place in the window. `bun run herdr-app:build` runs
 * it; the layout's test fails while the two folders differ.
 */
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

const HERDR = join(import.meta.dir, "../../herdr");
const FROM = join(HERDR, "herdr-world/mods/world");
const NAME = "world-panel";
/** @internal */
export const PANEL = join(HERDR, "herdr-world-panel/mods", NAME);

const OWN: Record<string, (text: string) => string> = {
  "name.js": (text) =>
    text
      .replace('"world"', `"${NAME}"`)
      .replace('"mods/world/art"', `"mods/${NAME}/art"`),
  "mod.json": () =>
    `${JSON.stringify(
      {
        place: "right",
        size: 400,
        overlay: { width: 1200, height: 760 },
        palette: [
          {
            title: "Herdr World",
            command: "tab.new",
            args: { name: "World", mod: NAME, props: { place: "town" } },
            words: "town office agents waiting pull requests limits",
          },
        ],
      },
      null,
      2,
    )}\n`,
};

/** @internal Every file under a folder, by its path in it. */
export function filesIn(folder: string): Record<string, string> {
  return Object.fromEntries(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
      .map((path) => [
        path.slice(folder.length + 1).replaceAll("\\", "/"),
        readFileSync(path, "utf8"),
      ]),
  );
}

/** @internal What the panel's folder must hold. */
export const panelFiles = () =>
  Object.fromEntries(
    Object.entries(filesIn(FROM)).map(([file, text]) => [
      file,
      OWN[file]?.(text) ?? text,
    ]),
  );

if (import.meta.main) {
  rmSync(PANEL, { recursive: true, force: true });
  for (const [file, text] of Object.entries(panelFiles())) {
    mkdirSync(dirname(join(PANEL, file)), { recursive: true });
    writeFileSync(join(PANEL, file), text);
  }
}
