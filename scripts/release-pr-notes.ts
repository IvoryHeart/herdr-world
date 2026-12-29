// Puts the curated release notes into release-please's release PR.
//
// When `docs/changelog/vX.Y.Z.md` exists for the version the release PR
// prepares, that file's content replaces the generated entries of the version's
// CHANGELOG.md section on the release branch. Release publishes
// `docs/releases/vX.Y.Z.md` as the GitHub release body when it exists. The PR
// body says which happened, and warns when a stable release has no curated
// files, so the reviewer sees it before merging. Every Release PR run repeats
// this after release-please rewrites the branch, so it is idempotent.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { isReleaseCandidate, RELEASE_VERSION_RE } from "./release-version";

/** @internal */
export const RELEASE_BRANCH = "release-please--branches--main";
const NOTE_MARKER = "<!-- curated-release-notes -->";

/** @internal */
export interface CuratedNotes {
  version: string;
  changelogPath: string;
  releasePath: string;
  changelog?: string;
  release?: string;
}

/** @internal */
export function curatedNotes(root: string, version: string): CuratedNotes {
  if (!RELEASE_VERSION_RE.test(version))
    throw new Error(`invalid release version: ${version}`);
  const changelogPath = `docs/changelog/v${version}.md`;
  const releasePath = `docs/releases/v${version}.md`;
  const read = (path: string) =>
    existsSync(join(root, path))
      ? readFileSync(join(root, path), "utf8")
      : undefined;
  return {
    version,
    changelogPath,
    releasePath,
    changelog: read(changelogPath),
    release: read(releasePath),
  };
}

/**
 * Replaces the body of `version`'s CHANGELOG section, keeping its heading.
 * @internal
 */
export function substituteChangelog(
  changelog: string,
  version: string,
  curated: string,
): string {
  const lines = changelog.split("\n");
  const escaped = version.replace(/[.]/g, "\\.");
  const heading = new RegExp(`^## \\[?v?${escaped}\\]?(?:[ (]|$)`);
  const start = lines.findIndex((line) => heading.test(line));
  if (start < 0) throw new Error(`CHANGELOG.md has no section for ${version}`);
  let end = lines.findIndex((line, i) => i > start && line.startsWith("## "));
  if (end < 0) end = lines.length;
  // The curated file's own title ("# X.Y.Z — changes since …") is replaced by
  // release-please's version heading.
  const body = curated.replace(/^# [^\n]*\n/, "").trim();
  const after = lines.slice(end);
  return [
    ...lines.slice(0, start + 1),
    "",
    body,
    ...(after.length ? ["", ...after] : [""]),
  ].join("\n");
}

/**
 * One plain paragraph for the release PR body, or none (RC without notes).
 * @internal
 */
export function releasePrNote(notes: CuratedNotes): string | undefined {
  const { version, changelogPath, releasePath, changelog, release } = notes;
  if (changelog === undefined && release === undefined) {
    if (isReleaseCandidate(version)) return undefined;
    return `No curated notes for ${version}: \`${changelogPath}\` and \`${releasePath}\` are missing, so CHANGELOG.md keeps the generated entries and the GitHub release uses GitHub's generated notes. To use curated notes, add both files on main and rerun Release PR before merging.`;
  }
  const parts = [
    changelog === undefined
      ? `CHANGELOG.md keeps the generated entries for ${version}: \`${changelogPath}\` is missing.`
      : `CHANGELOG.md for ${version} is \`${changelogPath}\`.`,
    release === undefined
      ? `The GitHub release uses GitHub's generated notes: \`${releasePath}\` is missing.`
      : `The GitHub release text is \`${releasePath}\`.`,
  ];
  return parts.join(" ");
}

/**
 * Replaces any earlier note and appends the current one.
 * @internal
 */
export function withNote(body: string, note: string | undefined): string {
  const index = body.indexOf(NOTE_MARKER);
  const base = (index < 0 ? body : body.slice(0, index)).trimEnd();
  return note === undefined ? base : `${base}\n\n${NOTE_MARKER}\n${note}\n`;
}

/**
 * Runs `gh` with `args`; `input` is sent on stdin (for `--input -`).
 * @internal
 */
export type Gh = (args: string[], input?: string) => string;

function ghCli(args: string[], input?: string): string {
  const result = Bun.spawnSync(["gh", ...args], {
    stdin: input === undefined ? "ignore" : Buffer.from(input, "utf8"),
    stdout: "pipe",
    stderr: "inherit",
  });
  if (result.exitCode !== 0)
    throw new Error(`gh ${args.slice(0, 2).join(" ")} failed`);
  return result.stdout.toString();
}

/**
 * Applies the curated notes to the open release PR, if there is one.
 * @internal
 */
export function applyCuratedNotes(
  gh: Gh,
  repo: string,
  root: string,
): { pr?: number; version?: string; changelogUpdated: boolean; note?: string } {
  const prs = JSON.parse(
    gh([
      "pr",
      "list",
      "--state",
      "open",
      "--base",
      "main",
      "--head",
      RELEASE_BRANCH,
      "--json",
      "number,isCrossRepository",
    ]),
  ) as { number: number; isCrossRepository: boolean }[];
  const pr = prs.find((item) => !item.isCrossRepository)?.number;
  if (pr === undefined) return { changelogUpdated: false };
  const contents = (path: string) =>
    JSON.parse(
      gh(["api", `repos/${repo}/contents/${path}?ref=${RELEASE_BRANCH}`]),
    ) as { content: string; sha: string };
  const decode = (content: string) =>
    Buffer.from(content, "base64").toString("utf8");
  const version = decode(contents("version.txt").content).trim();
  const notes = curatedNotes(root, version);
  let changelogUpdated = false;
  if (notes.changelog !== undefined) {
    const current = contents("CHANGELOG.md");
    const before = decode(current.content);
    const after = substituteChangelog(before, version, notes.changelog);
    if (after !== before) {
      // CHANGELOG.md is larger than one command-line argument may be.
      gh(
        [
          "api",
          "-X",
          "PUT",
          `repos/${repo}/contents/CHANGELOG.md`,
          "--input",
          "-",
        ],
        JSON.stringify({
          message: `chore: use the curated ${version} changelog`,
          content: Buffer.from(after, "utf8").toString("base64"),
          sha: current.sha,
          branch: RELEASE_BRANCH,
        }),
      );
      changelogUpdated = true;
    }
  }
  const note = releasePrNote(notes);
  const body =
    (
      JSON.parse(gh(["api", `repos/${repo}/pulls/${pr}`])) as {
        body: string | null;
      }
    ).body ?? "";
  const next = withNote(body, note);
  if (next !== body)
    gh(
      ["api", "-X", "PATCH", `repos/${repo}/pulls/${pr}`, "--input", "-"],
      JSON.stringify({ body: next }),
    );
  return { pr, version, changelogUpdated, note };
}

if (import.meta.main) {
  const repo = process.env.GH_REPO;
  if (!repo) throw new Error("GH_REPO is required");
  const result = applyCuratedNotes(ghCli, repo, process.cwd());
  if (result.pr === undefined) console.log("No open release PR.");
  else
    console.log(
      `Release PR #${result.pr} (${result.version}): ${result.note ?? "no curated notes (release candidate)."}${result.changelogUpdated ? " CHANGELOG.md updated." : ""}`,
    );
}
