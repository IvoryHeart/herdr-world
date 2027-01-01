import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Scheduler } from "../service/clock";
import { shQuote } from "../utils/process-utils";
import { searchWorkspaceFiles } from "./search";

for (const [color, column] of [
  ["always", "false"],
  ["never", "true"],
  ["always", "true"],
]) {
  test(`ignores git grep output settings color=${color} column=${column}`, async () => {
    const root = await mkdtemp(join(tmpdir(), "roamgate-search-config-"));
    try {
      expect(Bun.spawnSync(["git", "init", "-q", root]).exitCode).toBe(0);
      for (const [key, value] of [
        ["color.grep", color],
        ["grep.column", column],
      ]) {
        expect(
          Bun.spawnSync(["git", "-C", root, "config", key, value]).exitCode,
        ).toBe(0);
      }
      await writeFile(join(root, "tracked.txt"), "first\ntracked needle\n");
      await writeFile(join(root, ".tracked"), "needle hidden tracked\n");
      expect(
        Bun.spawnSync(["git", "-C", root, "add", "tracked.txt", ".tracked"])
          .exitCode,
      ).toBe(0);
      await writeFile(join(root, "untracked.txt"), "first\nuntracked needle\n");
      await writeFile(join(root, ".untracked"), "needle hidden untracked\n");

      const content = await searchWorkspaceFiles({
        bindProcess: (argv) => argv,
        root,
        query: "needle",
        mode: "content",
        showHidden: false,
        shQuote,
      });
      expect(content).toEqual({
        results: [
          { path: "tracked.txt", line: 2, snippet: "tracked needle" },
          { path: "untracked.txt", line: 2, snippet: "untracked needle" },
        ],
        truncated: false,
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}

test("searches unloaded checkout files and content while respecting ignores and binary files", async () => {
  const root = await mkdtemp(join(tmpdir(), "roamgate-search-"));
  try {
    const git = Bun.spawnSync(["git", "init", "-q", root]);
    expect(git.exitCode).toBe(0);
    await mkdir(join(root, "deep"));
    await mkdir(join(root, "ignored"));
    await writeFile(join(root, ".gitignore"), "ignored/\n");
    await writeFile(join(root, ".secret"), "needle hidden\n");
    await mkdir(join(root, ".private"));
    await writeFile(join(root, ".private", "target.txt"), "needle hidden\n");
    await writeFile(join(root, "deep", "target.txt"), "first\nneedle here\n");
    await writeFile(join(root, "ignored", "target.txt"), "needle hidden\n");
    await writeFile(
      join(root, "binary.dat"),
      Buffer.from([0, 110, 101, 101, 100, 108, 101]),
    );

    const files = await searchWorkspaceFiles({
      bindProcess: (argv) => argv,
      root,
      query: "target",
      mode: "files",
      showHidden: false,
      shQuote,
    });
    expect(files).toEqual({
      results: [{ path: "deep/target.txt" }],
      truncated: false,
    });

    const content = await searchWorkspaceFiles({
      bindProcess: (argv) => argv,
      root,
      query: "NEEDLE",
      mode: "content",
      showHidden: false,
      shQuote,
    });
    expect(content).toEqual({
      results: [{ path: "deep/target.txt", line: 2, snippet: "needle here" }],
      truncated: false,
    });

    const hidden = await searchWorkspaceFiles({
      bindProcess: (argv) => argv,
      root,
      query: "needle",
      mode: "content",
      showHidden: true,
      shQuote,
    });
    expect(hidden.results.map((result) => result.path)).toEqual([
      ".private/target.txt",
      ".secret",
      "deep/target.txt",
    ]);

    await writeFile(join(root, "tracked.log"), "needle tracked\n");
    expect(
      Bun.spawnSync(["git", "-C", root, "add", "tracked.log"]).exitCode,
    ).toBe(0);
    await writeFile(join(root, ".gitignore"), "ignored/\n*.log\n");
    const tracked = await searchWorkspaceFiles({
      bindProcess: (argv) => argv,
      root,
      query: "needle",
      mode: "content",
      showHidden: false,
      shQuote,
    });
    expect(tracked.results).toContainEqual({
      path: "tracked.log",
      line: 1,
      snippet: "needle tracked",
    });
    expect(
      tracked.results.filter((result) => result.path === "deep/target.txt"),
    ).toHaveLength(1);

    for (let index = 0; index < 101; index++) {
      await writeFile(join(root, `match-${index}.txt`), "needle\n");
    }
    const bounded = await searchWorkspaceFiles({
      bindProcess: (argv) => argv,
      root,
      query: "match-",
      mode: "files",
      showHidden: false,
      shQuote,
    });
    expect(bounded.results).toHaveLength(100);
    expect(bounded.truncated).toBe(true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("searches a plain folder outside git, and says plainly when the folder is gone", async () => {
  const root = await mkdtemp(join(tmpdir(), "roamgate-search-plain-"));
  try {
    // The case is about a folder outside any git repository.
    expect(
      Bun.spawnSync(["git", "-C", root, "rev-parse", "--git-dir"]).exitCode,
    ).not.toBe(0);
    await mkdir(join(root, "deep"));
    await mkdir(join(root, "ignored"));
    await mkdir(join(root, ".private"));
    await writeFile(join(root, ".gitignore"), "ignored/\n");
    await writeFile(join(root, "deep", "target.txt"), "first\nneedle here\n");
    await writeFile(join(root, "ignored", "target.txt"), "needle ignored\n");
    await writeFile(join(root, ".private", "target.txt"), "needle hidden\n");
    await writeFile(join(root, ".secret"), "needle hidden\n");
    await writeFile(
      join(root, "binary.dat"),
      Buffer.from([0, 110, 101, 101, 100, 108, 101]),
    );
    const search = (
      query: string,
      mode: "files" | "content",
      showHidden = false,
      at = root,
    ) =>
      searchWorkspaceFiles({
        bindProcess: (argv) => argv,
        root: at,
        query,
        mode,
        showHidden,
        shQuote,
      });

    const files = await search("target", "files");
    expect(files.truncated).toBe(false);
    expect(files.results.map((result) => result.path).sort()).toEqual([
      "deep/target.txt",
      "ignored/target.txt",
    ]);
    expect(await search("NEEDLE", "content")).toEqual({
      results: [{ path: "deep/target.txt", line: 2, snippet: "needle here" }],
      truncated: false,
    });
    const hidden = await search("needle", "content", true);
    expect(hidden.results.map((result) => result.path).sort()).toEqual([
      ".private/target.txt",
      ".secret",
      "deep/target.txt",
    ]);
    expect(await search("zzqxv", "content")).toEqual({
      results: [],
      truncated: false,
    });

    for (let index = 0; index < 101; index++) {
      await writeFile(join(root, `match-${index}.txt`), "needle\n");
    }
    const bounded = await search("match-", "files");
    expect(bounded.results).toHaveLength(100);
    expect(bounded.truncated).toBe(true);

    await expect(
      search("needle", "content", false, join(root, "removed")),
    ).rejects.toThrow(/removed/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

/**
 * A plain folder searched with a stand-in `find` that leaves its work to a
 * child. `said` reads what the two say on a pipe both hold open: it ends only
 * once neither runs.
 */
async function withStandInFind(
  child: string,
  run: (
    search: (scheduler?: Scheduler) => ReturnType<typeof searchWorkspaceFiles>,
    said: ReadableStreamDefaultReader<Uint8Array>,
  ) => Promise<void>,
) {
  const root = await mkdtemp(join(tmpdir(), "roamgate-search-find-"));
  const alive = join(root, "alive");
  await mkdir(join(root, "bin"));
  await mkdir(join(root, "project"));
  expect(Bun.spawnSync(["mkfifo", alive]).exitCode).toBe(0);
  await writeFile(
    join(root, "bin", "find"),
    `#!/bin/sh\nexec 9>${shQuote(alive)}\necho started >&9\n(${child}) &\nwait\n`,
    { mode: 0o755 },
  );
  const listener = Bun.spawn(["cat", alive], { stdout: "pipe" });
  try {
    await run(
      (scheduler) =>
        searchWorkspaceFiles({
          bindProcess: (argv) => [
            "env",
            `PATH=${join(root, "bin")}:${process.env.PATH}`,
            ...argv,
          ],
          root: join(root, "project"),
          query: "match",
          mode: "files",
          showHidden: false,
          shQuote,
          scheduler,
        }),
      listener.stdout.getReader(),
    );
  } finally {
    listener.kill();
    await rm(root, { recursive: true, force: true });
  }
}

test("a plain file-name search cut at its limit leaves no process running", async () => {
  // More to say than anyone reads, until it is ended.
  await withStandInFind(
    "i=0; while :; do i=$((i+1)); printf './match-%s.txt\\0' $i; done",
    async (search, said) => {
      const cut = await search();
      expect(cut.results).toHaveLength(100);
      expect(cut.truncated).toBe(true);
      while (!(await said.read()).done);
    },
  );
});

test("a plain file-name search that says nothing ends at its time limit, with all it started", async () => {
  await withStandInFind("exec sleep 60", async (search, said) => {
    let limit = () => {};
    const late = search({
      schedule(callback) {
        limit = callback;
        return { cancel() {} };
      },
    });
    expect((await said.read()).done).toBe(false);
    limit();
    await expect(late).rejects.toThrow("File search timed out");
    while (!(await said.read()).done);
  });
});
