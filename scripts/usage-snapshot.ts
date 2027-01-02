import { RELEASE_PLATFORMS, npmPlatformName } from "./release-platforms";
import { mergeDaily, type DailyNumber } from "./usage-history";
import { systemClock } from "../server/src/service/clock";

const repository = "IvoryHeart/herdr-world";
const repositories = [repository, "IvoryHeart/homebrew-tap"];
const packages = [
  "@ivoryheart/herdr-world",
  ...RELEASE_PLATFORMS.map((p) => npmPlatformName(p.id)),
];
const smokeName = "Public download smoke (counted)";
type Download = {
  run: number;
  attempt: number;
  date: string;
  tag: string;
  asset: string;
  confirmed: boolean;
};
type Options = {
  token?: string;
  writeToken?: string;
  destination?: string;
  download?: typeof fetch;
  now?: () => Date;
  notice?: (message: string) => void;
};

/** @internal All I/O is injectable: dry runs never require credentials or a repository. */
export async function usageSnapshot({
  token,
  writeToken,
  destination,
  download = fetch,
  now = () => new Date(systemClock.now()),
  notice = console.info,
}: Options) {
  if (!token) {
    notice("::notice::Usage snapshot skipped: USAGE_STATS_TOKEN is absent.");
    return "skipped";
  }
  if (!writeToken) {
    notice(
      "::notice::Usage snapshot skipped: USAGE_STATS_WRITE_TOKEN is absent.",
    );
    return "skipped";
  }
  if (
    !destination ||
    !/^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(
      destination,
    ) ||
    repositories.some(
      (repo) => repo.toLowerCase() === destination.toLowerCase(),
    )
  )
    throw new Error(
      "Set USAGE_STATS_REPOSITORY to a separate private owner/repository",
    );
  const githubApi =
    (credential: string) =>
    async (
      path: string,
      method = "GET",
      body?: unknown,
      absent = false,
    ): Promise<any> => {
      const response = await download(`https://api.github.com/${path}`, {
        method,
        headers: {
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${credential}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (absent && response.status === 404) return null;
      if (!response.ok)
        throw new Error(
          `GitHub usage API ${method} failed (${response.status})`,
        );
      return response.json();
    };
  const api = githubApi(token);
  const statsApi = githubApi(writeToken);
  const list = async (path: string, field?: string) => {
    const rows: any[] = [];
    for (let page = 1; ; page++) {
      const result = await api(
        `${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`,
      );
      const items = field ? result[field] : result;
      rows.push(...items);
      if (items.length < 100) return rows;
    }
  };
  // No aggregate data is sent anywhere until the target's visibility is checked.
  const target = await statsApi(`repos/${destination}`);
  if (target.private !== true)
    throw new Error("Usage snapshots require a private repository");
  const branch = target.default_branch;
  const ref = await statsApi(`repos/${destination}/git/ref/heads/${branch}`);
  const parent = await statsApi(
    `repos/${destination}/git/commits/${ref.object.sha}`,
  );
  const read = async (path: string) => {
    const file = await statsApi(
      `repos/${destination}/contents/${path}?ref=${ref.object.sha}`,
      "GET",
      undefined,
      true,
    );
    if (!file) return "";
    const blob =
      file.encoding === "none"
        ? await statsApi(`repos/${destination}/git/blobs/${file.sha}`)
        : file;
    return Buffer.from(blob.content, "base64").toString("utf8");
  };
  const previousCsv = await read("daily.csv");
  const ledger = JSON.parse(
    (await read("ci-downloads.json")) || "[]",
  ) as Download[];
  const capturedAt = now().toISOString();
  const date = capturedAt.slice(0, 10);
  const daily: DailyNumber[] = [];
  const row = (day: string, source: string, metric: string, value: number) =>
    daily.push({ date: day, source, metric, value });
  const github = [];
  for (const repo of repositories) {
    const base = `repos/${repo}`;
    const metadata = await api(base);
    const views = await api(`${base}/traffic/views?per=day`);
    const clones = await api(`${base}/traffic/clones?per=day`);
    const referrers = await api(`${base}/traffic/popular/referrers`);
    const paths = await api(`${base}/traffic/popular/paths`);
    const releases = await list(`${base}/releases`);
    const counts = {
      stars: metadata.stargazers_count,
      forks: metadata.forks_count,
    };
    for (const [metric, value] of Object.entries(counts))
      row(date, repo, metric, value as number);
    for (const [metric, result] of [
      ["views", views],
      ["clones", clones],
    ] as const) {
      for (const point of result[metric]) {
        const day = point.timestamp.slice(0, 10);
        // Today's traffic is partial; overlapping weekly reads repair recent days.
        if (day < date) {
          row(day, repo, metric, point.count);
          row(day, repo, `${metric}.uniques`, point.uniques);
        }
      }
    }
    const assets = [];
    for (const release of releases.filter((r) => !r.draft)) {
      // The release listing may truncate assets; paginate the dedicated endpoint.
      for (const asset of await list(`${base}/releases/${release.id}/assets`)) {
        assets.push({
          ciEstimate: 0,
          peopleEstimate: 0,
          uncertainRequests: 0,
          tag: release.tag_name,
          id: asset.id,
          name: asset.name,
          downloads: asset.download_count,
        });
        row(
          date,
          repo,
          `release.${release.tag_name}.${asset.name}.raw`,
          asset.download_count,
        );
      }
    }
    github.push({
      repository: repo,
      ...counts,
      views,
      clones,
      referrers,
      paths,
      assets,
    });
  }
  // List every release workflow run, including older runs re-run this week.
  // Pages are deliberately not truncated to the first 100 or a creation-date window.
  const runs = await list(
    `repos/${repository}/actions/workflows/release.yml/runs`,
    "workflow_runs",
  );
  const downloads = new Map(
    ledger.map((item) => [`${item.run}/${item.attempt}/${item.asset}`, item]),
  );
  for (const run of runs) {
    for (let attempt = 1; attempt <= run.run_attempt; attempt++) {
      const jobs = await list(
        `repos/${repository}/actions/runs/${run.id}/attempts/${attempt}/jobs`,
        "jobs",
      );
      for (const job of jobs.filter((j) => j.name === smokeName)) {
        for (const step of job.steps ?? []) {
          if (
            !step.name.startsWith("Public download: ") ||
            step.status === "queued" ||
            step.conclusion === "skipped" ||
            !step.started_at
          )
            continue;
          const asset = step.name
            .slice("Public download: ".length)
            .replaceAll("$TAG", run.head_branch);
          const item = {
            run: run.id,
            attempt,
            date: step.started_at.slice(0, 10),
            tag: run.head_branch,
            asset,
            confirmed: step.conclusion === "success",
          };
          downloads.set(`${run.id}/${attempt}/${asset}`, item);
        }
      }
    }
  }
  const ci = [...downloads.values()].sort(
    (a, b) =>
      a.run - b.run || a.attempt - b.attempt || a.asset.localeCompare(b.asset),
  );
  for (const group of github)
    for (const asset of group.assets) {
      const matches = ci.filter(
        (item) =>
          group.repository === repository &&
          item.tag === asset.tag &&
          item.asset === asset.name,
      );
      asset.ciEstimate = matches.length;
      asset.uncertainRequests = matches.filter(
        (item) => !item.confirmed,
      ).length;
      asset.peopleEstimate = Math.max(0, asset.downloads - matches.length);
      row(
        date,
        group.repository,
        `release.${asset.tag}.${asset.name}.ci_estimate`,
        matches.length,
      );
      row(
        date,
        group.repository,
        `release.${asset.tag}.${asset.name}.people_estimate`,
        Math.max(0, asset.downloads - matches.length),
      );
    }
  for (const day of new Set(ci.map((item) => item.date)))
    row(
      day,
      repository,
      "ci.public_downloads",
      ci.filter((item) => item.date === day).length,
    );
  const npm = [];
  for (const name of packages) {
    const response = await download(
      `https://api.npmjs.org/downloads/range/last-month/${encodeURIComponent(name)}`,
    );
    if (!response.ok)
      throw new Error(`npm downloads API failed (${response.status})`);
    const result = (await response.json()) as {
      downloads: { day: string; downloads: number }[];
    };
    npm.push({ package: name, ...result });
    for (const point of result.downloads)
      if (point.day < date)
        row(point.day, name, "npm.downloads", point.downloads);
  }
  const snapshot = {
    schema: 1,
    capturedAt,
    github,
    npm,
    ci: {
      policy:
        "One request per named smoke step; failed/in-progress requests are estimates. Historical CI and other bots cannot be subtracted.",
      downloads: ci,
    },
  };
  const files = {
    [`snapshots/${date}.json`]: JSON.stringify(snapshot, null, 2) + "\n",
    "daily.csv": mergeDaily(previousCsv, daily),
    "ci-downloads.json": JSON.stringify(ci, null, 2) + "\n",
  };
  const tree = await statsApi(`repos/${destination}/git/trees`, "POST", {
    base_tree: parent.tree.sha,
    tree: Object.entries(files).map(([path, content]) => ({
      path,
      mode: "100644",
      type: "blob",
      content,
    })),
  });
  if (tree.sha === parent.tree.sha) {
    notice("Usage snapshot unchanged.");
    return "unchanged";
  }
  // Standard public bot identity, using the repository's identity-literal form.
  const identity = {
    name: "github-actions[bot]",
    email: ["41898282+github-actions[bot]", "users.noreply.github.com"].join(
      "@",
    ),
    date: capturedAt,
  };
  const commit = await statsApi(`repos/${destination}/git/commits`, "POST", {
    message: `Usage snapshot ${date}`,
    tree: tree.sha,
    parents: [ref.object.sha],
    author: identity,
    committer: identity,
  });
  // Optimistic, non-forced update; concurrent changes are never overwritten.
  await statsApi(`repos/${destination}/git/refs/heads/${branch}`, "PATCH", {
    sha: commit.sha,
    force: false,
  });
  notice("Usage snapshot saved to the configured private repository.");
  return "written";
}
if (import.meta.main)
  await usageSnapshot({
    token: process.env.USAGE_STATS_TOKEN,
    writeToken: process.env.USAGE_STATS_WRITE_TOKEN,
    destination: process.env.USAGE_STATS_REPOSITORY,
  });
