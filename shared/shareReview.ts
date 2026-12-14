/**
 * What a pull preview shows of the commits it would bring (openspec
 * share-world, D3a): per changed file, a bounded and sanitized text diff and
 * what deserves a second look, because the container's content is the
 * other side's. The server makes it from objects quarantined in World's
 * temporary folder; this module is the words and the rules every view and the
 * server share. It names no harness: a hidden folder or an instruction file
 * of any tool is flagged by its shape.
 */

/** Most files a review describes; the rest are only counted. */
export const MAX_REVIEW_FILES = 200;
/** Most files whose text diff is made (the flagged ones first). */
export const MAX_DIFFED_FILES = 40;
/** Most lines one file's diff shows before it is cut. */
export const MAX_DIFF_LINES = 120;
/** Most lines every diff of one preview shows together. */
export const MAX_REVIEW_LINES = 1500;
/** Longest line a diff shows; a longer one is cut with an ellipsis. */
export const MAX_DIFF_LINE_CHARS = 300;
/** Largest blob, on either side, whose diff is made. */
export const MAX_DIFFED_BLOB_BYTES = 128 * 1024;

type ReviewFlagKind = "executable" | "mode" | "symlink" | "submodule" | "auto";

/** One thing to look at in a changed file, in plain words. */
export type ReviewFlag = { kind: ReviewFlagKind; label: string };

/** Why a file has no complete text diff here. */
type ReviewNote = "binary" | "large" | "cut" | "skipped";

export type ReviewEntry = {
  path: string;
  change: "added" | "modified" | "deleted";
  old_mode: string | null;
  new_mode: string | null;
  flags: ReviewFlag[];
  binary: boolean;
  /** Lines added and removed; null for a binary file or a submodule. */
  added: number | null;
  removed: number | null;
  /** Sanitized unified-diff lines from the first hunk on; null when none is shown. */
  diff: string[] | null;
  note: ReviewNote | null;
};

export type ChangeReview = {
  /** The files in the order shown: flagged ones first, then by path. */
  entries: ReviewEntry[];
  /** Every changed file, also those past `MAX_REVIEW_FILES`. */
  total: number;
  /** One plain sentence per kind of thing that deserves attention, empty when none. */
  attention: string[];
  /** Set when World couldn't show the diffs, and why. */
  unavailable?: string;
};

const EXECUTABLE = "100755";
const SYMLINK = "120000";
const SUBMODULE = "160000";

/** Root files in capitals that are not instructions to a tool. */
const PLAIN_ROOT_DOCS =
  /^(README|LICENSE|LICENCE|CHANGELOG|CONTRIBUTING|SECURITY|CODE_OF_CONDUCT|NOTICE|AUTHORS|CODEOWNERS|TODO|HISTORY|MAINTAINERS|CITATION|SUPPORT|GOVERNANCE|FEATURES|ROADMAP|UPSTREAM)\.md$/;
/** Root dotfiles that tools do not run or read for behaviour. */
const PLAIN_DOTFILES =
  /^\.(gitignore|dockerignore|editorconfig|prettierignore|eslintignore|npmignore|gitkeep|nvmrc|node-version|python-version|tool-versions|ruby-version)$/;

/** Files that tools run or read by themselves, first match wins; the label says what. */
const AUTO: readonly (readonly [RegExp, string])[] = [
  [/(^|\/)(\.githooks|\.husky|\.git\/hooks)\//, "a git hook"],
  [
    /(^|\/)(\.?lefthook(-local)?\.(ya?ml|json|toml)|\.pre-commit-config\.ya?ml)$/,
    "a git hook runner's settings",
  ],
  [/(^|\/)\.github\/(workflows|actions)\//, "a CI workflow"],
  [
    /(^|\/)(\.gitlab-ci\.ya?ml|Jenkinsfile|azure-pipelines\.ya?ml|\.circleci\/.*|\.travis\.ya?ml|bitbucket-pipelines\.ya?ml)$/,
    "CI settings",
  ],
  [/(^|\/)package\.json$/, "the package manifest (install and run scripts)"],
  [
    /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.ya?ml|bun\.lockb?|Cargo\.lock|poetry\.lock|Pipfile\.lock|Gemfile\.lock|composer\.lock|go\.sum|uv\.lock)$/,
    "a lockfile (which packages get installed)",
  ],
  [
    /(^|\/)(Makefile|makefile|GNUmakefile|[^/]+\.mk|justfile|Taskfile\.ya?ml|Rakefile|Dockerfile[^/]*|Containerfile[^/]*|docker-compose[^/]*\.ya?ml|setup\.py|setup\.cfg|pyproject\.toml|build\.gradle(\.kts)?|pom\.xml|CMakeLists\.txt|binding\.gyp|build\.rs)$/,
    "a build file",
  ],
  [/\.(sh|bash|zsh|fish|ps1|bat|cmd)$/i, "a script"],
  [
    /(^|\/)\.(vscode|idea|devcontainer|zed|fleet)\//,
    "editor or container settings the tool applies by itself",
  ],
  [/(^|\/)\.envrc$/, "an environment file a shell loads by itself"],
  [
    /(^|\/)(\.npmrc|\.yarnrc(\.yml)?|\.pnpmrc|bunfig\.toml|\.pypirc|\.netrc|pip\.conf)$/,
    "package manager settings (where packages come from)",
  ],
  [/(^|\/)\.gitattributes$/, "git attributes (filters git runs by itself)"],
  [/(^|\/)\.gitmodules$/, "the submodule list (where git fetches code from)"],
  [/(^|\/)\.?mcp\.json$/, "tool server settings an agent starts by itself"],
  [/(^|\/)AGENTS\.md$/, "instructions an agent follows by itself"],
];

/** Why a changed path counts as one tools run or read by themselves, or null. */
function autoLabel(path: string): string | null {
  for (const [pattern, label] of AUTO) if (pattern.test(path)) return label;
  if (/^[A-Z][A-Z0-9_]*\.md$/.test(path) && !PLAIN_ROOT_DOCS.test(path))
    return "instructions an agent may follow by itself";
  const top = path.split("/")[0] ?? "";
  if (top.startsWith(".") && path.includes("/"))
    return "a hidden settings folder some tool reads by itself";
  if (top === path && top.startsWith(".") && !PLAIN_DOTFILES.test(top))
    return "a hidden configuration file some tool reads by itself";
  return null;
}

/** What deserves a second look in a changed file, from its path and the modes on each side. */
export function reviewFlags(
  path: string,
  oldMode: string | null,
  newMode: string | null,
): ReviewFlag[] {
  const flags: ReviewFlag[] = [];
  if (oldMode === SUBMODULE || newMode === SUBMODULE)
    flags.push({
      kind: "submodule",
      label:
        "a submodule: only its commit id is named, and World brings none of its files",
    });
  if (oldMode === SYMLINK || newMode === SYMLINK)
    flags.push({
      kind: "symlink",
      label:
        oldMode !== null && newMode !== null && oldMode !== newMode
          ? "changes between a file and a symlink; the diff shows the link target"
          : "a symlink; the diff shows its target",
    });
  if (newMode === EXECUTABLE && oldMode !== EXECUTABLE)
    flags.push({
      kind: "executable",
      label: oldMode === null ? "an executable file" : "becomes executable",
    });
  else if (oldMode === EXECUTABLE && newMode !== null && newMode !== EXECUTABLE)
    flags.push({ kind: "mode", label: "no longer executable" });
  else if (
    oldMode !== null &&
    newMode !== null &&
    oldMode !== newMode &&
    oldMode !== SYMLINK &&
    newMode !== SYMLINK &&
    oldMode !== SUBMODULE &&
    newMode !== SUBMODULE
  )
    flags.push({ kind: "mode", label: `mode ${oldMode} to ${newMode}` });
  const auto = autoLabel(path);
  if (auto) flags.push({ kind: "auto", label: auto });
  return flags;
}

/** One sentence per kind of thing that deserves attention, over every changed file. */
export function reviewAttention(entries: readonly ReviewEntry[]): string[] {
  const count = (kind: ReviewFlagKind) =>
    entries.filter((entry) => entry.flags.some((flag) => flag.kind === kind))
      .length;
  const lines: string[] = [];
  const line = (n: number, what: string) => {
    if (n) lines.push(`${what}: ${n} file${n === 1 ? "" : "s"}.`);
  };
  line(count("executable"), "Executable (new, or made executable)");
  line(count("mode"), "Mode changes");
  line(count("symlink"), "Symlinks (new or changed)");
  line(count("submodule"), "Submodules (none of their files come with them)");
  line(
    count("auto"),
    "Files tools run or read by themselves (hooks, CI, package files, scripts, editor and agent settings)",
  );
  return lines;
}
