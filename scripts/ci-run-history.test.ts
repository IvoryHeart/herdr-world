import { expect, test } from "bun:test";
import {
  ciRunsBetween,
  ciRunsSince,
  cachedCiHistory,
  ciCandidateEvidence,
} from "./ci-run-history";
import { workflowTreeExclusion } from "./ci-tree-identity";

const run = (id: number, run_number = id) => ({ id, run_number });
const first = Array.from({ length: 100 }, (_, index) => run(119 - index));

test("immutable unrelated candidate trees require no history or job/log reads", async () => {
  const tree = "a".repeat(40);
  const sha = "b".repeat(40);
  const candidate = {
    ...run(10),
    path: ".github/workflows/ci.yml",
    referenced_workflows: [
      { path: `example/world/.github/workflows/browser.yml@${sha}`, sha },
    ],
  };
  const exclude = workflowTreeExclusion(
    "example/world",
    "jobs:\n  browser:\n    uses: ./.github/workflows/browser.yml\n",
    tree,
    async () => ({ sha, tree: { sha: "c".repeat(40) } }),
  );
  const history = {
    since: async () => {
      throw new Error("Unrelated candidate expanded history");
    },
  };
  expect(
    await ciCandidateEvidence(
      [candidate],
      20,
      history,
      async () => {
        throw new Error("Unrelated candidate read job/log proof");
      },
      exclude,
    ),
  ).toBeUndefined();
});

test("possible same-tree candidates retain the entire newer suffix and failure barrier", async () => {
  const rows = [
    { ...run(20, 2), conclusion: "failure" },
    { ...run(10, 1), conclusion: "success" },
  ];
  const history = cachedCiHistory(async () => rows);
  for (const exclude of [undefined, async () => false]) {
    const observed: number[][] = [];
    expect(
      await ciCandidateEvidence(
        [rows[1]!],
        20,
        history,
        async (suffix) => {
          observed.push(suffix.map(({ id }) => id));
          return suffix[0]!.conclusion === "success" ? 10 : undefined;
        },
        exclude,
      ),
    ).toBeUndefined();
    expect(observed).toEqual([[20, 10]]);
  }
  const observed: number[][] = [];
  await ciCandidateEvidence(
    rows,
    20,
    history,
    async (suffix) => {
      observed.push(suffix.map(({ id }) => id));
      return undefined;
    },
    async (candidate) => candidate.id === 20,
  );
  expect(observed).toEqual([[20, 10]]);
});

test("CI history normalizes API row order while requiring the complete immutable sequence", async () => {
  const rows = [run(20, 3), run(10, 1), run(15, 2)];
  expect(await ciRunsSince(10, async () => rows)).toEqual([
    rows[0],
    rows[2],
    rows[1],
  ]);
  expect(await ciRunsBetween(10, 15, async () => rows)).toEqual([]);
  for (const invalid of [
    rows.slice(0, 2),
    [...rows, run(15, 2)],
    [run(20, 3), run(10, 2), run(15, 1)],
  ]) {
    expect(await ciRunsSince(10, async () => invalid)).toBeUndefined();
  }
});

test("CI history crosses page boundaries and retains every intervening verdict", async () => {
  const calls: number[] = [];
  const failure = { ...run(15), conclusion: "failure" };
  const second = Array.from({ length: 10 }, (_, index) =>
    index === 4 ? failure : run(19 - index),
  );
  expect(
    await ciRunsBetween<{
      id: number;
      run_number: number;
      conclusion?: string;
    }>(10, 20, async (page) => {
      calls.push(page);
      return page === 1 ? first : second;
    }),
  ).toEqual(second.slice(0, -1));
  expect(calls).toEqual([1, 2]);
  expect(
    await ciRunsBetween(10, 20, async () => [run(20, 2), run(10, 1)]),
  ).toEqual([]);
});

test("CI history refuses missing endpoints, malformed pages and shifting boundaries", async () => {
  for (const pages of [
    [[]],
    [[run(20), run(9)]],
    [[run(19), run(10)]],
    [first, []],
    [first, [run(20), run(10)]],
    [[run(20), run(15), run(16), run(10)]],
    [[run(20), run(15), run(15), run(10)]],
    [[run(20), run(NaN), run(10)]],
    [[run(20), run(1.5), run(10)]],
    [[run(20), run(-1), run(10)]],
    [Array.from({ length: 101 }, (_, index) => run(120 - index))],
  ])
    expect(
      await ciRunsBetween(10, 20, async (page) => pages[page - 1]!),
    ).toBeUndefined();
  let calls = 0;
  for (const [origin, alias] of [
    [0, 20],
    [10, 10],
    [20, 10],
    [NaN, 20],
    [10, Infinity],
  ])
    expect(
      await ciRunsBetween(origin!, alias!, async () => {
        calls++;
        return [];
      }),
    ).toBeUndefined();
  expect(calls).toBe(0);
  await expect(
    ciRunsBetween(10, 20, async () => {
      throw new Error("history unavailable");
    }),
  ).rejects.toThrow("history unavailable");
});

test("CI history stops at its API budget instead of accepting an unverified interval", async () => {
  const calls: number[] = [];
  expect(
    await ciRunsBetween(10, 1000, async (page) => {
      calls.push(page);
      return Array.from({ length: 100 }, (_, index) =>
        run(2000 - (page - 1) * 100 - index),
      );
    }),
  ).toBeUndefined();
  expect(calls).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test("CI history refuses a skipped failed row even when IDs stay ordered and both endpoints exist", async () => {
  // A deletion before the next offset page skips run 19 without a duplicate.
  // Its missing verdict cannot be inferred from the two visible endpoints.
  const second = Array.from({ length: 9 }, (_, index) => run(18 - index));
  expect(
    await ciRunsBetween(10, 20, async (page) => (page === 1 ? first : second)),
  ).toBeUndefined();
  // The same omission can occur within a single page (deleted or filtered data).
  expect(
    await ciRunsBetween(10, 20, async () => [run(20), run(10)]),
  ).toBeUndefined();
});

test("CI history requires immutable workflow sequence numbers and accepts nonconsecutive global IDs", async () => {
  for (const missing of [
    undefined,
    NaN,
    Infinity,
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    expect(
      await ciRunsBetween(10, 20, async () => [
        run(20, 2),
        { id: 10, run_number: missing },
      ]),
    ).toBeUndefined();
  }
  for (const middle of [1, 3, 4]) {
    expect(
      await ciRunsBetween(10, 20, async () => [
        run(20, 3),
        run(15, middle),
        run(10, 1),
      ]),
    ).toBeUndefined();
  }
  expect(
    await ciRunsBetween(10, 20, async () => [
      run(20, 3),
      run(15, 2),
      run(10, 1),
    ]),
  ).toEqual([run(15, 2)]);
});

test("main history includes all newer cross-branch verdicts and the candidate endpoint", async () => {
  const calls: number[] = [];
  const second = Array.from({ length: 10 }, (_, index) => run(19 - index));
  expect(
    await ciRunsSince(10, async (page) => {
      calls.push(page);
      return page === 1 ? first : second;
    }),
  ).toEqual([...first, ...second]);
  expect(calls).toEqual([1, 2]);
  expect(await ciRunsSince(20, async () => [run(20)])).toEqual([run(20)]);
  for (const rows of [[], [run(25), run(20)], [run(19)], [{ id: 20 }]])
    expect(await ciRunsSince(20, async () => rows)).toBeUndefined();
  expect(
    await ciRunsSince(0, async () => {
      throw new Error("must not read");
    }),
  ).toBeUndefined();
  await expect(
    ciRunsSince(20, async () => {
      throw new Error("unavailable");
    }),
  ).rejects.toThrow("unavailable");
});

test("candidate and named-origin checks share the same workflow page snapshot", async () => {
  let reads = 0;
  const history = cachedCiHistory(async () => {
    reads++;
    return [run(20, 3), run(15, 2), run(10, 1)];
  });
  expect(await history.since(15)).toEqual([run(20, 3), run(15, 2)]);
  expect(await history.between(10, 20)).toEqual([run(15, 2)]);
  expect(await history.since(10)).toHaveLength(3);
  expect(reads).toBe(1);
});
