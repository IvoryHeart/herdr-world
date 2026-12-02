import { expect, test } from "bun:test";
import { workflowTreeExclusion } from "./ci-tree-identity";

const sha = "a".repeat(40);
const tree = "b".repeat(40);
const differentTree = "c".repeat(40);
const path = "example/world/.github/workflows/browser.yml";
const workflow =
  "jobs:\n  browser:\n    uses: ./.github/workflows/browser.yml\n";
const reference = { path: `${path}@${sha}`, sha };
const run = {
  path: ".github/workflows/ci.yml",
  referenced_workflows: [reference],
};

test("only consistent local workflow resolutions can exclude an unrelated failed tree", async () => {
  let reads = 0;
  const exclude = workflowTreeExclusion(
    "example/world",
    workflow,
    tree,
    async (commitSha) => {
      reads++;
      return { sha: commitSha, tree: { sha: differentTree } };
    },
  );
  for (const invalid of [
    {},
    { ...run, path: ".github/workflows/other.yml" },
    { ...run, referenced_workflows: [] },
    { ...run, referenced_workflows: [reference, reference] },
    { ...run, referenced_workflows: [{ ...reference, sha: "not-a-commit" }] },
    {
      ...run,
      referenced_workflows: [
        {
          ...reference,
          path: `other/world/.github/workflows/browser.yml@${sha}`,
        },
      ],
    },
    { ...run, referenced_workflows: [{ ...reference, path: `${path}@main` }] },
  ])
    expect(await exclude(invalid)).toBe(false);
  expect(reads).toBe(0);
  expect(await exclude(run)).toBe(true);
  expect(await exclude(run)).toBe(true);
  expect(reads).toBe(1);
  for (const commit of [
    { sha, tree: { sha: tree } },
    { sha: differentTree, tree: { sha: differentTree } },
    { sha, tree: { sha: "unknown" } },
  ])
    expect(
      await workflowTreeExclusion(
        "example/world",
        workflow,
        tree,
        async () => commit,
      )(run),
    ).toBe(false);
  for (const target of [
    "jobs: {}",
    workflow +
      "  remote:\n    uses: other/world/.github/workflows/remote.yml@main\n",
  ]) {
    expect(
      await workflowTreeExclusion("example/world", target, tree, async () => {
        throw new Error("must not read");
      })(run),
    ).toBe(false);
  }
});

test("multiple local workflow references must agree on one immutable caller", async () => {
  const target =
    workflow + "  models:\n    uses: ./.github/workflows/models.yml\n";
  const exclude = workflowTreeExclusion(
    "example/world",
    target,
    tree,
    async () => ({ sha, tree: { sha: differentTree } }),
  );
  const model = {
    path: `example/world/.github/workflows/models.yml@${sha}`,
    sha,
  };
  expect(
    await exclude({ ...run, referenced_workflows: [reference, model] }),
  ).toBe(true);
  for (const refs of [
    [reference],
    [reference, reference],
    [reference, { ...model, sha: tree }],
  ]) {
    expect(await exclude({ ...run, referenced_workflows: refs })).toBe(false);
  }
});
