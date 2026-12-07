import { expect, test } from "bun:test";
import {
  checkItem,
  type DraftItem,
  hasProblems,
  pendingRows,
  toRequestItem,
} from "./copyInForm";

const repo = (path: string, branch: string): DraftItem => ({
  id: 1,
  kind: "repository",
  path,
  branch,
});

test("a path must be full; blank fields are a problem only once touched", () => {
  expect(checkItem(repo("", ""), false)).toEqual({});
  expect(checkItem(repo("", ""), true).path).toContain("full path");
  expect(checkItem(repo("", ""), true).branch).toBe("Name the branch.");
  expect(checkItem(repo("app", "main"), false).path).toContain(
    "starting with /",
  );
  expect(checkItem(repo(`/${"a".repeat(1024)}`, "main"), false).path).toContain(
    "1024",
  );
  expect(hasProblems(checkItem(repo("/home/example/app", "main"), true))).toBe(
    false,
  );
});

test("a branch has no spaces and a bounded length; a file needs no branch", () => {
  expect(
    checkItem(repo("/home/example/app", "my branch"), false).branch,
  ).toContain("spaces");
  expect(
    checkItem(repo("/home/example/app", "b".repeat(201)), false).branch,
  ).toContain("200");
  const file: DraftItem = {
    id: 2,
    kind: "file",
    path: "/home/example/a",
    branch: "",
  };
  expect(hasProblems(checkItem(file, true))).toBe(false);
});

test("the request item is trimmed and a file carries no branch", () => {
  expect(toRequestItem(repo(" /home/example/app ", " main "))).toEqual({
    kind: "repository",
    path: "/home/example/app",
    branch: "main",
  });
  expect(
    toRequestItem({
      id: 3,
      kind: "file",
      path: "/home/example/a",
      branch: "x",
    }),
  ).toEqual({
    kind: "file",
    path: "/home/example/a",
  });
});

test("only rows that have not copied are pending", () => {
  const item = { kind: "file", path: "/home/example/a" } as const;
  const rows = [
    { draft: repo("/a", "m"), outcome: { item, status: "copied" } },
    { draft: repo("/b", "m"), outcome: { item, status: "refused" } },
    { draft: repo("/c", "m") },
  ] as const;
  expect(pendingRows(rows).map((r) => r.draft.path)).toEqual(["/b", "/c"]);
});
