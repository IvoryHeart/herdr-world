import { expect, test } from "bun:test";
import {
  parseSourceFileLink,
  sourceFileWithinWorktree,
  sourceFileOnHost,
  sourceFileFromMessage,
} from "./sourceFileLinks";

test("source links keep their line or Markdown heading, including escaped paths", () => {
  expect(parseSourceFileLink("/project/demo/src/main.ts:12:3")).toEqual({
    path: "/project/demo/src/main.ts",
    line: 12,
  });
  expect(parseSourceFileLink("src/a%20b.ts#L12-L15")).toEqual({
    path: "src/a b.ts",
    line: 12,
  });
  expect(parseSourceFileLink("docs/guide.md#setup")).toEqual({
    path: "docs/guide.md",
    fragment: "setup",
  });
  expect(parseSourceFileLink("main.ts:9")).toEqual({
    path: "main.ts",
    line: 9,
  });
  expect(parseSourceFileLink("C:\\project\\demo\\main.ts:5")).toEqual({
    path: "C:\\project\\demo\\main.ts",
    line: 5,
  });
  for (const href of [
    "https://example.test/main.ts:12",
    "http://example.test",
    "mailto:person@example.test",
    "#setup",
    "file://other.example.test/project/demo/main.ts",
  ])
    expect(parseSourceFileLink(href)).toBeUndefined();
  for (const href of [
    "src/main.ts:0",
    "src/main.ts:99999999999999999999",
    "bad%ZZ.ts",
    "src/%00.ts",
    "%2f%2fother.example.test/src/main.ts",
  ])
    expect(parseSourceFileLink(href)).toBeNull();
});

test("message folders identify host files independently of the current worktree", () => {
  for (const root of ["/project/current", undefined]) {
    expect(
      sourceFileFromMessage(
        root,
        { path: "main.ts", line: 12 },
        "/project/older/src",
      ),
    ).toEqual({ path: "/project/older/src/main.ts", line: 12 });
    expect(
      sourceFileFromMessage(
        root,
        { path: "../README.md", fragment: "setup" },
        "/project/older/src",
      ),
    ).toEqual({ path: "/project/older/README.md", fragment: "setup" });
    for (const cwd of [
      undefined,
      "relative",
      "//other.example.test/folder",
      "/project/bad\nfolder",
      "/project/../older",
    ]) {
      expect(sourceFileFromMessage(root, { path: "main.ts" }, cwd)).toBeNull();
    }
    for (const path of [
      "../../../../escape.ts",
      "~/main.ts",
      "C:main.ts",
      "..\\main.ts",
    ]) {
      expect(
        sourceFileFromMessage(root, { path }, "/project/older/src"),
      ).toBeNull();
    }
  }
  expect(
    sourceFileFromMessage(
      "/project/older",
      { path: "main.ts", line: 12 },
      "/project/older/src",
    ),
  ).toEqual({ path: "src/main.ts", line: 12 });
  expect(
    sourceFileFromMessage(
      "C:/project/current",
      { path: "..\\README.md", line: 4 },
      "C:\\project\\older\\src",
    ),
  ).toEqual({ path: "C:/project/older/README.md", line: 4 });
  expect(
    sourceFileFromMessage("/project/current", {
      path: "/project/older/main.ts",
      line: 4,
    }),
  ).toEqual({ path: "/project/older/main.ts", line: 4 });
});

test("escaped filename delimiters stay in the path and preserve line anchors", () => {
  expect(parseSourceFileLink("src/C%23.ts#L12")).toEqual({
    path: "src/C#.ts",
    line: 12,
  });
  expect(parseSourceFileLink("src/a%3Fb.ts#L12")).toEqual({
    path: "src/a?b.ts",
    line: 12,
  });
  expect(parseSourceFileLink("src/a%3A12#L4")).toEqual({
    path: "src/a:12",
    line: 4,
  });
  expect(parseSourceFileLink("src/main.ts#part%23two")).toEqual({
    path: "src/main.ts",
    fragment: "part#two",
  });
});

test("absolute and relative links stay inside the selected worktree", () => {
  const root = "/project/demo";
  expect(
    sourceFileWithinWorktree(root, { path: root + "/src/main.ts", line: 12 }),
  ).toEqual({ path: "src/main.ts", line: 12 });
  expect(
    sourceFileWithinWorktree(root, { path: "./src/../main.ts" }, root),
  ).toEqual({
    path: "main.ts",
  });
  for (const path of [
    "/project/other/main.ts",
    "/project/demo-other/main.ts",
    "../main.ts",
    "src/../../main.ts",
    root + "/../other/main.ts",
    "C:\\project\\demo\\main.ts",
    "~/demo/main.ts",
  ])
    expect(sourceFileWithinWorktree(root, { path }, root)).toBeNull();
  expect(
    sourceFileWithinWorktree("C:\\project\\demo", {
      path: "C:\\project\\demo\\src\\main.ts",
      line: 2,
    }),
  ).toEqual({ path: "src/main.ts", line: 2 });
});

test("relative references use the message folder, preserving parent paths and locations", () => {
  const root = "/project/topic";
  expect(
    sourceFileWithinWorktree(
      root,
      { path: "main.ts", line: 12 },
      `${root}/src`,
    ),
  ).toEqual({ path: "src/main.ts", line: 12 });
  expect(
    sourceFileWithinWorktree(
      root,
      { path: "../README.md", fragment: "setup" },
      `${root}/src`,
    ),
  ).toEqual({ path: "README.md", fragment: "setup" });
  expect(sourceFileWithinWorktree(root, { path: "main.ts" })).toBeNull();
  expect(
    sourceFileWithinWorktree(root, { path: "main.ts" }, "/project/start"),
  ).toBeNull();
  expect(
    sourceFileWithinWorktree(root, { path: "../../escape.ts" }, `${root}/src`),
  ).toBeNull();
  expect(
    sourceFileWithinWorktree(root, { path: "/project/topic/README.md" }),
  ).toEqual({ path: "README.md" });
  expect(
    sourceFileWithinWorktree(
      "C:/project/topic",
      { path: "..\\README.md", line: 2 },
      "C:\\project\\topic\\src",
    ),
  ).toEqual({ path: "README.md", line: 2 });
});

test("host links preserve explicit absolute worktrees and sibling repos without relative escape", () => {
  expect(
    sourceFileOnHost("/project/demo", { path: "src/main.ts", line: 12 }),
  ).toEqual({ path: "src/main.ts", line: 12 });
  expect(
    sourceFileOnHost(
      "/project/demo",
      { path: "main.ts", line: 12 },
      "/project/demo/src",
    ),
  ).toEqual({ path: "src/main.ts", line: 12 });
  expect(
    sourceFileOnHost("/project/demo", { path: "main.ts" }, "/project/other"),
  ).toBeNull();
  for (const path of [
    "/project/demo/.agents/worktrees/topic/main.ts",
    "/project/demo/.agents/notes.ts",
    "/project/other/main.ts",
    "/project/other/missing.ts",
  ]) {
    const link = sourceFileOnHost("/project/demo", { path, line: 12 });
    expect(link).toEqual({
      path: path.startsWith("/project/demo/")
        ? path.slice("/project/demo/".length)
        : path,
      line: 12,
    });
  }
  for (const path of [
    "../other/main.ts",
    "/project/demo/../other/main.ts",
    "/project/other/../secret.ts",
    "src/../../secret.ts",
    "~/secret.ts",
  ])
    expect(sourceFileOnHost("/project/demo", { path })).toBeNull();
});
