import { execFileSync } from "node:child_process";
import { posix } from "node:path";
import { parse } from "@babel/parser";

/** Carry existing ratchet identities across byte-identical Git moves only. */
export function unchangedRenames(
  root: string,
  base: string,
  head?: string,
): Map<string, string> {
  const fields = execFileSync(
    "git",
    [
      "-c",
      "core.fsmonitor=false",
      "diff",
      "--name-status",
      "--find-renames=100%",
      "--diff-filter=R",
      "-z",
      base,
      ...(head ? [head] : []),
      "--",
    ],
    { cwd: root, encoding: "utf8" },
  ).split("\0");
  const moves = new Map<string, string>();
  for (let i = 0; i + 2 < fields.length; i += 3)
    if (fields[i] === "R100") moves.set(fields[i + 1]!, fields[i + 2]!);
  return moves;
}

/** Cached observations keep their identity when only exact moved imports change.
 * Every other source byte must match; strings inside test bodies are not imports.
 */
export function unchangedMovedImports(
  before: string,
  after: string,
  file: string,
  moves: ReadonlyMap<string, string>,
  currentFile = file,
): boolean {
  try {
    const ast = parse(before, {
      sourceType: "unambiguous",
      plugins: file.endsWith("x") ? ["typescript", "jsx"] : ["typescript"],
    });
    let expected = before;
    for (const node of [...ast.program.body].reverse()) {
      if (
        node.type !== "ImportDeclaration" &&
        node.type !== "ExportNamedDeclaration" &&
        node.type !== "ExportAllDeclaration"
      )
        continue;
      const source = node.source;
      if (
        !source ||
        typeof source.start !== "number" ||
        typeof source.end !== "number" ||
        !source.value.startsWith(".")
      )
        continue;
      const target = posix.normalize(
        posix.join(posix.dirname(file), source.value),
      );
      const resolved = [
        target,
        `${target}.ts`,
        `${target}.tsx`,
        `${target}.js`,
      ].find((path) => moves.has(path));
      if (!resolved) continue;
      let specifier = posix.relative(
        posix.dirname(currentFile),
        moves.get(resolved)!,
      );
      if (!/\.[cm]?[jt]sx?$/.test(source.value))
        specifier = specifier.replace(/\.[cm]?[jt]sx?$/, "");
      if (!specifier.startsWith(".")) specifier = `./${specifier}`;
      expected =
        expected.slice(0, source.start + 1) +
        specifier +
        expected.slice(source.end - 1);
    }
    return expected === after;
  } catch {
    return false;
  }
}
