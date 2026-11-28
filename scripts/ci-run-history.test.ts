import { expect, test } from "bun:test";
import { ciRunsBetween } from "./ci-run-history";

const run = (id: number) => ({ id });
const first = Array.from({ length: 100 }, (_, index) => run(119 - index));

test("CI history crosses page boundaries and retains every intervening verdict", async () => {
  const calls: number[] = [];
  const failure = { id: 15, conclusion: "failure" };
  expect(
    await ciRunsBetween<{ id: number; conclusion?: string }>(
      10,
      20,
      async (page) => {
        calls.push(page);
        return page === 1 ? first : [failure, run(10), run(9)];
      },
    ),
  ).toEqual([failure]);
  expect(calls).toEqual([1, 2]);
  expect(await ciRunsBetween(10, 20, async () => [run(20), run(10)])).toEqual(
    [],
  );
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
