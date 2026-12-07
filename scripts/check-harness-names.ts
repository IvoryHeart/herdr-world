/**
 * Ratchet harness and provider names in shared code (#1764,
 * world-protocol-identity task 7.5). World supports many harnesses; a fact
 * about one harness (a path, an environment variable, a launch flag, a file
 * layout, a display name, a branch on its id) lives in that harness's adapter
 * or the registry, and shared code asks for it.
 *
 * Every source line under `server/src`, `web/src` and `shared` that names a
 * harness or provider counts, comments and strings included. Tests, test data,
 * the registry, the composition root and server-side harness adapters are
 * exempt (EXEMPT below, each with its reason). Every other hit is allowed only
 * by `scripts/harness-names-baseline.json`, which records each file's line
 * count with where its harness specifics move. Counts are per file; they may
 * only shrink against the merge base, a renamed file keeps its old allowance,
 * and `--prune` lowers them after a move. `--list` prints every counted line.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "@babel/parser";

const BASELINE = "scripts/harness-names-baseline.json";
const ROOTS = ["server/src", "web/src", "shared"];

/**
 * Harness ids, their aliases' distinctive words and model providers. A word
 * counts in any spelling (`claude`, `Claude`, `CLAUDE_CONFIG_DIR`,
 * `claudeCommands`). The test checks that every id in the registries is here
 * or in AMBIGUOUS.
 */
/** @internal */
export const HARNESS_WORDS: ReadonlySet<string> = new Set([
  "agy",
  "anthropic",
  "antigravity",
  "claude",
  "cline",
  "codex",
  "copilot",
  "devin",
  "droid",
  "gemini",
  "grok",
  "hermes",
  "kilo",
  "kimi",
  "kimicodecli",
  "kiro",
  "letta",
  "mastracode",
  "muse",
  "ollama",
  "omp",
  "openai",
  "opencode",
  "pi",
  "qoder",
  "qodercli",
  "qoderclicn",
  "qodercn",
  "qwen",
]);

/**
 * Harness ids that are also everyday words in code, so a word match says
 * nothing: a text cursor, an HTML `&amp;` entity. Multi-word ids are matched
 * by none of their words alone. Written as a whole string literal (`"cursor"`,
 * `'amp'`, `data-agent="cursor"`), an id or its alias (AMBIGUOUS_ALIASES)
 * still counts: a harness list or a branch on its id. ORDINARY_LITERAL lists
 * where such a literal is the everyday word.
 */
/** @internal */
export const AMBIGUOUS: Readonly<Record<string, string>> = {
  cursor: "a text or database cursor in most code",
  amp: "the HTML `&amp;` entity",
  pig: "an everyday word",
  maki: "an everyday word",
  crush: "an everyday word",
  "command-code": "both words are everyday words",
  "prime-agent": "both words are everyday words",
  "dsh-tui": "a word of its id (tui) names Herdr's own TUI",
};

/** @internal Other names herdr-core programs report for an ambiguous id. */
export const AMBIGUOUS_ALIASES: ReadonlySet<string> = new Set([
  "cursor-agent",
  "amp-local",
]);

const ambiguousLiteral = (value: string) =>
  Object.hasOwn(AMBIGUOUS, value) || AMBIGUOUS_ALIASES.has(value);

type Exempt = {
  readonly kind: "test" | "registry" | "composition-root" | "adapter";
  readonly reason: string;
  readonly match: (path: string) => boolean;
};

const TEST =
  /(?:\.(?:test|spec|browser|fixture|cases|browserMock|live|integration)\.[^/]+$|\/(?:testing|__tests__|fixtures)\/|[Ff]ixtures?\.[^/.]+$|\.d\.ts$)/;
const REGISTRY: Readonly<Record<string, string>> = {
  "shared/harnessRegistry.ts":
    "World's one harness registry: each harness's identity, probe and capabilities",
  "shared/harnessLabels.ts": "each harness's one display name and colour",
  "shared/usageHarnesses.ts":
    "the usage reader seam: which harness has which reader",
  "server/src/agent/chat-harnesses.ts":
    "harnesses with a transcript reader and their name aliases",
  "server/src/cli/harness-names.ts": "Herdr's integration names",
  "server/src/herdr-core/harness.ts":
    "harness names and aliases herdr-core programs report",
  "server/src/share/harness/registry.ts":
    "the shared-run adapter seam: which harness has a shared-run adapter",
};
const COMPOSITION_ROOT: Readonly<Record<string, string>> = {
  "server/src/index.ts": "the service's composition root",
  "server/src/adapters/registry.ts": "registers each adapter once, by kind",
};
const TEST_DATA: Readonly<Record<string, string>> = {
  "server/src/memory/demo.ts":
    "testing-only CLI fixture that writes a synthetic harness home",
};

/**
 * Text on a line that names a harness without assuming anything about it:
 * a pointer to a source file (an adapter's path in a comment or catalog
 * row), a package name and a linter directive.
 */
/** @internal */
export const NOT_A_NAME: readonly { pattern: RegExp; reason: string }[] = [
  { pattern: /\bMath\.PI\b/g, reason: "the constant π" },
  {
    pattern: /(?<![\w./@-])(?:[\w@-]+\/)*[\w-]+\.(?:[cm]?[jt]sx?|py|css)\b/g,
    reason: "a source file's path names that file, an adapter's included",
  },
  {
    pattern: /@earendil-works\/pi-[\w/-]+/g,
    reason: "the package names of the Pi libraries Ranger is built on",
  },
  { pattern: /\bpi-lens-ignore\b/g, reason: "the pi-lens linter's directive" },
];

/**
 * Each word of a text, case-folded: every run of letters and digits whole
 * (`OpenAI` is `openai`), each of its identifier components (`claudeCommands`
 * is `claude` and `commands`) and each run of two or three adjacent components
 * joined (`OpenAIProvider` and `openCodeRunner` hold `openai` and `opencode`).
 */
const words = (text: string) =>
  NOT_A_NAME.reduce((rest, { pattern }) => rest.replace(pattern, " "), text)
    // An acronym's plural ("PIDs") is one word.
    .replace(/([A-Z]{2,})s\b/g, "$1")
    .split(/[^A-Za-z0-9]+/)
    .flatMap((word) => {
      const parts = (word.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+/g) ?? []).map(
        (part) => part.toLowerCase(),
      );
      const joined = parts.flatMap((_, i) =>
        [2, 3].flatMap((n) =>
          i + n <= parts.length ? [parts.slice(i, i + n).join("")] : [],
        ),
      );
      return [word.toLowerCase(), ...parts, ...joined];
    });

/** @internal Whether a path segment or file name names a harness. */
export function namesHarness(segment: string) {
  return words(segment).some((word) => HARNESS_WORDS.has(word));
}

/** @internal Every exemption, each with its reason. */
export const EXEMPT: readonly Exempt[] = [
  {
    kind: "test",
    reason: "tests, test helpers and test data name harnesses as examples",
    match: (path) => TEST.test(path),
  },
  ...Object.entries(TEST_DATA).map(
    ([file, reason]): Exempt => ({
      kind: "test",
      reason,
      match: (path) => path === file,
    }),
  ),
  ...Object.entries(REGISTRY).map(
    ([file, reason]): Exempt => ({
      kind: "registry",
      reason: `the registry: ${reason}`,
      match: (path) => path === file,
    }),
  ),
  ...Object.entries(COMPOSITION_ROOT).map(
    ([file, reason]): Exempt => ({
      kind: "composition-root",
      reason: `the composition root: ${reason}`,
      match: (path) => path === file,
    }),
  ),
  {
    kind: "adapter",
    reason:
      "a service module named after its harness is that harness's adapter (claude-tap.ts, grok-session.ts, harnesses/<id>/…)",
    match: (path) =>
      path.startsWith("server/src/") &&
      path
        .slice("server/src/".length)
        .split("/")
        .some((segment) => namesHarness(segment.replace(/\.[^.]+$/, ""))),
  },
];

/** @internal Shared source the check reads: production files outside EXEMPT. */
export function sharedSource(path: string) {
  return (
    ROOTS.some((root) => path.startsWith(`${root}/`)) &&
    /\.(?:[cm]?[jt]sx?|py|sh|css)$/.test(path) &&
    !EXEMPT.some((exempt) => exempt.match(path))
  );
}

const QUOTED = /(["'`])([a-z][a-z-]*)\1/g;
const SCRIPT = /\.[cm]?[jt]sx?$/;

/**
 * The places where a whole string literal of an ambiguous id is the everyday
 * word, each pinned to its file and context with its reason. Nothing else is
 * exempt: a property read by index (`installed["cursor"]`), a comparison, a
 * list or union, an object value or a CSS or Python string names the harness,
 * whatever other words sit beside it. A literal's context is its type's
 * indexed access (`FrameData["cursor"]`), its `Omit`/`Pick` key
 * (`Omit<AgentHistory, "cursor">`) or the declaration its list initialises
 * (`TERMINAL_BASE_COLOR_KEYS: "cursor"`).
 */
/** @internal */
export const ORDINARY_LITERAL: readonly {
  path: string;
  context: string;
  reason: string;
}[] = [
  {
    path: "server/src/terminal/endpoint-surface.ts",
    context: 'FrameData["cursor"]',
    reason: "a terminal frame's text cursor",
  },
  {
    path: "web/src/components/agentHistory.ts",
    context: 'Omit<AgentHistory, "cursor">',
    reason: "a transcript page's paging cursor",
  },
  {
    path: "web/src/terminalThemes.ts",
    context: 'TERMINAL_BASE_COLOR_KEYS: "cursor"',
    reason: "a terminal theme's cursor colour key",
  },
];

const typeName = (node: any): string | undefined =>
  node?.type === "TSTypeReference" && node.typeName?.type === "Identifier"
    ? node.typeName.name
    : undefined;

/**
 * A literal's context (see ORDINARY_LITERAL) from its ancestors, nearest
 * last, or undefined when it has none.
 */
function literalContext(
  literal: any,
  value: string,
  ancestors: any[],
): string | undefined {
  const quoted = JSON.stringify(value);
  let at = ancestors.length - 1;
  let child = literal;
  let parent = ancestors[at];
  if (parent?.type === "TSIndexedAccessType") {
    const name = typeName(parent.objectType);
    return name && parent.indexType === child
      ? `${name}[${quoted}]`
      : undefined;
  }
  if (parent?.type === "TSUnionType") {
    child = parent;
    parent = ancestors[--at];
  }
  const reference = ancestors[at - 1];
  if (
    parent?.type === "TSTypeParameterInstantiation" &&
    ["Omit", "Pick"].includes(typeName(reference) ?? "") &&
    parent.params.length === 2 &&
    parent.params[1] === child
  ) {
    const name = typeName(parent.params[0]);
    return name ? `${typeName(reference)}<${name}, ${quoted}>` : undefined;
  }
  if (parent?.type !== "ArrayExpression") return undefined;
  let owner = ancestors[--at];
  while (
    owner?.type === "TSAsExpression" ||
    owner?.type === "TSSatisfiesExpression"
  )
    owner = ancestors[--at];
  return owner?.type === "VariableDeclarator" && owner.id?.type === "Identifier"
    ? `${owner.id.name}: ${quoted}`
    : undefined;
}

/** Line numbers of ambiguous-id string literals that name a harness. */
function ambiguousLiterals(source: string, path: string): number[] {
  QUOTED.lastIndex = 0;
  const quoted = [...source.matchAll(QUOTED)];
  if (!quoted.some((match) => ambiguousLiteral(match[2]!))) return [];
  const lineOf = (offset: number) => source.slice(0, offset).split("\n").length;
  const lineBased = () =>
    quoted
      .filter((match) => ambiguousLiteral(match[2]!))
      .map((match) => lineOf(match.index!));
  if (!SCRIPT.test(path)) return lineBased();
  let ast: any;
  try {
    ast = parse(source, {
      sourceType: "module",
      plugins: /x$/.test(path) ? ["typescript", "jsx"] : ["typescript"],
      errorRecovery: true,
    });
  } catch {
    return lineBased();
  }
  const ordinary = new Set(
    ORDINARY_LITERAL.filter((site) => site.path === path).map(
      (site) => site.context,
    ),
  );
  const lines: number[] = [];
  const valueOf = (node: any): string | undefined => {
    if (node?.type === "StringLiteral") return node.value;
    if (node?.type === "TSLiteralType") return valueOf(node.literal);
    if (
      node?.type === "TemplateLiteral" &&
      node.expressions.length === 0 &&
      node.quasis.length === 1
    )
      return node.quasis[0].value.cooked;
    return undefined;
  };
  const visit = (node: any, ancestors: any[]) => {
    if (!node || typeof node.type !== "string") return;
    const value = valueOf(node);
    if (value !== undefined) {
      if (ambiguousLiteral(value)) {
        const context = literalContext(node, value, ancestors);
        if (!context || !ordinary.has(context)) lines.push(node.loc.start.line);
      }
      return;
    }
    ancestors.push(node);
    for (const [key, child] of Object.entries(node)) {
      if (key === "loc" || key === "comments" || /Comments$/.test(key))
        continue;
      for (const item of Array.isArray(child) ? child : [child])
        if (item && typeof item === "object" && typeof item.type === "string")
          visit(item, ancestors);
    }
    ancestors.pop();
  };
  visit(ast.program, []);
  return lines;
}

/** @internal Line numbers that name a harness or provider. */
export function scanHarnessNames(source: string, path = "source.ts"): number[] {
  const lines = new Set(ambiguousLiterals(source, path));
  source.split("\n").forEach((line, index) => {
    if (words(line).some((word) => HARNESS_WORDS.has(word)))
      lines.add(index + 1);
  });
  return [...lines].sort((a, b) => a - b);
}

type Entry = { lines: number; move: string };
type Baseline = Record<string, Entry>;

/** @internal */
export function parseHarnessNamesBaseline(text: string): Baseline {
  const value = JSON.parse(text);
  if (
    value?.version !== 1 ||
    !value.files ||
    typeof value.files !== "object" ||
    Array.isArray(value.files)
  )
    throw new Error(`${BASELINE}: expected version 1 and files`);
  for (const [path, entry] of Object.entries(value.files) as [
    string,
    Entry,
  ][]) {
    if (
      !sharedSource(path) ||
      !entry ||
      Object.keys(entry).sort().join() !== "lines,move" ||
      !Number.isSafeInteger(entry.lines) ||
      entry.lines < 1 ||
      typeof entry.move !== "string" ||
      !entry.move.trim()
    )
      throw new Error(
        `${BASELINE}: ${path} needs shared source, lines ≥ 1 and where its harness specifics move`,
      );
  }
  return value.files;
}

/**
 * @internal Compare observed lines with the allowance, and the allowance with
 * the merge base's (a renamed file is compared with its old path's).
 */
export function harnessNamesProblems(
  found: Record<string, number[]>,
  allowed: Baseline,
  base?: Baseline,
  renamed: Record<string, string> = {},
): string[] {
  const problems: string[] = [];
  for (const path of new Set([
    ...Object.keys(found),
    ...Object.keys(allowed),
  ])) {
    const lines = found[path] ?? [];
    const limit = allowed[path]?.lines ?? 0;
    if (lines.length > limit)
      problems.push(
        `${path}: names a harness on ${lines.length} lines (${lines.join(", ")}), baseline ${limit}. Shared code asks the harness's adapter or the registry (shared/harnessLabels.ts); name harnesses generically.`,
      );
    if (lines.length < limit)
      problems.push(
        `${path}: names a harness on ${lines.length} lines, baseline ${limit}; run bun run check:harness-names --prune.`,
      );
    const before = base?.[renamed[path] ?? path]?.lines ?? 0;
    if (base && limit > before)
      problems.push(
        `${path}: harness-name baseline may only shrink (base ${before}, now ${limit}).`,
      );
  }
  return problems;
}

/** @internal Lower each allowance to what is found; drop files with none. */
export function pruneHarnessNames(
  found: Record<string, number[]>,
  allowed: Baseline,
): Baseline {
  return Object.fromEntries(
    Object.entries(allowed)
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([path, entry]) => {
        const lines = Math.min(entry.lines, found[path]?.length ?? 0);
        return lines ? [[path, { lines, move: entry.move }]] : [];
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
    throw new Error("Cannot resolve harness-name baseline base");
  const entry = `${base}:${BASELINE}`;
  let before: Baseline | undefined;
  if (git(["cat-file", "-e", entry]).exitCode === 0) {
    const result = git(["show", entry]);
    if (result.exitCode !== 0)
      throw new Error("Cannot read harness-name baseline at base");
    before = JSON.parse(result.stdout.toString()).files;
  }
  const renamed: Record<string, string> = {};
  const moves = git(["diff", "-M", "--name-status", "--diff-filter=R", base]);
  for (const line of moves.stdout.toString().split("\n")) {
    const [status, from, to] = line.split("\t");
    if (status?.startsWith("R") && from && to) renamed[to] = from;
  }
  const found: Record<string, number[]> = {};
  for (const root of ROOTS)
    for (const path of new Bun.Glob(`${root}/**/*`).scanSync(".")) {
      if (!sharedSource(path)) continue;
      const lines = scanHarnessNames(readFileSync(resolve(path), "utf8"), path);
      if (lines.length) found[path] = lines;
    }
  if (process.argv.includes("--list"))
    for (const [path, lines] of Object.entries(found).sort())
      console.info(`${path}: ${lines.join(", ")}`);
  let allowed = parseHarnessNamesBaseline(readFileSync(BASELINE, "utf8"));
  // Check the original allowance before pruning: --prune cannot hide inflation.
  const inflated = before
    ? harnessNamesProblems({}, allowed, before, renamed).filter((problem) =>
        problem.includes("may only shrink"),
      )
    : [];
  if (process.argv.includes("--prune") && !inflated.length) {
    allowed = pruneHarnessNames(found, allowed);
    writeFileSync(
      BASELINE,
      `${JSON.stringify({ version: 1, files: allowed }, null, 2)}\n`,
    );
  }
  const problems = [
    ...new Set([
      ...inflated,
      ...harnessNamesProblems(found, allowed, before, renamed),
    ]),
  ];
  for (const problem of problems) console.error(problem);
  const total = Object.values(found).reduce((sum, l) => sum + l.length, 0);
  console.info(
    `Harness names: ${Object.keys(found).length} shared files; ${total} lines; ${problems.length} problems.`,
  );
  if (problems.length) process.exitCode = 1;
}
