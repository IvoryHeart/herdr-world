/**
 * Push and pull updates against a real Docker engine and the pair-box image:
 * copy a synthetic repository and file in, commit inside the container,
 * preview and pull the branch into a new share ref here (the checkout left
 * alone), commit here, preview and push it back, update the file both ways,
 * then remove the container and its volume. Opt in with
 * HERDR_WORLD_LIVE_DOCKER=1 and
 * `bun run test --live server/src/share/share-update.live.test.ts`; needs the
 * image built by scripts/containers/build-pair-box.ts. The test runner gives
 * the test a scratch home, so an engine found through a context in the real
 * home (Docker Desktop) needs DOCKER_HOST set to its socket.
 */
import { expect, test } from "bun:test";
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createContainers } from "../features/containers/service";
import { runProcessWithCodeTimeout } from "../utils/process-utils";

const liveTest = process.env.HERDR_WORLD_LIVE_DOCKER === "1" ? test : test.skip;

async function run(argv: string[], cwd?: string) {
  const result = await runProcessWithCodeTimeout(argv, 60_000, { cwd });
  if (result.code !== 0) throw new Error(`${argv.join(" ")}: ${result.stderr}`);
  return result.stdout;
}

const devA = ["-c", "user.name=Dev A", "-c", "user.email=dev-a@example.com"];
const devB = ["-c", "user.name=Dev B", "-c", "user.email=dev-b@example.com"];

/** The reply's `preview` or `result` object, read as plain data. */
function field(reply: unknown, key: "preview" | "result") {
  if (!reply || typeof reply !== "object" || !(key in reply))
    throw new Error(`no ${key} in the reply`);
  return Reflect.get(reply, key);
}

liveTest(
  "a branch and a file are pulled out and pushed back by hand, each previewed first",
  async () => {
    const scratch = await realpath(
      await mkdtemp(join(tmpdir(), "share-update-live-")),
    );
    const shareId = `update-${scratch
      .slice(-6)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "x")}`;
    const name = `herdr-world-share-${shareId}`;
    const history: string[] = [];
    const containers = createContainers({
      homeDir: join(scratch, "home"),
      updateHistory: {
        async record(command, summary) {
          history.push(`${command}: ${summary}`);
        },
      },
    });
    const call = (method: string, params: Record<string, unknown>) =>
      containers.handle(method, { engine: "docker", name, ...params });
    const inside = (command: string[]) =>
      run(["docker", "exec", "-u", "box", name, ...command]);
    try {
      await run([
        "ssh-keygen",
        "-q",
        "-t",
        "ed25519",
        "-N",
        "",
        "-f",
        join(scratch, "key"),
      ]);
      const login = (await readFile(join(scratch, "key.pub"), "utf8")).trim();
      const repo = join(scratch, "demo-repo");
      await mkdir(repo);
      await writeFile(join(repo, "README.md"), "# Demo\n");
      await run(["git", "init", "--quiet", "--initial-branch=main"], repo);
      await run(["git", "add", "README.md"], repo);
      await run(["git", ...devA, "commit", "--quiet", "-m", "Start"], repo);
      const start = (await run(["git", "rev-parse", "HEAD"], repo)).trim();
      const note = join(scratch, "note.txt");
      await writeFile(note, "hello from Dev A\n");

      await containers.handle("world.containers.start", {
        share_id: shareId,
        engine: "docker",
        access: "shared-account",
        logins: [login],
      });
      await call("world.containers.copy_in", {
        items: [
          { kind: "repository", path: repo, branch: "main" },
          { kind: "file", path: note },
        ],
      });

      // Dev B commits inside the container.
      const shared = "/workspace/demo-repo";
      await inside([
        "cp",
        "/workspace/shared/note.txt",
        `${shared}/from-b.txt`,
      ]);
      await inside(["git", "-C", shared, "add", "from-b.txt"]);
      await inside([
        "git",
        "-C",
        shared,
        ...devB,
        "commit",
        "--quiet",
        "-m",
        "From B",
      ]);
      const fromB = (
        await inside(["git", "-C", shared, "rev-parse", "HEAD"])
      ).trim();

      // Pull it into a new share ref here; the checkout is untouched.
      const pullItem = {
        kind: "repository",
        folder: "demo-repo",
        branch: "main",
        path: repo,
      };
      const pullPreview = field(
        await call("world.containers.pull_preview", { item: pullItem }),
        "preview",
      );
      expect(pullPreview).toMatchObject({
        status: "ready",
        change: {
          from: null,
          to: fromB,
          ref: `refs/heads/share/${shareId}/main`,
        },
        expected: { old_commit: null, new_commit: fromB },
      });
      const pulled = field(
        await call("world.containers.pull", {
          item: pullItem,
          expected: { old_commit: null, new_commit: fromB },
        }),
        "result",
      );
      expect(pulled).toMatchObject({
        status: "done",
        destination: `share/${shareId}/main`,
      });
      expect(
        (
          await run(
            ["git", "rev-parse", `refs/heads/share/${shareId}/main`],
            repo,
          )
        ).trim(),
      ).toBe(fromB);
      expect((await run(["git", "rev-parse", "HEAD"], repo)).trim()).toBe(
        start,
      );
      expect(await run(["git", "symbolic-ref", "HEAD"], repo)).toBe(
        "refs/heads/main\n",
      );
      expect(await run(["git", "status", "--porcelain"], repo)).toBe("");

      // Dev A takes it, commits on top and pushes back: a fast-forward.
      await run(
        ["git", "merge", "--quiet", "--ff-only", `share/${shareId}/main`],
        repo,
      );
      await writeFile(join(repo, "from-a.txt"), "more from Dev A\n");
      await run(["git", "add", "from-a.txt"], repo);
      await run(["git", ...devA, "commit", "--quiet", "-m", "From A"], repo);
      const fromA = (await run(["git", "rev-parse", "HEAD"], repo)).trim();
      const pushItem = { kind: "repository", path: repo, branch: "main" };
      const pushPreview = field(
        await call("world.containers.push_preview", { item: pushItem }),
        "preview",
      );
      expect(pushPreview).toMatchObject({
        status: "ready",
        change: { from: fromB, to: fromA, commits: 1, files: ["from-a.txt"] },
      });
      const pushed = field(
        await call("world.containers.push", {
          item: pushItem,
          expected: { old_commit: fromB, new_commit: fromA },
        }),
        "result",
      );
      expect(pushed).toMatchObject({ status: "done", destination: shared });
      expect(
        (await inside(["git", "-C", shared, "rev-parse", "HEAD"])).trim(),
      ).toBe(fromA);
      expect(await inside(["cat", `${shared}/from-a.txt`])).toBe(
        "more from Dev A\n",
      );
      expect(await inside(["git", "-C", shared, "status", "--porcelain"])).toBe(
        "",
      );

      // The same push again is refused: the shared copy moved since that preview.
      const stale = field(
        await call("world.containers.push", {
          item: pushItem,
          expected: { old_commit: fromB, new_commit: fromA },
        }),
        "result",
      );
      expect(stale).toMatchObject({ status: "refused" });

      // The file: pushed with a preview, then pulled into a new local file.
      await writeFile(note, "hello again from Dev A\n");
      const fileItem = { kind: "file", path: note };
      const filePreview = field(
        await call("world.containers.push_preview", { item: fileItem }),
        "preview",
      );
      expect(filePreview).toMatchObject({
        status: "ready",
        change: { differs: true },
      });
      const expected = Reflect.get(Object(filePreview), "expected");
      const filePushed = field(
        await call("world.containers.push", { item: fileItem, expected }),
        "result",
      );
      expect(filePushed).toMatchObject({ status: "done" });
      expect(await inside(["cat", "/workspace/shared/note.txt"])).toBe(
        "hello again from Dev A\n",
      );
      const downloads = join(scratch, "downloads");
      await mkdir(downloads);
      const pullFile = { kind: "file", name: "note.txt", folder: downloads };
      const filePull = field(
        await call("world.containers.pull_preview", { item: pullFile }),
        "preview",
      );
      const fileGot = field(
        await call("world.containers.pull", {
          item: pullFile,
          expected: Reflect.get(Object(filePull), "expected"),
        }),
        "result",
      );
      expect(fileGot).toMatchObject({ status: "done" });
      expect(await readFile(join(downloads, "note.txt"), "utf8")).toBe(
        "hello again from Dev A\n",
      );
      expect(await inside(["ls", "-A", "/workspace/.herdr-copy-in"])).toBe("");

      // A task has main checked out in its own worktree, with work not committed.
      const task = "/workspace/tasks/t-1";
      const boxGit = (folder: string, ...args: string[]) =>
        inside(["git", "-C", folder, ...args]);
      await boxGit(shared, "checkout", "--quiet", "-b", "elsewhere");
      await boxGit(shared, "worktree", "add", "--quiet", task, "main");
      await inside(["cp", "/workspace/shared/note.txt", `${task}/README.md`]);
      expect(
        field(
          await call("world.containers.pull_preview", { item: pullItem }),
          "preview",
        ),
      ).toMatchObject({
        note: expect.stringContaining(`1 uncommitted change in ${task}`),
      });
      await writeFile(join(repo, "from-a.txt"), "newest from Dev A\n");
      await run(
        ["git", ...devA, "commit", "--quiet", "-a", "-m", "Newest"],
        repo,
      );
      const newest = (await run(["git", "rev-parse", "HEAD"], repo)).trim();
      const pushNewest = {
        item: pushItem,
        expected: { old_commit: fromA, new_commit: newest },
      };
      expect(
        field(await call("world.containers.push", pushNewest), "result"),
      ).toMatchObject({
        status: "refused",
        reason: expect.stringContaining(task),
      });
      expect((await boxGit(shared, "rev-parse", "main")).trim()).toBe(fromA);
      await boxGit(task, "checkout", "--quiet", "--", "README.md");
      expect(
        field(await call("world.containers.push", pushNewest), "result"),
      ).toMatchObject({ status: "done" });
      expect((await boxGit(task, "rev-parse", "HEAD")).trim()).toBe(newest);
      expect(await boxGit(task, "status", "--porcelain")).toBe("");
      expect(await inside(["cat", `${task}/from-a.txt`])).toBe(
        "newest from Dev A\n",
      );

      expect(history.map((line) => line.split(":")[0])).toEqual([
        "share.pull",
        "share.push",
        "share.push",
        "share.push",
        "share.pull",
        "share.push",
        "share.push",
      ]);
    } finally {
      await containers
        .handle("world.containers.destroy", { engine: "docker", name })
        .catch(() => {});
      await runProcessWithCodeTimeout(["docker", "volume", "rm", name], 60_000);
      await rm(scratch, { recursive: true, force: true });
    }
  },
  300_000,
);
