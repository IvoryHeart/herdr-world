import { expect, test } from "bun:test";
import type { WorldSourcesSnapshot } from "../../../../shared/worldSources";
import { runWorldCommand } from "../../cli/world";
import { createTestCli } from "../../cli/test-context";
import { openPulls } from "./register";

const item = (number: number, repo: string, updatedAt: number, bay = true) => ({
  key: `github:pr:${repo}#${number}`,
  source: "github",
  kind: "pull_request",
  ref: `${repo}#${number}`,
  title: `Change ${number}`,
  url: `https://github.com/${repo}/pull/${number}`,
  lane: bay ? "review" : "merged",
  status: "open",
  roles: [],
  updatedAt,
  number,
  repo,
  branch: "private-branch",
  ...(bay
    ? { bay: { name: "waiting", why: "waiting for CI", unknown: false } }
    : {}),
});
const sources = {
  observedAt: 9,
  refreshing: true,
  sources: [{ id: "github", state: "connected", detail: "Signed in" }],
  items: [
    item(1, "example-org/kite", 1),
    item(2, "example-org/kite", 5),
    item(3, "example-org/oak", 7),
    item(4, "example-org/oak", 8, false),
  ],
  // World's order, which this read keeps.
  pullRequestProjects: [
    { repo: "example-org/oak", open: 1 },
    { repo: "example-org/kite", open: 2 },
  ],
} as unknown as WorldSourcesSnapshot;

test("pulls lists World's open pull requests in its order, with its bays", () => {
  const pulls = openPulls(sources);
  expect(pulls.github).toEqual({ state: "connected", detail: "Signed in" });
  expect(
    pulls.projects.map(({ repo, open, pulls }) => [
      repo,
      open,
      pulls.map((pull) => pull.number),
    ]),
  ).toEqual([
    ["example-org/oak", 1, [3]],
    ["example-org/kite", 2, [2, 1]],
  ]);
  expect(pulls.projects[0]!.pulls[0]).toEqual({
    number: 3,
    title: "Change 3",
    url: "https://github.com/example-org/oak/pull/3",
    author: null,
    bay: "waiting",
    why: "waiting for CI",
    unknown: false,
    updated_at: 7,
  });
});

test("pulls says why nothing is listed, and refuses extra words", async () => {
  const cli = createTestCli();
  try {
    const human = (result: unknown) =>
      runWorldCommand(
        "pulls",
        [],
        cli.context,
        async () => ({ ok: true, result }),
        true,
      );
    await human(openPulls(sources));
    expect(cli.output.join("\n")).toContain("Waiting: waiting for CI");
    expect(cli.output.join("\n")).toContain("Still reading GitHub.");
    cli.output.length = 0;
    await human({
      ...openPulls(sources),
      projects: [],
      refreshing: false,
      github: { state: "disabled", detail: "GitHub is switched off." },
    });
    expect(cli.output.join("\n")).toBe("GitHub: GitHub is switched off.");
  } finally {
    cli.cleanup();
  }
});
