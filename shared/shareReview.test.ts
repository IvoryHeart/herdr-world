import { expect, test } from "bun:test";
import { reviewFlags } from "./shareReview";

const kinds = (path: string, from: string | null, to: string | null) =>
  reviewFlags(path, from, to).map((flag) => flag.kind);

test("modes and file types are flagged", () => {
  expect(kinds("a.txt", null, "100755")).toEqual(["executable"]);
  expect(kinds("a.txt", "100644", "100755")).toEqual(["executable"]);
  expect(kinds("a.txt", "100755", "100644")).toEqual(["mode"]);
  expect(kinds("a.txt", "100644", "100664")).toEqual(["mode"]);
  expect(kinds("a.txt", null, "120000")).toEqual(["symlink"]);
  expect(kinds("a.txt", "100644", "120000")).toEqual(["symlink"]);
  expect(kinds("vendor/lib", null, "160000")).toEqual(["submodule"]);
  expect(kinds("a.txt", "100644", "100644")).toEqual([]);
});

test("files that tools run or read by themselves are flagged, ordinary ones are not", () => {
  const auto = [
    ".githooks/pre-commit",
    ".husky/pre-push",
    ".github/workflows/ci.yml",
    "package.json",
    "web/package.json",
    "bun.lock",
    "package-lock.json",
    "Makefile",
    "scripts/build.sh",
    ".vscode/tasks.json",
    ".idea/workspace.xml",
    ".envrc",
    ".npmrc",
    ".gitattributes",
    ".gitmodules",
    ".mcp.json",
    "AGENTS.md",
    "NOTES_FOR_TOOLS.md",
    ".somehelper/settings.json",
    ".toolrc",
  ];
  for (const path of auto)
    expect(kinds(path, "100644", "100644"), path).toEqual(["auto"]);
  for (const path of [
    "src/app.ts",
    "README.md",
    "docs/guide.md",
    ".gitignore",
    "web/src/hooks.ts",
  ])
    expect(kinds(path, "100644", "100644"), path).toEqual([]);
});
