import { expect, test } from "bun:test";
import {
  MAX_REPOSITORY_ANCESTORS,
  existingFromResolve,
  parseSourceFileLink,
  resolveSourceFileLink,
  sourceFileBases,
  sourceFileWithinWorktree,
  sourceFileOnHost,
  sourceFileFromMessage,
  sourceFileAsAsked,
  sourceFilePathRule,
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

/** A host with these existing paths; records every bounded batch it answers. */
function host(existing: readonly string[]) {
  const batches: string[][] = [];
  const exists = async (paths: readonly string[]) => {
    batches.push([...paths]);
    return new Set(paths.filter((path) => existing.includes(path)));
  };
  return { batches, exists };
}

test("terminal output looks under the pane's folder, its repository root, then the starting folder (#1875)", async () => {
  const deep = "/project/example-repo/.agents/notes/cli-design";
  // One marker batch (nearest folder first, never above it).
  const repo = host(["/project/example-repo/.git"]);
  expect(await sourceFileBases(undefined, { cwd: deep }, repo.exists)).toEqual([
    deep,
    "/project/example-repo",
  ]);
  expect(repo.batches).toEqual([
    [
      `${deep}/.git`,
      "/project/example-repo/.agents/notes/.git",
      "/project/example-repo/.agents/.git",
      "/project/example-repo/.git",
      "/project/.git",
    ],
  ]);
  // A nested repository (a submodule or a worktree's `.git` file) is the
  // nearest one, as Git finds it.
  expect(
    await sourceFileBases(
      undefined,
      { cwd: `${deep}/sub` },
      host([`${deep}/.git`, "/project/example-repo/.git"]).exists,
    ),
  ).toEqual([`${deep}/sub`, deep]);
  // The starting folder is last, and only when it differs.
  expect(
    await sourceFileBases(
      undefined,
      { cwd: "/project/example-repo/src", startCwd: "/project/start/" },
      host(["/project/example-repo/.git"]).exists,
    ),
  ).toEqual([
    "/project/example-repo/src",
    "/project/example-repo",
    "/project/start",
  ]);
  expect(
    await sourceFileBases(
      undefined,
      { cwd: "/project/a", startCwd: "/project/a/" },
      host([]).exists,
    ),
  ).toEqual(["/project/a"]);
  // A very deep folder looks at most MAX_REPOSITORY_ANCESTORS folders up.
  const deeper = host([]);
  await sourceFileBases(
    undefined,
    { cwd: `/${Array.from({ length: 40 }, (_, i) => `d${i}`).join("/")}` },
    deeper.exists,
  );
  expect(deeper.batches[0]).toHaveLength(MAX_REPOSITORY_ANCESTORS);
});

test("a link in agent text resolves only to its admitted target, never another folder (#1981)", async () => {
  const deep = "/project/example-repo/.agents/notes/cli-design";
  const design = ".agents/notes/cli-design/design.md";
  // Written relative to the repository root while the agent was deeper: the
  // message's folder is the only place looked, so it is missing.
  const repo = host([
    "/project/example-repo/.git",
    `/project/example-repo/${design}`,
  ]);
  expect(
    await resolveSourceFileLink(
      undefined,
      { path: design, line: 3 },
      deep,
      repo.exists,
    ),
  ).toEqual({
    kind: "missing",
    tried: [{ path: `${deep}/${design}`, line: 3 }],
  });
  // One bounded batch, no repository markers.
  expect(repo.batches).toEqual([[`${deep}/${design}`]]);
  // The message's folder's own file opens.
  expect(
    await resolveSourceFileLink(
      undefined,
      { path: "notes.md", line: 4 },
      "/project/example-repo/src",
      host([
        "/project/example-repo/notes.md",
        "/project/example-repo/src/notes.md",
      ]).exists,
    ),
  ).toEqual({
    kind: "found",
    link: { path: "/project/example-repo/src/notes.md", line: 4 },
  });
  // Inside the selected worktree, the target is worktree-relative.
  expect(
    await resolveSourceFileLink(
      "/project/demo",
      { path: "a.md" },
      "/project/demo/docs",
      host(["docs/a.md"]).exists,
    ),
  ).toEqual({ kind: "found", link: { path: "docs/a.md" } });
  // Absolute links are checked exactly as written.
  const absolute = host([]);
  expect(
    await resolveSourceFileLink(
      undefined,
      { path: "/project/x.ts" },
      undefined,
      absolute.exists,
    ),
  ).toEqual({ kind: "missing", tried: [{ path: "/project/x.ts" }] });
  expect(absolute.batches).toEqual([["/project/x.ts"]]);
  // No recorded folder: unsupported, and nothing is read.
  const none = host([]);
  expect(
    await resolveSourceFileLink(
      undefined,
      { path: "a.md" },
      undefined,
      none.exists,
    ),
  ).toEqual({ kind: "unsupported" });
  expect(none.batches).toEqual([]);
  // Windows hosts resolve under drive folders.
  expect(
    await resolveSourceFileLink(
      undefined,
      { path: "src/a.ts" },
      "C:\\work\\repo",
      host(["C:/work/repo/src/a.ts"]).exists,
    ),
  ).toEqual({ kind: "found", link: { path: "C:/work/repo/src/a.ts" } });
  expect(
    existingFromResolve({
      files: [{ candidate: "a", path: "a" }, { candidate: 1 }, null],
    }),
  ).toEqual(new Set(["a"]));
});

test("a full path opens exactly as written, never against another folder (#1981)", () => {
  const report = { path: "/srv/example/project/.agents/report.md", line: 7 };
  // The explorer's root is the workspace folder, not where the file is read.
  expect(sourceFileAsAsked("/srv/example/project", report)).toEqual(report);
  expect(sourceFileAsAsked("/srv/example/other", report)).toEqual(report);
  // Inside the selected worktree it is read through that worktree, as a Chat
  // link is; outside it, still exactly as written.
  expect(
    sourceFileAsAsked("/srv/example/project", report, "/srv/example/project"),
  ).toEqual({ path: ".agents/report.md", line: 7 });
  expect(
    sourceFileAsAsked("/srv/example/other", report, "/srv/example/other"),
  ).toEqual(report);
  expect(
    sourceFileAsAsked("/srv/example/project", { path: "src/a.ts" }),
  ).toEqual({ path: "src/a.ts" });
  expect(
    sourceFileAsAsked("/srv/example/project", { path: "../a.ts" }),
  ).toBeNull();
  expect(sourceFilePathRule("https://example.test/x")).toBeUndefined();
  expect(
    sourceFilePathRule(
      "/srv/example/project/.agents/report.md:7",
      "/elsewhere",
    ),
  ).toEqual({
    kind: "open",
    link: report,
    title: "Open /srv/example/project/.agents/report.md at line 7",
  });
  expect(sourceFilePathRule("C:\\work\\notes.md:2")).toMatchObject({
    kind: "open",
    link: { path: "C:/work/notes.md", line: 2 },
  });
  expect(sourceFilePathRule("notes.md:3", "/srv/example/web")).toMatchObject({
    kind: "open",
    link: { path: "/srv/example/web/notes.md", line: 3 },
  });
  // Parent steps from the agent's folder stay allowed, shown on hover.
  expect(sourceFilePathRule("../up.md", "/srv/example/web")).toMatchObject({
    kind: "open",
    link: { path: "/srv/example/up.md" },
    title: "../up.md, relative to /srv/example/web",
  });
  // No published folder (a Ranger reply names only a workspace): plain text.
  expect(sourceFilePathRule("notes.md")).toMatchObject({
    kind: "refused",
    reason: expect.stringContaining("published no folder"),
  });
  expect(sourceFilePathRule("~/notes.md", "/srv/example/web")).toMatchObject({
    kind: "refused",
  });
});
