import { describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  readLocalFile,
  resolveLocalFilePaths,
} from "../../server/src/workspace/local-files";
import {
  findTerminalFileLinkCandidates,
  MAX_CANDIDATES_PER_LINE,
  resolveTerminalFileCandidates,
  TerminalFileResolutionCache,
} from "./terminalFileLinks";

test("terminal paths resolve through the shared link resolver (#1875)", async () => {
  // The workspace checkout is /project; the agent works in its repository.
  const existing = new Set([
    "repo/.git",
    "repo/.agents/notes/design.md",
    "repo/.agents/notes/local.md",
    "workspace-only.md",
    "/tmp/report.txt",
    "/elsewhere/started.md",
  ]);
  const batches: string[][] = [];
  const resolve = async (candidates: string[]) => {
    batches.push(candidates);
    expect(candidates.length).toBeLessThanOrEqual(MAX_CANDIDATES_PER_LINE);
    return new Map(
      candidates
        .filter((candidate) => existing.has(candidate))
        .map((candidate) => [candidate, candidate]),
    );
  };
  const resolved = await resolveTerminalFileCandidates(
    [
      ".agents/notes/design.md",
      "local.md",
      "workspace-only.md",
      "started.md",
      "gone.md",
      "/tmp/report.txt",
    ],
    {
      root: "/project",
      cwd: "/project/repo/.agents/notes",
      startCwd: "/elsewhere",
    },
    resolve,
  );
  expect(Object.fromEntries(resolved)).toEqual({
    // Repository root, not the pane folder joined twice.
    ".agents/notes/design.md": "repo/.agents/notes/design.md",
    // The pane folder first.
    "local.md": "repo/.agents/notes/local.md",
    // The workspace root stays the last fallback.
    "workspace-only.md": "workspace-only.md",
    // A starting folder outside the checkout keeps its absolute path, as an
    // absolute path printed in the terminal would.
    "started.md": "/elsewhere/started.md",
    "/tmp/report.txt": "/tmp/report.txt",
  });
  // Candidates inside the checkout are asked checkout-relative, never absolute.
  expect(batches.flat().filter((path) => path.startsWith("/project/"))).toEqual(
    [],
  );
  // Only absolute paths: no repository lookup at all.
  batches.length = 0;
  await resolveTerminalFileCandidates(
    ["/tmp/report.txt"],
    { root: "/project", cwd: "/project/repo" },
    resolve,
  );
  expect(batches).toEqual([["/tmp/report.txt"]]);
  // No pane folder, or no known checkout: the workspace root as before.
  for (const scope of [
    { root: "/project" },
    { cwd: "/project/repo/.agents/notes" },
  ]) {
    batches.length = 0;
    expect(
      Object.fromEntries(
        await resolveTerminalFileCandidates(
          ["workspace-only.md"],
          scope,
          resolve,
        ),
      ),
    ).toEqual({ "workspace-only.md": "workspace-only.md" });
    expect(batches).toEqual([["workspace-only.md"]]);
  }
});

test("a terminal candidate that escapes the checkout never wins over a valid one (#1875)", async () => {
  const base = await mkdtemp(join(tmpdir(), "terminal-links-"));
  try {
    const root = join(base, "repo");
    const outside = join(base, "outside");
    await mkdir(join(root, ".git"), { recursive: true });
    await mkdir(join(root, "src"), { recursive: true });
    await mkdir(join(root, "escape"), { recursive: true });
    await mkdir(outside, { recursive: true });
    await writeFile(join(outside, "report.ts"), "outside\n");
    await writeFile(join(root, "escape", "report.ts"), "inside\n");
    // The pane folder's `escape` leaves the checkout.
    await symlink(outside, join(root, "src", "escape"));
    const resolved = await resolveTerminalFileCandidates(
      ["escape/report.ts"],
      { root, cwd: join(root, "src"), startCwd: root },
      async (candidates) => {
        const found = await resolveLocalFilePaths(root, candidates);
        return new Map(found.map((path) => [path, path]));
      },
    );
    const path = resolved.get("escape/report.ts");
    // The repository fallback wins, and the opening read admits it.
    expect(path).toBe("escape/report.ts");
    const preview = await readLocalFile(root, path!);
    expect(preview.text).toBe("inside\n");
    // The rejected candidate really is inadmissible for that read.
    await expect(readLocalFile(root, "src/escape/report.ts")).rejects.toThrow(
      "file explorer path escaped the workspace checkout",
    );
  } finally {
    await rm(base, { recursive: true, force: true });
  }
});

describe("terminal file links", () => {
  test("finds absolute and workspace-relative file paths", () => {
    expect(
      findTerminalFileLinkCandidates(
        "Open /tmp/llm-endpoints-table.png and a/b/c.png or ./docs/guide.md.",
      ).map(({ path, absolute }) => ({ path, absolute })),
    ).toEqual([
      { path: "/tmp/llm-endpoints-table.png", absolute: true },
      { path: "a/b/c.png", absolute: false },
      { path: "./docs/guide.md", absolute: false },
    ]);
  });

  test("supports explicit single-file paths and removes line locations", () => {
    expect(
      findTerminalFileLinkCandidates(
        "Open ./README.md, /NOTICE and src/app.tsx:42:7.",
      ).map(({ path, absolute }) => ({ path, absolute })),
    ).toEqual([
      { path: "./README.md", absolute: false },
      { path: "/NOTICE", absolute: true },
      { path: "src/app.tsx", absolute: false },
    ]);
  });

  test("finds Windows drive and backslash paths", () => {
    expect(
      findTerminalFileLinkCandidates(
        "See C:\\Users\\me\\repo\\AGENTS.md, C:/repo/docs/guide.md:12 and docs\\TUTORIAL.md or .\\README.md.",
      ).map(({ path, absolute }) => ({ path, absolute })),
    ).toEqual([
      { path: "C:\\Users\\me\\repo\\AGENTS.md", absolute: true },
      { path: "C:/repo/docs/guide.md", absolute: true },
      { path: "docs\\TUTORIAL.md", absolute: false },
      { path: ".\\README.md", absolute: false },
    ]);
    expect(findTerminalFileLinkCandidates("C:\\repo\\..\\secret.txt")).toEqual(
      [],
    );
    expect(findTerminalFileLinkCandidates("prefixC:\\repo\\a.md")).toEqual([]);
    expect(
      findTerminalFileLinkCandidates("C:/Users/me/.../AGENTS.md /tmp/.../x.md"),
    ).toEqual([]);
  });

  test("handles quoted paths without extracting paths from identifiers or URLs", () => {
    expect(
      findTerminalFileLinkCandidates(
        "`src/app.tsx` orbit/path/to/file.ts https://example.com/a/b.png",
        [{ start: 38, end: 65 }],
      ).map((candidate) => candidate.path),
    ).toEqual(["src/app.tsx", "orbit/path/to/file.ts"]);
    expect(findTerminalFileLinkCandidates("prefix:src/app.tsx")).toEqual([]);
    expect(findTerminalFileLinkCandidates("../outside/file.txt")).toEqual([]);
    expect(findTerminalFileLinkCandidates("~/outside/file.txt")).toEqual([]);
  });

  test("caches positive and negative workspace resolutions", async () => {
    let calls = 0;
    const cache = new TerminalFileResolutionCache(
      async (_scopeId, _workspaceId, paths) => {
        calls += 1;
        return paths
          .filter((path) => path === "a/b/c.png")
          .map((path) => ({ candidate: path, path }));
      },
    );

    expect(
      Array.from(
        (
          await cache.resolve("alpha", "w1", ["a/b/c.png", "missing/file.png"])
        ).entries(),
      ),
    ).toEqual([["a/b/c.png", "a/b/c.png"]]);
    expect(
      await cache.resolve("alpha", "w1", ["a/b/c.png", "missing/file.png"]),
    ).toEqual(new Map([["a/b/c.png", "a/b/c.png"]]));
    expect(calls).toBe(1);

    await cache.resolve("alpha", "w2", ["a/b/c.png"]);
    await cache.resolve("beta", "w1", ["a/b/c.png"]);
    expect(calls).toBe(3);
  });

  test("expires negative results sooner than positive results", async () => {
    let now = 0;
    let exists = false;
    let calls = 0;
    const cache = new TerminalFileResolutionCache(
      async (_scopeId, _workspaceId, paths) => {
        calls += 1;
        return exists ? paths.map((path) => ({ candidate: path, path })) : [];
      },
      { positiveTtlMs: 100, negativeTtlMs: 10, now: () => now },
    );

    expect(await cache.resolve("alpha", "w1", ["a/b/c.png"])).toEqual(
      new Map(),
    );
    exists = true;
    now = 9;
    expect(await cache.resolve("alpha", "w1", ["a/b/c.png"])).toEqual(
      new Map(),
    );
    now = 10;
    expect(await cache.resolve("alpha", "w1", ["a/b/c.png"])).toEqual(
      new Map([["a/b/c.png", "a/b/c.png"]]),
    );
    now = 109;
    expect(await cache.resolve("alpha", "w1", ["a/b/c.png"])).toEqual(
      new Map([["a/b/c.png", "a/b/c.png"]]),
    );
    expect(calls).toBe(2);
  });

  test("does not publish or cache a resolution after its connection scope retires", async () => {
    let currentScope = "alpha";
    let complete!: (files: Array<{ candidate: string; path: string }>) => void;
    let calls = 0;
    const cache = new TerminalFileResolutionCache(
      async () => {
        calls += 1;
        return new Promise((resolve) => {
          complete = resolve;
        });
      },
      { isScopeCurrent: (scopeId) => scopeId === currentScope },
    );

    const stale = cache.resolve("alpha", "same", ["same/file.txt"]);
    currentScope = "beta";
    complete([{ candidate: "same/file.txt", path: "alpha/file.txt" }]);
    expect(await stale).toEqual(new Map());

    currentScope = "alpha";
    const retry = cache.resolve("alpha", "same", ["same/file.txt"]);
    expect(calls).toBe(2);
    complete([{ candidate: "same/file.txt", path: "alpha/file.txt" }]);
    expect(await retry).toEqual(new Map([["same/file.txt", "alpha/file.txt"]]));
  });
});

test("terminal source locations survive host path resolution", () => {
  expect(
    findTerminalFileLinkCandidates(
      "/project/repo/.agents/worktrees/topic/main.ts:12:3",
    )[0],
  ).toMatchObject({
    path: "/project/repo/.agents/worktrees/topic/main.ts",
    line: 12,
  });
});
