import { expect, test } from "bun:test";
import { createReadStream } from "node:fs";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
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
 * A plain-folder name search whose `find` starts a child that keeps the
 * output pipe open, as a deep tree does. The child also holds a FIFO the test
 * reads: its end is the event that every process of the search has stopped.
 */
async function lingeringFind(names: number) {
  const root = await mkdtemp(join(tmpdir(), "roamgate-search-group-"));
  const bin = join(root, ".bin");
  const fifo = join(root, ".alive");
  await mkdir(bin);
  expect(Bun.spawnSync(["mkfifo", fifo]).exitCode).toBe(0);
  const printed = Array.from(
    { length: names },
    (_, index) => `./needle-${index}.txt`,
  );
  await writeFile(
    join(bin, "find"),
    [
      "#!/bin/sh",
      `exec 3>${shQuote(fifo)}`,
      'echo "$$" >&3',
      ...(printed.length
        ? [`printf '%s\\0' ${printed.map(shQuote).join(" ")}`]
        : []),
      "exec sleep 30",
      "",
    ].join("\n"),
  );
  await chmod(join(bin, "find"), 0o755);
  const stream = createReadStream(fifo);
  let pid = 0;
  const started = new Promise<void>((resolve) =>
    stream.once("data", (chunk) => {
      pid = Number(String(chunk).trim());
      resolve();
    }),
  );
  const stopped = new Promise<void>((resolve) => stream.once("end", resolve));
  stream.on("data", () => {});
  const timers = new Set<() => void>();
  const scheduler: Scheduler = {
    schedule(callback) {
      timers.add(callback);
      return { cancel: () => timers.delete(callback) };
    },
  };
  const search = searchWorkspaceFiles({
    bindProcess: (argv) =>
      argv[0] === "sh"
        ? ["env", `PATH=${bin}:${process.env.PATH ?? ""}`, ...argv]
        : argv,
    root,
    query: "needle",
    mode: "files",
    showHidden: false,
    shQuote,
    scheduler,
  });
  return {
    search,
    started,
    stopped,
    timers,
    async cleanup() {
      if (pid) {
        try {
          process.kill(pid, "SIGKILL");
        } catch {}
      }
      stream.destroy();
      await rm(root, { recursive: true, force: true });
    },
  };
}

test("a cut plain-folder name search stops find and its children", async () => {
  const run = await lingeringFind(150);
  try {
    const result = await run.search;
    expect(result.results).toHaveLength(100);
    expect(result.truncated).toBe(true);
    await run.stopped;
  } finally {
    await run.cleanup();
  }
});

test("a plain-folder name search ends at its time limit and stops find and its children", async () => {
  const run = await lingeringFind(0);
  try {
    await run.started;
    // Only the plain search's own deadline is pending; git's has ended.
    expect(run.timers.size).toBe(1);
    for (const fire of run.timers) fire();
    await expect(run.search).rejects.toThrow("File search timed out");
    await run.stopped;
  } finally {
    await run.cleanup();
  }
});
