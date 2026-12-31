import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

/*
 * The import boundary between the views (world-view design D6). The rules
 * and place models every spatial view shares (spatial/, places/), and the
 * World view itself (isles/, features/world/), never reach Pixi or Town's
 * own modules, even transitively, so the World view's lazy chunk never drags
 * Town in and the shared rules never fork. Town never imports three.js, and
 * neither does the shared code Town reaches, so three.js never enters Town's
 * graph through it.
 *
 * It reads what a bundle of each module contains, so it sees what runs:
 * type-only imports (`import type`) are erased and never cross, which lets
 * shared code name Town's types (TownLook, the office projection's) without
 * drawing Town in. Town's avatar art (AVATAR_ART) is the one exemption: the
 * app's avatar component draws with it everywhere, and it needs neither
 * Pixi nor Town's layout. It moves out of town/ with the close-up agents
 * (world-view task 3.4), which the World view draws from the same looks.
 */

const root = join(import.meta.dir, "../../../..");

/** What Town itself imports from them, which must stay free of three.js. */
const TOWN_REACHES = [
  "web/src/world/spatial/",
  "web/src/world/places/",
  "web/src/world/scale/",
];
/** Shared and World view code: no Pixi, nothing from town/. */
const SHARED = [
  "web/src/world/spatial",
  "web/src/world/places",
  "web/src/world/scale",
  "web/src/world/isles",
  "web/src/features/world",
];
/** Town's code: never three.js. */
const TOWN = ["web/src/world/town"];
const TOWN_FILES = ["web/src/world/TownView.tsx"];
/**
 * Character art the app's avatar component (ProfileSprite.tsx, also in the
 * launcher and profile editor) draws with: canvas sprites, no Pixi, no
 * layout. A shared card (the Apartments resident) shows the avatar.
 */
const AVATAR_ART = [
  "web/src/world/town/townSprites.ts",
  "web/src/world/town/townCloseup.ts",
  "web/src/world/town/townCloseupStubble.ts",
];

const isSource = (name: string) =>
  /\.tsx?$/.test(name) &&
  !/\.(test|browser|dom\.test|fixture|cases|browserMock)\.tsx?$/.test(name) &&
  !name.endsWith(".d.ts");

function sources(directory: string): string[] {
  let entries;
  try {
    entries = readdirSync(join(root, directory), { withFileTypes: true });
  } catch {
    return [];
  }
  return entries.flatMap((entry) => {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory())
      return entry.name === "testing" ? [] : sources(path);
    return isSource(entry.name) ? [path] : [];
  });
}

test("shared spatial rules, place models and the World view reach neither Pixi nor Town's modules", async () => {
  const entries = SHARED.flatMap(sources);
  // Sanity: the extracted rules are there to check.
  expect(entries).toContain("web/src/world/spatial/inPlace.ts");
  // One build of them all; its metafile's import graph says what each
  // entry reaches on its own.
  const build = await Bun.build({
    entrypoints: entries.map((entry) => join(root, entry)),
    root,
    target: "browser",
    metafile: true,
    // Assets are not modules: only the code graph matters here.
    external: ["*.css", "*?raw", "*?url", "*.svg", "*.png", "*.webp"],
  });
  expect(build.success).toBe(true);
  const inputs = build.metafile!.inputs;
  const at = (path: string) => relative(root, join(root, path));
  const graph = new Map(
    Object.entries(inputs).map(([path, input]) => [
      at(path),
      input.imports.map((entry) => at(entry.path)),
    ]),
  );
  const reached = new Set(graph.keys());
  expect(reached.size).toBeGreaterThan(entries.length - 1);
  const crossing = [...reached].filter(
    (file) =>
      (file.startsWith("web/src/world/town/") && !AVATAR_ART.includes(file)) ||
      file === "web/src/world/TownView.tsx" ||
      /node_modules\/(pixi\.js|@pixi)\//.test(file),
  );
  expect(crossing).toEqual([]);
  // three.js belongs to the World view alone: the shared code Town reaches
  // never pulls it in, followed from each entry through what was bundled.
  const reaches = (entry: string) => {
    const seen = new Set([entry]);
    const queue = [entry];
    for (let file = queue.pop(); file !== undefined; file = queue.pop())
      for (const next of graph.get(file) ?? [])
        if (graph.has(next) && !seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
    return seen;
  };
  const three = entries
    .filter((path) => TOWN_REACHES.some((prefix) => path.startsWith(prefix)))
    .filter((entry) =>
      [...reaches(entry)].some((file) => /node_modules\/three\//.test(file)),
    );
  // Control: the World view's stage does reach three.js through the graph.
  expect(
    [...reaches("web/src/world/isles/islesStage.ts")].some((file) =>
      /node_modules\/three\//.test(file),
    ),
  ).toBe(true);
  expect([...new Set(three)]).toEqual([]);
});

test("Town never imports three.js", () => {
  const files = [...TOWN.flatMap(sources), ...TOWN_FILES];
  expect(files.length).toBeGreaterThan(100);
  const three = files.filter((file) =>
    /from\s+["']three(?:\/[^"']*)?["']|import\(\s*["']three(?:\/[^"']*)?["']/.test(
      readFileSync(join(root, file), "utf8"),
    ),
  );
  expect(three).toEqual([]);
});
