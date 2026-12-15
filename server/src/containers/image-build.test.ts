/** Building the shared container's image from the recipe World carries (openspec share-world, D11). */
import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  BUILD_DRAIN_MS,
  BUILD_GRACE_MS,
  type BuildProcess,
  createImageBuild,
  spawnBuildProcess,
} from "./image-build";
import { describeImageBuild, RECIPE_FILES } from "./image-recipe";
import { PAIR_BOX_RECIPE } from "./placement";

const REPOSITORY = fileURLToPath(new URL("../../..", import.meta.url));
const TAG = "localhost/example:dev";

let root = "";
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "image-build-test-")));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});
const building = (process: BuildProcess) =>
  createImageBuild({ process, tempRoot: root, tag: TAG });

test("the recipe World carries is the repository's own, and holds every file it copies in", async () => {
  for (const [path, text] of Object.entries(RECIPE_FILES))
    expect(text).toBe(await readFile(join(REPOSITORY, path), "utf8"));
  const recipe = RECIPE_FILES["containers/pair-box/Containerfile"] ?? "";
  const copied = [...recipe.matchAll(/^(?:COPY|ADD) (\S+)/gm)].map(
    ([, source]) => source,
  );
  expect(copied.length).toBeGreaterThan(0);
  for (const source of copied)
    expect(Object.keys(RECIPE_FILES)).toContain(source ?? "");
  // The label by which World knows an image it can run.
  expect(recipe).toContain(`LABEL pair-box.recipe="${PAIR_BOX_RECIPE}"`);
  // What a person reads names the recipe's pins.
  for (const [, pin] of recipe.matchAll(/^ARG \w+=(\S+)$/gm))
    expect(describeImageBuild()).toContain(pin ?? "");
});

test("a build gets a fixed argv over the written recipe, and its folder is removed", async () => {
  const seen: { argv: readonly string[]; files: string[] }[] = [];
  const build = building(async (argv) => {
    const context = argv.at(-1) ?? "";
    seen.push({
      argv: argv.map((arg) => arg.replace(context, "CONTEXT")),
      files: (await readdir(context, { recursive: true })).filter((name) =>
        name.includes("."),
      ),
    });
    expect((await stat(context)).mode & 0o077).toBe(0);
    return { code: 0, timedOut: false };
  });
  expect(await build.start("podman")).toEqual({ status: "built", output: [] });
  expect(seen[0]?.argv).toEqual([
    "podman",
    "build",
    "--file",
    "CONTEXT/containers/pair-box/Containerfile",
    "--tag",
    TAG,
    "CONTEXT",
  ]);
  expect(seen[0]?.files.sort()).toEqual([
    "containers/pair-box/entrypoint.sh",
    "containers/pair-box/exec.sh",
    "containers/pair-box/login.sh",
    "containers/pair-box/model-relay.mjs.txt",
    "containers/pair-box/run-view.mjs.txt",
    "scripts/herdr-core-install.sh",
  ]);
  expect(await readdir(root)).toEqual([]);
  expect(build.running()).toBeNull();
});

test("a failed build keeps only its last lines, plain and bounded", async () => {
  const build = building(async (_argv, { printed }) => {
    for (let line = 0; line < 5_000; line += 1) printed(`step ${line}\n`);
    printed(`\u001b[31mred\u001b[0m\u0007 ${"x".repeat(1_000)}\n`);
    return { code: 1, timedOut: false };
  });
  const result = await build.start("docker");
  expect(result?.status).toBe("failed");
  expect(result?.output).toHaveLength(20);
  expect(result?.output[0]).toBe("step 4981");
  expect(result?.output.at(-1)).toStartWith("red  x");
  expect(result?.output.at(-1)).toHaveLength(300);
  expect(
    await building(async () => ({ code: null, timedOut: true })).start(
      "docker",
    ),
  ).toMatchObject({ reason: expect.stringContaining("30 minutes") });
  expect(
    await building(async () => {
      throw new Error("spawn failed: secret");
    }).start("docker"),
  ).toEqual({
    status: "failed",
    reason: "World couldn't run the build.",
    output: [],
  });
});

test("one build at a time; cancelling ends the real process and frees the place", async () => {
  const began = Promise.withResolvers<void>();
  const build = building((_argv, options) =>
    spawnBuildProcess(
      ["/bin/sh", "-c", "echo started; exec tail -f /dev/null"],
      {
        ...options,
        printed(text) {
          options.printed(text);
          began.resolve();
        },
      },
    ),
  );
  const first = build.start("docker");
  expect(build.running()).toBe("docker");
  expect(build.start("docker")).toBeNull();
  await began.promise;
  expect(await build.cancel()).toBe(true);
  expect(await first).toEqual({ status: "cancelled", output: [] });
  expect(build.running()).toBeNull();
  expect(await build.cancel()).toBe(false);
  expect(await readdir(root)).toEqual([]);
});

/** A scheduler the test fires by hand, as World's own runs the build's bounds. */
function handScheduler() {
  const due: { delay: number; run(): void }[] = [];
  return {
    delays: () => due.map(({ delay }) => delay),
    schedule(run: () => void, delay: number) {
      const timer = { delay, run };
      due.push(timer);
      return {
        cancel: () => {
          const at = due.indexOf(timer);
          if (at >= 0) due.splice(at, 1);
        },
      };
    },
    /** Runs the timer of `delay` that is due now. */
    fire(delay: number) {
      const at = due.findIndex((timer) => timer.delay === delay);
      const [timer] = at >= 0 ? due.splice(at, 1) : [];
      if (!timer) throw new Error(`no timer of ${delay}ms`);
      timer.run();
    },
  };
}

test("a builder that ignores SIGTERM is killed after the grace, and the slot and folder are freed", async () => {
  const scheduler = handScheduler();
  const began = Promise.withResolvers<void>();
  const build = createImageBuild({
    process: (_argv, options) =>
      spawnBuildProcess(
        [
          "/bin/sh",
          "-c",
          "trap '' TERM; echo started; while :; do sleep 1; done",
        ],
        {
          ...options,
          printed(text) {
            options.printed(text);
            began.resolve();
          },
        },
      ),
    tempRoot: root,
    tag: TAG,
    scheduler,
  });
  const first = build.start("docker");
  await began.promise;
  const cancelled = build.cancel();
  // SIGTERM is ignored; only the grace's kill ends it.
  expect(scheduler.delays()).toContain(BUILD_GRACE_MS);
  scheduler.fire(BUILD_GRACE_MS);
  expect(await cancelled).toBe(true);
  expect(await first).toEqual({ status: "cancelled", output: [] });
  expect(build.running()).toBeNull();
  expect(await readdir(root)).toEqual([]);
  // Nothing of it is left waiting on the scheduler.
  expect(scheduler.delays()).toEqual([]);
});

test("a child that keeps the build's output open doesn't hold cancellation or shutdown past the drain", async () => {
  const scheduler = handScheduler();
  const began = Promise.withResolvers<string>();
  const build = createImageBuild({
    // The builder leaves a child holding its output, then ignores SIGTERM.
    process: (_argv, options) =>
      spawnBuildProcess(
        [
          "/bin/sh",
          "-c",
          "trap '' TERM; (trap '' TERM; exec sleep 300) & echo \"child $!\"; while :; do sleep 1; done",
        ],
        {
          ...options,
          printed(text) {
            options.printed(text);
            const pid = /child (\d+)/.exec(text)?.[1];
            if (pid) began.resolve(pid);
          },
        },
      ),
    tempRoot: root,
    tag: TAG,
    scheduler,
  });
  const first = build.start("podman");
  const child = Number(await began.promise);
  try {
    const cancelled = build.cancel();
    scheduler.fire(BUILD_GRACE_MS);
    // Killed, but its child still holds the output: World stops waiting.
    if (scheduler.delays().includes(BUILD_DRAIN_MS))
      scheduler.fire(BUILD_DRAIN_MS);
    expect(await cancelled).toBe(true);
    expect(await first).toEqual({ status: "cancelled", output: [] });
    expect(build.running()).toBeNull();
    expect(await readdir(root)).toEqual([]);
  } finally {
    process.kill(child, "SIGKILL");
  }
});

test("a build past its time limit is asked to end, then killed, and said to have taken too long", async () => {
  const scheduler = handScheduler();
  const asked: string[] = [];
  const began = Promise.withResolvers<void>();
  const build = createImageBuild({
    process: (_argv, { signal, force }) =>
      new Promise((resolve) => {
        began.resolve();
        signal.addEventListener("abort", () => asked.push("term"));
        force?.addEventListener("abort", () => {
          asked.push("kill");
          resolve({ code: null, timedOut: false });
        });
      }),
    tempRoot: root,
    tag: TAG,
    scheduler,
  });
  const ended = build.start("docker");
  await began.promise;
  scheduler.fire(30 * 60_000);
  scheduler.fire(BUILD_GRACE_MS);
  expect(await ended).toMatchObject({
    status: "failed",
    reason: expect.stringContaining("30 minutes"),
  });
  expect(asked).toEqual(["term", "kill"]);
  expect(build.running()).toBeNull();
});
