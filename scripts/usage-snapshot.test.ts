import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { mergeDaily } from "./usage-history";
import { usageSnapshot } from "./usage-snapshot";

function fixture(privateRepo = true) {
  const stored = new Map<string, string>();
  const calls: {
    url: string;
    method: string;
    authorization?: string;
    body?: any;
  }[] = [];
  let assetsPage = 0;
  const download = async (input: any, init?: any) => {
    const url = String(input),
      method = init?.method ?? "GET";
    const body = init?.body && JSON.parse(init.body);
    calls.push({
      url,
      method,
      authorization: init?.headers?.Authorization,
      body,
    });
    const path = new URL(url).pathname;
    let result: any;
    if (url.startsWith("https://api.npmjs.org/")) {
      expect(init?.headers).toBeUndefined();
      result = { downloads: [{ day: "2026-12-28", downloads: 7 }] };
    } else if (path === "/repos/example/private-stats")
      result = { private: privateRepo, default_branch: "main" };
    else if (path.includes("/git/ref/")) result = { object: { sha: "parent" } };
    else if (path.includes("/git/commits/") && method === "GET")
      result = { tree: { sha: "old-tree" } };
    else if (path.includes("/contents/")) {
      const file = path.split("/contents/")[1]!;
      if (!stored.has(file)) return new Response("", { status: 404 });
      result =
        file === "daily.csv"
          ? { encoding: "none", sha: "daily-csv-blob" }
          : { content: Buffer.from(stored.get(file)!).toString("base64") };
    } else if (path.endsWith("/git/blobs/daily-csv-blob")) {
      result = {
        content: Buffer.from(stored.get("daily.csv")!).toString("base64"),
      };
    } else if (path.endsWith("/git/trees")) {
      for (const file of body.tree) stored.set(file.path, file.content);
      result = { sha: "new-tree" };
    } else if (path.endsWith("/git/commits")) result = { sha: "commit" };
    else if (method === "PATCH") {
      expect(body.force).toBe(false);
      result = {};
    } else if (path.endsWith("/traffic/views"))
      result = {
        views: [
          { timestamp: "2026-12-28T00:00:00Z", count: 12, uniques: 5 },
          { timestamp: "2026-12-30T00:00:00Z", count: 1, uniques: 1 },
        ],
      };
    else if (path.endsWith("/traffic/clones"))
      result = {
        clones: [{ timestamp: "2026-12-28T00:00:00Z", count: 8, uniques: 3 }],
      };
    else if (path.includes("/traffic/popular/"))
      result = [{ count: 3, uniques: 2 }];
    else if (path.endsWith("/releases"))
      result = [{ id: 1, tag_name: "v1.2.3", draft: false }];
    else if (path.endsWith("/assets")) {
      assetsPage++;
      result =
        new URL(url).searchParams.get("page") === "1"
          ? Array.from({ length: 100 }, (_, id) => ({
              id,
              name: id ? `other-${id}` : "herdr-world-v1.2.3-linux-x64.tar.xz",
              download_count: 20,
            }))
          : [];
    } else if (path.endsWith("/release.yml/runs"))
      result = {
        workflow_runs: [{ id: 7, run_attempt: 2, head_branch: "v1.2.3" }],
      };
    else if (path.endsWith("/jobs"))
      result = {
        jobs: [
          {
            name: "Public download smoke (counted)",
            steps: [
              {
                name: "Public download: herdr-world-$TAG-linux-x64.tar.xz",
                status: "completed",
                conclusion: path.includes("/2/") ? "failure" : "success",
                started_at: "2026-12-28T01:00:00Z",
              },
              {
                name: "Public download: skipped",
                status: "completed",
                conclusion: "skipped",
                started_at: "2026-12-28T01:00:00Z",
              },
            ],
          },
        ],
      };
    else if (path.startsWith("/repos/"))
      result = { stargazers_count: 11, forks_count: 2 };
    else throw new Error(`Unexpected request ${url}`);
    return Response.json(result);
  };
  return {
    stored,
    calls,
    download: download as typeof fetch,
    assetsPages: () => assetsPage,
  };
}
const options = {
  token: "synthetic-source-read",
  writeToken: "synthetic-private-write",
  destination: "example/private-stats",
  now: () => new Date("2026-12-30T06:00:00Z"),
  notice: () => {},
};

test.each([
  [undefined, undefined, "USAGE_STATS_TOKEN"],
  [undefined, options.writeToken, "USAGE_STATS_TOKEN"],
  [options.token, undefined, "USAGE_STATS_WRITE_TOKEN"],
  ["", options.writeToken, "USAGE_STATS_TOKEN"],
  [options.token, "", "USAGE_STATS_WRITE_TOKEN"],
])(
  "missing secret (%s, %s) cleanly skips without network or private data",
  async (token, writeToken, missing) => {
    const messages: string[] = [];
    expect(
      await usageSnapshot({
        token,
        writeToken,
        download: (() => {
          throw new Error("network forbidden");
        }) as any,
        notice: (m) => messages.push(m),
      }),
    ).toBe("skipped");
    expect(messages).toEqual([
      `::notice::Usage snapshot skipped: ${missing} is absent.`,
    ]);
  },
);

test("weekly/manual workflow supplies the separate read and write secrets", () => {
  const workflow: any = Bun.YAML.parse(
    readFileSync(".github/workflows/usage-snapshot.yml", "utf8"),
  );
  expect(workflow.on).toHaveProperty("schedule");
  expect(workflow.on).toHaveProperty("workflow_dispatch");
  const step = workflow.jobs.snapshot.steps.find((s: any) => s.run);
  expect(step.env.USAGE_STATS_TOKEN).toBe("${{ secrets.USAGE_STATS_TOKEN }}");
  expect(step.env.USAGE_STATS_WRITE_TOKEN).toBe(
    "${{ secrets.USAGE_STATS_WRITE_TOKEN }}",
  );
  expect(JSON.stringify(workflow)).not.toContain("upload-artifact");
});

test("source reads and private destination reads/writes use separate credentials", async () => {
  const f = fixture();
  expect(await usageSnapshot({ ...options, download: f.download })).toBe(
    "written",
  );
  await usageSnapshot({ ...options, download: f.download });
  const sourceCalls = f.calls.filter((c) =>
    c.url.startsWith("https://api.github.com/repos/IvoryHeart/"),
  );
  const destinationCalls = f.calls.filter((c) =>
    c.url.startsWith("https://api.github.com/repos/example/private-stats"),
  );
  expect(sourceCalls.length).toBeGreaterThan(0);
  expect(sourceCalls.every((c) => c.method === "GET")).toBe(true);
  expect(new Set(sourceCalls.map((c) => c.authorization))).toEqual(
    new Set([`Bearer ${options.token}`]),
  );
  expect(destinationCalls.some((c) => c.method === "GET")).toBe(true);
  expect(destinationCalls.some((c) => c.url.includes("/git/blobs/"))).toBe(
    true,
  );
  expect(destinationCalls.some((c) => c.method === "POST")).toBe(true);
  expect(destinationCalls.some((c) => c.method === "PATCH")).toBe(true);
  expect(new Set(destinationCalls.map((c) => c.authorization))).toEqual(
    new Set([`Bearer ${options.writeToken}`]),
  );
  expect(
    f.calls.filter((c) => c.url.startsWith("https://api.github.com/")),
  ).toHaveLength(sourceCalls.length + destinationCalls.length);
});

test("public, source and missing destinations fail before sending aggregate data", async () => {
  const f = fixture(false);
  await expect(
    usageSnapshot({ ...options, download: f.download }),
  ).rejects.toThrow("private repository");
  expect(f.calls).toHaveLength(1);
  for (const destination of [
    undefined,
    "IvoryHeart/herdr-world",
    "IvoryHeart/homebrew-tap",
    "../escape",
  ])
    await expect(
      usageSnapshot({ ...options, destination, download: f.download }),
    ).rejects.toThrow("separate private");
});

test("private dry run writes all sources atomically; overlaps and rerun attempts never double count", async () => {
  const f = fixture();
  expect(await usageSnapshot({ ...options, download: f.download })).toBe(
    "written",
  );
  const csv = f.stored.get("daily.csv")!;
  const snapshot = JSON.parse(f.stored.get("snapshots/2026-12-30.json")!);
  expect(snapshot.github).toHaveLength(2);
  expect(snapshot.npm).toHaveLength(7);
  expect(snapshot.github[0].assets).toHaveLength(100);
  expect(snapshot.github[0].assets[0]).toMatchObject({
    downloads: 20,
    ciEstimate: 2,
    peopleEstimate: 18,
    uncertainRequests: 1,
  });
  expect(snapshot.github[1].assets[0].ciEstimate).toBe(0);
  expect(snapshot.ci.downloads).toHaveLength(2);
  expect(csv).toContain("2026-12-28,IvoryHeart%2Fherdr-world,views,12");
  expect(csv).not.toContain("2026-12-30,IvoryHeart%2Fherdr-world,views");
  expect(f.assetsPages()).toBe(4);
  await usageSnapshot({ ...options, download: f.download });
  expect(f.stored.get("daily.csv")).toBe(csv);
  expect(JSON.parse(f.stored.get("ci-downloads.json")!)).toHaveLength(2);
  expect(
    f.calls
      .filter((c) => c.method !== "GET")
      .every((c) => c.url.includes("/example/private-stats/")),
  ).toBe(true);
  const commit = f.calls.find(
    (c) => c.method === "POST" && c.url.endsWith("/git/commits"),
  )!.body;
  expect(commit.author).toEqual(commit.committer);
  expect(commit.author.email).toEndWith("@users.noreply.github.com");
  expect(f.calls.filter((c) => c.method === "PATCH")).toHaveLength(2);
});

test("API and authorization failures never publish incomplete snapshots", async () => {
  const f = fixture();
  const fail = (async (url: any, init: any) =>
    String(url).includes("/traffic/clones")
      ? new Response("", { status: 403 })
      : f.download(url, init)) as typeof fetch;
  await expect(usageSnapshot({ ...options, download: fail })).rejects.toThrow(
    "403",
  );
  expect(f.calls.every((c) => c.method === "GET")).toBe(true);
});

test("CSV preserves older days, updates overlaps and encodes delimiter-bearing metric names", () => {
  const old = mergeDaily("", [
    {
      date: "2026-12-01",
      source: "example/repo",
      metric: "release,a",
      value: 2,
    },
  ]);
  const next = mergeDaily(old, [
    { date: "2026-12-28", source: "example/repo", metric: "views", value: 3 },
  ]);
  expect(
    mergeDaily(next, [
      { date: "2026-12-28", source: "example/repo", metric: "views", value: 5 },
    ]),
  ).toContain("views,5");
  expect(next).toContain("release%2Ca,2");
  expect(() => mergeDaily("invalid", [])).toThrow();
});
