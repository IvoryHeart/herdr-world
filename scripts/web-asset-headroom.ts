/**
 * Each PR passes the web asset budget against the main it was tested on, but
 * merges add up: several PRs under budget alone pushed main over it. This
 * records each PR's asset delta against its base and projects it onto current
 * main, as a commit status on the PR head ("Web asset headroom"):
 *
 * - `pr`: build the PR's base and its merge with the PR, record the delta and
 *   judge base + delta.
 * - `main`: build main, then re-judge every open PR's recorded delta on top of
 *   it, so a PR that fit yesterday's main shows red once main has grown.
 *
 * Above 95 % of a budget the status stays green but says so.
 */
import { appendFile } from "node:fs/promises";

const assetsModule: string = "./check-web-assets.mjs";
const { BUNDLE_BUDGET, BUDGET_REQUEST, budgetRaiseRequest, collectAssetStats } =
  (await import(assetsModule)) as {
    BUNDLE_BUDGET: { files: number; bytes: number };
    BUDGET_REQUEST: string;
    budgetRaiseRequest: (size: Size, budget: Size) => string | undefined;
    collectAssetStats: () => Promise<{ fileCount: number; totalBytes: number }>;
  };

/** @internal */
export const CONTEXT = "Web asset headroom";
const WARN_AT = 0.95;
const MiB = 1024 * 1024;

type Size = { files: number; bytes: number };

/** @internal */
export function judge(
  main: Size,
  delta: Size,
  budget: Size = BUNDLE_BUDGET,
  override?: Size,
) {
  budget = override ?? budget;
  const projected = {
    files: main.files + delta.files,
    bytes: main.bytes + delta.bytes,
  };
  const share = Math.max(
    projected.bytes / budget.bytes,
    projected.files / budget.files,
  );
  const over = projected.bytes > budget.bytes || projected.files > budget.files;
  const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
  // Statuses keep 140 characters; the delta leads so `main` can parse it back.
  let description = `Δ ${sign(delta.bytes)} B ${sign(delta.files)} files; with main ${(projected.bytes / MiB).toFixed(2)}/${(budget.bytes / MiB).toFixed(2)} MiB, ${projected.files}/${budget.files} files${over ? " — over budget" : share >= WARN_AT ? ` — warning: ${Math.round(share * 100)}% of budget` : ""}`;
  if (override)
    description = `Δ ${sign(delta.bytes)} B ${sign(delta.files)} files; projected ${projected.bytes} B ${projected.files} files; PR budget=${budget.bytes}/${budget.files}${over ? " — over budget" : share >= WARN_AT ? ` — warning: ${Math.round(share * 100)}%` : ""}`;
  return {
    state: over ? ("failure" as const) : ("success" as const),
    description,
    projected,
    request: budgetRaiseRequest(projected, budget),
  };
}

/** @internal Main records its own measured size under the same context, for PR runs to read. */
export const mainDescription = (size: Size, budget: Size = BUNDLE_BUDGET) =>
  `main ${size.bytes} B ${size.files} files; headroom ${budget.bytes - size.bytes} B ${budget.files - size.files} files`;

/** @internal */
export function parseMain(
  description: string,
): (Size & { budget?: Size }) | undefined {
  // Keep pre-migration main measurements readable. New records carry the
  // policy at that exact main SHA, so budget-only merges re-judge old PRs too.
  const match =
    /^main (\d+) B (\d+) files(?:; headroom (-?\d+) B (-?\d+) files)?$/.exec(
      description,
    );
  if (!match) return undefined;
  const size = { bytes: Number(match[1]), files: Number(match[2]) };
  return match[3] === undefined
    ? size
    : {
        ...size,
        budget: {
          bytes: size.bytes + Number(match[3]),
          files: size.files + Number(match[4]),
        },
      };
}

/** @internal */
export function mainReport(size: Size, budget: Size = BUNDLE_BUDGET) {
  return `### Web asset headroom\n\nMeasured: ${size.bytes} bytes and ${size.files} files.\n\nRemaining: ${budget.bytes - size.bytes} bytes and ${budget.files - size.files} files.\n\n${budgetRaiseRequest(size, budget) ?? BUDGET_REQUEST}\n`;
}

/** @internal */
export function parseDelta(description: string): Size | undefined {
  const match = /^Δ ([+-]\d+) B ([+-]\d+) files;/.exec(description);
  return match
    ? { bytes: Number(match[1]), files: Number(match[2]) }
    : undefined;
}

/** @internal Preserve a PR's explicit budget edit when main re-judges its delta. */
export function parsePRBudget(description: string): Size | undefined {
  const match = /; PR budget=(\d+)\/(\d+)/.exec(description);
  return match
    ? { bytes: Number(match[1]), files: Number(match[2]) }
    : undefined;
}

/** @internal Reviewers see exact growth and policy edits together. */
export function prReport(
  base: Size,
  merged: Size,
  budgetEdited: boolean,
  budget: Size = BUNDLE_BUDGET,
) {
  const sign = (n: number) => (n >= 0 ? `+${n}` : String(n));
  return `### Web asset headroom\n\nThis PR changes **${sign(merged.bytes - base.bytes)} bytes** and **${sign(merged.files - base.files)} files**.\n\nEdits scripts/web-asset-budget.json: **${budgetEdited ? "yes" : "no"}**. Budget: ${budget.bytes} bytes, ${budget.files} files.\n\nMeasured base: ${base.bytes} bytes, ${base.files} files. Measured PR merge: ${merged.bytes} bytes, ${merged.files} files.\n`;
}

/** @internal
 * Post a PR's verdict against the newest main whose size is known, and repeat
 * while main moves under it, so this run's last post is never older than a
 * main run's re-judging. A main tip without a recorded size yet is left to its
 * own run, which records the size before re-judging open PRs.
 */
export async function settleVerdict(options: {
  baseSha: string;
  base: Size;
  delta: Size;
  readTip: () => Promise<string>;
  readMainSize: (
    sha: string,
  ) => Promise<(Size & { budget?: Size }) | undefined>;
  post: (state: "success" | "failure", description: string) => Promise<void>;
  rounds?: number;
  /** The web asset budget; the shipped one unless a test supplies its own. */
  budget?: Size;
  budgetOverride?: Size;
}): Promise<ReturnType<typeof judge>> {
  let against = { sha: options.baseSha, size: options.base };
  let verdict = judge(
    against.size,
    options.delta,
    options.budget,
    options.budgetOverride,
  );
  for (let round = 0; ; round++) {
    await options.post(verdict.state, verdict.description);
    if (round + 1 >= (options.rounds ?? 5)) {
      // Out of rounds while main still moves: fail closed. The description
      // keeps the delta first, so main's own run re-judges it correctly.
      if ((await options.readTip()) !== against.sha) {
        const note = " — main kept moving; re-run";
        verdict = {
          ...verdict,
          state: "failure",
          description: `${verdict.description.slice(0, 140 - note.length)}${note}`,
        };
        await options.post(verdict.state, verdict.description);
      }
      break;
    }
    const tip = await options.readTip();
    if (tip === against.sha) break;
    const size = await options.readMainSize(tip);
    if (!size) break;
    against = { sha: tip, size };
    verdict = judge(
      size,
      options.delta,
      size.budget ?? options.budget,
      options.budgetOverride,
    );
  }
  return verdict;
}

async function git(args: string[], cwd: string) {
  const child = Bun.spawn(
    [
      "git",
      "-c",
      "user.name=web-asset-headroom",
      "-c",
      "user.email=headroom@example.invalid",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, stdout: "pipe", stderr: "pipe" },
  );
  const [out, code] = await Promise.all([
    new Response(child.stdout).text(),
    child.exited,
  ]);
  return { ok: code === 0, out: out.trim() };
}

/** @internal
 * A stacked PR (based on another PR's branch) may have merged newer main
 * commits that its base branch lacks. Measured against the bare base, main's
 * own growth would count as the PR's delta and then be added to main a second
 * time. With the base checked out, merge in the main the PR already contains,
 * so the delta is the PR's own. Returns what it did, for the log.
 */
export async function alignStackedBase(options: {
  cwd?: string;
  prHead: string;
  mainRef?: string;
}): Promise<string> {
  const cwd = options.cwd ?? process.cwd();
  const mainRef = options.mainRef ?? "origin/main";
  const seen = await git(["merge-base", options.prHead, mainRef], cwd);
  if (!seen.ok) return `base kept: no merge base with ${mainRef}`;
  const contained = await git(
    ["merge-base", "--is-ancestor", seen.out, "HEAD"],
    cwd,
  );
  if (contained.ok) return "base kept: it already contains the PR's main";
  // Where the base and main both changed a file (regenerated pictures, say),
  // main's side is enough for a size measurement.
  const merged = await git(
    ["merge", "--quiet", "--no-edit", "-X", "theirs", seen.out],
    cwd,
  );
  if (merged.ok) return `base aligned with main ${seen.out.slice(0, 12)}`;
  await git(["merge", "--abort"], cwd);
  return `base kept: merging main ${seen.out.slice(0, 12)} conflicts`;
}

async function sh(command: string[], cwd = process.cwd()) {
  const child = Bun.spawn(command, { cwd, stdout: "pipe", stderr: "inherit" });
  const [out, code] = await Promise.all([
    new Response(child.stdout).text(),
    child.exited,
  ]);
  if (code !== 0) throw new Error(`${command.join(" ")} failed (${code})`);
  return out.trim();
}

/** Build the checked-out revision's web assets (without the budget step) and measure them. */
async function measure(): Promise<Size> {
  await sh(["bun", "install", "--frozen-lockfile"]);
  // Vite directly, without the budget step, so a base revision builds too.
  await sh(["bunx", "vite", "--config", "vite.config.ts", "build"], "web");
  const { fileCount, totalBytes } = await collectAssetStats();
  return { files: fileCount, bytes: totalBytes };
}

async function status(
  repo: string,
  sha: string,
  state: string,
  description: string,
  url?: string,
) {
  await sh([
    "gh",
    "api",
    "-X",
    "POST",
    `repos/${repo}/statuses/${sha}`,
    "-f",
    `state=${state}`,
    "-f",
    `context=${CONTEXT}`,
    "-f",
    `description=${description}`,
    ...(url ? ["-f", `target_url=${url}`] : []),
  ]);
}

async function recorded(repo: string, sha: string) {
  const statuses = JSON.parse(
    await sh([
      "gh",
      "api",
      `repos/${repo}/commits/${sha}/statuses?per_page=100`,
    ]),
  ) as Array<{ context: string; description: string }>;
  // Newest first: the latest status for the context wins.
  return statuses.find((item) => item.context === CONTEXT)?.description ?? "";
}

async function main() {
  const repo = Bun.env.GITHUB_REPOSITORY!;
  const url = `${Bun.env.GITHUB_SERVER_URL}/${repo}/actions/runs/${Bun.env.GITHUB_RUN_ID}`;
  if (process.argv[2] === "pr") {
    const head = Bun.env.PR_HEAD_SHA!;
    const merged = await measure();
    const budgetEdited =
      (
        await sh([
          "git",
          "diff",
          "--name-only",
          "HEAD^1",
          "HEAD",
          "--",
          "scripts/web-asset-budget.json",
        ])
      ).length > 0;
    const prHead = await sh(["git", "rev-parse", "HEAD^2"]);
    await sh(["git", "checkout", "--quiet", "HEAD^1"]);
    const baseSha = await sh(["git", "rev-parse", "HEAD"]);
    if (Bun.env.PR_BASE_REF !== "main")
      console.info(await alignStackedBase({ prHead }));
    const base = await measure();
    const delta = {
      files: merged.files - base.files,
      bytes: merged.bytes - base.bytes,
    };
    // A fork's token cannot post statuses: the job's own result carries it.
    const post = Bun.env.PR_FROM_FORK !== "true";
    const report = prReport(base, merged, budgetEdited);
    console.info(report);
    if (Bun.env.GITHUB_STEP_SUMMARY)
      await appendFile(Bun.env.GITHUB_STEP_SUMMARY, report);
    const verdict = await settleVerdict({
      baseSha,
      base,
      delta,
      budgetOverride: budgetEdited ? BUNDLE_BUDGET : undefined,
      readTip: async () =>
        (
          await sh(["gh", "api", `repos/${repo}/commits/main`, "--jq", ".sha"])
        ).trim(),
      readMainSize: async (sha) => parseMain(await recorded(repo, sha)),
      post: async (state, description) => {
        if (post) await status(repo, head, state, description, url);
      },
    });
    console.info(verdict.description);
    if (verdict.request) console.error(verdict.request);
    if (verdict.state === "failure") process.exitCode = 1;
    return;
  }
  if (process.argv[2] === "main") {
    const current = await measure();
    const sha = (await sh(["git", "rev-parse", "HEAD"])).trim();
    console.info(mainDescription(current));
    await status(repo, sha, "success", mainDescription(current), url);
    const report = mainReport(current);
    console.info(report);
    if (Bun.env.GITHUB_STEP_SUMMARY)
      await appendFile(Bun.env.GITHUB_STEP_SUMMARY, report);
    const pulls = JSON.parse(
      await sh([
        "gh",
        "pr",
        "list",
        "--state",
        "open",
        "--limit",
        "100",
        "--json",
        "number,headRefOid",
      ]),
    ) as Array<{ number: number; headRefOid: string }>;
    for (const pull of pulls) {
      const description = await recorded(repo, pull.headRefOid);
      const delta = parseDelta(description);
      if (!delta) continue; // Not measured yet; its own PR run will.
      const verdict = judge(
        current,
        delta,
        BUNDLE_BUDGET,
        parsePRBudget(description),
      );
      console.info(`#${pull.number}: ${verdict.description}`);
      if (verdict.request) console.error(verdict.request);
      await status(
        repo,
        pull.headRefOid,
        verdict.state,
        verdict.description,
        url,
      );
    }
    return;
  }
  throw new Error("Usage: web-asset-headroom.ts pr | main");
}

if (import.meta.main) await main();
