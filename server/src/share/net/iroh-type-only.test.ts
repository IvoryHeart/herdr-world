/**
 * World never bundles iroh (share-world D18): production code may only
 * `import type` from `@number0/iroh`, so a compiled binary carries nothing of
 * it, and the native library is loaded at run time by `library.ts`. This
 * fails on any other import, re-export, require or dynamic import of an
 * `@number0/iroh*` module outside tests, and on iroh becoming a dependency.
 */
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dir, "../../../..");
const FOLDERS = ["server/src", "shared", "web/src", "scripts"];
const TEST_ONLY =
  /(\.test\.tsx?|\.fixture\.tsx?|\.cases\.tsx?|\.browserMock\.tsx?)$|(^|\/)testing\//;

const SPECIFIER = /["'`]@number0\/iroh(?:-[a-z0-9-]+)?["'`]/g;
const TYPE_ONLY =
  /(?:import|export)\s+type\s+(?:\*\s+as\s+\w+|\{[^}]*\}|\w+)\s+from\s+["']@number0\/iroh["']/g;

/** Every use of an iroh module in `text` that is not a type-only import. */
function valueImports(text: string) {
  const all = text.match(SPECIFIER)?.length ?? 0;
  const typeOnly = text.match(TYPE_ONLY)?.length ?? 0;
  return all - typeOnly;
}

test("the check tells type-only imports from every other use", () => {
  expect(valueImports('import type * as Iroh from "@number0/iroh";')).toBe(0);
  expect(valueImports('import type { Endpoint } from "@number0/iroh";')).toBe(
    0,
  );
  expect(valueImports('export type { Endpoint } from "@number0/iroh";')).toBe(
    0,
  );
  for (const used of [
    'import { Endpoint } from "@number0/iroh";',
    'import { type Endpoint } from "@number0/iroh";',
    'import * as Iroh from "@number0/iroh";',
    'export * from "@number0/iroh";',
    'const iroh = require("@number0/iroh");',
    'await import("@number0/iroh");',
    'await import("@number0/iroh-linux-x64-gnu");',
  ])
    expect(valueImports(used)).toBe(1);
});

test("production code imports @number0/iroh for its types only", () => {
  const offenders: string[] = [];
  for (const folder of FOLDERS)
    for (const path of new Bun.Glob("**/*.{ts,tsx,js,mjs,cjs}").scanSync({
      cwd: join(ROOT, folder),
      onlyFiles: true,
    })) {
      const relative = `${folder}/${path.replaceAll("\\", "/")}`;
      if (TEST_ONLY.test(relative) || relative.includes("node_modules/"))
        continue;
      const text = readFileSync(join(ROOT, relative), "utf8");
      if (text.includes("@number0/iroh") && valueImports(text) !== 0)
        offenders.push(relative);
    }
  expect(offenders).toEqual([]);
});

test("iroh is a development dependency only", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  for (const field of [
    "dependencies",
    "optionalDependencies",
    "peerDependencies",
  ])
    expect(
      Object.keys(manifest[field] ?? {}).filter((name) =>
        name.startsWith("@number0/iroh"),
      ),
    ).toEqual([]);
  expect(manifest.devDependencies?.["@number0/iroh"]).toBe("1.2.0");
});
