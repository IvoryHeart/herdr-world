/**
 * Ratchet browser reads of runtime status and room/desk labels. Display code
 * reads World's published status/name instead. Counts are per file and kind;
 * --prune only lowers them. New harness name/colour tables have no allowance.
 * A same-line `world-read-allow runtime_label: <reason>` comment identifies
 * published projections, non-runtime tabs or protocol adapters for review.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "@babel/parser";
import { WORLD_HARNESSES } from "../shared/harnessLabels";

const BASELINE = "scripts/world-reads-baseline.json";
const KINDS = ["agent_status", "runtime_label"] as const;
type Kind = (typeof KINDS)[number];
type Counts = Record<Kind, number>;
type Baseline = Record<string, Counts>;
type Reads = Record<string, Record<Kind, number[]>>;

/** @internal */
export function viewSource(path: string): boolean {
  return (
    /^web\/src\/.*\.[cm]?[jt]sx?$/.test(path) &&
    !/(?:\.(?:test|spec|browser|fixture|cases|browserMock)\.|\/(?:testing|__tests__|fixtures)\/|(?:Fixture|Fixtures|ScaleScene)\.[^.]+$)/.test(
      path,
    ) &&
    !/^web\/src\/world\/(?:scale\/|town\/townScaleScene\.|(?:runtimeDecode|runtimeStore|worldReplica)\.)/.test(
      path,
    )
  );
}

// Syntax guard, not a type checker: follow local aliases and Workspace/Tab
// annotations, plus conventional workspace/tab/room receivers and collections.
// Runtime casts to unknown/any and arbitrary interprocedural aliases need review.
function children(node: any): any[] {
  return Object.entries(node).flatMap(([key, value]) =>
    ["loc", "extra", "comments", "tokens"].includes(key) ||
    key.endsWith("Comments")
      ? []
      : (Array.isArray(value) ? value : [value]).filter(
          (item: any) =>
            item && typeof item === "object" && typeof item.type === "string",
        ),
  );
}
const nameOf = (node: any): string | undefined => node?.name ?? node?.value;
const runtimeName = (name: string) =>
  /^(?:ws|(?:[a-z_$]*_)?(?:workspace|tab|room))$|(?:Workspace|Tab|Room)$/.test(
    name,
  );
const collectionName = (name: string) =>
  /(?:^|_)(?:workspaces|tabs|rooms)$|(?:Workspaces|Tabs|Rooms)$/.test(name);

/** @internal Read sites, excluding comments, strings, type declarations and writes. */
export function scanWorldReads(
  path: string,
  source: string,
): Record<Kind, number[]> {
  const sites = { agent_status: [] as number[], runtime_label: [] as number[] };
  if (!viewSource(path)) return sites;
  const ast = parse(source, {
    sourceType: "module",
    plugins: path.endsWith("x") ? ["typescript", "jsx"] : ["typescript"],
  });
  const bindings = new Map<string, any>();
  const annotations = new Map<string, any>();
  const types = new Map<string, any>();
  const typeNames = new Set(["Workspace", "Tab"]);
  const collect = (node: any) => {
    if (
      node.type === "ImportSpecifier" &&
      typeNames.has(nameOf(node.imported)!)
    )
      typeNames.add(node.local.name);
    if (
      node.type === "TSTypeAliasDeclaration" ||
      node.type === "TSInterfaceDeclaration"
    )
      types.set(node.id.name, node.typeAnnotation ?? node.body);
    if (node.type === "VariableDeclarator" && node.id.type === "Identifier")
      bindings.set(node.id.name, node.init);
    if (node.type === "Identifier" && node.typeAnnotation)
      annotations.set(node.name, node.typeAnnotation);
    for (const child of children(node)) collect(child);
  };
  collect(ast.program);
  const runtimeType = (node: any, seen = new Set<any>()): boolean => {
    if (!node || seen.has(node)) return false;
    seen.add(node);
    if (node.type === "TSTypeReference") {
      const name = nameOf(node.typeName)!;
      if (typeNames.has(name)) return true;
      if (runtimeType(types.get(name), seen)) return true;
    }
    if (["TSTypeLiteral", "TSInterfaceBody"].includes(node.type)) {
      const names = (node.members ?? node.body).map((member: any) =>
        nameOf(member.key),
      );
      if (
        names.includes("label") &&
        (names.includes("workspace_id") || names.includes("tab_id"))
      )
        return true;
    }
    return children(node).some((child) => runtimeType(child, seen));
  };
  const collection = (node: any): boolean => {
    if (!node) return false;
    if (node.type === "Identifier") return collectionName(node.name);
    if (["MemberExpression", "OptionalMemberExpression"].includes(node.type))
      return collectionName(nameOf(node.property) ?? "");
    return false;
  };
  let rows = new Set<string>();
  const rowCallbacks = new Map<any, string>();
  const collectRows = (node: any) => {
    if (
      ["CallExpression", "OptionalCallExpression"].includes(node.type) &&
      collection(node.callee.object) &&
      ["map", "filter", "find", "some", "every", "forEach", "reduce"].includes(
        nameOf(node.callee.property) ?? "",
      )
    ) {
      const callback = node.arguments[0];
      const parameter =
        callback?.params?.[nameOf(node.callee.property) === "reduce" ? 1 : 0];
      if (parameter?.type === "Identifier")
        rowCallbacks.set(callback, parameter.name);
    }
    for (const child of children(node)) collectRows(child);
  };
  collectRows(ast.program);
  const runtime = (node: any, seen = new Set<any>()): boolean => {
    if (!node || seen.has(node)) return false;
    seen.add(node);
    if (runtimeType(node.typeAnnotation)) return true;
    if (node.type === "Identifier")
      return (
        runtimeName(node.name) ||
        rows.has(node.name) ||
        runtimeType(annotations.get(node.name)) ||
        runtime(bindings.get(node.name), seen)
      );
    if (
      [
        "TSAsExpression",
        "TSTypeAssertion",
        "TSNonNullExpression",
        "ParenthesizedExpression",
      ].includes(node.type)
    )
      return runtime(node.expression, seen);
    if (["MemberExpression", "OptionalMemberExpression"].includes(node.type))
      return (
        runtimeName(nameOf(node.property) ?? "") ||
        (node.computed && collection(node.object))
      );
    if (
      ["CallExpression", "OptionalCallExpression"].includes(node.type) &&
      ["find", "at", "get"].includes(nameOf(node.callee.property) ?? "")
    )
      return collection(node.callee.object);
    if (node.type === "ConditionalExpression")
      return runtime(node.consequent, seen) || runtime(node.alternate, seen);
    if (node.type === "LogicalExpression")
      return runtime(node.left, seen) || runtime(node.right, seen);
    return false;
  };
  const allowed = (ast.comments ?? []).filter((comment) =>
    /^\s*world-read-allow runtime_label: \S[^\n]*$/.test(comment.value),
  );
  const record = (key: string | undefined, receiver: any, node: any) => {
    const kind =
      key === "agent_status"
        ? "agent_status"
        : key === "label" && runtime(receiver)
          ? "runtime_label"
          : undefined;
    const annotated =
      kind === "runtime_label" &&
      allowed.some(
        (comment) =>
          comment.start! >= node.end &&
          comment.loc!.start.line === node.loc.end.line &&
          /^[\s;)]*$/.test(source.slice(node.end, comment.start!)),
      );
    if (kind && !annotated) sites[kind].push(node.loc.start.line);
  };
  const visit = (node: any, parent?: any) => {
    const previousRows = rows;
    if (
      [
        "ArrowFunctionExpression",
        "FunctionExpression",
        "FunctionDeclaration",
      ].includes(node.type)
    ) {
      rows = new Set(rows);
      for (const parameter of node.params)
        if (parameter.type === "Identifier") rows.delete(parameter.name);
      const row = rowCallbacks.get(node);
      if (row) rows.add(row);
    }
    if (
      node.type.startsWith("TS") &&
      !["TSAsExpression", "TSTypeAssertion", "TSNonNullExpression"].includes(
        node.type,
      )
    )
      return;
    if (["MemberExpression", "OptionalMemberExpression"].includes(node.type)) {
      const write =
        (parent?.type === "AssignmentExpression" &&
          parent.left === node &&
          parent.operator === "=") ||
        (parent?.type === "UnaryExpression" && parent.operator === "delete");
      if (!write && (!node.computed || node.property.type === "StringLiteral"))
        record(nameOf(node.property), node.object, node);
    }
    if (node.type === "VariableDeclarator" && node.id.type === "ObjectPattern")
      for (const property of node.id.properties)
        if (property.type === "ObjectProperty")
          record(nameOf(property.key), node.init, property);
    for (const child of children(node)) visit(child, node);
    rows = previousRows;
  };
  visit(ast.program);
  return sites;
}

/** @internal Literal harness name/colour maps; commands, icons and prose are not displays. */
export function scanHarnessTables(path: string, source: string): number[] {
  if (!viewSource(path)) return [];
  const ast = parse(source, {
    sourceType: "module",
    plugins: path.endsWith("x") ? ["typescript", "jsx"] : ["typescript"],
  });
  const harnesses = new Set([...WORLD_HARNESSES, "gemini"]);
  const lines: number[] = [];
  const allowed = new Set(
    (ast.comments ?? [])
      .filter((comment) =>
        /^\s*world-read-allow harness_display: \S[^\n]*$/.test(comment.value),
      )
      .map((comment) => comment.loc!.start.line),
  );
  const display = (node: any): boolean => {
    if (node?.type === "StringLiteral")
      return /^(?:#[\da-f]{3,8}|(?:rgb|hsl)a?\([^)]*\)|[\p{L}][\p{L}\d .+–-]{0,39})$/iu.test(
        node.value,
      );
    return (
      node?.type === "ObjectExpression" &&
      node.properties.some(
        (property: any) =>
          ["name", "label", "colour", "color"].includes(
            nameOf(property.key) ?? "",
          ) && display(property.value),
      )
    );
  };
  const visit = (node: any) => {
    if (
      node.type === "ObjectExpression" &&
      !allowed.has(node.loc.start.line) &&
      !allowed.has(node.loc.end.line)
    ) {
      const entries = node.properties.filter(
        (property: any) =>
          property.type === "ObjectProperty" &&
          harnesses.has(nameOf(property.key) ?? "") &&
          display(property.value),
      );
      if (entries.length >= 2) lines.push(node.loc.start.line);
    }
    for (const child of children(node)) visit(child);
  };
  visit(ast.program);
  return lines;
}

/** @internal */
export function parseWorldReadsBaseline(text: string): Baseline {
  const value = JSON.parse(text);
  if (
    value?.version !== 1 ||
    !value.files ||
    typeof value.files !== "object" ||
    Array.isArray(value.files)
  )
    throw new Error(`${BASELINE}: expected version 1 and files`);
  for (const [path, counts] of Object.entries(value.files) as [
    string,
    Counts,
  ][]) {
    if (
      !viewSource(path) ||
      !counts ||
      Object.keys(counts).length !== KINDS.length ||
      KINDS.some(
        (kind) => !Number.isSafeInteger(counts[kind]) || counts[kind] < 0,
      ) ||
      !KINDS.some((kind) => counts[kind] > 0)
    )
      throw new Error(`${BASELINE}: invalid counts for ${path}`);
  }
  return value.files;
}

/** @internal Compare both observed counts and the allowance at the immutable base. */
export function worldReadsProblems(
  reads: Reads,
  allowed: Baseline,
  base?: Baseline,
): string[] {
  const problems: string[] = [];
  for (const path of new Set([
    ...Object.keys(reads),
    ...Object.keys(allowed),
  ])) {
    for (const kind of KINDS) {
      const lines = reads[path]?.[kind] ?? [];
      const limit = allowed[path]?.[kind] ?? 0;
      if (lines.length > limit)
        problems.push(
          `${path}: ${kind}: ${lines.length} reads (lines ${lines.join(", ")}), baseline ${limit}; use published status/name.`,
        );
      if (lines.length < limit)
        problems.push(
          `${path}: ${kind}: ${lines.length} reads, baseline ${limit}; run bun run check:world-reads --prune.`,
        );
      if (base && limit > (base[path]?.[kind] ?? 0))
        problems.push(
          `${path}: ${kind}: baseline may only shrink (base ${base[path]?.[kind] ?? 0}, now ${limit}).`,
        );
    }
  }
  return problems;
}

/** @internal */
export function pruneWorldReads(reads: Reads, allowed: Baseline): Baseline {
  return Object.fromEntries(
    Object.entries(allowed)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([path, counts]) => {
        const next = Object.fromEntries(
          KINDS.map((kind) => [
            kind,
            Math.min(counts[kind], reads[path]?.[kind].length ?? 0),
          ]),
        ) as Counts;
        return KINDS.some((kind) => next[kind]) ? [[path, next]] : [];
      }),
  );
}

if (import.meta.main) {
  const root = process.cwd();
  const git = (args: string[]) =>
    Bun.spawnSync(["git", ...args], {
      cwd: root,
      stdout: "pipe",
      stderr: "pipe",
    });
  const merge = git(["merge-base", "HEAD", "origin/main"]);
  const base =
    process.env.HERDR_WORLD_RATCHET_TARGET ||
    (merge.exitCode === 0 ? merge.stdout.toString().trim() : undefined);
  if (
    !base ||
    git(["rev-parse", "--verify", `${base}^{commit}`]).exitCode !== 0
  )
    throw new Error("Cannot resolve World reads baseline base");
  const entry = `${base}:${BASELINE}`;
  let before: Baseline | undefined;
  if (git(["cat-file", "-e", entry]).exitCode === 0) {
    const result = git(["show", entry]);
    if (result.exitCode !== 0)
      throw new Error("Cannot read World reads baseline at base");
    before = parseWorldReadsBaseline(result.stdout.toString());
  }
  const reads: Reads = {};
  const harnessTables: string[] = [];
  for (const path of new Bun.Glob(
    "web/src/**/*.{ts,tsx,mts,cts,js,jsx}",
  ).scanSync(root)) {
    if (!viewSource(path)) continue;
    const source = readFileSync(resolve(root, path), "utf8");
    const sites = scanWorldReads(path, source);
    for (const line of scanHarnessTables(path, source))
      harnessTables.push(
        `${path}:${line}: harness_display: per-view harness name/colour table; use shared/harnessLabels.ts.`,
      );
    if (KINDS.some((kind) => sites[kind].length)) reads[path] = sites;
  }
  let allowed = parseWorldReadsBaseline(readFileSync(BASELINE, "utf8"));
  // Check the original allowance before pruning: --prune cannot hide inflation.
  const inflated = before
    ? worldReadsProblems({}, allowed, before).filter((problem) =>
        problem.includes("may only shrink"),
      )
    : [];
  if (process.argv.includes("--prune") && !inflated.length) {
    allowed = pruneWorldReads(reads, allowed);
    writeFileSync(
      BASELINE,
      `${JSON.stringify({ version: 1, files: allowed }, null, 2)}\n`,
    );
  }
  const problems = [
    ...new Set([
      ...inflated,
      ...worldReadsProblems(reads, allowed, before),
      ...harnessTables,
    ]),
  ];
  for (const problem of problems) console.error(problem);
  console.info(
    `World reads: ${Object.keys(reads).length} files; ${Object.values(reads).reduce((count, sites) => count + KINDS.reduce((sum, kind) => sum + sites[kind].length, 0), 0)} raw reads; ${harnessTables.length} harness tables; ${problems.length} problems.`,
  );
  if (problems.length) process.exitCode = 1;
}
