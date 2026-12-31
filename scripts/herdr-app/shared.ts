/**
 * Writes Town's shared rules (`shared/*.ts`) into the Herdr app's mod as JS,
 * since the app can't load TypeScript: the web Town and the app
 * then follow one set. `bun run herdr-app:build` runs it; the mod's test
 * fails while a written rule differs from its source.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as makeRoom from "../../shared/makeRoom";
import * as townCard from "../../shared/townCard";
import * as townKeys from "../../shared/townKeys";
import * as townNext from "../../shared/townNext";

const ROOT = join(import.meta.dir, "../..");
/** The rules the app's Town reads, each a file of `shared/` with no imports. */
const RULES: Record<string, object> = {
  makeRoom,
  townCard,
  townKeys,
  townNext,
};
/** @internal */
export const RULES_DIR = join(ROOT, "herdr/herdr-world/mods/world/play/rules");

const transpiler = new Bun.Transpiler({ loader: "ts" });

/** Formatted as the repository's formatter writes JS. */
function formatted(text: string) {
  const run = Bun.spawnSync(
    [
      join(ROOT, "node_modules/.bin/biome"),
      "format",
      "--stdin-file-path=rule.js",
    ],
    { cwd: ROOT, stdin: Buffer.from(text) },
  );
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  return run.stdout.toString();
}

/** @internal Each rule as the mod holds it, by its file name. */
export async function ruleFiles(): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  for (const [name, rule] of Object.entries(RULES)) {
    const source = await Bun.file(join(ROOT, `shared/${name}.ts`)).text();
    const js = transpiler.transformSync(source);
    if (/^\s*import\b/m.test(js))
      throw new Error(`shared/${name}.ts imports: the app can't follow it`);
    // Everything the rule gives World's Town, the app's Town gets too.
    const lost = Object.keys(rule).filter(
      (one) => !new RegExp(`^export (const|function) ${one}\\b`, "m").test(js),
    );
    if (lost.length)
      throw new Error(
        `shared/${name}.ts: ${lost.join(", ")} not written as JS`,
      );
    files[`${name}.js`] = formatted(
      `// Written by \`bun run herdr-app:build\` from shared/${name}.ts. Do not edit.\n${js}`,
    );
  }
  return files;
}

if (import.meta.main) {
  const files = await ruleFiles();
  mkdirSync(RULES_DIR, { recursive: true });
  for (const old of readdirSync(RULES_DIR))
    if (!(old in files)) rmSync(join(RULES_DIR, old));
  for (const [name, text] of Object.entries(files))
    writeFileSync(join(RULES_DIR, name), text);
}
